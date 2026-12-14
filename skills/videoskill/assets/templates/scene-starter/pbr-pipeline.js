import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * Set up Image-Based Lighting (IBL) via PMREMGenerator.
 * Uses RoomEnvironment immediately (zero external dependencies) and optionally upgrades
 * asynchronously from a local `.hdr` / `.exr` HDRI map when `hdriUrl` is provided.
 */
export function setupIBL(renderer, scene, {
  intensity = 0.85,
  blur = 0.04,
  hdriUrl = null,
  setBackground = false,
  backgroundBlurriness = 0.08,
} = {}) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const fallbackTex = pmrem.fromScene(new RoomEnvironment(), blur).texture;
  scene.environment = fallbackTex;
  scene.environmentIntensity = intensity;
  if (setBackground) {
    scene.background = fallbackTex;
    scene.backgroundBlurriness = backgroundBlurriness;
  }

  if (!hdriUrl) {
    pmrem.dispose();
    return fallbackTex;
  }

  // Return fallback immediately while providing async promise on `ready` for .hdr/.exr maps
  const loadAsync = async () => {
    try {
      const lower = hdriUrl.toLowerCase();
      let rawTex;
      if (lower.endsWith('.exr')) {
        const { EXRLoader } = await import('three/addons/loaders/EXRLoader.js');
        rawTex = await new EXRLoader().loadAsync(hdriUrl);
      } else {
        const { RGBELoader } = await import('three/addons/loaders/RGBELoader.js');
        rawTex = await new RGBELoader().loadAsync(hdriUrl);
      }
      rawTex.mapping = THREE.EquirectangularReflectionMapping;
      const envRT = pmrem.fromEquirectangular(rawTex);
      rawTex.dispose();
      pmrem.dispose();
      scene.environment = envRT.texture;
      scene.environmentIntensity = intensity;
      if (setBackground) {
        scene.background = envRT.texture;
        scene.backgroundBlurriness = backgroundBlurriness;
      }
      return envRT.texture;
    } catch (err) {
      pmrem.dispose();
      console.warn(`setupIBL: failed to load HDRI '${hdriUrl}', keeping RoomEnvironment:`, err);
      return fallbackTex;
    }
  };

  fallbackTex.userData = { ...(fallbackTex.userData || {}), ready: loadAsync() };
  return fallbackTex;
}

/**
 * Soft ground contact shadow disc to prevent floating characters/props.
 */
export function createContactShadow({ radius = 0.55, opacity = 0.42, color = '#0f172a' } = {}) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const col = new THREE.Color(color);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);

  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, `rgba(${r},${g},${b},${opacity})`);
  grad.addColorStop(0.55, `rgba(${r},${g},${b},${opacity * 0.45})`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.006;
  return mesh;
}

const DofBokehShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uNear: { value: 0.1 },
    uFar: { value: 500.0 },
    uFocusDistance: { value: 6.0 },
    uFocalRange: { value: 4.5 },
    uMaxBlur: { value: 4.5 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    #include <packing>
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 uResolution;
    uniform float uNear;
    uniform float uFar;
    uniform float uFocusDistance;
    uniform float uFocalRange;
    uniform float uMaxBlur;
    varying vec2 vUv;

    float getViewDist(vec2 uv) {
      float fragCoordZ = texture2D(tDepth, uv).x;
      float viewZ = perspectiveDepthToViewZ(fragCoordZ, uNear, uFar);
      return -viewZ;
    }

    float getCoC(vec2 uv) {
      float d = getViewDist(uv);
      float delta = abs(d - uFocusDistance);
      float coc = clamp((delta - uFocalRange * 0.35) / max(0.5, uFocalRange), 0.0, 1.0);
      return coc * coc * uMaxBlur;
    }

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float centerCoc = getCoC(vUv);
      if (centerCoc < 0.35 || uMaxBlur <= 0.05) {
        gl_FragColor = base;
        return;
      }

      vec2 texel = 1.0 / uResolution;
      float phi = hash12(gl_FragCoord.xy) * 6.2831853;
      vec3 acc = base.rgb;
      float wsum = 1.0;

      const int TAPS = 16;
      for (int i = 0; i < TAPS; i++) {
        float rNorm = pow((float(i) + 0.5) / float(TAPS), 0.7);
        float ang = float(i) * 2.39996323 + phi;
        vec2 offsetPx = vec2(cos(ang), sin(ang)) * rNorm * centerCoc;
        vec2 suv = clamp(vUv + offsetPx * texel, vec2(0.001), vec2(0.999));
        float sampleCoc = getCoC(suv);
        float dPx = length(offsetPx);
        float w = smoothstep(dPx - 1.2, dPx + 1.2, max(centerCoc, sampleCoc)) * 0.75 + 0.25;
        vec3 s = min(texture2D(tDiffuse, suv).rgb, vec3(12.0));
        acc += s * w;
        wsum += w;
      }

      gl_FragColor = vec4(acc / wsum, base.a);
    }
  `,
};

const FilmGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.26 },
    uGrain: { value: 0.015 },
    uChroma: { value: 0.35 },
    uTime: { value: 0.0 },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uChroma;
    uniform float uTime;
    uniform vec2 uResolution;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 d = vUv - 0.5;
      vec2 texel = 1.0 / uResolution;
      vec2 ca = d * dot(d, d) * 3.5 * uChroma * texel;
      float r = texture2D(tDiffuse, vUv + ca).r;
      vec4 base = texture2D(tDiffuse, vUv);
      float b = texture2D(tDiffuse, vUv - ca).b;
      vec4 col = vec4(r, base.g, b, base.a);

      float vig = 1.0 - dot(d, d) * uVignette * 2.0;
      col.rgb *= clamp(vig, 0.55, 1.04);
      float g = (rand(vUv + fract(uTime * 0.37)) - 0.5) * uGrain;
      col.rgb += g;
      gl_FragColor = col;
    }
  `,
};

