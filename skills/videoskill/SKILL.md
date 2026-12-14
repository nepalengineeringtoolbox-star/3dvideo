---
name: videoskill
description: >-
  Generate complete 3D animated MP4 videos from a plain-text narration or story script. Combines expressive,
  naturally animated 3D stylized or GLB/Mixamo characters, living 3D environments, spring-damped multi-shot camera
  choreography with bokeh DoF, and 3D papercraft/cutout/map-collage pipelines with Gemini/ElevenLabs TTS voiceover,
  procedural SFX, kinetic captions, continuity checks, and deterministic Playwright + FFmpeg capture.
license: MIT
compatibility: >-
  Runs in any modern browser with Three.js r186 via CDN importmap. Scripts require Python 3.10+, Playwright
  (Chromium), and FFmpeg on PATH. Gemini TTS requires a GEMINI_API_KEY in .env.
metadata:
  author: subashadhikari01-ops
  version: "3.0.0"
---

# VideoSkill — Script-to-3D-Video Director

Turn any plain-text narration or story script into a deterministic, audio-synced, naturally animated 3D MP4 video for Reels, Shorts, and YouTube storytelling/explainers.

---

## 1. Quick Decision Checklist (Before Building)

When the user provides a script, confirm or apply sensible defaults for:
- **Visual Style** (5 core styles; default `stylized-3d`):
  - `stylized-3d` *(Default)* — Upgraded 3D cel-shaded storytelling (`character-rig.js` + `motion-physics.js` + `environment-kit.js` + `camera-director.js`). Sculpted anatomical 3D characters with glossy cornea eyes, saccades, asymmetric blinks, articulated hands/jaw, pose crossfading, 2-bone IK foot-grounded walks, living swaying grass/trees/water, and DoF-tracked multi-shot cameras.
  - `papercraft` / `paper-puppet` — Handcrafted 3D pop-up cardstock dioramas & brass-pin articulated puppets (`references/style-papercraft.md`, `references/style-paper-puppet.md`). Fibrous matte paper, analytical spring hinges, overlapping joint follow-through, world-tinted soft shadows, and tilt-shift macro DoF (`PaperPost`).
  - `pbr-cinematic` — Physically based 3D realism (`references/style-threejs-presets.md`). `MeshPhysicalMaterial` skin/cloth with Sobel tangent-space normal maps, local `.hdr`/`.exr` or `RoomEnvironment` IBL (`setupIBL`), soft contact shadows, `DofBokehShader` + bloom/vignette (`createPBRComposer`), and full multi-clip `.glb` / Mixamo character support (`loadGLBCharacter`).
  - `map-collage` — Engraved Natural Earth paper map collage (`references/style-map-collage.md`, `assets/map-collage/`). Centripetal Catmull-Rom `cam_spline` flights on one engraved map, halftone cut-outs with scissor edges, spring-settled landings, marker ink, yellow paint sweeps, and word-cued animation.
  - `cutout-history` — Dual-Layer Three.js + SVG + GSAP Documentary (`references/style-cutout-history.md`, `assets/cutout-history/`). Slope-aware DEM terrain with rock/moss/snow shading, GPU multi-wave physical water, sedimentary `StrataBlock` grain, masked callout draw-ons, and gimbal-smoothed orbital camera on a 60fps `MasterTimeline`.
- **Aspect Ratio & Resolution** (default `1080p` 16:9 @ 30fps, or `9:16` / `reel` / `shorts` for vertical):
  - `1080p` (1920x1080), `720p` (1280x720), `4k` (3840x2160), `9:16` / `reel` / `shorts` (1080x1920), `1:1` / `square` (1080x1080).
- **Captions**:
  - `reels-pop` *(Default for Reels/Shorts)* — Word-by-word highlighted kinetic captions (`kinetic-captions.js`, honors aligned word timestamps when available).
  - `cinematic` — Clean bottom-center translucent subtitle pill (or `.srt` / `--burn-subs`).
- **TTS Voiceover**:
  - **Gemini TTS** (`scripts/tts_gemini.py`, default `Kore`, `.env` `GEMINI_API_KEY`): `Kore`, `Puck`, `Charon`, `Fenrir`, `Aoede`, `Zephyr`, `Leda`, `Orus`.
  - **ElevenLabs TTS** (`scripts/tts_elevenlabs.py`, `.env` `ELEVENLABS_API_KEY`, default `eleven_multilingual_v2`): Premade voices (`Adam`, `George`, `Callum`, `Charlie`, `Liam`, `Roger`, `Harry`, `Will`, `Rachel`, `Aria`, `Sarah`, `Alice`, `Matilda`, `Laura`, `River`) or custom `voice_id`.

---

## 2. Realism & Natural Animation Rules (Avoid Robotic Output!)

1. **No Raw `Math.sin` Loops or Hard Pose Snaps**:
   - Always drive multi-scene character performance with `animateCharacterTimeline(hero, SCENES, t)` (`character-rig.js`), which crossfades poses via `springStepResponse` / `smootherstep` so characters never snap between cuts.
   - Use `applyGroundedWalk` (or `walkFrom` / `walkTo` on scenes) for 2-bone IK foot placement so feet plant and roll without ice-skating.
   - Use `fbm1D` organic drift (`motion-physics.js`) rather than repetitive metronomic `Math.sin(t)` for idle sway, handheld breathing, and wind gusts.
