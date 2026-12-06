---
name: videoskill
description: >-
  Generate complete 3D animated MP4 videos from a plain-text narration or story script. Combines handcrafted pop-up
  papercraft aesthetics (from xikhar/papercraft) with modern Three.js r186 rendering, shaders, lighting, and
  post-processing (from CloudAI-X/threejs-skills). Includes Gemini TTS voiceover (.env GEMINI_API_KEY, selectable
  voices), procedural sound effects, SRT/burned-in subtitles, and deterministic Playwright + FFmpeg frame-by-frame
  capture in 16:9, 9:16, 1:1, or 4K.
license: MIT
compatibility: >-
  Runs in any modern browser with Three.js r186 via CDN importmap. Scripts require Python 3.10+, Playwright
  (Chromium), and FFmpeg on PATH. Gemini TTS requires a GEMINI_API_KEY in .env.
metadata:
  author: subashadhikari01-ops
  version: "1.0.0"
---

# VideoSkill — Script-to-3D-Video Director

Turn any plain-text narration or story script into a deterministic, audio-synced 3D animated MP4 video.

This skill merges two complementary systems:
1. **Papercraft (`xikhar/papercraft`)**: Handcrafted pop-up diorama aesthetics — fibrous matte cardstock, cut edges with pale highlights, world-tinted soft shadows, tilt-shift macro lens, springy crease/hinge motion, and deterministic frame capture.
2. **Three.js Skills (`CloudAI-X/threejs-skills`)**: Modern Three.js r186 architecture — PBR materials, custom GLSL/Node shaders, `EffectComposer` post-processing, procedural geometry, instancing, and camera choreography.

---

## 1. Quick Decision Checklist (Before Building)

When the user provides a script, confirm or apply sensible defaults for:
- **Visual Style** (default `papercraft`):
  - `papercraft` — Pop-up cardstock diorama, matte paper, tilt-shift lens, hinge animations (see `references/style-papercraft.md`).
  - `pbr-cinematic` — Physically based materials, three-point/HDRI-style lighting, bloom & ACES Filmic tone mapping (see `references/style-threejs-presets.md`).
  - `low-poly` — Faceted `flatShading`, crisp directional shadows, vibrant stylized palettes.
  - `stylized-toon` — `MeshToonMaterial` with gradient maps, bold silhouettes, optional outline pass.
  - `sci-fi-neon` — Dark atmospheric fog, emissive accents, `UnrealBloomPass`, volumetric-feel particle fields.
- **Aspect Ratio & Resolution** (default `1080p` 16:9 @ 30fps):
  - `1080p` (1920x1080), `720p` (1280x720), `4k` (3840x2160), `9:16` / `reel` / `shorts` (1080x1920), `1:1` / `square` (1080x1080).
- **Gemini TTS Voice** (default `Kore`, configurable via `.env` or `--voice`):
  - Prebuilt voices: `Kore`, `Puck`, `Charon`, `Fenrir`, `Aoede`, `Zephyr`, `Leda`, `Orus`.
- **Subtitles** (default `.srt` generated; burned-in optional via `--burn-subs`).

---

## 2. End-to-End Director Workflow

Follow these 5 phases in order so audio, 3D timing, and video frames never drift out of sync.

### Phase 1: Script Breakdown -> `storyboard.json`
Break the user's plain-text script into ordered narration beats (`scene_01`, `scene_02`, ...) and **3–4 second visual shots (`shots[]`)**.
- **Strict 3–4s Unique Visual Scene Rule**: Every visual shot in `shots[]` MUST be **<= 4.0 seconds** AND MUST have its **own unique `THREE.Group` / distinct visual setting & props** (camera-only cuts on the same static group are disallowed). Alternate camera framings (`closeup` → `medium` → `overhead` → `split` → `wide` → `hero-sunburst`). `capture_video.py` enforces both shot duration and `window.__videoDirector.getUniqueSceneCount()`!
- Split each narration into **`caption_chunks[]`** (2–5 words per chunk, 1–2 lines max) for compact torn-paper caption strips.
- For each scene, define:
  - `id`, `narration`, `caption_chunks`, `shots[]` (`id`, `weight`, `framing`, `visual_brief`),
  - `sfx` (list of `{ "type": "paper_flap|whoosh|pop|chime|thud|sparkle", "offset": 0.2, "gain_db": -12 }`),
  - `ambient` (optional background bed: `wind`, `hum`, `none`).
