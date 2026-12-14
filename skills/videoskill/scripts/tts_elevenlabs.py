#!/usr/bin/env python3
"""Generate per-scene WAV narration in a SINGLE ElevenLabs TTS API call and emit audio_manifest.json.

Reads ELEVENLABS_API_KEY (and optional ELEVENLABS_VOICE / ELEVENLABS_MODEL) from .env or environment.
Use `--list-voices` to query your live ElevenLabs account voices (or view premade defaults).
"""
import argparse
import json
import math
import os
import struct
import urllib.error
import urllib.request
import wave
from pathlib import Path

SAMPLE_RATE = 24000
CHANNELS = 1
SAMPLE_WIDTH = 2  # 16-bit PCM

PREMADE_VOICES = {
    "Ananta":  ("eiNWvXoXBHpg1oOt2CG5", "Male, authentic Nepali narrator (language=ne)"),
    "Adam":    ("pNInz6obpgDQGcFmaJgB", "Male, deep & resonant narration"),
    "George":  ("JBFqnCBsd6RMkjVDRZzb", "Male, warm British storyteller"),
    "Callum":  ("N2lVS1w4EtoT3dr4eOWO", "Male, intense hoarse character/narrator"),
    "Charlie": ("IKne3meq5aSn9XLyUdCD", "Male, natural conversational Australian"),
    "Liam":    ("TX3LPaxmHKxFdv7VOQHJ", "Male, young articulate narrator"),
    "Roger":   ("CwhRBWXzGAHq8TQ4Fs17", "Male, confident middle-aged"),
    "Harry":   ("SOYHLrjzK2X1ezoPC6cr", "Male, anxious/dramatic youth"),
    "Will":    ("bIHbv24MWmeRgasZH58o", "Male, friendly warm"),
    "Rachel":  ("21m00Tcm4TlvDq8ikWAM", "Female, calm clear narration"),
    "Aria":    ("9BWtsMINqrJLrRacOk9x", "Female, expressive storytelling"),
    "Sarah":   ("EXAVITQu4vr4xnSDxMaL", "Female, soft & gentle"),
    "Alice":   ("Xb7hH8MSUJpSbSDYk0k2", "Female, confident British"),
    "Matilda": ("XrExE9yKIg1WjnnlVkGX", "Female, warm audiobook"),
    "Laura":   ("FGY2WhTYpPnrIDTdsKH5", "Female, upbeat expressive"),
    "River":   ("SAz9YHcvj6GT2YYXdXww", "Neutral, calm informative"),
}


def load_dotenv(start_dir: Path) -> None:
    for directory in [start_dir, *start_dir.parents]:
        env_file = directory / ".env"
        if env_file.is_file():
            for raw_line in env_file.read_text(encoding="utf-8").splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, val = line.split("=", 1)
                os.environ.setdefault(key.strip(), val.strip().strip('"').strip("'"))
            return


