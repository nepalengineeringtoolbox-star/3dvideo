# Style Guide: `cutout-history` (Dual-Layer Three.js + SVG + GSAP Documentary)

Use `cutout-history` for broadcast-grade animated documentaries (`1920x1080`, `60fps`) combining **Three.js WebGL 3D terrain & geological cross-sections** (`#webgl-canvas`) with **layered SVG Paubha/Thangka motifs, vector callouts, and bilingual labels** (`#svg-overlay`), synchronized to a single **GSAP Master Timeline**.

---

## 1. Visual Architecture (The Dual-Layer Stack)

Every scene renders inside a fixed `1920x1080` `#stage` container:
1. **Bottom Layer (`#webgl-canvas` — Three.js):**
   - Slope-aware 3D DEM terrain (`TerrainBuilder.js` with exposed rocky gorges on steep slopes and procedural micro-bump grain), GPU multi-wave `MeshPhysicalMaterial` water with analytical normals, contour isolines, extruded geological strata blocks (`StrataBlock.js` with sedimentary striation bump maps & `renderer.localClippingEnabled = true`), laser borehole drill, and jelly-bowl seismic wave vertex shader.
   - **Lighting & Atmosphere:** Golden-hour directional key (`#ffdfa8`), cool hemisphere fill (`#4a6b8c`), `FogExp2`, and `EffectComposer` bloom + vignette (`createDocumentaryAtmosphere`).
   - **Camera Grammar:** Continuous orbital drift, dolly push, or crane tilt with organic gimbal breathing (`animateCameraOrbit`) — never static.
2. **Top Layer (`#svg-overlay` — `<svg viewBox="0 0 1920 1080">`):**
   - Paubha/Thangka scrolls (`PaubhaScroll.js`), flat vector landmarks (`CutoutActors.js`), animated masked dashed telemetry callouts (`VectorCallouts.js`), compasses, depth comparison widgets, and `<defs>` filters (`SvgFilters.js`: `feTurbulence` paper grain, `feDropShadow`, `feGaussianBlur` gold/cyan glow).

---

## 2. Aesthetic & Color System

### Palette A: Mythological / Historical (Paubha & Parchment Mode)
- **Canvas/Scroll Base:** Aged Parchment (`#f2e6cf`), Deep Lapis Night (`#152842`)
- **Accents:** Gold Leaf (`#e6b450`), Vermilion Red (`#b83b2a`), Turquoise (`#2a8c82`)

### Palette B: Scientific / Modern / Geographical (Cartographic & Data Mode)
- **3D Terrain:** Forest Canopy Green (`#2d4c2b`), Highland Ochre (`#8c6d46`), Himalayan Snow (`#f4f7fa`), Deep Basin Water (`#24496e`)
- **Data Overlays & UI:** High-Contrast Cyan (`#38bdf8`), Alert Amber (`#f59e0b`), Off-White (`#f8fafc`), Charcoal Ink (`#1e293b`)

---

## 3. Setup in `./build/scene/`

Copy `assets/cutout-history/` into `./build/scene/cutout-history/` and use `assets/cutout-history/template/index.html` + `scene.js` as your starting point:

- `cutout-history/engine/MasterTimeline.js` — `MasterTimeline`, `EASE`, exposes `window.seekToFrame(frame, fps)` and `window.__videoDirector.stepTo(t)`, plus `addSfxCue(...)` (`scroll_unroll`, `water_rush`, `seismic_rumble`, `ui_pop`).
- `cutout-history/three/TerrainBuilder.js` — `TerrainBuilder`, `createDocumentaryAtmosphere`, `animateCameraOrbit`.
- `cutout-history/three/StrataBlock.js` — `StrataBlock` (layered sediment, borehole laser, seismic vertex shader).
- `cutout-history/svg/SvgFilters.js` — `installSvgDefs`, `svgEl`, `PALETTE_A`, `PALETTE_B_SVG`.
- `cutout-history/svg/PaubhaScroll.js` — `createPaubhaScroll` (lotus petals, Newar clouds, mandala, animated `<clipPath>` wooden rollers).
- `cutout-history/svg/VectorCallouts.js` — `createCalloutPin`, `createCompassRose`, `createDepthComparisonWidget`.
- `cutout-history/svg/CutoutActors.js` — `createPagodaVector` (with `morphToWireframe`).

*(Legacy `cutout-history/cutout-history-kit.js` remains intact for backward compatibility.)*

---

## 4. Recommended Render Settings
```bash
python scripts/capture_video.py ./build/scene \
  --manifest ./build/audio/audio_manifest.json \
  --size 1080p \
  --fps 60 \
  --audio ./build/audio/mix.wav \
  --out ./build/final.mp4
```