2. **Alive Faces & Secondary Motion**:
   - `setExpression(hero, emotion, t, isSpeaking, { scene })` automatically drives asymmetric blinks + occasional double-blinks, eye micro-saccades, brow emphasis, and coarticulated jaw/lip speech cadence.
   - When using photoreal external models (`.glb` / Mixamo), use `loadGLBCharacter` with `DRACOLoader` + `extraClips` multi-clip crossfading + `boneOverlay`/`morphOverlay` so imported rigs still blink, look around, and lip-sync.
3. **Living Grounded Worlds & Depth-of-Field**:
   - Build depth with `createSkyDome`, `createTerrain`, `createInstancedGrass` (GPU wind waves), `createForestProps` (forked limbs + traveling gusts), `createWaterSurface` (GPU ripples + Fresnel), and `createAtmosphereParticles`.
   - Always enable `setupIBL` + `createPBRComposer` and feed `camState.focusPoint` from `updateCameraDirector` into `composerApi.update(t, { focusPoint })` so bokeh DoF rack-focuses naturally onto the subject.
4. **Pure Determinism Across Parallel Workers**:
   - Never use `Date.now()`, `performance.now()`, `Math.random()`, or un-reset mutable physics state inside `onUpdate`. Every spring, blink, saccade, and particle must evaluate purely from `t` and `mulberry32(seed)`.

---

## 3. End-to-End Director Workflow

### Phase 1: Script Breakdown -> `storyboard.json`
Break the user's plain-text script into ordered scenes (`scene_01`, `scene_02`, ...), 3–10 seconds each.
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
3. Generate `subtitles.srt` (or run `align_audio.py` for aligned word timestamps):
   ```bash
   python scripts/build_subtitles.py storyboard.json --manifest ./build/audio/audio_manifest.json --out ./build/subtitles.srt
   ```
4. **Word/Segment Alignment (Optional / Recommended for Manual Voiceovers)**: Run `scripts/enhance_audio.py` and `scripts/align_audio.py` to populate `segments[].words` in `audio_manifest.json`; `kinetic-captions.js` and `evalSpeechCadence` automatically consume them when present.

### Phase 3: Build the Deterministic 3D Scene
1. Copy `assets/templates/scene-starter/` to `./build/scene/` (includes `director.js`, `motion-physics.js`, `pbr-pipeline.js`, `geo-map-kit.js`, `character-mesh.js`, `character-rig.js`, `environment-kit.js`, `camera-director.js`, `kinetic-captions.js`, and `scene.js`).
   - If using `papercraft` / `paper-puppet`, copy `assets/papercraft/` into `./build/scene/papercraft/`.
   - If using `cutout-history`, copy `assets/cutout-history/` into `./build/scene/cutout-history/`.
2. Register `window.__videoDirector.registerContinuityEvaluator(...)` (as shown in `scene.js`) so the continuity audit verifies smooth poses and camera motion before full render.
3. Use `computeFramedShot(object3D, camera, ...)` (`camera-director.js`) with automatic caption-safe vertical offset for `9:16` reels so subjects never clip out of frame.

### Phase 4: Continuity Audit & Multi-Cut Keyframe Preview
Audit continuity first, then render midpoint + cut PNGs to inspect framing, lighting, and natural poses:
```bash
python scripts/capture_video.py ./build/scene --manifest ./build/audio/audio_manifest.json --check-only
python scripts/capture_video.py ./build/scene --manifest ./build/audio/audio_manifest.json --preview --out ./build/preview
python scripts/capture_video.py ./build/scene --preview --times 2,10,25,45 --out ./build/audit
```
Inspect the generated PNGs in `./build/preview/`. Fix any clipped geometry, dark faces, or awkward framing before rendering the full video.

### Phase 5: Deterministic Full MP4 Render
```bash
python scripts/capture_video.py ./build/scene \
  --manifest ./build/audio/audio_manifest.json \
  --size 1080p \
  --fps 30 \
  --check-continuity \
  --audio ./build/audio/mix.wav \
  --out ./build/final_video.mp4
```
- Use `--size 9:16` for Reels/Shorts.
- Add `--quality ultra` for higher-tap bokeh DoF + 4x MSAA, `--fps 60` for ultra-smooth 60fps, and `--motion-blur` for subtle cinematic shutter blur via FFmpeg.
- Add `--srt ./build/subtitles.srt --burn-subs` for burned-in `.srt` subtitles instead of `kinetic-captions.js`.

---

## 4. Reference Index
- `references/storyboard-schema.md` — JSON schema for timed 3D scenes, character emotions/poses, multi-shot camera, & SFX cues.
- `references/style-threejs-presets.md` — `stylized-3d` cel-shaded default and `pbr-cinematic` realistic PBR/HDRI/GLB workflow.
- `references/style-papercraft.md` — `papercraft` 3D diorama cardstock rules, `PaperPost` DoF, and `paper-motion.js` spring APIs.
- `references/style-paper-puppet.md` — `paper-puppet` articulated silhouettes, `animatePuppet` overlapping follow-through, and torn-paper transitions.
- `references/style-cutout-history.md` — `cutout-history` slope-aware DEM, GPU water, sedimentary strata, and dual-layer SVG + GSAP choreography.
- `references/style-map-collage.md` — `map-collage` smooth `cam_spline` flights, spring-settled halftone cut-outs, `cue(beat, word)`, and QC workflow.
- `references/camera-and-motion.md` — `motion-physics.js`, pose crossfading, 2-bone IK walk cycles, multi-clip GLB blending, and continuity checking.
- `references/audio-and-subtitles.md` — Gemini/ElevenLabs TTS voice guide, procedural SFX types, FFmpeg mixing, and SRT formatting.
