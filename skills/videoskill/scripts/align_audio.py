#!/usr/bin/env python3
"""Transcribe and word-align voiceover WAVs using faster-whisper into audio_manifest.json + subtitles.srt.

Usage:
  python scripts/align_audio.py --manifest build/audio/audio_manifest.json --language ne --model base
"""
import argparse
import json
from pathlib import Path


def format_srt_time(sec: float) -> str:
    ms = max(0, int(round(sec * 1000)))
    h = ms // 3_600_000
    ms %= 3_600_000
    m = ms // 60_000
    ms %= 60_000
    s = ms // 1000
    ms %= 1000
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def main() -> None:
    parser = argparse.ArgumentParser(description="Word/segment-align voiceover WAVs via faster-whisper.")
    parser.add_argument("--manifest", required=True, help="Path to audio_manifest.json")
    parser.add_argument("--language", default=None, help="ISO language code (e.g. 'ne', 'en', or auto)")
    parser.add_argument("--model", default="small", help="Whisper model size (tiny, base, small, medium)")
    parser.add_argument("--srt-out", default=None, help="Optional output .srt path")
    args = parser.parse_args()

    try:
        from faster_whisper import WhisperModel
    except ImportError as exc:
        raise SystemExit("faster-whisper is required: pip install faster-whisper") from exc

    manifest_path = Path(args.manifest).resolve()
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    print(f"[align] Loading faster-whisper model '{args.model}'...")
    model = WhisperModel(args.model, device="auto", compute_type="int8")

    srt_lines: list[str] = []
    srt_idx = 1

    for sc in manifest.get("scenes", []):
        wav_path = Path(sc["wav"])
        if not wav_path.is_file():
            print(f"[align] Warning: missing {wav_path}, skipping")
            continue

        offset = float(sc["start_sec"])
        segments, _ = model.transcribe(
            str(wav_path),
            language=args.language,
            word_timestamps=True,
            vad_filter=True,
        )

        aligned_segments = []
        for seg in segments:
            seg_start = round(offset + seg.start, 3)
            seg_end = round(offset + seg.end, 3)
            text = seg.text.strip()
            words = []
            if seg.words:
                for w in seg.words:
                    words.append({
                        "word": w.word.strip(),
                        "start": round(offset + w.start, 3),
                        "end": round(offset + w.end, 3),
                    })
            aligned_segments.append({
                "start": seg_start,
                "end": seg_end,
                "text": text,
                "words": words,
            })
            if text:
                srt_lines.append(f"{srt_idx}\n{format_srt_time(seg_start)} --> {format_srt_time(seg_end)}\n{text}\n")
                srt_idx += 1

        sc["segments"] = aligned_segments
        print(f"[align] {sc['id']}: {len(aligned_segments)} aligned segments")

    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[align] Updated {manifest_path}")

    if args.srt_out:
        srt_path = Path(args.srt_out).resolve()
        srt_path.parent.mkdir(parents=True, exist_ok=True)
        srt_path.write_text("\n".join(srt_lines), encoding="utf-8")
        print(f"[align] Wrote {srt_idx - 1} SRT entries -> {srt_path}")


if __name__ == "__main__":
    main()
