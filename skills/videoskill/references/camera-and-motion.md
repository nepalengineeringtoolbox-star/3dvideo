# Camera, Character & Deterministic Motion

## 1. The `window.__videoDirector` Contract
`capture_video.py` drives your 3D scene deterministically using `window.__videoDirector` (`director.js`).
Every `scene.js` must register `totalDuration`, `onReset()`, and `onUpdate(t, dt, state)`.

**Rule of Determinism**:
- Never use `Date.now()`, `performance.now()`, `Math.random()`, or stateful un-reset physics inside `onUpdate`.
- Compute all springs, blinks, saccades, walks, and camera states directly from `t` and `mulberry32(seed)` (`motion-physics.js`) so multi-worker Playwright chunks render identical frames.

## 2. Analytical Springs & Organic Noise (`motion-physics.js`)
Avoid stiff `Math.sin(t)` loops and hard keyframe snaps:
- `fbm1D(t, octaves, seed)`: C1 multi-octave deterministic noise for organic breathing, camera micro-drift, and wind gusts.
- `springStepResponse(elapsed, { hz, zeta, initialVelocity })` and `evalSpringTrack(keyframes, t)`: Closed-form second-order damped spring physics (overshoot, anticipation, smooth settling) with zero mutable frame state.
- `evalBlink(t, seed)` & `evalSaccade(t, seed)`: Irregular blinks with occasional double-blinks and quick 45ms eye micro-saccades.
- `evalSpeechCadence(t, scene, seed)`: Smooth coarticulated jaw/lip speech envelope (automatically aligns to `scene.segments[].words` when present, or generates punctuation-aware phrase cadence from `scene.narration`).

## 3. Expressive Character Motion (`character-rig.js`)
- **Zero-Snap Pose Blending**: Drive multi-scene characters with `animateCharacterTimeline(hero, SCENES, t)` so transitions (`walk` -> `speak_explain` -> `point` -> `celebrate`) crossfade smoothly over `blendWindow = 0.42s` with subtle spring overshoot.
- **Zero Foot-Sliding Walks**: Use `applyGroundedWalk(hero, { startPos, endPos, startT, endT, groundHeightAt }, t)` (or `walkFrom` / `walkTo` on scene objects). Uses analytical 2-bone leg IK (`solveTwoBoneLegAngles`), heel-toe roll, pelvic tilt, and counter-rotating spine.
- **Clavicles, Fingers & Secondary Follow-Through**: `createStylizedCharacter` includes clavicle pivots, thumb + finger banks (`open`, `point`, `fist`, `pray`, `relaxed`), upper/lower eyelids, articulated jaw, and secondary hair/scarf/skirt pivots.
- **Full Multi-Clip GLB + Mixamo Director (`loadGLBCharacter`)**:
  - Supports `DRACOLoader` & `MeshoptDecoder`, `extraClips: { walk: './walk.glb', talk: './talk.glb' }`, deterministic `clipTimeline` crossfading, and `boneOverlay` / `morphOverlay` for blinking, saccades, and jaw speech on imported rigs.

## 4. Dynamic Multi-Shot Camera & Continuity (`camera-director.js`)
- **Smooth Camera & Focus Tracking**: `updateCameraDirector(camera, shots, t)` uses quintic C2 easing (`cinematic`), `fbm1D` handheld breathing (with subtle horizon roll), and returns `{ focusPoint, focusDistance }` to drive `composerApi.update(t, { focusPoint })` Bokeh Depth-of-Field.
- **Caption-Safe Vertical Framing**: `computeFramedShot` and `buildMultiShotSequence` shift vertical (`9:16`) targets cleanly above the bottom caption band.
- **Automated Continuity Audit**: Register `window.__videoDirector.registerContinuityEvaluator(...)` and run `capture_video.py --check-continuity` (or `--check-only`) to catch unintended joint snaps, camera teleports, or `NaN` frames before full rendering.
