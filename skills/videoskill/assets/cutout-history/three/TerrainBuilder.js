import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export const PALETTE_B = {
  forestGreen: 0x2d4c2b,
  highlandOchre: 0x8c6d46,
  himalayanSnow: 0xf4f7fa,
  basinWater: 0x24496e,
  cyanTelemetry: 0x38bdf8,
  alertAmber: 0xf59e0b,
  keyLight: 0xffdfa8,
  hemiSky: 0xffdfa8,
  hemiGround: 0x4a6b8c,
  fog: 0x162436,
};

function hash2D(ix, iz, seed = 1337) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x, z, seed = 1337) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fz = smoothstep(z - iz);
  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);
  const ab = a + (b - a) * fx;
  const cd = c + (d - c) * fx;
  return ab + (cd - ab) * fz;
}

export function fbm2D(x, z, octaves = 5, seed = 1337) {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise2D(x * freq, z * freq, seed + i * 97);
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return value / norm;
}

/**
 * Sets up golden-hour directional key light, cool hemisphere fill, FogExp2,
 * and optional EffectComposer (UnrealBloom + Vignette) for the 1920x1080 canvas.
 */
export function createDocumentaryAtmosphere(scene, camera, renderer, options = {}) {
  const fogColor = options.fogColor ?? PALETTE_B.fog;
  const fogDensity = options.fogDensity ?? 0.0085;
  scene.background = new THREE.Color(fogColor);
  scene.fog = new THREE.FogExp2(fogColor, fogDensity);

  const hemi = new THREE.HemisphereLight(PALETTE_B.hemiSky, PALETTE_B.hemiGround, 0.85);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(PALETTE_B.keyLight, 2.2);
  keyLight.position.set(28, 34, 18);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 120;
  keyLight.shadow.camera.left = -35;
  keyLight.shadow.camera.right = 35;
  keyLight.shadow.camera.top = 35;
  keyLight.shadow.camera.bottom = -35;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x6fa8dc, 0.7);
  rimLight.position.set(-24, 14, -22);
  scene.add(rimLight);

  let composer = null;
  if (options.postprocessing !== false) {
    composer = new EffectComposer(renderer);
    composer.setSize(1920, 1080);
    composer.addPass(new RenderPass(scene, camera));

    const bloom = new UnrealBloomPass(new THREE.Vector2(1920, 1080), 0.28, 0.55, 0.82);
    composer.addPass(bloom);

    const vignetteShader = {
      uniforms: {
        tDiffuse: { value: null },
        offset: { value: 1.05 },
        darkness: { value: 1.15 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float offset;
        uniform float darkness;
        varying vec2 vUv;
        void main() {
          vec4 texel = texture2D(tDiffuse, vUv);
          vec2 uv = (vUv - vec2(0.5)) * vec2(offset);
          float vig = clamp(1.0 - dot(uv, uv) * darkness * 0.35, 0.0, 1.0);
          gl_FragColor = vec4(texel.rgb * vig, texel.a);
        }
      `,
    };
    composer.addPass(new ShaderPass(vignetteShader));
  }

  return { hemi, keyLight, rimLight, composer };
}

/**
 * Generates displaced 3D DEM terrain, controllable water plane, and glowing contour isolines.
 */
export class TerrainBuilder {
  /**
   * @param {object} [options]
   * @param {number} [options.width=56]
   * @param {number} [options.depth=56]
   * @param {number} [options.segments=160]
   * @param {number} [options.maxHeight=12]
   * @param {number} [options.seed=42]
   * @param {boolean} [options.basinShape=true] - Carves a central valley surrounded by ridges
   * @param {ImageData|null} [options.heightmapData=null] - Optional grayscale heightmap
   * @param {THREE.Plane[]} [options.clippingPlanes=[]]
   */
  constructor(options = {}) {
    this.width = options.width ?? 56;
    this.depth = options.depth ?? 56;
    this.segments = options.segments ?? 160;
    this.maxHeight = options.maxHeight ?? 12;
    this.seed = options.seed ?? 42;
    this.basinShape = options.basinShape ?? true;
    this.heightmapData = options.heightmapData ?? null;
    this.clippingPlanes = options.clippingPlanes ?? [];

    this.group = new THREE.Group();
    this.terrainMesh = null;
    this.waterMesh = null;
    this.contourGroup = new THREE.Group();
    this.group.add(this.contourGroup);

    this._buildTerrain();
    this._buildWater(options.initialWaterLevel ?? 2.2);
    this._buildContours(options.contourLevels ?? [1.5, 3.5, 6.0, 8.8]);
  }

  sampleHeight(nx, nz) {
    if (this.heightmapData) {
      const { width, height, data } = this.heightmapData;
      const px = Math.min(width - 1, Math.max(0, Math.floor((nx + 0.5) * (width - 1))));
      const py = Math.min(height - 1, Math.max(0, Math.floor((nz + 0.5) * (height - 1))));
      const idx = (py * width + px) * 4;
      return (data[idx] / 255) * this.maxHeight;
    }

    const r = Math.sqrt(nx * nx + nz * nz) * 2.0; // 0 at center, ~1.4 at corners
    const n = fbm2D(nx * 4.2 + 10, nz * 4.2 + 10, 5, this.seed);
    const detail = fbm2D(nx * 11.0 + 30, nz * 11.0 + 30, 3, this.seed + 500) * 0.18;

    if (this.basinShape) {
      const rim = Math.pow(Math.max(0, Math.min(1.25, r)), 1.65);
      const h = (rim * 0.72 + n * 0.45 + detail - 0.12) * this.maxHeight;
      return Math.max(0, h);
    }
    return Math.max(0, (n * 0.85 + detail) * this.maxHeight);
  }

  _buildTerrain() {
    const geom = new THREE.PlaneGeometry(this.width, this.depth, this.segments, this.segments);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const cGreen = new THREE.Color(PALETTE_B.forestGreen);
    const cOchre = new THREE.Color(PALETTE_B.highlandOchre);
    const cSnow = new THREE.Color(PALETTE_B.himalayanSnow);
    const cCliff = new THREE.Color(0x475569);
    const tmp = new THREE.Color();

    const stepX = this.width / Math.max(1, this.segments);
    const stepZ = this.depth / Math.max(1, this.segments);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const nx = x / this.width;
      const nz = z / this.depth;
      const y = this.sampleHeight(nx, nz);
      pos.setY(i, y);

      // Compute local slope so steep gorge walls expose rocky slate instead of flat grass
      const hx = this.sampleHeight((x + stepX) / this.width, nz) - this.sampleHeight((x - stepX) / this.width, nz);
      const hz = this.sampleHeight(nx, (z + stepZ) / this.depth) - this.sampleHeight(nx, (z - stepZ) / this.depth);
      const slope = Math.hypot(hx / (2 * stepX), hz / (2 * stepZ));
      const cliffMask = Math.min(1, Math.max(0, (slope - 0.35) / 0.55));

      const hNorm = Math.min(1, Math.max(0, y / this.maxHeight));
      if (hNorm < 0.42) {
        tmp.copy(cGreen).lerp(cOchre, hNorm / 0.42);
      } else if (hNorm < 0.78) {
        tmp.copy(cOchre).lerp(cSnow, (hNorm - 0.42) / 0.36);
      } else {
        tmp.copy(cSnow);
      }
      tmp.lerp(cCliff, cliffMask * 0.85 * (1 - Math.max(0, hNorm - 0.72) * 2.2));
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    // Procedural rock/earth micro-bump texture so terrain has geological grain
    const bumpSize = 128;
    const bumpData = new Uint8Array(bumpSize * bumpSize * 4);
    for (let py = 0; py < bumpSize; py++) {
      for (let px = 0; px < bumpSize; px++) {
        const v = Math.round((0.5 + 0.45 * (fbm2D(px * 0.14, py * 0.14, 3, this.seed + 71) - 0.5) * 2) * 255);
        const idx = (py * bumpSize + px) * 4;
        bumpData[idx] = bumpData[idx + 1] = bumpData[idx + 2] = Math.max(0, Math.min(255, v));
        bumpData[idx + 3] = 255;
      }
    }
    const bumpTex = new THREE.DataTexture(bumpData, bumpSize, bumpSize, THREE.RGBAFormat);
    bumpTex.wrapS = bumpTex.wrapT = THREE.RepeatWrapping;
    bumpTex.repeat.set(14, 14);
    bumpTex.needsUpdate = true;

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      bumpMap: bumpTex,
      bumpScale: 0.16,
      roughness: 0.88,
      metalness: 0.04,
      flatShading: false,
      side: THREE.DoubleSide,
      clippingPlanes: this.clippingPlanes,
      clipShadows: true,
    });

    this.terrainMesh = new THREE.Mesh(geom, mat);
    this.terrainMesh.castShadow = true;
    this.terrainMesh.receiveShadow = true;
    this.group.add(this.terrainMesh);
  }

  _buildWater(initialY) {
    const waterGeom = new THREE.PlaneGeometry(this.width * 0.98, this.depth * 0.98, 96, 96);
    waterGeom.rotateX(-Math.PI / 2);

    this.waterUniforms = {
      uTime: { value: 0 },
    };

    const waterMat = new THREE.MeshPhysicalMaterial({
      color: PALETTE_B.basinWater,
      roughness: 0.38,
      metalness: 0.04,
      transmission: 0.0,
      transparent: true,
      opacity: 0.84,
      ior: 1.333,
      reflectivity: 0.32,
      clearcoat: 0.20,
      clearcoatRoughness: 0.36,
      clippingPlanes: this.clippingPlanes,
    });

    // GPU multi-wave ripples + exact analytical wave normals (replaces slow CPU normal recomputation)
    waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWaveTime = this.waterUniforms.uTime;
      shader.vertexShader = `uniform float uWaveTime;\n` + shader.vertexShader;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        `
        #include <beginnormal_vertex>
        float wt = uWaveTime;
        float dHx = cos(position.x * 0.45 + wt * 1.8) * 0.45 * cos(position.z * 0.52 - wt * 1.4) * 0.065
                  + cos(position.x * 1.15 - position.z * 0.85 + wt * 2.5) * 1.15 * 0.028;
        float dHz = sin(position.x * 0.45 + wt * 1.8) * (-sin(position.z * 0.52 - wt * 1.4)) * 0.52 * 0.065
                  - cos(position.x * 1.15 - position.z * 0.85 + wt * 2.5) * 0.85 * 0.028;
        objectNormal = normalize(vec3(-dHx, 1.0, -dHz));
        `
      );

      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        transformed.y += sin(position.x * 0.45 + uWaveTime * 1.8) * cos(position.z * 0.52 - uWaveTime * 1.4) * 0.065
                       + sin(position.x * 1.15 - position.z * 0.85 + uWaveTime * 2.5) * 0.028
                       + sin(position.z * 2.1 + uWaveTime * 3.1) * 0.012;
        `
      );
    };

    this.waterMesh = new THREE.Mesh(waterGeom, waterMat);
    this.waterMesh.position.y = initialY;
    this.waterMesh.receiveShadow = true;
    this.group.add(this.waterMesh);
  }

  _buildContours(levels) {
    const steps = 72;
    levels.forEach((levelY, idx) => {
      const pts = [];
      const radiusBase = 5.5 + idx * 4.2;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const wobble = 0.85 + 0.3 * fbm2D(Math.cos(a) * 1.8, Math.sin(a) * 1.8, 3, this.seed + idx * 31);
        const r = radiusBase * wobble;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const y = Math.max(levelY, this.sampleHeight(x / this.width, z / this.depth) + 0.08);
        pts.push(new THREE.Vector3(x, y, z));
      }
      const lineGeom = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({
        color: PALETTE_B.cyanTelemetry,
        transparent: true,
        opacity: 0.55 - idx * 0.08,
      });
      this.contourGroup.add(new THREE.Line(lineGeom, lineMat));
    });
  }

  /**
   * Animate water level deterministically on a GSAP timeline.
   */
  setWaterLevel(y, duration = 2.0, tl = null, position = '+=0') {
    if (!this.waterMesh) return;
    if (tl) {
      tl.to(
        this.waterMesh.position,
        { y, duration, ease: 'sine.inOut' },
        position
      );
    } else {
      this.waterMesh.position.y = y;
    }
  }

  /**
   * Deterministic GPU shader wave time update.
   */
  update(t) {
    if (this.waterUniforms?.uTime) {
      this.waterUniforms.uTime.value = t;
    }
  }
}

