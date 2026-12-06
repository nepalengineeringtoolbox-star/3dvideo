# Audio, Gemini TTS & Subtitles

## 1. Gemini TTS Setup
1. Copy `.env.example` to `.env` in your working directory (or repo root) and set `GEMINI_API_KEY`.
2. `scripts/tts_gemini.py` calls `generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` with `responseModalities: ["AUDIO"]`.
3. Gemini returns 24kHz 16-bit mono PCM (`audio/L16;codec=pcm;rate=24000`), which `tts_gemini.py` writes as standard `.wav` files.

### Available Prebuilt Voices
- **Kore** — Clear, balanced, warm narrator (default)
- **Puck** — Upbeat, energetic, conversational
- **Charon** — Deep, authoritative, documentary tone
- **Fenrir** — Bold, dramatic, cinematic
- **Aoede** — Expressive, bright, storytelling
- **Zephyr** — Smooth, calm, modern explainer
- **Leda** — Gentle, friendly, approachable
- **Orus** — Grounded, steady, instructional

You can also guide delivery style by prefixing narration in `storyboard.json` or via `--style-prompt` (e.g., `"Read in a calm documentary tone"`).

## 2. Procedural SFX (`scripts/sfx_synth.py`)
Built-in zero-dependency Python synthesizer generates 24kHz WAVs for:
- `paper_flap` — Soft filtered noise burst + low thump (papercraft pop-up cue)
- `pop` — Crisp pitched sine-chirp + short click (object appear)
- `whoosh` — Bandpass-swept pink/white noise (camera transition)
- `chime` — Harmonic bell triad with exponential decay (reveal / highlight)
- `thud` — Low-frequency decaying sine + soft transient (landing / impact)
- `sparkle` — High-pitched shimmering arpeggiated tones (magic / particles)
- `ambient_wind` — Continuous gentle low-pass noise bed
- `ambient_hum` — Warm low drone bed for sci-fi/space

You can also pass `"file": "path/to/custom.wav"` in any `storyboard.json` SFX cue to mix user-supplied audio!

## 3. Mixing & Subtitles
- `sfx_synth.py` mixes voiceover + SFX + ambient bed using FFmpeg `amix` / `adelay` / `volume`, keeping SFX 14–20 dB below narration.
- `build_subtitles.py` wraps long narration lines (max ~42 chars/line, 2 lines max) and outputs standard `.srt` synced to `audio_manifest.json`.
- `capture_video.py --srt subtitles.srt --burn-subs` burns clean, readable white-on-translucent-box subtitles into the MP4.
