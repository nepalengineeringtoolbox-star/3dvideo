#!/usr/bin/env python3
"""Generate phrase-level .srt subtitles (2-5 words per cue) from storyboard.json and audio_manifest.json."""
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


def chunk_words(text: str, words_per_chunk: int = 4) -> list[str]:
    words = text.split()
    if not words:
        return []
    return [" ".join(words[i : i + words_per_chunk]) for i in range(0, len(words), words_per_chunk)]


def main() -> None:
    parser = argparse.ArgumentParser(description="Build phrase-level .srt subtitles from audio_manifest.json.")
    parser.add_argument("storyboard", help="Path to storyboard.json")
    parser.add_argument("--manifest", required=True, help="Path to audio_manifest.json")
    parser.add_argument("--out", default="build/subtitles.srt", help="Output .srt file path")
    parser.add_argument("--words-per-cue", type=int, default=4, help="Words per caption cue (default 4)")
    args = parser.parse_args()

    storyboard = json.loads(Path(args.storyboard).read_text(encoding="utf-8"))
    manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    sb_scenes = {s.get("id"): s for s in storyboard.get("scenes", [])}

    lines_out: list[str] = []
    cue_idx = 1

    for scene in manifest.get("scenes", []):
        start = float(scene["start_sec"])
        speech_dur = float(scene.get("speech_duration_sec", scene["duration_sec"]))
        sb_scene = sb_scenes.get(scene["id"], {})

        if sb_scene.get("caption_chunks"):
            chunks = [c["text"] for c in sb_scene["caption_chunks"] if c.get("text")]
        else:
            chunks = chunk_words(scene.get("narration") or "", args.words_per_cue)

        if not chunks:
            continue

        total_chars = sum(max(1, len(c)) for c in chunks)
        cursor = start
        for c in chunks:
            dur = speech_dur * (max(1, len(c)) / total_chars)
            end = cursor + dur
            wrapped = "\n".join(textwrap.wrap(c, width=26)[:2])
            lines_out.append(f"{cue_idx}\n{fmt_srt_time(cursor)} --> {fmt_srt_time(end)}\n{wrapped}\n")
            cue_idx += 1
            cursor = end

    out_path = Path(args.out).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines_out), encoding="utf-8")
    print(f"[srt] Wrote {cue_idx - 1} phrase cues -> {out_path}")


if __name__ == "__main__":
    main()
