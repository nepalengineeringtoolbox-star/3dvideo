# Camera & Deterministic Motion

## 1. The `window.__videoDirector` Contract
`capture_video.py` drives your 3D scene deterministically using `window.__videoDirector` (provided by `assets/templates/scene-starter/director.js`).

Every `scene.js` must register:
- `totalDuration`: Total video length in seconds (from `audio_manifest.json`).
- `onReset()`: Resets all animated objects, particles, and camera to `t = 0`.
- `onUpdate(t, dt, sceneInfo)`: Updates the entire 3D world to exact time `t` (in seconds).

**Rule of Determinism**:
- Never use `Date.now()`, `performance.now()`, or `Math.random()` inside `onUpdate`.
- Compute states directly from `t` (e.g., `const localT = t - sceneStart;`) or integrate deterministically in fixed `dt` steps from `t = 0`.
- For randomness (starfields, foliage scatter, particle offsets), use the seeded PRNG `mulberry32(seed)` in `director.js`.

## 2. Camera Choreography
- **Easing**: Use `easeInOutCubic(u)` or `easeOutQuart(u)` where `u = clamp((t - start) / duration, 0, 1)`.
- **Focal Breathing**: For static-feeling narration beats, apply a subtle slow dolly or 2–3 degree orbit so the frame feels alive without distracting from the voiceover.
- **Aspect-Ratio Framing**: `director.js` automatically reads `?size=WxH` and updates `camera.aspect` + `renderer.setSize(w, h, false)` so `16:9`, `9:16`, and `1:1` render at exact pixel dimensions.
  - For `9:16` vertical videos, keep key subjects within the central 60% width and avoid placing critical text/props at the very top/bottom 12% (platform UI safe zones).
