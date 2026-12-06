# Style Reference: Papercraft & Illustrated Die-Cut Storybook

Use this guide when `style` is `"papercraft"`. It covers both classic `xikhar/papercraft` pop-up dioramas and **Illustrated Die-Cut Storybook** reels.

## 1. Core Material & Craft Laws
1. **Flat sheets with real thickness**: Card thickness is `1.5–3%` of subject height (`ExtrudeGeometry` with subtle `depth` and `bevelEnabled`, or `makeCard`/`crossCard`).
2. **Dead matte**: Diffuse lighting only, `roughness ~0.85–0.95`, `metalness ~0.02`. Zero plastic sheen.
3. **Warm key + soft shadows**: Angled `DirectionalLight` with `PCFSoftShadowMap` + warm `HemisphereLight`.
4. **Paper palette**: Cream (`#f7f0e2`) instead of `#ffffff`; deep ink (`#231f20`) instead of `#000000`.

## 2. Illustrated Die-Cut Storybook Sub-Style (For Vertical Reels)
When building character-driven 9:16 story reels:
- **Die-Cut Cream Rim + Kraft Edge**: Render characters and hero props as high-res illustrated `<canvas>` textures (`CanvasTexture` with `SRGBColorSpace`) surrounded by a clean `~4%` off-white/cream die-cut border, mounted on a kraft-brown extruded backing.
- **Jointed Puppet Hierarchy**: Nest `THREE.Group` pivots at `torso -> head`, `shoulder -> elbow -> hand`, and `hip -> knee -> foot`, with small brass rivet cylinders at joints.
- **Depth & Atmospheric Polish**:
  - **Foreground/Background Separation**: Keep background walls/rooms softly defocused or separated in Z with warm/cool color contrast.
  - **Sunbeam Shafts**: Translucent angled light planes (`opacity ~0.12–0.22`) streaming from windows.
  - **Storytelling Transitions**: Use jagged torn-paper vertical dividers for split-screen scenes, radial paper sunbursts for hero reveals, and dashed doodle lines for idea/night scenes.
  - **Multi-Shot Cadence**: Cut every **3–6 seconds** between close-ups, medium portraits, overhead crafting shots, and split screens.
- Use `assets/templates/scene-starter/cutout-kit.js` for die-cut cards, jagged dividers, sunbursts, and sunbeams.
