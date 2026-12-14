# Style Reference: Papercraft (`xikhar/papercraft`)

Use this guide when `style` is `"papercraft"`. It distills the core craft laws and bundled `assets/papercraft/` kit (`paperkit-2d.js`, `paperkit-3d.js`, `paper-motion.js`, `paper-sound.js`).

## 1. The 10 Core Material & Craft Laws
1. **Everything is a flat sheet with thickness**: Card thickness is `1.5–3%` of hero/subject height (`makeCard` / `crossCard`). No zero-thickness stickers, no sculpted smooth spheres.
2. **Volume from folding & slotting**: Round upright things (trees, cacti, pillars, towers) are two printed planes slotted at 90 deg (`crossCard`). Buildings are folded boxes/prisms with openings. Low props (bushes, rocks, waves) are layered cards facing the camera.
3. **Dead matte**: Diffuse lighting only, soft terminator (`wrap ~0.3`), zero specular/gloss.
4. **One low key from the side + world-tinted soft shadows**:
   - Key light 45–65 deg off camera axis, 45–55 deg up (20–35 deg at golden hour/dusk).
   - Frontal fill at ~1/4–1/3 of key so camera-facing cards don't go grey.
   - Shadow tint matches the world (warm amber on sand/earth, lilac-blue on snow, deep teal underwater, navy at night). Never pure black shadows.
5. **Layered print collage**: Inside each silhouette, use 3–5 inks in 3+ value steps on a fibrous cardstock base (`P2.paperCanvas` / `P.layer`). Big motifs (15–25 leaves on a crown, bold windows, rivets).
6. **The cut edge**: Thin dark outline (`~1.5–2.5 px` on screen) at the silhouette + pale highlight only on lit edges. No glowing white sticker halos.
7. **Macro tilt-shift lens**: Long vertical FOV (`24–32 deg`), camera angled `40–55 deg` down, ground extending past all frame edges (no void/table edge). Shallow focus band via `PaperPost`.
8. **Paper palette**: Cream (`#f7f0e2`) instead of pure `#ffffff`; deep ink (`#231f20` or world dark) instead of `#000000`. Pale, muted ground (`0.16–0.22` brighter and less saturated than standing cards) so props pop.
9. **Dense, chunky diorama**: Group 4–8 different pieces in clusters; avoid repeating identical props side-by-side.
10. **Crease-only motion**: Pieces pop up by rotating about their bottom crease (`hinge`) with `8–15%` springy overshoot (`paper-motion.js`), settling in `~0.8–1.0s`. Nothing scales from zero or fades in.

## 2. Using the Bundled `assets/papercraft/` Kit
Import directly in `scene.js` via the `papercraft/` importmap:
```js
import * as P2 from 'papercraft/paperkit-2d.js';
import {
  paperTextures,
  paperMaterial,
  makeCard,
  crossCard,
  hinge,
  paperLights,
  enableSoftShadows,
  PaperPost
} from 'papercraft/paperkit-3d.js';
import { springOvershoot, springStep, organicDrift, windSway } from 'papercraft/paper-motion.js';
```
- **Always** call `enableSoftShadows(renderer)` and use `THREE.BasicShadowMap` when using `PaperPost` / PCSS soft shadows.
- Drive all `hinge` angles, `springStep(...)` / `springOvershoot(t, startT)` analytical pop-ups, and `windSway(t)` purely from the deterministic `t` passed by `director.js` (avoid stateful `.step(dt)` inside multi-worker capture chunks).