/**
 * Helper to animate continuous camera orbit + crane/dolly motion on a GSAP timeline
 * with organic aerial gimbal breathing. Never leaves the 3D camera static.
 */
export function animateCameraOrbit(camera, target, tl, options = {}) {
  const startAngle = options.startAngle ?? 0.35;
  const endAngle = options.endAngle ?? 0.85;
  const startRadius = options.startRadius ?? 34;
  const endRadius = options.endRadius ?? 26;
  const startY = options.startY ?? 18;
  const endY = options.endY ?? 13;
  const duration = options.duration ?? 6;
  const position = options.position ?? 0;
  const breath = options.breathing ?? 0.16;

  const state = { angle: startAngle, radius: startRadius, y: startY, elapsed: 0 };
  tl.to(
    state,
    {
      angle: endAngle,
      radius: endRadius,
      y: endY,
      elapsed: duration,
      duration,
      ease: options.ease ?? 'power2.inOut',
      onUpdate: () => {
        const gt = Number(position) + state.elapsed;
        const dx = (Math.sin(gt * 0.61) * 0.6 + Math.cos(gt * 1.37) * 0.4) * breath;
        const dy = (Math.cos(gt * 0.79) * 0.65 + Math.sin(gt * 1.63) * 0.35) * breath * 0.6;
        camera.position.set(
          Math.cos(state.angle) * state.radius + dx,
          state.y + dy,
          Math.sin(state.angle) * state.radius
        );
        camera.lookAt(target);
      },
    },
    position
  );
  return state;
}
