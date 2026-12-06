#!/usr/bin/env python3
"""Generate per-scene WAV narration using the Gemini TTS REST API and emit audio_manifest.json.

Reads GEMINI_API_KEY (and optional GEMINI_TTS_MODEL / GEMINI_TTS_VOICE) from .env or environment.
"""
import argparse
import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request
import wave
from pathlib import Path

PREBUILT_VOICES = ("Kore", "Puck", "Charon", "Fenrir", "Aoede", "Zephyr", "Leda", "Orus")
SAMPLE_RATE = 24000
CHANNELS = 1
SAMPLE_WIDTH = 2  # 16-bit PCM


def load_dotenv(start_dir: Path) -> None:
    """Load key=value pairs from the nearest .env file without external dependencies."""
    for directory in [start_dir, *start_dir.parents]:
        env_file = directory / ".env"
        if env_file.is_file():
            for raw_line in env_file.read_text(encoding="utf-8").splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, val = line.split("=", 1)
                key = key.strip()
                val = val.strip().strip('"').strip("'")
                os.environ.setdefault(key, val)
            return


def synthesize_gemini_tts(
    text: str,
    api_key: str,
    model: str,
    voice: str,
    style_prompt: str | None,
    max_retries: int = 3,
) -> bytes:
    """Call Gemini generateContent with responseModalities=['AUDIO'] and return raw PCM bytes."""
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    payload = {
        "contents": [{"parts": [{"text": text}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": {"voiceName": voice}
                }
            },
        },
    }
    for attempt in range(max_retries + 1):
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=90) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            break
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="replace")
            if exc.code == 429 and attempt < max_retries:
                wait_s = 25 * (attempt + 1)
                print(f"[tts] 429 rate limit hit; waiting {wait_s}s before retry {attempt + 1}/{max_retries}...")
                time.sleep(wait_s)
                continue
            raise SystemExit(f"Gemini TTS HTTP {exc.code}: {body}") from exc

    candidates = data.get("candidates") or []
    for cand in candidates:
        parts = cand.get("content", {}).get("parts", [])
        for part in parts:
            inline = part.get("inlineData") or part.get("inline_data")
            if inline and inline.get("data"):
                return base64.b64decode(inline["data"])
    raise SystemExit(f"Gemini TTS returned no audio payload: {json.dumps(data)[:400]}")


