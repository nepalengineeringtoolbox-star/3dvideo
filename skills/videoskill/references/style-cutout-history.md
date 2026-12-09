# Style Guide: `cutout-history` (2.5D Ink-Outlined Documentary)

Use `cutout-history` for historical storytelling, explainers, and Vox/documentary-style narratives featuring **clean 2D ink-outlined vector illustrations**, **2-tone cel shading**, **2.5D parallax depth planes**, and **articulated 2D cutout puppets**.

---

## 1. Visual Rules & Palette

- **Ink Outlines**: Always use refined deep indigo-charcoal ink outlines (`#231b2e`, `2.5–5px` on Canvas2D).
- **2-Tone Cel Shading**: Pair one sunlit warm face with one cool jewel-toned shadow face (avoid muddy dark browns or pure black).
- **Luminous, High-Clarity Documentary Palette** (`PALETTE` in `cutout-history-kit.js`):
  - **Paper & Desk**: Parchment `#f7ebd2`, Cream `#fff9eb`, Wood Desk `#8c5a3c`
  - **Architecture**: Terracotta `#e06d53`, Sunlit Coral `#f28b6b`, Sage Wall `#b7d1b5`, Ruby Crimson `#c93b3b`, Gold `#f4c430`, Turquoise `#2ec4b6`
  - **Atmosphere**: Twilight Indigo `#3b2d70` → Magenta `#d94f70` → Coral `#ff8e6e` → Peach `#ffd28f`

---

## 2. Setup in `./build/scene/`

Copy `assets/cutout-history/` into `./build/scene/cutout-history/` alongside `assets/templates/scene-starter/`.
The starter `index.html` already maps `"cutout-history/": "./cutout-history/"`:

```js
import {
  PALETTE,
  createInkPlane,
  setSepia,
  createSeismographRoll,
  createDeskBackdrop,
  createDecklePhotoFrame,
  createRoundGlassesProp,
  createParallaxHorizon,
  createWindowShadowHall,
  createPagodaFacade,
  createCutoutPuppet,
} from 'cutout-history/cutout-history-kit.js';
```

---

## 3. Signature Storytelling Devices

### A. Seismograph / Ink Instrument Roll
```js
const seismo = createSeismographRoll();
scene.add(seismo);
// In onUpdate(t):
seismo.userData.update(t);
```

### B. Tactile Desk + Deckle-Edged Photo → Sepia-to-Colorize Reveal
```js
const desk = createDeskBackdrop();
const frame = createDecklePhotoFrame();
const glasses = createRoundGlassesProp();
const photoScene = createPagodaFacade(); // or any createInkPlane / puppet group

setSepia(photoScene, 1.0); // Start in vintage sepia
// Smoothly transition sepia -> full color as camera pushes in:
// setSepia(photoScene, 1.0 - easeInOutCubic(u));
```

### C. 2.5D Layered Parallax Horizon + Minimal 2D FX
```js
const horizon = createParallaxHorizon({ mood: 'sunset' });
scene.add(horizon);
// In onUpdate(t):
horizon.userData.update(t); // drifts clouds & flaps bird silhouettes
```

### D. Dramatic Window-Light Cast Silhouette Shadow
```js
const hall = createWindowShadowHall();
const pm = createCutoutPuppet({ outfit: 'pm-regalia', scale: 2.0 });
pm.position.set(-1.8, -2.5, 0.2);
// In onUpdate(t):
hall.userData.updateShadow(t);
pm.userData.setIdleGesture(t);
```

---

## 4. Always-Alive Animation Rules (Mandatory)

1. **Characters Always Animate Eyes, Hands & Breathing**:
   - Every `createCutoutPuppet` includes a dedicated animated eye overlay (`eyeGroup` + `pupilMesh` for natural blinking & glancing), articulated wrist pivots (`handL`, `handR`), and chest breathing.
   - Calling `puppet.userData.setWalkCycle(t)`, `puppet.userData.setIdleGesture(t)`, or `puppet.userData.update(t)` automatically drives all of these features every frame.
2. **Skies Always Have Live Motion**:
   - Every outdoor sky (`createParallaxHorizon`, `createPagodaFacade`, `createLandmark`, or custom skies) must include animated clouds, flapping flying birds, and/or drifting dust motes via `.userData.update(t)`.
3. **Real-World Landmark Fidelity**:
   - Whenever a script names a real-world structure (e.g., *Pashupatinath*, *Eiffel Tower*, *Singha Durbar*, *Taj Mahal*), **never substitute generic boxes**. Use `createLandmark(name)` (built-in: `'pashupatinath'`, `'eiffel-tower'`, `'singha-durbar'`) or author a custom `createInkPlane` silhouette matching the real-world proportions, roof tiers, arches, materials, and signature details.

---

## 5. Custom Artwork Hooks

For hero historical figures or bespoke landmarks, pass `customLayers` to `createCutoutPuppet` (`drawTorso(ctx, pw, ph, cfg)`, `drawHead(ctx, pw, ph, cfg)`) or build any custom 2.5D plane via `createInkPlane(w, h, drawFn)` — all planes automatically support `setSepia(obj, u)` and `setOpacity(obj, u)`.
