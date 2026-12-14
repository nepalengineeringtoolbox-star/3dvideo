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


def _split_chunks(text: str, target_cues: int, max_width: int) -> list[str]:
    """Split text into roughly `target_cues` short single-line chunks."""
    words = text.split()
    if not words:
        return []
    if target_cues <= 1:
        return [text]

    total_chars = sum(len(w) for w in words) + max(0, len(words) - 1)
    ideal_chars = max(8, min(max_width, round(total_chars / target_cues)))
    chunks: list[str] = []
    cur: list[str] = []
    cur_len = 0
    for word in words:
        add_len = len(word) + (1 if cur else 0)
        if cur and (cur_len + add_len > ideal_chars or (len(cur) >= 3 and cur_len >= 12)):
            chunks.append(" ".join(cur))
            cur = [word]
            cur_len = len(word)
        else:
            cur.append(word)
            cur_len += add_len
    if cur:
        chunks.append(" ".join(cur))
    return chunks


def main() -> None:
    parser = argparse.ArgumentParser(description="Build .srt subtitles from audio_manifest.json.")
    parser.add_argument("storyboard", help="Path to storyboard.json")
    parser.add_argument("--manifest", required=True, help="Path to audio_manifest.json")
    parser.add_argument("--out", default="build/subtitles.srt", help="Output .srt file path")
    parser.add_argument("--width", type=int, default=42, help="Max characters per subtitle line")
    parser.add_argument("--max-cue-sec", type=float, default=0.0, help="If > 0, split scenes into ~N sec short cues")
    parser.add_argument("--single-line", action="store_true", help="Keep each cue on a single line")
    args = parser.parse_args()

    manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    lines_out: list[str] = []
    cue_idx = 1

    for scene in manifest.get("scenes", []):
        start = float(scene["start_sec"])
        speech_dur = float(scene.get("speech_duration_sec", scene["duration_sec"]))
        text = " ".join((scene.get("narration") or "").split())
        words_aligned = scene.get("words") or []
        if not text:
            continue

        if args.max_cue_sec and args.max_cue_sec > 0 and words_aligned:
            # Group exact ElevenLabs word timings into ~max_cue_sec 1-line chunks
            max_w = min(args.width, 28) if args.single_line else args.width
            cur_words: list[dict] = []
            cur_len = 0
            for w_obj in words_aligned:
                w_txt = w_obj["word"]
                add_len = len(w_txt) + (1 if cur_words else 0)
                cur_dur = (w_obj["end"] - cur_words[0]["start"]) if cur_words else 0.0
                if cur_words and (cur_dur > args.max_cue_sec or cur_len + add_len > max_w or len(cur_words) >= 3):
                    c_start = cur_words[0]["start"]
                    c_end = max(c_start + 0.18, cur_words[-1]["end"])
                    lines_out.append(f"{cue_idx}\n{fmt_srt_time(c_start)} --> {fmt_srt_time(c_end)}\n{' '.join(x['word'] for x in cur_words)}\n")
                    cue_idx += 1
                    cur_words = [w_obj]
                    cur_len = len(w_txt)
                else:
                    cur_words.append(w_obj)
                    cur_len += add_len
            if cur_words:
                c_start = cur_words[0]["start"]
                c_end = max(c_start + 0.18, cur_words[-1]["end"])
                lines_out.append(f"{cue_idx}\n{fmt_srt_time(c_start)} --> {fmt_srt_time(c_end)}\n{' '.join(x['word'] for x in cur_words)}\n")
                cue_idx += 1
        elif args.max_cue_sec and args.max_cue_sec > 0 and speech_dur > args.max_cue_sec * 1.15:
            target_cues = max(1, int(round(speech_dur / args.max_cue_sec)))
            chunks = _split_chunks(text, target_cues, min(args.width, 28) if args.single_line else args.width)
            total_c = max(1, sum(len(c) for c in chunks))
            cursor = start
            for i, chunk in enumerate(chunks):
                frac = len(chunk) / total_c
                c_end = start + speech_dur if i == len(chunks) - 1 else cursor + speech_dur * frac
                lines_out.append(f"{cue_idx}\n{fmt_srt_time(cursor)} --> {fmt_srt_time(c_end)}\n{chunk}\n")
                cue_idx += 1
                cursor = c_end
        else:
            end = start + speech_dur
            wrapped = text if args.single_line else "\n".join(textwrap.wrap(text, width=args.width)[:3])
            lines_out.append(f"{cue_idx}\n{fmt_srt_time(start)} --> {fmt_srt_time(end)}\n{wrapped}\n")
            cue_idx += 1

    out_path = Path(args.out).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines_out), encoding="utf-8")
    print(f"[srt] Wrote {len(lines_out)} cues -> {out_path}")


if __name__ == "__main__":
    main()
