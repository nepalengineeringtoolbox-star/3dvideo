# Style Reference: Three.js r186 Presets (`CloudAI-X/threejs-skills`)

Use these presets when `style` is not `"papercraft"`. All presets use Three.js `r186` ES modules via CDN importmap.

## Importmap Pattern (Three.js r186)
```html
<script type="importmap">
{
  "imports": {
    "three": "https://cdn.jsdelivr.net/npm/three@0.186.0/build/three.module.js",
    "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.186.0/examples/jsm/"
  }
}
</script>
```

---

## Preset 1: `pbr-cinematic`
Best for product explainers, space/astronomy, architecture, and realistic visualizations.
- **Renderer**: `THREE.ACESFilmicToneMapping`, `toneMappingExposure = 1.05`, `PCFSoftShadowMap`.
- **Materials**: `MeshStandardMaterial` / `MeshPhysicalMaterial` (`roughness`, `metalness`, `clearcoat`, procedural `CanvasTexture` normal/roughness maps).
- **Lighting**: Warm key `DirectionalLight` (casts 2048x2048 shadow), cool `HemisphereLight` sky/ground bounce, subtle rim `DirectionalLight` from behind to separate silhouettes.
- **Post-Processing**: `EffectComposer` + `RenderPass` + subtle `UnrealBloomPass` (threshold `0.85`, strength `0.35`, radius `0.4`) + `OutputPass`.

## Preset 2: `low-poly`
Best for geography, history, explainer stories, and playful world-building.
- **Geometry**: `IcosahedronGeometry`, `ConeGeometry`, `CylinderGeometry`, `ExtrudeGeometry` with `flatShading: true`.
- **Materials**: `MeshStandardMaterial({ flatShading: true, roughness: 0.78, metalness: 0.05 })`.
- **Lighting**: Bright key + soft hemisphere fill + `FogExp2` matching the horizon color for atmospheric depth.
- **Motion**: Snappy ease-out scale/pop-in, gentle floating bob (`Math.sin(t * freq + phase)`).

## Preset 3: `stylized-toon`
Best for character-driven stories, educational animations, and comic/anime aesthetics.
- **Materials**: `MeshToonMaterial` with a 3-step or 4-step `DataTexture` gradient map (`NearestFilter`) for crisp cel-shaded bands.
- **Outlines**: Inverted-hull outline mesh (`BackSide` dark material scaled `1.03x`) on hero props.
- **Lighting**: Strong single `DirectionalLight` + minimal `AmbientLight` so shadow bands stay sharp and readable.

## Preset 4: `sci-fi-neon`
Best for tech, AI, data, cybersecurity, and futuristic narratives.
- **Environment**: Deep `#050814` background + `FogExp2('#050814', 0.025)`.
- **Materials**: Dark matte metallic surfaces (`roughness: 0.35, metalness: 0.8`) paired with high-emissive accent strips/wires (`emissiveIntensity: 2.0`).
- **Post-Processing**: `EffectComposer` + `UnrealBloomPass` (threshold `0.6`, strength `0.75`, radius `0.55`).
- **Particles**: `THREE.Points` or `InstancedMesh` glowing data nodes moving deterministically along spline paths (`CatmullRomCurve3`).
