# Style Reference: Articulated Cut-Paper Puppet Theater (`paper-puppet`)

Use this guide when `style` is `"paper-puppet"`. It extends `papercraft` with **true silhouette-cut articulated puppets** (no rectangular cardstock borders), **2.5D layered paper-theater stages**, **overlapping joint follow-through**, and **torn-paper kinetic captions**.

## 1. Core Craft Laws
1. **True Silhouette Cutouts**: Every character part, prop, and foliage cluster is drawn onto a transparent-background `createCutoutPlane` (`alphaTest: 0.35`) with fibrous cotton-paper grain and a crisp `1.5px` pale die-cut edge rim. Never leave a rectangular cream card border around characters.
2. **Articulated Brass-Pin Joints + Follow-Through**: Build characters with `createArticulatedPuppet` (separate `torso`, `head`, `leftArm` upper+forearm, `rightArm` upper+forearm, `legs`) and place `drawBrassPin` rivets at shoulders, elbows, and wrists. Drive motion with `animatePuppet(puppet, { pose, isSpeaking, t })` so forearms lag behind shoulders naturally instead of oscillating rigidly.
3. **Expressive Faces & Story-Accurate Attire**: Give puppets clear eye gaze, eyebrows, tears/emotion states, and layered traditional clothing (pleats, sashes, beads, crowns/turbans).
4. **2.5D Paper-Theater Depth**: Use `createPaperTheaterBackdrop` for full-bleed sky + glowing sun/moon + soft-blurred distant mountains, mid-ground river/grass, and top-hanging canopy branches with a subtle dark frame vignette.
5. **Torn-Paper Kinetic Captions & Fast Wipe/Split Transitions**: Pass `scenes` and `transitionDuration` (default `0.28s`) to `createTornCaptionOverlay` (`assets/papercraft/torn-captions.js`) to trigger automatic **fast torn-paper split & directional wipe transitions** at every scene cut, alongside 1-line (~1s) cues on a jagged torn-white paper strip with a red (`#dc2626`) accent keyword and an optional torn-yellow hook banner.
6. **Spring-Settled Panning & Zooming**: Drive the camera with `fastPanZoomCamera(camera, t, sc, idx)` (`assets/papercraft/puppet-kit.js`) for an analytical spring-settled zoom punch, C2 lateral pan, and organic `organicDrift` tripod breathing. Feed the returned `{ focusPoint }` into `PaperPost` when enabled.

## 2. Imports
```js
import {
  createCutoutPlane,
  drawBrassPin,
  createArticulatedPuppet,
  animatePuppet,
  createPaperTheaterBackdrop,
  createThoughtBubble,
  fastPanZoomCamera,
} from 'papercraft/puppet-kit.js';
import { createTornCaptionOverlay } from 'papercraft/torn-captions.js';
```