/**
 * Full EffectComposer post-processing pipeline:
 * RenderPass (with DepthTexture) -> Subtle Bokeh DoF -> UnrealBloomPass -> FilmGradeShader -> OutputPass.
 */
export function createPBRComposer(renderer, scene, camera, width, height, {
  bloomStrength = 0.26,
  bloomRadius = 0.45,
  bloomThreshold = 0.84,
  vignette = 0.24,
  grain = 0.014,
  chroma = 0.35,
  dof = true,
  focusDistance = 5.5,
  focalRange = 4.8,
  maxBlur = null,
} = {}) {
  const quality = typeof window !== 'undefined' && window.__videoDirector?.getQuality?.() === 'ultra'
    ? 'ultra'
    : 'balanced';

  const depthTex = new THREE.DepthTexture(width, height);
  depthTex.format = THREE.DepthFormat;
  depthTex.type = THREE.UnsignedIntType;

  const rt = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    samples: quality === 'ultra' ? 4 : 2,
    depthTexture: depthTex,
  });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));

  let dofPass = null;
  const dofEnabled = Boolean(dof);
  const resolvedBlur = maxBlur ?? (typeof dof === 'object' ? dof.maxBlur : null) ?? (quality === 'ultra' ? 6.5 : 3.8);
  const resolvedRange = (typeof dof === 'object' && dof.focalRange) || focalRange;
  const resolvedFocus = (typeof dof === 'object' && dof.focusDistance) || focusDistance;

  if (dofEnabled) {
    dofPass = new ShaderPass(DofBokehShader);
    dofPass.uniforms.tDepth.value = depthTex;
    dofPass.uniforms.uResolution.value.set(width, height);
    dofPass.uniforms.uNear.value = camera.near;
    dofPass.uniforms.uFar.value = camera.far;
    dofPass.uniforms.uFocusDistance.value = resolvedFocus;
    dofPass.uniforms.uFocalRange.value = resolvedRange;
    dofPass.uniforms.uMaxBlur.value = resolvedBlur;
    composer.addPass(dofPass);
  }

  const bloom = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    bloomStrength,
    bloomRadius,
    bloomThreshold
  );
  composer.addPass(bloom);

  const gradePass = new ShaderPass(FilmGradeShader);
  gradePass.uniforms.uVignette.value = vignette;
  gradePass.uniforms.uGrain.value = grain;
  gradePass.uniforms.uChroma.value = chroma;
  gradePass.uniforms.uResolution.value.set(width, height);
  composer.addPass(gradePass);

  composer.addPass(new OutputPass());

  const _tmpFocus = new THREE.Vector3();

  return {
    composer,
    dofPass,
    update(t, opts = {}) {
      gradePass.uniforms.uTime.value = t;
      if (dofPass) {
        dofPass.uniforms.uNear.value = camera.near;
        dofPass.uniforms.uFar.value = camera.far;
        if (opts.focusPoint) {
          _tmpFocus.set(opts.focusPoint[0], opts.focusPoint[1], opts.focusPoint[2]);
          dofPass.uniforms.uFocusDistance.value = Math.max(0.5, camera.position.distanceTo(_tmpFocus));
        } else if (opts.focusDistance != null) {
          dofPass.uniforms.uFocusDistance.value = Math.max(0.5, opts.focusDistance);
        }
        if (opts.focalRange != null) dofPass.uniforms.uFocalRange.value = opts.focalRange;
        if (opts.maxBlur != null) dofPass.uniforms.uMaxBlur.value = opts.maxBlur;
      }
    },
    render() {
      composer.render();
    },
  };
}

