#!/usr/bin/env python3
"""Generate per-scene WAV narration using the Gemini TTS REST API and emit audio_manifest.json.

Reads GEMINI_API_KEY (and optional GEMINI_TTS_MODEL / GEMINI_TTS_VOICE) from .env or environment.
"""
import argparse
import base64
import json
import math
import os
import struct
import sys
import urllib.error
import urllib.request
import wave
from pathlib import Path

PREBUILT_VOICES = ("Kore", "Puck", "Charon", "Fenrir", "Aoede", "Zephyr", "Leda", "Orus")
FALLBACK_TTS_MODEL = "gemini-3.8-flash-lite-tts"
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


def synthesize_gemini_tts(text: str, api_key: str, model: str, voice: str, style_prompt: str | None) -> bytes:
    """Call Gemini generateContent with responseModalities=['AUDIO'] and return raw PCM bytes."""
    prompt_text = f"{style_prompt}: {text}" if style_prompt else text
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    payload = {
        "contents": [{"parts": [{"text": prompt_text}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": {"voiceName": voice}
                }
            },
        },
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=90) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        if model != FALLBACK_TTS_MODEL and exc.code in (404, 429, 500, 502, 503, 504):
            print(f"[tts] {model} failed (HTTP {exc.code}); falling back to {FALLBACK_TTS_MODEL}...")
            return synthesize_gemini_tts(text, api_key, FALLBACK_TTS_MODEL, voice, style_prompt)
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


