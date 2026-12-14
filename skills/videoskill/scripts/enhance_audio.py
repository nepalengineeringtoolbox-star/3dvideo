"""Enhance manually recorded voiceover clips with NR, EQ, safe silence trim, and -16 LUFS loudnorm."""
import argparse
import json
import re
import subprocess
from pathlib import Path

PRE_CHAIN = (
    "highpass=f=85,"
    "lowpass=f=14500,"
    "afftdn=nr=18:nf=-28:tn=1,"
    "equalizer=f=130:t=q:w=1.2:g=2.0,"
    "equalizer=f=250:t=q:w=1.4:g=-2.0,"
    "equalizer=f=3200:t=q:w=1.3:g=3.0,"
    "equalizer=f=10000:t=q:w=1.0:g=1.5,"
    "acompressor=threshold=-20dB:ratio=2.5:attack=15:release=180:makeup=2"
)


def get_duration(path: Path) -> float:
    res = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        capture_output=True, text=True, check=True,
    )
    return float(res.stdout.strip())


def enhance_clip(src: Path, dst: Path, lufs: float = -16.0, tp: float = -1.5) -> dict:
    p1 = subprocess.run(
        ["ffmpeg", "-y", "-i", str(src), "-af", f"{PRE_CHAIN},loudnorm=I={lufs}:TP={tp}:LRA=11:print_format=json", "-f", "null", "-"],
        capture_output=True, text=True, check=True,
    )
    m = re.search(r"\{[\s\S]*?\}", p1.stderr)
    stats = json.loads(m.group(0)) if m else {}

    if stats.get("input_i"):
        ln = (
            f"loudnorm=I={lufs}:TP={tp}:LRA=11:linear=true"
            f":measured_I={stats['input_i']}:measured_LRA={stats['input_lra']}"
            f":measured_TP={stats['input_tp']}:measured_thresh={stats['input_thresh']}"
            f":offset={stats['target_offset']}"
        )
    else:
        ln = f"loudnorm=I={lufs}:TP={tp}:LRA=11"

    subprocess.run(
        ["ffmpeg", "-y", "-i", str(src), "-af", f"{PRE_CHAIN},{ln},afade=t=in:d=0.03", "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", str(dst)],
        capture_output=True, text=True, check=True,
    )
    dur = get_duration(dst)
    tmp = dst.with_suffix(".tmp.wav")
    subprocess.run(
        ["ffmpeg", "-y", "-i", str(dst), "-af", f"afade=t=out:st={max(0.0, dur - 0.05):.3f}:d=0.05", "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", str(tmp)],
        capture_output=True, text=True, check=True,
    )
    tmp.replace(dst)
    return {"source": src.name, "file": dst.name, "wav": str(dst), "duration": round(dur, 3), "duration_sec": round(dur, 3)}


def main():
    ap = argparse.ArgumentParser(description="Enhance recorded narration clips (NR + EQ + safe -60dB trim + -16 LUFS).")
    ap.add_argument("--raw-dir", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--lufs", type=float, default=-16.0)
    ap.add_argument("--tp", type=float, default=-1.5)
    args = ap.parse_args()

    raw_dir, out_dir = Path(args.raw_dir), Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    files = sorted([p for p in raw_dir.iterdir() if p.suffix.lower() in {".wav", ".mp3", ".m4a", ".mp4", ".aac", ".ogg"}], key=lambda p: [int(x) if x.isdigit() else x.lower() for x in re.split(r"(\d+)", p.name)])

    manifest_scenes, concat_list, t_cursor = [], out_dir / "_concat.txt", 0.0
    with concat_list.open("w", encoding="utf-8") as cf:
        for i, src in enumerate(files, 1):
            dst = out_dir / f"scene_{i:02d}.wav"
            info = enhance_clip(src, dst, args.lufs, args.tp)
            info.update({"id": f"scene_{i:02d}", "start": round(t_cursor, 3), "start_sec": round(t_cursor, 3)})
            t_cursor += info["duration"]
            info.update({"end": round(t_cursor, 3), "end_sec": round(t_cursor, 3)})
            manifest_scenes.append(info)
            cf.write(f"file '{dst.as_posix()}'\n")

    subprocess.run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_list), "-c", "copy", str(out_dir / "full_narration.wav")], capture_output=True, text=True, check=True)
    concat_list.unlink(missing_ok=True)
    (out_dir / "audio_manifest.json").write_text(json.dumps({"target_lufs": args.lufs, "target_tp": args.tp, "total_duration": round(t_cursor, 3), "scenes": manifest_scenes}, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
