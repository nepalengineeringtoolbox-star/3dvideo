#!/usr/bin/env python3
"""Generate an .srt subtitle file from storyboard.json and audio_manifest.json."""
import argparse
import json
import textwrap
from pathlib import Path


def fmt_srt_time(sec: float) -> str:
    ms_total = max(0, int(round(sec * 1000)))
    h, rem = divmod(ms_total, 3600000)
    m, rem = divmod(rem, 60000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def main() -> None:
    parser = argparse.ArgumentParser(description="Build .srt subtitles from audio_manifest.json.")
    parser.add_argument("storyboard", help="Path to storyboard.json")
    parser.add_argument("--manifest", required=True, help="Path to audio_manifest.json")
    parser.add_argument("--out", default="build/subtitles.srt", help="Output .srt file path")
    parser.add_argument("--width", type=int, default=42, help="Max characters per subtitle line")
    args = parser.parse_args()

    manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    lines_out: list[str] = []

    for idx, scene in enumerate(manifest.get("scenes", []), start=1):
        start = float(scene["start_sec"])
        speech_dur = float(scene.get("speech_duration_sec", scene["duration_sec"]))
        end = start + speech_dur
        text = " ".join((scene.get("narration") or "").split())
        wrapped = "\n".join(textwrap.wrap(text, width=args.width)[:3])
        lines_out.append(f"{idx}\n{fmt_srt_time(start)} --> {fmt_srt_time(end)}\n{wrapped}\n")

    out_path = Path(args.out).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines_out), encoding="utf-8")
    print(f"[srt] Wrote {len(lines_out)} cues -> {out_path}")


if __name__ == "__main__":
    main()
