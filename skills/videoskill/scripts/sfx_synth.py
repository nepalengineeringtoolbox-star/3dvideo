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

    elif kind in ("bgm_melancholic_fast", "melancholic_fast"):
        # Sad D-minor fast-beat (132 BPM) arpeggio + soft pulsing kick/sub
        bpm = 132.0
        beat_sec = 60.0 / bpm
        sub_sec = beat_sec * 0.5  # 8th-note arpeggio
        # D minor -> Bb major -> G minor -> A7 progression (Hz)
        chords = [
            (146.83, 220.00, 261.63, 349.23),  # Dm7
            (116.54, 174.61, 220.00, 293.66),  # Bbmaj7
            (98.00,  146.83, 196.00, 233.08),  # Gm7
            (110.00, 164.81, 220.00, 277.18),  # A7
        ]
        for i in range(n):
            t = i / SAMPLE_RATE
            fade = min(1.0, t / 0.6) * min(1.0, (duration - t) / 0.8)
            bar_idx = int(t / (beat_sec * 4.0)) % len(chords)
            chord = chords[bar_idx]
            step_idx = int(t / sub_sec) % len(chord)
            step_t = t % sub_sec
            beat_t = t % beat_sec

            # Plucked melancholic arp
            f_arp = chord[step_idx]
            env_arp = math.exp(-step_t * 7.5) * min(1.0, step_t / 0.008)
            arp = (math.sin(2 * math.pi * f_arp * t) + 0.35 * math.sin(4 * math.pi * f_arp * t)) * env_arp

            # Warm low drone pad
            pad = 0.55 * math.sin(2 * math.pi * (chord[0] * 0.5) * t)

            # Soft fast-beat pulse every beat
            kick_f = 92.0 * math.exp(-beat_t * 16.0) + 42.0
            kick = math.sin(2 * math.pi * kick_f * beat_t) * math.exp(-beat_t * 13.0) * 0.55

            out[i] = (arp * 0.42 + pad * 0.25 + kick * 0.45) * max(0.0, fade) * 0.65

    elif kind in ("bgm_dramatic_curious", "dramatic_curious"):
        # Cinematic, dramatic & curious C-minor documentary score (112 BPM):
        # Rich detuned cello/brass drone + urgent ostinato + deep timpani boom + suspense tick
        bpm = 112.0
        beat_sec = 60.0 / bpm
        sub_sec = beat_sec * 0.5
        chords = [
            (130.81, 196.00, 233.08, 311.13),  # Cm7
            (103.83, 155.56, 196.00, 261.63),  # Abmaj7
            (116.54, 174.61, 207.65, 293.66),  # Bb6
            (98.00,  146.83, 196.00, 246.94),  # G (dramatic tension)
        ]
        lp_pad = 0.0
        for i in range(n):
            t = i / SAMPLE_RATE
            fade = min(1.0, t / 0.8) * min(1.0, (duration - t) / 1.0)
            bar_idx = int(t / (beat_sec * 4.0)) % len(chords)
            bar_t = t % (beat_sec * 4.0)
            chord = chords[bar_idx]
            step_idx = int(t / sub_sec) % len(chord)
            step_t = t % sub_sec
            beat_t = t % beat_sec

            # Urgent mysterious ostinato (staccato string/marimba hybrid)
            f_arp = chord[step_idx] * (2.0 if step_idx % 2 == 1 else 1.0)
            env_arp = math.exp(-step_t * 10.5) * min(1.0, step_t / 0.004)
            ost = (
                0.70 * math.sin(2 * math.pi * f_arp * t)
                + 0.35 * math.sin(4 * math.pi * f_arp * t)
                + 0.18 * math.sin(6 * math.pi * f_arp * t)
            ) * env_arp

            # Rich detuned cello/brass drone (warm low-passed saw-like harmonics + sub)
            f0 = chord[0] * 0.5
            raw_pad = (
                0.65 * math.sin(2 * math.pi * f0 * t)
                + 0.45 * math.sin(2 * math.pi * (f0 * 1.004) * t)
                + 0.35 * math.sin(2 * math.pi * (f0 * 2.0) * t)
                + 0.22 * math.sin(2 * math.pi * (f0 * 3.0) * t)
                + 0.12 * math.sin(2 * math.pi * (f0 * 4.0) * t)
            )
            lp_pad = lp_pad * 0.88 + raw_pad * 0.12
            swell = 0.72 + 0.28 * math.sin(2 * math.pi * (t / (beat_sec * 8.0)))

            # Dramatic timpani / taiko hit on beat 1 & 3 of each bar
            boom = 0.0
            if bar_t < beat_sec * 0.9 or (bar_t >= beat_sec * 2.0 and bar_t < beat_sec * 2.9):
                bt_hit = bar_t if bar_t < beat_sec * 1.5 else bar_t - beat_sec * 2.0
                hit_f = 95.0 * math.exp(-bt_hit * 12.0) + 42.0
                boom = math.sin(2 * math.pi * hit_f * bt_hit) * math.exp(-bt_hit * 5.2) * 0.65

            # Suspenseful clock-tick on every beat
            tick_env = math.exp(-beat_t * 45.0) * min(1.0, beat_t / 0.002)
            tick = math.sin(2 * math.pi * 1550.0 * beat_t) * tick_env * 0.18

            out[i] = (ost * 0.36 + lp_pad * swell * 0.55 + boom + tick) * max(0.0, fade) * 0.72

    elif kind == "scroll_unroll":
        # Tactile parchment & wooden roller unroll
        lp = 0.0
        for i in range(n):
            t = i / SAMPLE_RATE
            env = math.sin(math.pi * min(1.0, t / max(0.05, duration))) ** 0.7
            noise = rng.uniform(-1.0, 1.0)
            lp = lp * 0.75 + noise * 0.25
            wood_tick = math.sin(2 * math.pi * 165.0 * t) * math.exp(-((t % 0.08) * 35.0)) * 0.25
            out[i] = (lp * 0.45 + wood_tick) * env * 0.75

    elif kind == "water_rush":
        # Filtered rushing water swell
        lp1 = 0.0
        lp2 = 0.0
        for i in range(n):
            t = i / SAMPLE_RATE
            env = math.sin(math.pi * min(1.0, t / max(0.1, duration))) ** 0.6
            noise = rng.uniform(-1.0, 1.0)
            lp1 = lp1 * 0.92 + noise * 0.08
            lp2 = lp2 * 0.97 + lp1 * 0.03
            lfo = 0.7 + 0.3 * math.sin(2 * math.pi * 2.2 * t)
            out[i] = (lp1 * 0.55 + lp2 * 0.65) * lfo * env * 0.85

    elif kind == "seismic_rumble":
        # Deep sub-bass earthquake rumble + tectonic crackle
        lp = 0.0
        for i in range(n):
            t = i / SAMPLE_RATE
            env = math.sin(math.pi * min(1.0, t / max(0.1, duration))) ** 0.5
            sub = math.sin(2 * math.pi * (38.0 + 9.0 * math.sin(2 * math.pi * 1.3 * t)) * t)
            sub2 = math.sin(2 * math.pi * 57.0 * t) * 0.5
            noise = rng.uniform(-1.0, 1.0)
            lp = lp * 0.95 + noise * 0.05
            out[i] = (sub * 0.55 + sub2 * 0.3 + lp * 0.65) * env * 0.85

    elif kind == "ui_pop":
        # Crisp telemetry callout pop
        for i in range(n):
            t = i / SAMPLE_RATE
            f = 520.0 + 420.0 * math.exp(-t * 32.0)
            env = math.exp(-t * 28.0) * min(1.0, t / 0.003)
            out[i] = math.sin(2 * math.pi * f * t) * env * 0.55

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

    # Optional BGM bed
    bgm = storyboard.get("bgm") or {}
    bgm_type = bgm.get("type")
    if bgm_type and bgm_type != "none":
        bgm_wav = sfx_dir / f"_bgm_{bgm_type}.wav"
        _write_mono_wav(bgm_wav, synth_sfx(f"bgm_{bgm_type}" if not str(bgm_type).startswith("bgm_") else bgm_type, total_dur))
        gain_db = float(bgm.get("gain_db", -17))
        inputs.extend(["-i", str(bgm_wav)])
        filters.append(f"[{idx}:a]volume={gain_db}dB[bgm]")
        stream_labels.append("[bgm]")
        idx += 1

    # Scene narration + SFX cues
    sb_scenes = {s.get("id"): s for s in storyboard.get("scenes", [])}
    for s_idx, m_scene in enumerate(manifest.get("scenes", []), start=1):
        sid = m_scene["id"]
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