def _split_pcm_by_scenes(pcm_bytes: bytes, narrations: list[str]) -> list[tuple[int, int]]:
    """Split a single-call 24kHz 16-bit mono PCM buffer into (start_byte, end_byte) per scene.

    Uses 20ms RMS energy windows and snaps near character-proportion targets to the
    quietest silence gap so scene boundaries stay clean without extra API calls.
    """
    bytes_per_frame = CHANNELS * SAMPLE_WIDTH
    total_frames = len(pcm_bytes) // bytes_per_frame
    if len(narrations) <= 1 or total_frames == 0:
        return [(0, total_frames * bytes_per_frame)]

    win_frames = int(0.02 * SAMPLE_RATE)  # 20ms window = 480 frames
    n_wins = max(1, total_frames // win_frames)
    rms_vals: list[float] = []
    for w in range(n_wins):
        s_byte = w * win_frames * bytes_per_frame
        e_byte = min(total_frames, (w + 1) * win_frames) * bytes_per_frame
        count = (e_byte - s_byte) // 2
        if count <= 0:
            rms_vals.append(0.0)
            continue
        samples = struct.unpack(f"<{count}h", pcm_bytes[s_byte:e_byte])
        mean_sq = sum(x * x for x in samples) / count
        rms_vals.append(math.sqrt(mean_sq))

    # Trim leading/trailing silence bounds for proportional estimation
    non_zero = sorted(v for v in rms_vals if v > 50.0)
    speech_ref = non_zero[len(non_zero) // 2] if non_zero else 1000.0
    silence_thresh = max(120.0, speech_ref * 0.12)

    active_wins = [i for i, v in enumerate(rms_vals) if v > silence_thresh]
    speech_start_win = active_wins[0] if active_wins else 0
    speech_end_win = active_wins[-1] if active_wins else n_wins - 1
    active_span = max(1, speech_end_win - speech_start_win)

    char_counts = [max(1, len(t)) for t in narrations]
    total_chars = sum(char_counts)

    split_frames: list[int] = [0]
    cum_chars = 0
    for idx in range(len(narrations) - 1):
        cum_chars += char_counts[idx]
        target_win = speech_start_win + int(round((cum_chars / total_chars) * active_span))
        # Search within +/- 0.85s (42 windows) for the lowest-energy window
        search_rad = 42
        lo = max(speech_start_win + 2, target_win - search_rad)
        hi = min(speech_end_win - 2, target_win + search_rad)
        if split_frames[-1] // win_frames + 4 > lo:
            lo = min(hi, split_frames[-1] // win_frames + 4)

        best_win = target_win
        best_score = float("inf")
        for w in range(lo, hi + 1):
            # Prefer quiet windows that are also close to the proportional target
            dist_penalty = abs(w - target_win) * (speech_ref * 0.008)
            score = rms_vals[w] + dist_penalty
            if score < best_score:
                best_score = score
                best_win = w

        split_frame = min(total_frames, max(split_frames[-1] + win_frames, best_win * win_frames))
        split_frames.append(split_frame)

    split_frames.append(total_frames)
    return [(split_frames[i] * bytes_per_frame, split_frames[i + 1] * bytes_per_frame) for i in range(len(narrations))]


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Gemini TTS voiceover in a single API call.")
    parser.add_argument("storyboard", help="Path to storyboard.json")
    parser.add_argument("--out-dir", default="build/audio", help="Directory for scene WAVs and audio_manifest.json")
    parser.add_argument("--voice", default=None, help=f"Gemini voice ({', '.join(PREBUILT_VOICES)})")
    parser.add_argument("--model", default=None, help="Gemini TTS model override")
    parser.add_argument("--style-prompt", default=None, help="Optional delivery instruction prefix")
    parser.add_argument("--chunks", type=int, default=1, help="Split synthesis into N balanced API calls (e.g. 3 for 9-10m videos)")
    parser.add_argument("--pad", type=float, default=None, help="Unused in single-call mode (kept for CLI compatibility)")
    args = parser.parse_args()

    load_dotenv(Path.cwd())
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "your_gemini_api_key_here":
        raise SystemExit("GEMINI_API_KEY is missing. Copy .env.example to .env and set your API key.")

    sb_path = Path(args.storyboard).resolve()
    storyboard = json.loads(sb_path.read_text(encoding="utf-8"))

    voice = args.voice or storyboard.get("voice") or os.environ.get("GEMINI_TTS_VOICE") or "Kore"
    model = args.model or os.environ.get("GEMINI_TTS_MODEL") or "gemini-2.5-flash-preview-tts"
    style_prompt = args.style_prompt or storyboard.get("style_prompt")
    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    scenes = storyboard.get("scenes", [])
    if not scenes:
        raise SystemExit("Storyboard has no scenes.")

    narrations: list[str] = []
    scene_ids: list[str] = []
    for idx, scene in enumerate(scenes, start=1):
        sid = scene.get("id") or f"scene_{idx:02d}"
        narration = (scene.get("narration") or "").strip()
        if not narration:
            raise SystemExit(f"Scene {sid!r} has empty narration.")
        scene_ids.append(sid)
        narrations.append(narration)

    # Synthesize in N balanced API calls (default 1; e.g. 3 for 9-10m videos)
    n_chunks = max(1, min(len(narrations), args.chunks))
    chunk_groups: list[list[int]] = [[] for _ in range(n_chunks)]
    if n_chunks == 1:
        chunk_groups[0] = list(range(len(narrations)))
    else:
        total_chars = sum(len(t) for t in narrations)
        target_per_chunk = total_chars / n_chunks
        cur_chunk = 0
        cur_chars = 0
        for idx, text in enumerate(narrations):
            if cur_chunk < n_chunks - 1 and cur_chars >= target_per_chunk and len(chunk_groups[cur_chunk]) > 0:
                cur_chunk += 1
                cur_chars = 0
            chunk_groups[cur_chunk].append(idx)
            cur_chars += len(text)

    all_pcm_parts: list[bytes] = []
    scene_pcm_map: dict[int, bytes] = {}
    for c_idx, idxs in enumerate(chunk_groups, start=1):
        if not idxs:
            continue
        sub_narrations = [narrations[i] for i in idxs]
        combined_text = "\n\n".join(sub_narrations)
        print(f"[tts] API call {c_idx}/{len(chunk_groups)} ({voice}, {len(sub_narrations)} scenes, {len(combined_text)} chars)...")
        chunk_pcm = synthesize_gemini_tts(combined_text, api_key, model, voice, style_prompt)
        all_pcm_parts.append(chunk_pcm)
        sub_ranges = _split_pcm_by_scenes(chunk_pcm, sub_narrations)
        for i, (sb, eb) in zip(idxs, sub_ranges):
            scene_pcm_map[i] = chunk_pcm[sb:eb]

    full_pcm = b"".join(all_pcm_parts)
    full_wav_path = out_dir / "full_narration.wav"
    total_speech_dur = write_wav(full_wav_path, full_pcm)

    lead_in = 0.25
    manifest_scenes = []
    cursor = lead_in

    for idx, (sid, narration) in enumerate(zip(scene_ids, narrations)):
        wav_path = out_dir / f"{sid}.wav"
        dur = write_wav(wav_path, scene_pcm_map[idx])
        start_sec = round(cursor, 3)
        end_sec = round(cursor + dur, 3)
        manifest_scenes.append({
            "id": sid,
            "wav": str(wav_path),
            "narration": narration,
            "start_sec": start_sec,
            "speech_duration_sec": round(dur, 3),
            "duration_sec": round(dur, 3),
            "end_sec": end_sec,
        })
        cursor = end_sec

    total_duration = round(cursor + 0.45, 3)
    manifest = {
        "voice": voice,
        "model": model,
        "api_calls": n_chunks,
        "full_wav": str(full_wav_path),
        "sample_rate": SAMPLE_RATE,
        "total_duration_sec": total_duration,
        "scenes": manifest_scenes,
    }
    manifest_path = out_dir / "audio_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[tts] {n_chunks} API call(s) -> {len(manifest_scenes)} scene clips ({total_speech_dur:.2f}s speech, {total_duration:.2f}s total) -> {manifest_path}")


if __name__ == "__main__":
    main()