def list_voices(api_key: str) -> None:
    if api_key:
        req = urllib.request.Request(
            "https://api.elevenlabs.io/v1/voices",
            headers={"xi-api-key": api_key, "Accept": "application/json"},
            method="GET",
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            voices = data.get("voices") or []
            print(f"Found {len(voices)} ElevenLabs voices in your account:")
            for v in voices:
                labels = v.get("labels") or {}
                desc = ", ".join(f"{k}={val}" for k, val in labels.items() if val)
                print(f"  - {v.get('name')} ({v.get('voice_id')}) [{v.get('category', '')}] {desc}")
            return
        except urllib.error.HTTPError as exc:
            print(f"[warn] Could not query account voices (HTTP {exc.code}); showing premade defaults:")

    print("Premade ElevenLabs Voices (use name or voice_id):")
    for name, (vid, desc) in PREMADE_VOICES.items():
        print(f"  - {name:10s} {vid}  ({desc})")


def resolve_voice_id(voice_arg: str) -> tuple[str, str]:
    for name, (vid, _) in PREMADE_VOICES.items():
        if voice_arg.lower() == name.lower() or voice_arg == vid:
            return name, vid
    return voice_arg, voice_arg


def synthesize_elevenlabs_tts(
    text: str,
    api_key: str,
    voice_id: str,
    model_id: str,
    stability: float = 0.45,
    similarity: float = 0.75,
    speed: float = 1.0,
) -> tuple[bytes, dict | None]:
    """Call ElevenLabs /with-timestamps once and return (24kHz PCM bytes, alignment dict)."""
    import base64

    url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/with-timestamps?output_format=pcm_24000"
    payload = {
        "text": text,
        "model_id": model_id,
        "voice_settings": {
            "stability": stability,
            "similarity_boost": similarity,
            "speed": speed,
        },
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "xi-api-key": api_key,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise SystemExit(f"ElevenLabs TTS HTTP {exc.code}: {body}") from exc

    audio_b64 = data.get("audio_base64")
    if not audio_b64:
        raise SystemExit(f"ElevenLabs returned no audio_base64: {json.dumps(data)[:300]}")
    alignment = data.get("alignment") or data.get("normalized_alignment")
    return base64.b64decode(audio_b64), alignment


def write_wav(path: Path, pcm_bytes: bytes) -> float:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(CHANNELS)
        wf.setsampwidth(SAMPLE_WIDTH)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm_bytes)
    num_frames = len(pcm_bytes) // (CHANNELS * SAMPLE_WIDTH)
    return num_frames / SAMPLE_RATE


def _split_pcm_by_scenes(pcm_bytes: bytes, narrations: list[str]) -> list[tuple[int, int]]:
    bytes_per_frame = CHANNELS * SAMPLE_WIDTH
    total_frames = len(pcm_bytes) // bytes_per_frame
    if len(narrations) <= 1 or total_frames == 0:
        return [(0, total_frames * bytes_per_frame)]

    win_frames = int(0.02 * SAMPLE_RATE)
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
        rms_vals.append(math.sqrt(sum(x * x for x in samples) / count))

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
        lo = max(speech_start_win + 2, target_win - 42)
        hi = min(speech_end_win - 2, target_win + 42)
        if split_frames[-1] // win_frames + 4 > lo:
            lo = min(hi, split_frames[-1] // win_frames + 4)

        best_win = target_win
        best_score = float("inf")
        for w in range(lo, hi + 1):
            score = rms_vals[w] + abs(w - target_win) * (speech_ref * 0.008)
            if score < best_score:
                best_score = score
                best_win = w

        split_frame = min(total_frames, max(split_frames[-1] + win_frames, best_win * win_frames))
        split_frames.append(split_frame)

    split_frames.append(total_frames)
    return [(split_frames[i] * bytes_per_frame, split_frames[i + 1] * bytes_per_frame) for i in range(len(narrations))]


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate ElevenLabs TTS voiceover in a single API call.")
    parser.add_argument("storyboard", nargs="?", help="Path to storyboard.json")
    parser.add_argument("--out-dir", default="build/audio", help="Directory for scene WAVs and audio_manifest.json")
    parser.add_argument("--voice", default=None, help="ElevenLabs voice name or voice_id (default Ananta)")
    parser.add_argument("--model", default=None, help="ElevenLabs model_id (default eleven_multilingual_v2)")
    parser.add_argument("--speed", type=float, default=1.05, help="Speech speed (0.7 to 1.2)")
    parser.add_argument("--stability", type=float, default=0.45, help="Voice stability (0.0 to 1.0)")
    parser.add_argument("--similarity", type=float, default=0.75, help="Similarity boost (0.0 to 1.0)")
    parser.add_argument("--list-voices", action="store_true", help="List available ElevenLabs voices and exit")
    args = parser.parse_args()

    load_dotenv(Path.cwd())
    api_key = os.environ.get("ELEVENLABS_API_KEY", "").strip()

    if args.list_voices:
        list_voices(api_key)
        return

    if not args.storyboard:
        raise SystemExit("Provide storyboard.json path (or use --list-voices).")
    if not api_key or api_key == "your_elevenlabs_api_key_here":
        raise SystemExit("ELEVENLABS_API_KEY is missing. Add ELEVENLABS_API_KEY=... to .env.")

    sb_path = Path(args.storyboard).resolve()
    storyboard = json.loads(sb_path.read_text(encoding="utf-8"))

    voice_arg = args.voice or storyboard.get("voice") or os.environ.get("ELEVENLABS_VOICE") or "Ananta"
    voice_name, voice_id = resolve_voice_id(voice_arg)
    model_id = args.model or os.environ.get("ELEVENLABS_MODEL") or "eleven_multilingual_v2"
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

    combined_text = "\n\n".join(narrations)
    print(f"[elevenlabs] Single-call synthesis ({voice_name} [{voice_id}], {model_id}, {len(narrations)} scenes)...")
    full_pcm, alignment = synthesize_elevenlabs_tts(
        combined_text, api_key, voice_id, model_id,
        stability=args.stability, similarity=args.similarity, speed=args.speed,
    )
    full_wav_path = out_dir / "full_narration.wav"
    total_speech_dur = write_wav(full_wav_path, full_pcm)

    # Use exact character timestamps from ElevenLabs when available
    bytes_per_frame = CHANNELS * SAMPLE_WIDTH
    total_frames = len(full_pcm) // bytes_per_frame
    scene_word_timings: list[list[dict]] = [[] for _ in narrations]

    if alignment and alignment.get("character_start_times_seconds") and alignment.get("character_end_times_seconds"):
        starts = alignment["character_start_times_seconds"]
        ends = alignment["character_end_times_seconds"]
        chars = alignment.get("characters") or list(combined_text)
        ranges: list[tuple[int, int]] = []
        char_pos = 0
        prev_byte = 0
        for idx, narr in enumerate(narrations):
            s_idx = char_pos
            e_idx = min(len(chars) - 1, s_idx + len(narr) - 1)
            # Extract word-level timings within this scene
            words_list: list[dict] = []
            w_buf: list[str] = []
            w_start: float | None = None
            w_end: float = 0.0
            for ci in range(s_idx, min(len(chars), s_idx + len(narr))):
                ch = chars[ci]
                if ch.isspace():
                    if w_buf and w_start is not None:
                        words_list.append({"word": "".join(w_buf), "start": w_start, "end": w_end})
                        w_buf = []
                        w_start = None
                else:
                    if w_start is None:
                        w_start = float(starts[ci])
                    w_end = float(ends[ci])
                    w_buf.append(ch)
            if w_buf and w_start is not None:
                words_list.append({"word": "".join(w_buf), "start": w_start, "end": w_end})
            scene_word_timings[idx] = words_list

            if idx < len(narrations) - 1:
                next_start_sec = float(starts[min(len(starts) - 1, e_idx + 2)])
                cur_end_sec = float(ends[e_idx])
                mid_sec = 0.5 * (cur_end_sec + next_start_sec)
                end_frame = min(total_frames, max(prev_byte // bytes_per_frame + 1, int(round(mid_sec * SAMPLE_RATE))))
                end_byte = end_frame * bytes_per_frame
            else:
                end_byte = total_frames * bytes_per_frame
            ranges.append((prev_byte, end_byte))
            prev_byte = end_byte
            char_pos += len(narr) + 2  # +2 for "\n\n"
    else:
        ranges = _split_pcm_by_scenes(full_pcm, narrations)

    lead_in = 0.25
    cursor = lead_in
    manifest_scenes = []
    for idx, (sid, narration, (s_byte, e_byte)) in enumerate(zip(scene_ids, narrations, ranges)):
        wav_path = out_dir / f"{sid}.wav"
        dur = write_wav(wav_path, full_pcm[s_byte:e_byte])
        start_sec = round(cursor, 3)
        end_sec = round(cursor + dur, 3)
        raw_words = scene_word_timings[idx]
        # Shift word timings to match scene's start_sec in the mixed timeline
        scene_audio_offset = (s_byte // bytes_per_frame) / SAMPLE_RATE
        shifted_words = [
            {
                "word": w["word"],
                "start": round(start_sec + max(0.0, w["start"] - scene_audio_offset), 3),
                "end": round(start_sec + max(0.0, w["end"] - scene_audio_offset), 3),
            }
            for w in raw_words
        ]
        manifest_scenes.append({
            "id": sid,
            "wav": str(wav_path),
            "narration": narration,
            "start_sec": start_sec,
            "speech_duration_sec": round(dur, 3),
            "duration_sec": round(dur, 3),
            "end_sec": end_sec,
            "words": shifted_words,
        })
        cursor = end_sec

    total_duration = round(cursor + 0.45, 3)
    manifest = {
        "provider": "elevenlabs",
        "voice": voice_name,
        "voice_id": voice_id,
        "model": model_id,
        "single_api_call": True,
        "full_wav": str(full_wav_path),
        "sample_rate": SAMPLE_RATE,
        "total_duration_sec": total_duration,
        "scenes": manifest_scenes,
    }
    manifest_path = out_dir / "audio_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[elevenlabs] 1 API call -> {len(manifest_scenes)} scene clips ({total_speech_dur:.2f}s speech, {total_duration:.2f}s total) -> {manifest_path}")


if __name__ == "__main__":
    main()
