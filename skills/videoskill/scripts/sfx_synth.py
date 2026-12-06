#!/usr/bin/env python3
"""Procedural WAV sound-effect synthesizer and FFmpeg audio mixer for VideoSkill."""
import argparse
import json
import math
import random
import shutil
import struct
import subprocess
import wave
from pathlib import Path

SAMPLE_RATE = 24000


def _clamp16(x: float) -> int:
    return max(-32767, min(32767, int(x * 32767.0)))


def _write_mono_wav(path: Path, samples: list[float]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        raw = struct.pack(f"<{len(samples)}h", *(_clamp16(s) for s in samples))
        wf.writeframes(raw)


def synth_sfx(kind: str, duration: float = 0.8, seed: int = 42) -> list[float]:
    """Synthesize common procedural SFX without external dependencies."""
    rng = random.Random(seed)
    n = max(1, int(duration * SAMPLE_RATE))
    out = [0.0] * n

    if kind == "paper_flap":
        # Short warm filtered noise burst + soft low paper thump
        lp = 0.0
        for i in range(n):
            t = i / SAMPLE_RATE
            env = math.exp(-t * 14.0) * min(1.0, t / 0.012)
            noise = rng.uniform(-1.0, 1.0)
            lp = lp * 0.72 + noise * 0.28
            thump = math.sin(2 * math.pi * 110.0 * t) * math.exp(-t * 24.0)
            out[i] = (lp * 0.65 + thump * 0.35) * env * 0.75

    elif kind == "pop":
        # Crisp upward pitch chirp
        for i in range(n):
            t = i / SAMPLE_RATE
            if t > 0.18:
                break
            freq = 220.0 + 520.0 * (t / 0.18)
            env = math.exp(-t * 26.0) * min(1.0, t / 0.004)
            out[i] = math.sin(2 * math.pi * freq * t) * env * 0.7

    elif kind == "whoosh":
        # Smooth swept noise swell
        lp = 0.0
        for i in range(n):
            t = i / SAMPLE_RATE
            u = t / max(duration, 0.05)
            env = math.sin(math.pi * u) ** 1.6
            alpha = 0.05 + 0.35 * math.sin(math.pi * u)
            lp = lp * (1.0 - alpha) + rng.uniform(-1.0, 1.0) * alpha
            out[i] = lp * env * 0.85

    elif kind == "chime":
        # Harmonic bell triad
        freqs = (523.25, 659.25, 783.99, 1046.5)
        for i in range(n):
            t = i / SAMPLE_RATE
            env = math.exp(-t * 3.8) * min(1.0, t / 0.006)
            val = sum(math.sin(2 * math.pi * f * t) / (idx + 1) for idx, f in enumerate(freqs))
            out[i] = val * env * 0.35

    elif kind == "thud":
        for i in range(n):
            t = i / SAMPLE_RATE
            freq = 95.0 * math.exp(-t * 8.0) + 35.0
            env = math.exp(-t * 11.0) * min(1.0, t / 0.005)
            out[i] = math.sin(2 * math.pi * freq * t) * env * 0.85

    elif kind == "sparkle":
        notes = (880.0, 1174.66, 1396.91, 1760.0)
        step = max(1, n // len(notes))
        for i in range(n):
            idx = min(len(notes) - 1, i // step)
            local_t = (i - idx * step) / SAMPLE_RATE
            env = math.exp(-local_t * 12.0) * min(1.0, local_t / 0.004)
            out[i] = math.sin(2 * math.pi * notes[idx] * local_t) * env * 0.45

    elif kind in ("ambient_wind", "wind"):
        lp1 = 0.0
        lp2 = 0.0
        for i in range(n):
            t = i / SAMPLE_RATE
            swell = 0.65 + 0.35 * math.sin(2 * math.pi * 0.18 * t)
            lp1 = lp1 * 0.96 + rng.uniform(-1.0, 1.0) * 0.04
            lp2 = lp2 * 0.92 + lp1 * 0.08
            fade = min(1.0, t / 0.5) * min(1.0, (duration - t) / 0.5)
            out[i] = lp2 * swell * max(0.0, fade) * 1.4

    elif kind in ("ambient_hum", "hum", "ambient_rumble"):
        base = 55.0 if "rumble" in kind else 82.41
        for i in range(n):
            t = i / SAMPLE_RATE
            fade = min(1.0, t / 0.4) * min(1.0, (duration - t) / 0.4)
            val = 0.6 * math.sin(2 * math.pi * base * t) + 0.25 * math.sin(2 * math.pi * base * 1.5 * t)
            out[i] = val * max(0.0, fade) * 0.45

    elif kind == "knife_chop":
        # Crisp wooden cutting board double-tap
        for tap_t in (0.0, 0.22):
            start_i = int(tap_t * SAMPLE_RATE)
            for j in range(int(0.14 * SAMPLE_RATE)):
                idx = start_i + j
                if idx >= n:
                    break
                t = j / SAMPLE_RATE
                env = math.exp(-t * 32.0) * min(1.0, t / 0.002)
                wood = math.sin(2 * math.pi * 240.0 * t) * 0.55 + rng.uniform(-1.0, 1.0) * 0.45
                out[idx] += wood * env * 0.75

    elif kind == "stove_sizzle":
        # High-frequency steam/pan sizzle with gentle swell
        prev = 0.0
        for i in range(n):
            t = i / SAMPLE_RATE
            u = t / max(duration, 0.1)
            env = math.sin(math.pi * u) ** 0.8
            cur = rng.uniform(-1.0, 1.0)
            hp = cur - prev * 0.75
            prev = cur
            out[i] = hp * env * 0.45

    elif kind == "scissors_snip":
        # Metallic double-snip transient
        for snip_t in (0.0, 0.19):
            start_i = int(snip_t * SAMPLE_RATE)
            for j in range(int(0.11 * SAMPLE_RATE)):
                idx = start_i + j
                if idx >= n:
                    break
                t = j / SAMPLE_RATE
                env = math.exp(-t * 42.0)
                metal = math.sin(2 * math.pi * 2850.0 * t) * 0.4 + math.sin(2 * math.pi * 4320.0 * t) * 0.3 + rng.uniform(-1.0, 1.0) * 0.3
                out[idx] += metal * env * 0.65

    elif kind == "bell_ding":
        # Bright lightbulb "aha!" ping
        for i in range(n):
            t = i / SAMPLE_RATE
            env = math.exp(-t * 4.2) * min(1.0, t / 0.003)
            out[i] = (math.sin(2 * math.pi * 1567.98 * t) * 0.7 + math.sin(2 * math.pi * 3135.96 * t) * 0.3) * env * 0.55

    elif kind == "snap_stick":
        # Paper peel zip + crisp adhesive pat
        lp = 0.0
        for i in range(n):
            t = i / SAMPLE_RATE
            if t < 0.25:
                lp = lp * 0.6 + rng.uniform(-1.0, 1.0) * 0.4
                out[i] = lp * math.sin(math.pi * (t / 0.25)) * 0.55
            elif t < 0.42:
                dt = t - 0.25
                out[i] = math.sin(2 * math.pi * 180.0 * dt) * math.exp(-dt * 28.0) * 0.8

    else:
        # Fallback soft click
        for i in range(min(n, int(0.15 * SAMPLE_RATE))):
            t = i / SAMPLE_RATE
            out[i] = math.sin(2 * math.pi * 440.0 * t) * math.exp(-t * 30.0) * 0.4

    return out


def mix_audio(storyboard: dict, manifest: dict, out_path: Path, sfx_dir: Path) -> None:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise SystemExit("ffmpeg not found on PATH. Please install FFmpeg to mix audio.")

    total_dur = float(manifest["total_duration_sec"])
    inputs: list[str] = []
    filters: list[str] = []
    stream_labels: list[str] = []
    idx = 0

    # Base silent bed to guarantee exact total duration
    inputs.extend(["-f", "lavfi", "-t", f"{total_dur:.3f}", "-i", f"anullsrc=r={SAMPLE_RATE}:cl=mono"])
    filters.append(f"[{idx}:a]volume=1.0[base]")
    stream_labels.append("[base]")
    idx += 1

    # Optional global ambient bed
    amb = storyboard.get("ambient") or {}
    amb_type = amb.get("type")
    if amb_type and amb_type != "none":
        amb_wav = sfx_dir / f"_ambient_{amb_type}.wav"
        _write_mono_wav(amb_wav, synth_sfx(f"ambient_{amb_type}" if not str(amb_type).startswith("ambient_") else amb_type, total_dur))
        gain_db = float(amb.get("gain_db", -26))
        inputs.extend(["-i", str(amb_wav)])
        filters.append(f"[{idx}:a]volume={gain_db}dB[amb]")
        stream_labels.append("[amb]")
        idx += 1

    # Scene narration + SFX cues
    single_call = bool(manifest.get("single_call"))
    chunked = bool(manifest.get("chunked") or manifest.get("chunked_3"))
    if single_call and manifest.get("single_audio_wav"):
        inputs.extend(["-i", manifest["single_audio_wav"]])
        filters.append(f"[{idx}:a]volume=1.0[vo_all]")
        stream_labels.append("[vo_all]")
        idx += 1

    sb_scenes = {s.get("id"): s for s in storyboard.get("scenes", [])}
    for s_idx, m_scene in enumerate(manifest.get("scenes", []), start=1):
        sid = m_scene["id"]
        if chunked:
            if m_scene.get("chunk_start_sec") is not None:
                c_ms = int(round(float(m_scene["chunk_start_sec"]) * 1000))
                inputs.extend(["-i", m_scene["wav"]])
                filters.append(f"[{idx}:a]adelay={c_ms}|{c_ms},volume=1.0[vo_c{s_idx}]")
                stream_labels.append(f"[vo_c{s_idx}]")
                idx += 1
        elif not single_call:
            start_ms = int(round(float(m_scene["start_sec"]) * 1000))
            inputs.extend(["-i", m_scene["wav"]])
            lbl = f"[vo{s_idx}]"
            filters.append(f"[{idx}:a]adelay={start_ms}|{start_ms},volume=1.0{lbl}")
            stream_labels.append(lbl)
            idx += 1

        sb_scene = sb_scenes.get(sid, {})
        for c_idx, cue in enumerate(sb_scene.get("sfx", []), start=1):
            custom_file = cue.get("file")
            if custom_file and Path(custom_file).is_file():
                cue_wav = Path(custom_file).resolve()
            else:
                kind = cue.get("type", "pop")
                cue_dur = float(cue.get("duration", 0.85))
                cue_wav = sfx_dir / f"{sid}_sfx_{c_idx}_{kind}.wav"
                _write_mono_wav(cue_wav, synth_sfx(kind, cue_dur, seed=s_idx * 100 + c_idx))

            offset_sec = float(m_scene["start_sec"]) + float(cue.get("offset", 0.0))
            delay_ms = max(0, int(round(offset_sec * 1000)))
            gain_db = float(cue.get("gain_db", -14))
            slbl = f"[sfx{s_idx}_{c_idx}]"
            inputs.extend(["-i", str(cue_wav)])
            filters.append(f"[{idx}:a]adelay={delay_ms}|{delay_ms},volume={gain_db}dB{slbl}")
            stream_labels.append(slbl)
            idx += 1

    mix_in = "".join(stream_labels)
    filters.append(f"{mix_in}amix=inputs={len(stream_labels)}:duration=first:normalize=0,alimiter=limit=0.95[outa]")
    filter_complex = ";".join(filters)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg, "-y",
        *inputs,
        "-filter_complex", filter_complex,
        "-map", "[outa]",
        "-ar", str(SAMPLE_RATE),
        "-ac", "1",
        "-c:a", "pcm_s16le",
        str(out_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise SystemExit(f"FFmpeg mix failed:\n{proc.stderr}")
    print(f"[sfx] Mixed audio ({total_dur:.2f}s) -> {out_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Synthesize procedural SFX and mix with TTS narration.")
    parser.add_argument("storyboard", help="Path to storyboard.json")
    parser.add_argument("--manifest", required=True, help="Path to audio_manifest.json")
    parser.add_argument("--out", default="build/audio/mix.wav", help="Output mixed WAV path")
    args = parser.parse_args()

    storyboard = json.loads(Path(args.storyboard).read_text(encoding="utf-8"))
    manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    out_path = Path(args.out).resolve()
    sfx_dir = out_path.parent / "sfx"
    mix_audio(storyboard, manifest, out_path, sfx_dir)


if __name__ == "__main__":
    main()