function hash2D(ix, iy, seed = 101) {
  let n = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileNoise(x, y, period, seed) {
  const ix0 = ((Math.floor(x) % period) + period) % period;
  const iy0 = ((Math.floor(y) % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix0, iy0, seed);
  const b = hash2D(ix1, iy0, seed);
  const c = hash2D(ix0, iy1, seed);
  const d = hash2D(ix1, iy1, seed);
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}

function tileFbm(u, v, baseFreq = 8, octaves = 4, seed = 101) {
  let val = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let o = 0; o < octaves; o++) {
    val += amp * tileNoise(u * freq, v * freq, freq, seed + o * 53);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return norm > 0 ? val / norm : 0.5;
}

/**
 * Generate tileable procedural PBR tangent-space normalMap, bumpMap, and roughnessMap.
 * Supports: 'rock', 'brushed_brass', 'wood', 'water', 'snow', 'skin', 'fabric', 'bark', 'plaster'.
 */
export function createProceduralPBRMaps({
  type = 'rock',
  size = 256,
  repeat = 4,
  normalStrength = 2.2,
  seed = 101,
} = {}) {
  const heightField = new Float32Array(size * size);
  const roughData = new Uint8Array(size * size * 4);
  const bumpData = new Uint8Array(size * size * 4);
  const normData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let h = 0.5;
      let rVal = 0.7;

      if (type === 'brushed_brass') {
        const streak = tileFbm(u * 0.25, v * 4.0, 16, 3, seed);
        h = 0.5 + (streak - 0.5) * 0.45;
        rVal = 0.22 + streak * 0.22;
      } else if (type === 'wood' || type === 'bark') {
        const warp = tileFbm(u, v, 4, 3, seed) * 0.22;
        const grain = Math.sin((u * 10 + warp * 8) * Math.PI * 2) * 0.5 + 0.5;
        const fine = tileFbm(u * 2, v * 0.5, 16, 3, seed + 17);
        h = type === 'bark' ? grain * 0.65 + fine * 0.35 : grain * 0.55 + fine * 0.45;
        rVal = type === 'bark' ? 0.85 - h * 0.15 : 0.52 + (1 - grain) * 0.22;
      } else if (type === 'fabric') {
        const warp = Math.sin(u * 64 * Math.PI * 2) * 0.5 + 0.5;
        const weft = Math.sin(v * 64 * Math.PI * 2) * 0.5 + 0.5;
        const weave = warp * 0.5 + weft * 0.5;
        const fuzz = tileFbm(u, v, 8, 3, seed);
        h = weave * 0.65 + fuzz * 0.35;
        rVal = 0.78 + (1 - weave) * 0.16;
      } else if (type === 'skin') {
        const pores = tileFbm(u, v, 24, 3, seed);
        const macro = tileFbm(u, v, 6, 2, seed + 9);
        h = pores * 0.6 + macro * 0.4;
        rVal = 0.44 + pores * 0.18;
      } else if (type === 'water') {
        const n1 = tileFbm(u, v, 6, 4, seed);
        const n2 = tileFbm(u + 0.3, v - 0.2, 12, 3, seed + 31);
        h = n1 * 0.6 + n2 * 0.4;
        rVal = 0.08 + n2 * 0.06;
      } else if (type === 'snow') {
        const drift = tileFbm(u, v, 6, 4, seed);
        const sparkle = tileNoise(u * 48, v * 48, 48, seed + 7);
        h = drift * 0.8 + sparkle * 0.2;
        rVal = 0.45 + (1 - sparkle) * 0.35;
      } else {
        // 'rock' / 'plaster'
        const f1 = tileFbm(u, v, 6, 4, seed);
        const f2 = tileFbm(u, v, 16, 3, seed + 41);
        h = type === 'plaster' ? f1 * 0.7 + f2 * 0.3 : Math.pow(f1, 1.15) * 0.65 + f2 * 0.35;
        rVal = type === 'plaster' ? 0.76 + f2 * 0.16 : 0.72 + (1 - h) * 0.24;
      }

      const pIdx = y * size + x;
      heightField[pIdx] = h;
      const idx = pIdx * 4;
      const bByte = Math.max(0, Math.min(255, Math.round(h * 255)));
      const rByte = Math.max(0, Math.min(255, Math.round(rVal * 255)));
      bumpData[idx] = bumpData[idx + 1] = bumpData[idx + 2] = bByte;
      bumpData[idx + 3] = 255;
      roughData[idx] = roughData[idx + 1] = roughData[idx + 2] = rByte;
      roughData[idx + 3] = 255;
    }
  }

  // Sobel tangent-space normal map from tileable heightfield
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dX = (heightField[y * size + xp] - heightField[y * size + xm]) * normalStrength;
      const dY = (heightField[yp * size + x] - heightField[ym * size + x]) * normalStrength;
      const len = Math.hypot(-dX, -dY, 1.0);
      const nx = (-dX / len) * 0.5 + 0.5;
      const ny = (-dY / len) * 0.5 + 0.5;
      const nz = (1.0 / len) * 0.5 + 0.5;
      const idx = (y * size + x) * 4;
      normData[idx] = Math.round(nx * 255);
      normData[idx + 1] = Math.round(ny * 255);
      normData[idx + 2] = Math.round(nz * 255);
      normData[idx + 3] = 255;
    }
  }

  const makeTex = (data) => {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    bumpMap: makeTex(bumpData),
    roughnessMap: makeTex(roughData),
    normalMap: makeTex(normData),
  };
}
