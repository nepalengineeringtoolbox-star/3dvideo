---
name: videoskill
description: >-
  Generate complete 3D animated MP4 videos from a plain-text narration or story script. Combines rich 3D stylized
  characters, living 3D environments, dynamic multi-shot camera choreography, and 3D papercraft dioramas with
  Gemini/ElevenLabs TTS voiceover, procedural SFX, word-by-word kinetic captions, and deterministic Playwright +
  FFmpeg capture in 16:9, 9:16, 1:1, or 4K.
license: MIT
compatibility: >-
  Runs in any modern browser with Three.js r186 via CDN importmap. Scripts require Python 3.10+, Playwright
  (Chromium), and FFmpeg on PATH. Gemini TTS requires a GEMINI_API_KEY in .env.
metadata:
  author: subashadhikari01-ops
  version: "2.0.0"
---

# VideoSkill — Script-to-3D-Video Director

Turn any plain-text narration or story script into a deterministic, audio-synced 3D animated MP4 video for Reels, Shorts, and YouTube storytelling/explainers.

---

## 1. Quick Decision Checklist (Before Building)

When the user provides a script, confirm or apply sensible defaults for:
- **Visual Style** (5 core styles; default `stylized-3d`):
  - `stylized-3d` *(Default)* — Rich 3D cel-shaded storytelling (`character-rig.js` + `environment-kit.js` + `camera-director.js`). Sculpted organic 3D characters with blinking/lip-sync faces and full joint hierarchy, living 3D terrain/trees/clouds/particles, and dynamic multi-shot camera cuts.
  - `papercraft` — Handcrafted 3D pop-up cardstock diorama (`references/style-papercraft.md`). Fibrous matte paper, folded/slotted 3D props, world-tinted soft shadows, tilt-shift lens, and springy hinge motion.
  - `pbr-cinematic` — Physically based 3D realism (`references/style-threejs-presets.md`). `MeshStandardMaterial`/`MeshPhysicalMaterial`, IBL (`PMREMGenerator`), `EffectComposer` bloom/vignette, satellite Earth & GeoJSON relief maps (`geo-map-kit.js`).
  - `map-collage` — Engraved Natural Earth paper map collage (`references/style-map-collage.md`, `assets/map-collage/`). Flying camera on one engraved paper map, halftone cut-outs with scissor edges, marker ink, yellow paint sweeps, ransom-note letters, and word-cued animation.
  - `cutout-history` — 2.5D ink-outlined documentary (`references/style-cutout-history.md`, `assets/cutout-history/`). Clean 2D cel-shaded vector sprites, articulated 2D cutout puppets, parallax horizons, seismograph ink rolls, deckle-edged sepia-to-color photo reveals, and dramatic cast-shadow halls.
- **Aspect Ratio & Resolution** (default `1080p` 16:9 @ 30fps, or `9:16` / `reel` / `shorts` for vertical):
  - `1080p` (1920x1080), `720p` (1280x720), `4k` (3840x2160), `9:16` / `reel` / `shorts` (1080x1920), `1:1` / `square` (1080x1080).
- **Captions**:
  - `reels-pop` *(Default for Reels/Shorts)* — Word-by-word highlighted kinetic captions (`kinetic-captions.js`).
  - `cinematic` — Clean bottom-center translucent subtitle pill (or `.srt` / `--burn-subs`).
- **TTS Voiceover** (single API call always):
  - **Gemini TTS** (`scripts/tts_gemini.py`, default `Kore`, `.env` `GEMINI_API_KEY`): `Kore`, `Puck`, `Charon`, `Fenrir`, `Aoede`, `Zephyr`, `Leda`, `Orus`.
  - **ElevenLabs TTS** (`scripts/tts_elevenlabs.py`, `.env` `ELEVENLABS_API_KEY`, default `eleven_multilingual_v2`): Premade voices (`Adam`, `George`, `Callum`, `Charlie`, `Liam`, `Roger`, `Harry`, `Will`, `Rachel`, `Aria`, `Sarah`, `Alice`, `Matilda`, `Laura`, `River`) or any custom `voice_id`.

---

## 2. Quality Rules (Avoid Robotic Output!)

1. **No Flat Stick-Figure Characters**: Always use `createStylizedCharacter` (`character-rig.js`) or a `.glb` model (`loadGLBCharacter`). Drive `applyIdleBreathing`, `applyWalkCycle`, `applyPose`, and `setExpression(..., isSpeaking)` on every frame so characters blink, breathe, gesture, and lip-sync.
2. **No Flat Gradient Canvas Backdrops**: Build real 3D depth with `createSkyDome`, `createTerrain`, `createDriftingClouds`, `createForestProps` (swaying trees), `createAtmosphereParticles`, and `createCinematicLighting` (key + hemisphere + rim light + `FogExp2`).
3. **Dynamic Multi-Shot Camera**: Never leave the camera locked on a single static angle. Use `updateCameraDirector` + `buildMultiShotSequence` (`camera-director.js`) for wide -> medium -> close-up cuts, orbital arcs, FOV pulls, and organic handheld breathing.

---

## 3. End-to-End Director Workflow