- See `references/storyboard-schema.md` for the exact JSON structure.

### Phase 2: Audio-First Timing (Chunked/Single-Call Gemini TTS + Procedural SFX)
Audio drives video duration — **never guess scene lengths before generating TTS**.
1. Ensure `.env` exists with `GEMINI_API_KEY=...` (copy from `.env.example` if missing).
2. Generate the narration with `--chunks 3` (recommended for 60–90s scripts: prevents TTS line repetition while using only 3 RPD!) or `--single-call` (1 RPD for short <45s scripts):
   ```bash
   python scripts/tts_gemini.py storyboard.json --out-dir ./build/audio --voice Fenrir --chunks 3
   ```
   This writes `chunk_1.wav`–`chunk_3.wav` and `audio_manifest.json` containing each scene's exact `start_sec`, `duration_sec`, `end_sec`, `shots`, and `total_duration_sec`.
3. Synthesize and mix SFX + voiceover into `mix.wav`:
   ```bash
   python scripts/sfx_synth.py storyboard.json --manifest ./build/audio/audio_manifest.json --out ./build/audio/mix.wav
   ```
4. Generate `subtitles.srt` (if subtitles are wanted):
   ```bash
   python scripts/build_subtitles.py storyboard.json --manifest ./build/audio/audio_manifest.json --out ./build/subtitles.srt
   ```
See `references/audio-and-subtitles.md` for voice descriptions, SFX recipes, and ducking settings.

### Phase 3: Build the Deterministic 3D Scene
1. Copy `assets/templates/scene-starter/` to your project directory (e.g., `./build/scene/`).
   - If using `papercraft` style, also copy `assets/papercraft/` into `./build/scene/papercraft/`.
2. Read `audio_manifest.json` (or embed its scene timings into `scene.js`) so every scene beat, hinge pop-up, particle burst, and camera move aligns with `[start_sec, end_sec]`.
3. Implement `scene.js` against `director.js` (`window.__videoDirector`):
   - **CRITICAL**: Never rely on wall-clock `Date.now()`, `performance.now()`, or `Math.random()` inside the animation loop. Use the deterministic `t` (seconds) passed to `onUpdate(t, dt, state)` and a seeded PRNG (`mulberry32`).
   - Use `references/camera-and-motion.md` for smooth cubic/quintic camera glides and `papercraft` springy hinge curves.

### Phase 4: Keyframe Preview & Visual Check
Before rendering hundreds of frames, render 1 still per scene midpoint to inspect framing, lighting, and readability:
```bash
python scripts/capture_video.py ./build/scene --manifest ./build/audio/audio_manifest.json --preview --out ./build/preview
```
Inspect the generated PNGs in `./build/preview/`. Fix any clipped geometry, dark lighting, or awkward framing before rendering the full video.

### Phase 5: Deterministic Full MP4 Render
Render every frame on the fixed clock and mux `mix.wav` (and optional subtitles):
```bash
python scripts/capture_video.py ./build/scene \
  --manifest ./build/audio/audio_manifest.json \
  --size 1080p \
  --fps 30 \
  --audio ./build/audio/mix.wav \
  --out ./build/final_video.mp4
```
Add `--srt ./build/subtitles.srt --burn-subs` to burn captions directly into the video, or keep `--srt` separate for soft subtitles.

---

## 3. Reference Index
- `references/storyboard-schema.md` — JSON schema for breaking scripts into timed 3D scenes & SFX cues.
- `references/style-papercraft.md` — Pop-up cardstock rules, palettes, lighting, tilt-shift, and `paperkit-3d.js` APIs.
- `references/style-threejs-presets.md` — Modern Three.js r186 presets (`pbr-cinematic`, `low-poly`, `stylized-toon`, `sci-fi-neon`).
- `references/camera-and-motion.md` — Deterministic `director.js` contract, seeded randomness, easing, and camera paths.
- `references/audio-and-subtitles.md` — Gemini TTS voice guide, procedural SFX types, FFmpeg mixing, and SRT formatting.
