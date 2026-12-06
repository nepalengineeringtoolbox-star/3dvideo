#!/usr/bin/env python3
"""Deterministic Playwright + FFmpeg renderer for VideoSkill Three.js scenes.

Drives `window.__videoDirector.stepTo(t)` frame-by-frame so 3D motion, audio, and subtitles stay in exact sync.
"""
import argparse
import functools
import http.server
import json
import re
import shutil
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

FORMATS = {
    "720p": (1280, 720),
    "1080p": (1920, 1080),
    "1440p": (2560, 1440),
    "4k": (3840, 2160),
    "16:9": (1920, 1080),
    "9:16": (1080, 1920),
    "reel": (1080, 1920),
    "shorts": (1080, 1920),
    "1:1": (1080, 1080),
    "square": (1080, 1080),
}


def parse_size(s: str) -> tuple[int, int]:
    key = s.strip().lower()
    if key in FORMATS:
        return FORMATS[key]
    m = re.fullmatch(r"(\d+)x(\d+)", key)
    if m:
        w, h = int(m[1]), int(m[2])
        return w - (w % 2), h - (h % 2)
    raise SystemExit(f"Unsupported --size {s!r}. Use WxH or one of: {', '.join(FORMATS)}")


def serve_dir(root: Path):
    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(root)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def validate_pacing(manifest: dict, max_shot_sec: float = 4.05, allow_slow_cuts: bool = False) -> None:
    """Enforce 3-4 second visual shot pacing and alternating camera framings."""
    issues: list[str] = []
    prev_framing = None
    for sc in manifest.get("scenes", []):
        sc_dur = float(sc.get("duration_sec", 0))
        shots = sc.get("shots") or []
        if not shots:
            if sc_dur > max_shot_sec:
                issues.append(f"Scene {sc.get('id')} is {sc_dur:.2f}s (> {max_shot_sec:.1f}s) with no shots[] subdivisions.")
            continue
        total_w = sum(float(sh.get("weight", 1.0)) for sh in shots) or len(shots)
        for sh in shots:
            sh_dur = sc_dur * (float(sh.get("weight", 1.0)) / total_w)
            if sh_dur > max_shot_sec:
                issues.append(f"Shot {sh.get('id')} is {sh_dur:.2f}s (exceeds {max_shot_sec:.1f}s max).")
            framing = sh.get("framing")
            if framing and framing == prev_framing:
                issues.append(f"Shot {sh.get('id')} repeats framing '{framing}' back-to-back.")
            if framing:
                prev_framing = framing
    if issues:
        msg = "Pacing validation failed (3-4s cut rule):\n  - " + "\n  - ".join(issues)
        if allow_slow_cuts:
            print(f"[warn] {msg}")
        else:
            raise SystemExit(msg + "\nSplit long beats into more shots[] or pass --allow-slow-cuts to override.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Deterministic Three.js video & preview capture.")
    parser.add_argument("project_dir", help="Folder containing index.html and scene.js")
    parser.add_argument("--manifest", default=None, help="Path to audio_manifest.json for scene timings")
    parser.add_argument("--duration", type=float, default=None, help="Override total duration in seconds")
    parser.add_argument("--size", default="1080p", help="Output size or preset (1080p, 9:16, 1:1, 4k, WxH)")
    parser.add_argument("--fps", type=int, default=30, help="Frames per second (default 30)")
    parser.add_argument("--audio", default=None, help="Audio file (e.g. mix.wav) to mux into MP4")
    parser.add_argument("--srt", default=None, help="Optional .srt subtitle file")
    parser.add_argument("--burn-subs", action="store_true", help="Burn --srt subtitles into video frames")
    parser.add_argument("--png-frames", action="store_true", help="Pipe lossless PNG frames instead of high-quality JPEG")
    parser.add_argument("--allow-slow-cuts", action="store_true", help="Allow visual shots longer than 4.0s")
    parser.add_argument("--preview", action="store_true", help="Render 1 PNG still per scene midpoint instead of MP4")
    parser.add_argument("--out", default="build/final_video.mp4", help="Output MP4 path (or folder when --preview)")
    args = parser.parse_args()

    try:
        from playwright.sync_api import sync_playwright
    except ImportError as exc:
        raise SystemExit("Playwright is required: pip install playwright && playwright install chromium") from exc

    project_dir = Path(args.project_dir).resolve()
    if not (project_dir / "index.html").is_file():
        raise SystemExit(f"Missing index.html in {project_dir}")

    manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8")) if args.manifest else None
    if manifest and not args.preview:
        validate_pacing(manifest, allow_slow_cuts=args.allow_slow_cuts)
    total_dur = args.duration or (float(manifest["total_duration_sec"]) if manifest else 10.0)
    w, h = parse_size(args.size)

    srv, port = serve_dir(project_dir)
    url = f"http://127.0.0.1:{port}/index.html?capture=1&size={w}x{h}"

    errors: list[str] = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=[
                    "--use-gl=angle",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                    "--no-sandbox",
                ],
            )
            page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
            page.on("pageerror", lambda err: errors.append(f"pageerror: {err}"))
            page.on("console", lambda msg: errors.append(f"console.error: {msg.text}") if msg.type == "error" else None)

            page.goto(url, wait_until="networkidle")
            page.wait_for_function("() => Boolean(window.__videoDirector && window.__videoDirector.ready)", timeout=30000)

            if manifest and not args.preview and not args.allow_slow_cuts:
                expected_shots = sum(len(sc.get("shots") or [1]) for sc in manifest.get("scenes", []))
                unique_count = page.evaluate("() => window.__videoDirector.getUniqueSceneCount ? window.__videoDirector.getUniqueSceneCount() : null")
                if unique_count is not None and unique_count < expected_shots:
                    raise SystemExit(
                        f"Unique scene validation failed: scene.js registered {unique_count} unique scenes, "
                        f"but storyboard has {expected_shots} shots. Every 3-4s shot must have a unique 3D scene group."
                    )

            if args.preview:
                out_dir = Path(args.out).resolve()
                out_dir.mkdir(parents=True, exist_ok=True)
                scenes = manifest.get("scenes", []) if manifest else [{"id": "preview", "start_sec": 0.0, "duration_sec": total_dur}]
                for sc in scenes:
                    mid_t = float(sc["start_sec"]) + float(sc["duration_sec"]) * 0.5
                    page.evaluate("(t) => window.__videoDirector.stepTo(t)", mid_t)
                    shot_path = out_dir / f"preview_{sc['id']}.png"
                    page.screenshot(path=str(shot_path))
                    print(f"[preview] t={mid_t:.2f}s -> {shot_path}")
            else:
                ffmpeg = shutil.which("ffmpeg")
                if not ffmpeg:
                    raise SystemExit("ffmpeg not found on PATH.")

                out_mp4 = Path(args.out).resolve()
                out_mp4.parent.mkdir(parents=True, exist_ok=True)
                total_frames = max(1, int(round(total_dur * args.fps)))
                frame_codec = "png" if args.png_frames else "mjpeg"

                cmd = [
                    ffmpeg, "-y",
                    "-f", "image2pipe",
                    "-vcodec", frame_codec,
                    "-r", str(args.fps),
                    "-i", "-",
                ]
                if args.audio:
                    cmd.extend(["-i", str(Path(args.audio).resolve())])

                vf_filters: list[str] = []
                if args.srt and args.burn_subs:
                    srt_escaped = str(Path(args.srt).resolve()).replace("\\", "/").replace(":", "\\:")
                    vf_filters.append(
                        f"subtitles='{srt_escaped}':force_style='FontSize=20,PrimaryColour=&H00FFFFFF,BackColour=&H80000000,BorderStyle=4,Outline=0,Shadow=0,MarginV=36'"
                    )

                if vf_filters:
                    cmd.extend(["-vf", ",".join(vf_filters)])

                cmd.extend([
                    "-c:v", "libx264",
                    "-profile:v", "high",
                    "-pix_fmt", "yuv420p",
                    "-movflags", "+faststart",
                    "-preset", "fast",
                    "-crf", "18",
                ])
                if args.audio:
                    cmd.extend(["-c:a", "aac", "-b:a", "192k", "-shortest"])
                cmd.append(str(out_mp4))

                with tempfile.TemporaryFile() as err_file:
                    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=err_file)
                    assert proc.stdin is not None
                    for frame_idx in range(total_frames):
                        t = frame_idx / args.fps
                        page.evaluate("(t) => window.__videoDirector.stepTo(t)", t)
                        img_bytes = (
                            page.screenshot(type="png", animations="disabled")
                            if args.png_frames
                            else page.screenshot(type="jpeg", quality=92, animations="disabled")
                        )
                        try:
                            proc.stdin.write(img_bytes)
                        except BrokenPipeError:
                            err_file.seek(0)
                            stderr_out = err_file.read().decode("utf-8", errors="replace")
                            raise SystemExit(f"FFmpeg closed pipe at frame {frame_idx + 1}:\n{stderr_out}")
                        if frame_idx % args.fps == 0 or frame_idx == total_frames - 1:
                            print(f"[capture] frame {frame_idx + 1}/{total_frames} (t={t:.2f}s)", flush=True)

                    proc.stdin.close()
                    ret = proc.wait()
                    if ret != 0:
                        err_file.seek(0)
                        stderr_out = err_file.read().decode("utf-8", errors="replace")
                        raise SystemExit(f"FFmpeg encode failed ({ret}):\n{stderr_out}")
                print(f"[capture] Rendered {total_frames} frames ({total_dur:.2f}s) -> {out_mp4}", flush=True)

            browser.close()
    finally:
        srv.shutdown()

    if errors:
        raise SystemExit("Browser errors detected during capture:\n" + "\n".join(errors))


if __name__ == "__main__":
    main()