def write_wav(path: Path, pcm_bytes: bytes) -> float:
    """Write 24kHz 16-bit mono PCM bytes to WAV and return exact duration in seconds."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(CHANNELS)
        wf.setsampwidth(SAMPLE_WIDTH)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm_bytes)
    num_frames = len(pcm_bytes) // (CHANNELS * SAMPLE_WIDTH)
    return num_frames / SAMPLE_RATE


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Gemini TTS voiceover per storyboard scene.")
    parser.add_argument("storyboard", help="Path to storyboard.json")
    parser.add_argument("--out-dir", default="build/audio", help="Directory for scene WAVs and audio_manifest.json")
    parser.add_argument("--voice", default=None, help=f"Gemini voice ({', '.join(PREBUILT_VOICES)})")
    parser.add_argument("--model", default=None, help="Gemini TTS model override")
    parser.add_argument("--style-prompt", default=None, help="Optional delivery instruction prefix")
    parser.add_argument("--pad", type=float, default=None, help="Padding seconds between scenes (default 0.45)")
    parser.add_argument("--delay", type=float, default=22.0, help="Seconds to wait between API calls (default 22s for 3 RPM)")
    parser.add_argument("--single-call", action="store_true", help="Generate full narration in 1 Gemini API call (1 RPD!)")
    parser.add_argument("--chunks", type=int, default=0, help="Split scenes into N TTS chunks (e.g. 3 for 60-90s scripts to prevent repetition)")
    parser.add_argument("--force", action="store_true", help="Regenerate WAVs even if they already exist")
    args = parser.parse_args()

    load_dotenv(Path.cwd())
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "your_gemini_api_key_here":
        raise SystemExit("GEMINI_API_KEY is missing. Copy .env.example to .env and set your API key.")

    sb_path = Path(args.storyboard).resolve()
    storyboard = json.loads(sb_path.read_text(encoding="utf-8"))

    voice = args.voice or storyboard.get("voice") or os.environ.get("GEMINI_TTS_VOICE") or "Kore"
    model = args.model or os.environ.get("GEMINI_TTS_MODEL") or "gemini-2.5-flash-preview-tts"
    pad = args.pad if args.pad is not None else float(storyboard.get("pad_between_scenes_sec", 0.45))
    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    scenes = storyboard.get("scenes", [])
    if not scenes:
        raise SystemExit("Storyboard has no scenes.")

    manifest_scenes = []
    single_audio_wav = None
    chunked = args.chunks > 1

    if chunked:
        n_chunks = min(args.chunks, len(scenes))
        chunk_size = (len(scenes) + n_chunks - 1) // n_chunks
        groups = [scenes[i : i + chunk_size] for i in range(0, len(scenes), chunk_size)]
        cursor = 0.2
        c_pad = 0.25
        for c_idx, grp in enumerate(groups, start=1):
            wav_path = out_dir / f"chunk_{c_idx}.wav"
            text = " ".join((s.get("narration") or "").strip() for s in grp)
            if wav_path.is_file() and wav_path.stat().st_size > 44 and not args.force:
                with wave.open(str(wav_path), "rb") as wf:
                    dur = wf.getnframes() / wf.getframerate()
                print(f"[tts] chunk_{c_idx}: cached ({dur:.2f}s) -> {wav_path.name}")
            else:
                if c_idx > 1 and args.delay > 0:
                    print(f"[tts] throttling {args.delay:.1f}s to respect RPM limit...")
                    time.sleep(args.delay)
                print(f"[tts] chunk_{c_idx}/{len(groups)} ({voice}): {text[:60]}...")
                pcm = synthesize_gemini_tts(text, api_key, model, voice, args.style_prompt)
                dur = write_wav(wav_path, pcm)

            total_chars = sum(max(1, len((s.get("narration") or "").strip())) for s in grp)
            local_cur = cursor
            for s_i, sc in enumerate(grp):
                sid = sc.get("id") or f"scene_{len(manifest_scenes) + 1:02d}"
                narr = (sc.get("narration") or "").strip()
                s_dur = dur * (max(1, len(narr)) / total_chars)
                s_start = round(local_cur, 3)
                s_end = round(cursor + dur if s_i == len(grp) - 1 else local_cur + s_dur, 3)
                tail = c_pad if s_i == len(grp) - 1 else 0.0
                manifest_scenes.append({
                    "id": sid,
                    "wav": str(wav_path),
                    "chunk_start_sec": round(cursor, 3) if s_i == 0 else None,
                    "narration": narr,
                    "start_sec": s_start,
                    "speech_duration_sec": round(s_end - s_start, 3),
                    "duration_sec": round((s_end - s_start) + tail, 3),
                    "end_sec": round(s_end + tail, 3),
                    "shots": sc.get("shots", []),
                })
                local_cur = s_end
            cursor = cursor + dur + c_pad
        total_duration = round(cursor + 0.3, 3)
    elif args.single_call:
        wav_path = out_dir / "narration.wav"
        full_text = " ".join((s.get("narration") or "").strip() for s in scenes if (s.get("narration") or "").strip())
        style = args.style_prompt or "Narrate at a fast, energetic, engaging social-media reel pace"
        if wav_path.is_file() and wav_path.stat().st_size > 44 and not args.force:
            with wave.open(str(wav_path), "rb") as wf:
                total_speech = wf.getnframes() / wf.getframerate()
            print(f"[tts] single-call cached ({total_speech:.2f}s) -> {wav_path.name}")
        else:
            print(f"[tts] single-call ({voice}, 1 RPD): {full_text[:70]}...")
            pcm = synthesize_gemini_tts(full_text, api_key, model, voice, style)
            total_speech = write_wav(wav_path, pcm)
        single_audio_wav = str(wav_path)

        total_chars = sum(max(1, len((s.get("narration") or "").strip())) for s in scenes)
        cursor = 0.0
        for idx, scene in enumerate(scenes, start=1):
            sid = scene.get("id") or f"scene_{idx:02d}"
            narration = (scene.get("narration") or "").strip()
            dur = total_speech * (max(1, len(narration)) / total_chars)
            start_sec = round(cursor, 3)
            end_sec = round(total_speech if idx == len(scenes) else cursor + dur, 3)
            manifest_scenes.append({
                "id": sid,
                "wav": single_audio_wav,
                "narration": narration,
                "start_sec": start_sec,
                "speech_duration_sec": round(end_sec - start_sec, 3),
                "duration_sec": round(end_sec - start_sec, 3),
                "end_sec": end_sec,
                "shots": scene.get("shots", []),
            })
            cursor = end_sec
        total_duration = round(total_speech + 0.35, 3)
    else:
        cursor = 0.25  # small leading breath before first voice
        api_calls_made = 0

        for idx, scene in enumerate(scenes, start=1):
            sid = scene.get("id") or f"scene_{idx:02d}"
            narration = (scene.get("narration") or "").strip()
            if not narration:
                raise SystemExit(f"Scene {sid!r} has empty narration.")

            wav_path = out_dir / f"{sid}.wav"
            if wav_path.is_file() and wav_path.stat().st_size > 44 and not args.force:
                with wave.open(str(wav_path), "rb") as wf:
                    dur = wf.getnframes() / wf.getframerate()
                print(f"[tts] {sid}: cached ({dur:.2f}s) -> {wav_path.name}")
            else:
                if api_calls_made > 0 and args.delay > 0:
                    print(f"[tts] throttling {args.delay:.1f}s to respect RPM limit...")
                    time.sleep(args.delay)
                print(f"[tts] {sid} ({voice}): {narration[:60]}...")
                pcm = synthesize_gemini_tts(narration, api_key, model, voice, args.style_prompt)
                dur = write_wav(wav_path, pcm)
                api_calls_made += 1

            start_sec = round(cursor, 3)
            end_sec = round(cursor + dur + pad, 3)
            manifest_scenes.append({
                "id": sid,
                "wav": str(wav_path),
                "narration": narration,
                "start_sec": start_sec,
                "speech_duration_sec": round(dur, 3),
                "duration_sec": round(dur + pad, 3),
                "end_sec": end_sec,
                "shots": scene.get("shots", []),
            })
            cursor = end_sec

        total_duration = round(cursor + 0.35, 3)

    manifest = {
        "voice": voice,
        "model": model,
        "sample_rate": SAMPLE_RATE,
        "single_call": bool(args.single_call),
        "chunked": bool(chunked),
        "single_audio_wav": single_audio_wav,
        "total_duration_sec": total_duration,
        "scenes": manifest_scenes,
    }
    manifest_path = out_dir / "audio_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"[tts] Wrote {len(manifest_scenes)} clips, total {total_duration:.2f}s -> {manifest_path}")


if __name__ == "__main__":
    main()
