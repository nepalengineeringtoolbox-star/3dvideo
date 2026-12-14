#!/usr/bin/env python3
"""Deterministic Playwright + FFmpeg renderer for VideoSkill Three.js scenes.

Drives `window.__videoDirector.stepTo(t)` frame-by-frame so 3D motion, audio, and subtitles stay in exact sync.
Supports multi-core parallel chunk rendering via `--workers N`.
"""
import argparse
import concurrent.futures
import functools
import http.server
import json
import os
import re
import shutil
import subprocess
import sys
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

    class FastServer(http.server.ThreadingHTTPServer):
        request_queue_size = 128

    srv = FastServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(root)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def _render_chunk(task: tuple) -> tuple[int, str]:
    worker_id, url, w, h, fps, start_f, end_f, out_chunk, ffmpeg = task
    from playwright.sync_api import sync_playwright

    errors: list[str] = []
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

        for attempt in range(2):
            errors.clear()
            try:
                page.goto(url, wait_until="domcontentloaded", timeout=45000)
                page.wait_for_function(
                    "() => Boolean(window.__videoDirector && window.__videoDirector.ready)",
                    timeout=60000,
                )
                break
            except Exception:
                if attempt == 1:
                    raise

        cmd = [
            ffmpeg, "-y",
            "-f", "image2pipe",
            "-vcodec", "png",
            "-r", str(fps),
            "-i", "-",
            "-c:v", "libx264",
            "-profile:v", "high",
            "-pix_fmt", "yuv420p",
            "-preset", "medium",
            "-crf", "18",
            str(out_chunk),
        ]
        log_path = Path(out_chunk).with_suffix(".ffmpeg.log")
        with log_path.open("w", encoding="utf-8", errors="replace") as log_f:
            proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=log_f)
            assert proc.stdin is not None
            count = end_f - start_f
            for idx, frame_idx in enumerate(range(start_f, end_f)):
                t = frame_idx / fps
                page.evaluate("(t) => window.__videoDirector.stepTo(t)", t)
                png_bytes = page.screenshot(type="png")
                proc.stdin.write(png_bytes)
                if idx % max(1, fps * 2) == 0 or frame_idx == end_f - 1:
                    print(f"[worker-{worker_id}] frame {frame_idx + 1} ({idx + 1}/{count}, t={t:.2f}s)", flush=True)
            proc.stdin.close()
            ret = proc.wait()

        browser.close()
        if ret != 0:
            stderr_out = log_path.read_text(encoding="utf-8", errors="replace")
            raise RuntimeError(f"Worker {worker_id} FFmpeg failed ({ret}):\n{stderr_out}")
        log_path.unlink(missing_ok=True)

    if errors:
        raise RuntimeError(f"Worker {worker_id} browser errors:\n" + "\n".join(errors))
    return worker_id, str(out_chunk)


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
    parser.add_argument("--preview", action="store_true", help="Render 1 PNG still per scene midpoint instead of MP4")
    parser.add_argument("--times", default=None, help="Comma-separated timestamps (seconds) to render as preview PNGs")
    parser.add_argument("--workers", type=int, default=0, help="Parallel worker processes (0=auto, 1=single)")
    parser.add_argument("--quality", choices=["balanced", "ultra"], default="balanced", help="Render quality tier (default balanced)")
    parser.add_argument("--motion-blur", action="store_true", help="Apply subtle cinematic temporal shutter blend via FFmpeg")
    parser.add_argument("--check-continuity", action="store_true", help="Audit timeline continuity for NaNs/pose snaps before rendering")
    parser.add_argument("--check-only", action="store_true", help="Run continuity check only without rendering video")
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
    total_dur = args.duration or (float(manifest["total_duration_sec"]) if manifest else 10.0)
    w, h = parse_size(args.size)

    srv, port = serve_dir(project_dir)
    url = f"http://127.0.0.1:{port}/index.html?capture=1&size={w}x{h}&quality={args.quality}"

    try:
        if args.check_continuity or args.check_only:
            manifest_cuts = [float(s["start_sec"]) for s in manifest.get("scenes", [])[1:]] if manifest else []
            with sync_playwright() as p:
                browser = p.chromium.launch(
                    headless=True,
                    args=["--use-gl=angle", "--enable-webgl", "--ignore-gpu-blocklist", "--no-sandbox"],
                )
                page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
                page.goto(url, wait_until="networkidle")
                page.wait_for_function("() => Boolean(window.__videoDirector && window.__videoDirector.ready)", timeout=30000)
                report = page.evaluate(
                    """({ fps, fallbackCuts }) => {
                      const d = window.__videoDirector;
                      if (!d.checkContinuity) return { ok: true, issues: [], note: 'no checkContinuity hook' };
                      const cuts = Array.isArray(window.__videoDirectorCuts) ? window.__videoDirectorCuts : fallbackCuts;
                      return d.checkContinuity({ fps, cuts });
                    }""",
                    {"fps": args.fps, "fallbackCuts": manifest_cuts},
                )
                browser.close()
            if not report.get("ok", True):
                issues = report.get("issues", [])
                preview = "\n".join(f"  - t={it['t']}s {it['kind']} {it['field']} delta={it.get('delta')}" for it in issues[:15])
                raise SystemExit(f"[continuity] FAILED with {len(issues)} issue(s):\n{preview}")
            print(f"[continuity] OK ({report.get('note', '0 jumps/NaNs across timeline')})", flush=True)
            if args.check_only:
                return

        if args.preview:
            errors: list[str] = []
            with sync_playwright() as p:
                browser = p.chromium.launch(
                    headless=True,
                    args=["--use-gl=angle", "--enable-webgl", "--ignore-gpu-blocklist", "--no-sandbox"],
                )
                page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
                page.on("pageerror", lambda err: errors.append(f"pageerror: {err}"))
                page.on("console", lambda msg: errors.append(f"console.error: {msg.text}") if msg.type == "error" else None)

                page.goto(url, wait_until="networkidle")
                page.wait_for_function("() => Boolean(window.__videoDirector && window.__videoDirector.ready)", timeout=30000)

                out_dir = Path(args.out).resolve()
                out_dir.mkdir(parents=True, exist_ok=True)
                if args.times:
                    for idx, raw_t in enumerate(args.times.split(","), start=1):
                        t_val = float(raw_t.strip())
                        page.evaluate("(t) => window.__videoDirector.stepTo(t)", t_val)
                        shot_path = out_dir / f"audit_{idx:02d}_t{t_val:.1f}.png"
                        page.screenshot(path=str(shot_path))
                        print(f"[preview] t={t_val:.2f}s -> {shot_path}")
                else:
                    scenes = manifest.get("scenes", []) if manifest else [{"id": "preview", "start_sec": 0.0, "duration_sec": total_dur}]
                    for sc in scenes:
                        mid_t = float(sc["start_sec"]) + float(sc["duration_sec"]) * 0.5
                        page.evaluate("(t) => window.__videoDirector.stepTo(t)", mid_t)
                        shot_path = out_dir / f"preview_{sc['id']}.png"
                        page.screenshot(path=str(shot_path))
                        print(f"[preview] t={mid_t:.2f}s -> {shot_path}")
                browser.close()
            if errors:
                raise SystemExit("Browser errors detected during preview:\n" + "\n".join(errors))
            return

        ffmpeg = shutil.which("ffmpeg")
        if not ffmpeg:
            raise SystemExit("ffmpeg not found on PATH.")

        out_mp4 = Path(args.out).resolve()
        out_mp4.parent.mkdir(parents=True, exist_ok=True)
        total_frames = max(1, int(round(total_dur * args.fps)))

        workers = args.workers
        if workers <= 0:
            cpu = os.cpu_count() or 2
            workers = min(6, max(1, cpu // 2)) if total_frames >= 120 else 1
        workers = min(workers, total_frames)

        if workers <= 1:
            needs_mux = bool(args.audio or args.motion_blur or (args.srt and args.burn_subs))
            video_target = out_mp4.with_suffix(".video.mp4") if needs_mux else out_mp4
            _render_chunk((0, url, w, h, args.fps, 0, total_frames, video_target, ffmpeg))
            if needs_mux:
                _mux_final(ffmpeg, video_target, None, out_mp4, args)
                video_target.unlink(missing_ok=True)
        else:
            chunk_dir = out_mp4.parent / f".chunks_{out_mp4.stem}"
            chunk_dir.mkdir(parents=True, exist_ok=True)
            chunk_size = (total_frames + workers - 1) // workers
            tasks = []
            chunk_paths: list[Path] = []
            for wid in range(workers):
                sf = wid * chunk_size
                ef = min(total_frames, sf + chunk_size)
                if sf >= ef:
                    break
                cp = chunk_dir / f"chunk_{wid:02d}.mp4"
                chunk_paths.append(cp)
                tasks.append((wid, url, w, h, args.fps, sf, ef, cp, ffmpeg))

            print(f"[capture] Rendering {total_frames} frames across {len(tasks)} parallel workers...", flush=True)
            with concurrent.futures.ProcessPoolExecutor(max_workers=len(tasks)) as pool:
                futures = [pool.submit(_render_chunk, t) for t in tasks]
                for fut in concurrent.futures.as_completed(futures):
                    fut.result()

            concat_file = chunk_dir / "concat.txt"
            concat_file.write_text("\n".join(f"file '{p.as_posix()}'" for p in chunk_paths), encoding="utf-8")
            _mux_final(ffmpeg, None, concat_file, out_mp4, args)
            shutil.rmtree(chunk_dir, ignore_errors=True)

        print(f"[capture] Rendered {total_frames} frames ({total_dur:.2f}s) -> {out_mp4}", flush=True)
    finally:
        srv.shutdown()


def _mux_final(ffmpeg: str, video_src: Path | None, concat_file: Path | None, out_mp4: Path, args) -> None:
    cmd = [ffmpeg, "-y"]
    if concat_file:
        cmd.extend(["-f", "concat", "-safe", "0", "-i", str(concat_file)])
    else:
        cmd.extend(["-i", str(video_src)])

    if args.audio:
        cmd.extend(["-i", str(Path(args.audio).resolve())])

    vf_filters = []
    if args.motion_blur:
        vf_filters.append("tmix=frames=3:weights='1 4 1'")
    if args.srt and args.burn_subs:
        srt_escaped = str(Path(args.srt).resolve()).replace("\\", "/").replace(":", "\\:")
        vf_filters.append(f"subtitles='{srt_escaped}':force_style='FontSize=20,PrimaryColour=&H00FFFFFF,BackColour=&H80000000,BorderStyle=4,Outline=0,Shadow=0,MarginV=36'")

    if vf_filters:
        cmd.extend([
            "-vf", ",".join(vf_filters),
            "-c:v", "libx264", "-profile:v", "high", "-pix_fmt", "yuv420p", "-preset", "medium", "-crf", "18",
        ])
    else:
        cmd.extend(["-c:v", "copy"])

    cmd.extend(["-movflags", "+faststart"])
    if args.audio:
        cmd.extend(["-c:a", "aac", "-b:a", "192k", "-shortest"])
    cmd.append(str(out_mp4))

    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise SystemExit(f"FFmpeg final mux failed:\n{proc.stderr}")


if __name__ == "__main__":
    main()