### Phase 1: Script Breakdown -> `storyboard.json`
Break the user's plain-text script into ordered scenes (`scene_01`, `scene_02`, ...), 4–12 seconds each (~10–30 words).
- Define `id`, `narration`, `visual_brief`, `mood` (`golden`, `day`, `dusk`, `night`, `workshop`), `character` (`emotion`, `pose`), `shots` (or `camera`), and `sfx`.
- See `references/storyboard-schema.md`.

### Phase 2: Audio-First Timing (TTS + Procedural SFX)
Audio drives video duration — **never guess scene lengths before generating TTS**.
1. Generate per-scene voiceover WAVs and `audio_manifest.json`:
   ```bash
   python scripts/tts_gemini.py storyboard.json --out-dir ./build/audio --voice Kore
   ```
2. Synthesize and mix SFX + voiceover into `mix.wav`:
   ```bash
   python scripts/sfx_synth.py storyboard.json --manifest ./build/audio/audio_manifest.json --out ./build/audio/mix.wav
   ```
3. Generate `subtitles.srt` (if needed):
   ```bash
   python scripts/build_subtitles.py storyboard.json --manifest ./build/audio/audio_manifest.json --out ./build/subtitles.srt
   ```
4. **Word/Segment Alignment (Recommended for Manual Voiceovers)**: Run local `faster-whisper` to extract exact spoken segment & word timestamps into `audio_manifest.json` so every 3D cut, label, and animation fires on the exact spoken word:
   ```bash
   python scripts/align_audio.py --manifest ./build/audio/audio_manifest.json --language ne --model small --srt-out ./build/subtitles.srt
   ```

### Phase 3: Build the Deterministic 3D Scene
1. Copy `assets/templates/scene-starter/` to `./build/scene/` (includes `director.js`, `pbr-pipeline.js`, `geo-map-kit.js`, `character-rig.js`, `environment-kit.js`, `camera-director.js`, `kinetic-captions.js`, and `scene.js`).
   - Use `setupIBL` + `createPBRComposer` (`pbr-pipeline.js`) for documentary/Vox-grade HDRI reflections, bloom, vignette, and procedural PBR normal/roughness maps.
   - Use `createSatelliteEarth` + `createExtrudedGeoJSONMap` (`geo-map-kit.js`) for real satellite Earth textures and extruded GeoJSON country borders.
   - If using `papercraft` style, also copy `assets/papercraft/` into `./build/scene/papercraft/`.
2. Use `computeFramedShot(object3D, camera, ...)` (`camera-director.js`) so objects are mathematically framed via `Box3` and never clip out of frame.
3. Use `createSatelliteReliefMap` (`geo-map-kit.js`) for documentary satellite-relief maps with glowing GeoJSON borders, and `createStudyDeskEnvironment` / `createCourtyardEnvironment` (`environment-kit.js`) for grounded physical environments.
4. **CRITICAL**: Never use `Date.now()`, `performance.now()`, or `Math.random()` inside `onUpdate`. Use deterministic `t` and `mulberry32(seed)`.

### Phase 4: Keyframe Preview & Multi-Cut Framing Audit
Render 1 still per scene midpoint (plus `--times t1,t2,...` to audit every camera cut!) to inspect framing, lighting, and readability:
```bash
python scripts/capture_video.py ./build/scene --manifest ./build/audio/audio_manifest.json --preview --out ./build/preview
python scripts/capture_video.py ./build/scene --preview --times 2,10,25,45,80 --out ./build/audit
```
Inspect the generated PNGs in `./build/preview/`. Fix any clipped geometry, dark faces, or awkward framing before rendering the full video.

### Phase 5: Deterministic Full MP4 Render
```bash
python scripts/capture_video.py ./build/scene \
  --manifest ./build/audio/audio_manifest.json \
  --size 1080p \
  --fps 30 \
  --audio ./build/audio/mix.wav \
  --out ./build/final_video.mp4
```
Use `--size 9:16` for Reels/Shorts, and add `--srt ./build/subtitles.srt --burn-subs` if you want burned-in `.srt` subtitles instead of `kinetic-captions.js`.

---

## 4. Reference Index
- `references/storyboard-schema.md` — JSON schema for timed 3D scenes, character emotions/poses, multi-shot camera, & SFX cues.
- `references/style-threejs-presets.md` — `stylized-3d` and `pbr-cinematic` rendering, character rigs, and lighting presets.
- `references/style-papercraft.md` — `papercraft` 3D diorama cardstock rules, lighting, tilt-shift, and `paperkit-3d.js` APIs.
- `references/style-cutout-history.md` — `cutout-history` 2.5D ink-outlined documentary style, cutout puppets, parallax horizons, and sepia-to-color reveals.
- `references/style-map-collage.md` — `map-collage` engraved Natural Earth paper map, halftone cut-outs, `cue(beat, word)`, and `sheet.py` QC workflow.
- `references/camera-and-motion.md` — Multi-shot `camera-director.js`, handheld breathing, character animation, and determinism rules.
- `references/audio-and-subtitles.md` — Gemini/ElevenLabs TTS voice guide, procedural SFX types, FFmpeg mixing, and SRT formatting.
