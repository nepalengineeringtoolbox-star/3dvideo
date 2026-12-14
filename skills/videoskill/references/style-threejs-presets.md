# Style Reference: 3D Stylized & PBR Cinematic (`stylized-3d` / `pbr-cinematic`)

VideoSkill standardizes on Three.js `r186` ES modules via CDN importmap.

## Preset 1: `stylized-3d` (Default — Upgraded Cel-Shaded Storytelling)
Best for character-driven stories, mythology, history, Reels/Shorts, and educational narratives.
- **Characters**: `createStylizedCharacter({ style: 'stylized-3d', ... })` (`character-rig.js` + `character-mesh.js`) uses continuous `SkinnedMesh` skeleton geometry (seamless torso, neck, sleeves, forearms, and legs), smooth-stepped `MeshToonMaterial` with Fresnel rim (`getToonGradient()`), anatomically sculpted head with recessed eye sockets, radial iris textures, lash arcs, sculpted swept hair locks, articulated beveled hands/fingers, sculpted shoes, and soft ground contact shadows (`createContactShadow`).
- **Natural Animation**: Always drive characters with `animateCharacterTimeline` + `applyGroundedWalk` (`walkFrom` / `walkTo`) so pose changes blend seamlessly and feet plant without sliding.
- **Living Environment**: Use `environment-kit.js` (`createSkyDome`, `createTerrain`, `createInstancedGrass`, `createForestProps` with forked limbs & traveling wind gusts, `createDriftingClouds`, `createWaterSurface`, and `createAtmosphereParticles`).
- **Lighting & Lens**: `createCinematicLighting(scene, { mood })` + subtle `setupIBL` + `createPBRComposer` (subtle `DofBokehShader` rack-focus, bloom, vignette, film grain).

## Preset 2: `pbr-cinematic` (Explainers, Tech & Realistic Visuals)
Best for science/tech explainers, architecture, globes/maps, and photoreal character or product visualization.
- **Renderer**: `THREE.ACESFilmicToneMapping`, `PCFSoftShadowMap`, `setupIBL(renderer, scene, { hdriUrl })` supporting `.hdr` (`RGBELoader`) / `.exr` (`EXRLoader`) with `RoomEnvironment` fallback.
- **Materials**:
  - Characters use `MeshPhysicalMaterial` (`sheen` skin warmth & fabric weave, `clearcoat` glossy eyes) with tileable Sobel tangent-space normal maps (`createProceduralPBRMaps`).
  - Props & environments support `'rock'`, `'brushed_brass'`, `'wood'`, `'water'`, `'snow'`, `'skin'`, `'fabric'`, `'bark'`, and `'plaster'` procedural normal/roughness maps.
- **Hybrid Realistic `.glb` / Mixamo Workflow**:
  - Drop local rigged `.glb` characters (e.g. Mixamo / Ready Player Me / Blender exports) and animation `.glb` clips into `./assets/` and load via `await loadGLBCharacter('./hero.glb', { extraClips: { walk: './walk.glb', talk: './talk.glb' }, boneOverlay: { head: 'mixamorigHead' } })`.
  - Pass `clipTimeline` into `char.stepAnimation(t, { clipTimeline, isSpeaking, scene })` for deterministic crossfaded animation plus automatic procedural blinking, saccades, and head emphasis.
- **Post-Processing**: `createPBRComposer(renderer, scene, camera, w, h, { dof: true, ... })` chains `RenderPass` -> `DofBokehShader` -> `UnrealBloomPass` -> `FilmGradeShader` (chromatic aberration + vignette + grain) -> `OutputPass`. Pass `focusPoint` from `updateCameraDirector` every frame.
