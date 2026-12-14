import * as THREE from 'three';
import { mulberry32 } from './director.js';
import { fbm1D } from './motion-physics.js';
import { getToonGradient } from './character-rig.js';
import { createProceduralPBRMaps } from './pbr-pipeline.js';

function hash2D(x, z, seed = 1337) {
  const n = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x, z, seed = 1337) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);
  return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz;
}

export function fbm2D(x, z, octaves = 3, seed = 1337) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise2D(x * freq, z * freq, seed + i * 31);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

/**
 * Atmospheric gradient sky dome with glowing sun/moon disc and subtle horizon haze.
 */
export function createSkyDome({
  topColor = '#1e3a8a',
  horizonColor = '#fde68a',
  sunColor = '#fffbeb',
  sunDir = new THREE.Vector3(0.45, 0.35, -0.8).normalize(),
} = {}) {
  const geo = new THREE.SphereGeometry(220, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(topColor) },
      uHorizon: { value: new THREE.Color(horizonColor) },
      uSunCol: { value: new THREE.Color(sunColor) },
      uSunDir: { value: sunDir.clone().normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uSunCol;
      uniform vec3 uSunDir;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y * 1.15, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(h, 0.62));
        // Subtle high-altitude atmospheric cloud wisps
        vec2 skyUv = dir.xz / (max(0.14, dir.y + 0.16));
        float wisp = noise(skyUv * 1.8) * 0.6 + noise(skyUv * 4.2) * 0.4;
        col = mix(col, mix(uHorizon, uSunCol, 0.45), smoothstep(0.55, 0.85, wisp) * 0.16 * smoothstep(0.02, 0.35, h));
        float sunAmt = max(dot(dir, uSunDir), 0.0);
        col += uSunCol * pow(sunAmt, 12.0) * 0.42;
        col += uSunCol * smoothstep(0.996, 0.9992, sunAmt) * 0.95;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * 3-point + rim lighting and matching exponential fog for cinematic depth.
 */
export function createCinematicLighting(scene, {
  mood = 'golden', // 'golden' | 'day' | 'dusk' | 'night' | 'workshop'
  fogDensity = 0.012,
} = {}) {
  const presets = {
    golden: { sky: '#93c5fd', ground: '#92400e', key: '#ffd89b', keyInt: 2.25, rim: '#bae6fd', fog: '#f5d0a9', sunPos: [16, 18, 12] },
    day: { sky: '#bae6fd', ground: '#65a30d', key: '#fff7ed', keyInt: 2.15, rim: '#e0f2fe', fog: '#dbeafe', sunPos: [14, 24, 14] },
    dusk: { sky: '#6366f1', ground: '#4c1d95', key: '#fb923c', keyInt: 1.95, rim: '#a5b4fc', fog: '#4338ca', sunPos: [-16, 10, -10] },
    night: { sky: '#1e293b', ground: '#0f172a', key: '#93c5fd', keyInt: 1.35, rim: '#38bdf8', fog: '#0f172a', sunPos: [-12, 20, -14] },
    workshop: { sky: '#fde68a', ground: '#451a03', key: '#ffedd5', keyInt: 2.05, rim: '#fcd34d', fog: '#292524', sunPos: [8, 14, 10] },
  };
  const p = presets[mood] || presets.golden;

  scene.fog = new THREE.FogExp2(p.fog, fogDensity);

  const hemi = new THREE.HemisphereLight(p.sky, p.ground, 0.88);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(p.key, p.keyInt);
  key.position.set(...p.sunPos);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 75;
  key.shadow.camera.left = -22;
  key.shadow.camera.right = 22;
  key.shadow.camera.top = 22;
  key.shadow.camera.bottom = -22;
  key.shadow.bias = -0.00045;
  key.shadow.normalBias = 0.02;
  scene.add(key);

  const rim = new THREE.DirectionalLight(p.rim, 0.88);
  rim.position.set(-p.sunPos[0] * 0.8, 10, -p.sunPos[2] * 0.9);
  scene.add(rim);

  // Subtle warm frontal bounce so recessed eye sockets & under-chin keep soft readability
  const fill = new THREE.DirectionalLight('#fff4e0', 0.38);
  fill.position.set(-4, 4, 14);
  scene.add(fill);

  return { hemi, key, rim, fill, preset: p };
}

/**
 * Displaced 3D terrain with flat center stage, rolling hills, path coloring, and PBR micro-relief.
 */
export function createTerrain({
  size = 110,
  segments = 80,
  maxHeight = 6.5,
  grassColor = '#4d7c0f',
  hillColor = '#65a30d',
  pathColor = '#b48a5a',
  seed = 101,
  style = 'stylized-3d',
} = {}) {
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color(grassColor);
  const cHill = new THREE.Color(hillColor);
  const cPath = new THREE.Color(pathColor);
  const tmp = new THREE.Color();

  const heightAt = (x, z) => {
    const dist = Math.hypot(x, z);
    const flatMask = THREE.MathUtils.smoothstep(dist, 4.5, 18.0);
    const n = fbm2D(x * 0.055, z * 0.055, 3, seed);
    return flatMask * (n * maxHeight);
  };

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = heightAt(x, z);
    pos.setY(i, y);

    const pathCenter = Math.sin(z * 0.14) * 2.2;
    const onPath = 1.0 - THREE.MathUtils.smoothstep(Math.abs(x - pathCenter), 0.7, 1.85);
    const elev = THREE.MathUtils.clamp(y / (maxHeight * 0.7), 0, 1);
    const micro = (fbm2D(x * 0.35, z * 0.35, 2, seed + 19) - 0.5) * 0.12;

    tmp.copy(cGrass).lerp(cHill, elev).lerp(cPath, onPath * 0.9);
    colors[i * 3] = THREE.MathUtils.clamp(tmp.r + micro, 0, 1);
    colors[i * 3 + 1] = THREE.MathUtils.clamp(tmp.g + micro * 0.8, 0, 1);
    colors[i * 3 + 2] = THREE.MathUtils.clamp(tmp.b + micro * 0.5, 0, 1);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  let mat;
  if (style === 'stylized-3d') {
    mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getToonGradient() });
  } else {
    const maps = createProceduralPBRMaps({ type: 'rock', size: 256, repeat: 18, normalStrength: 1.4, seed });
    mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: maps.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: maps.roughnessMap,
      roughness: 0.9,
      metalness: 0.02,
    });
  }

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return { mesh, heightAt };
}

/**
 * Fluffy drifting 3D clouds with gentle organic buoyancy drift.
 */
export function createDriftingClouds(scene, { count = 10, seed = 42, yRange = [14, 24], radius = 55 } = {}) {
  const rand = mulberry32(seed);
  const clouds = [];
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0 });

  for (let i = 0; i < count; i++) {
    const g = new THREE.Group();
    const puffs = 4 + Math.floor(rand() * 3);
    for (let j = 0; j < puffs; j++) {
      const r = 1.1 + rand() * 1.35;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat);
      puff.position.set((j - puffs * 0.5) * 1.25, (rand() - 0.5) * 0.55, (rand() - 0.5) * 0.85);
      puff.scale.set(1.28, 0.68, 0.92);
      g.add(puff);
    }
    const baseX = (rand() - 0.5) * radius * 2;
    const baseY = THREE.MathUtils.lerp(yRange[0], yRange[1], rand());
    const baseZ = -18 - rand() * 35;
    g.position.set(baseX, baseY, baseZ);
    scene.add(g);
    clouds.push({ group: g, baseX, baseY, speed: 0.32 + rand() * 0.42, span: radius * 2, seed: seed + i * 17 });
  }

  return {
    update(t) {
      for (const c of clouds) {
        const x = ((c.baseX + t * c.speed + c.span * 0.5) % c.span) - c.span * 0.5;
        c.group.position.x = x;
        c.group.position.y = c.baseY + fbm1D(t * 0.25, 2, c.seed) * 0.35;
      }
    },
  };
}

/**
 * Living 3D trees & rocks with forked limbs and traveling wind-gust sway.
 */
export function createForestProps(scene, {
  count = 26,
  seed = 77,
  radiusInner = 6.5,
  radiusOuter = 34,
  style = 'stylized-3d',
  heightAt = () => 0,
} = {}) {
  const rand = mulberry32(seed);
  const trees = [];
  const barkMaps = style === 'stylized-3d' ? null : createProceduralPBRMaps({ type: 'bark', size: 128, repeat: 2 });
  const trunkMat = style === 'stylized-3d'
    ? new THREE.MeshToonMaterial({ color: '#6b4423', gradientMap: getToonGradient() })
    : new THREE.MeshStandardMaterial({
        color: '#6b4423',
        normalMap: barkMaps.normalMap,
        roughnessMap: barkMaps.roughnessMap,
        roughness: 0.92,
      });
  const rockMat = style === 'stylized-3d'
    ? new THREE.MeshToonMaterial({ color: '#64748b', gradientMap: getToonGradient() })
    : new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.88 });
  const leafPalette = ['#2d6a4f', '#40916c', '#52b788', '#386641'];

  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2;
    const r = THREE.MathUtils.lerp(radiusInner, radiusOuter, Math.sqrt(rand()));
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    if (z > 4 && Math.abs(x) < 4.5) continue;

    const tree = new THREE.Group();
    const s = 0.75 + rand() * 0.9;
    const trunkH = 1.9 * s;
    const trunkPivot = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * s, 0.25 * s, trunkH, 10), trunkMat);
    trunk.position.y = trunkH * 0.5;
    trunk.castShadow = true;
    trunkPivot.add(trunk);

    // Forked secondary limbs
    for (let b = 0; b < 2; b++) {
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s, 0.09 * s, 0.85 * s, 8), trunkMat);
      limb.position.set((b === 0 ? -1 : 1) * 0.22 * s, trunkH * 0.78, (b === 0 ? 0.1 : -0.1) * s);
      limb.rotation.z = (b === 0 ? 0.52 : -0.48);
      limb.castShadow = true;
      trunkPivot.add(limb);
    }

    const crown = new THREE.Group();
    crown.position.y = trunkH * 0.95;
    const leafMat = style === 'stylized-3d'
      ? new THREE.MeshToonMaterial({ color: leafPalette[i % leafPalette.length], gradientMap: getToonGradient() })
      : new THREE.MeshStandardMaterial({ color: leafPalette[i % leafPalette.length], roughness: 0.82 });

    const clusters = 5;
    for (let c = 0; c < clusters; c++) {
      const cr = (0.58 + rand() * 0.38) * s;
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(cr, 2), leafMat);
      puff.position.set(
        c === 0 ? 0 : (rand() - 0.5) * 0.95 * s,
        c === 0 ? 0.65 * s : 0.28 * s + rand() * 0.45 * s,
        c === 0 ? 0 : (rand() - 0.5) * 0.95 * s
      );
      puff.scale.set(1.08, 0.88, 1.04);
      puff.castShadow = true;
      puff.receiveShadow = true;
      crown.add(puff);
    }
    trunkPivot.add(crown);
    tree.add(trunkPivot);

    // Occasional mossy boulder beside tree
    if (rand() > 0.62) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 * s, 1), rockMat);
      rock.scale.set(1.3, 0.72, 1.05);
      rock.position.set((rand() - 0.5) * 1.1 * s, 0.14 * s, (rand() - 0.5) * 1.1 * s);
      rock.castShadow = true;
      rock.receiveShadow = true;
      tree.add(rock);
    }

    tree.position.set(x, heightAt(x, z) - 0.05, z);
    tree.rotation.y = rand() * Math.PI * 2;
    scene.add(tree);
    trees.push({
      trunkPivot,
      crown,
      x,
      z,
      seed: seed + i * 29,
      amp: 0.032 + rand() * 0.028,
    });
  }

  return {
    update(t) {
      for (const tr of trees) {
        // Traveling gust front across (x, z) so nearby trees sway sequentially, never identically
        const gustWave = fbm1D(t * 0.75 - (tr.x * 0.08 + tr.z * 0.06), 3, tr.seed);
        const flutter = fbm1D(t * 1.85, 2, tr.seed + 71) * 0.35;
        tr.trunkPivot.rotation.z = gustWave * tr.amp * 0.45;
        tr.crown.rotation.z = (gustWave + flutter) * tr.amp;
        tr.crown.rotation.x = fbm1D(t * 0.92 - tr.z * 0.07, 2, tr.seed + 13) * tr.amp * 0.65;
      }
    },
  };
}

/**
 * GPU vertex-shader animated instanced grass tufts with traveling wind waves.
 */
export function createInstancedGrass(scene, {
  count = 1600,
  radiusInner = 3.2,
  radiusOuter = 26,
  seed = 313,
  style = 'stylized-3d',
  baseColor = '#4d7c0f',
  tipColor = '#a3e635',
  heightAt = () => 0,
} = {}) {
  const rand = mulberry32(seed);
  const geo = new THREE.PlaneGeometry(0.10, 0.44, 1, 4);
  geo.translate(0, 0.22, 0);
  // Taper blade width to a pointed tip and add subtle natural arch
  const gPos = geo.attributes.position;
  for (let i = 0; i < gPos.count; i++) {
    const py = gPos.getY(i);
    const hFrac = Math.max(0, Math.min(1, py / 0.44));
    gPos.setX(i, gPos.getX(i) * (1 - 0.90 * hFrac));
    gPos.setZ(i, gPos.getZ(i) + hFrac * hFrac * 0.075);
  }
  geo.computeVertexNormals();

  const uniforms = {
    uTime: { value: 0 },
    uBaseColor: { value: new THREE.Color(baseColor) },
    uTipColor: { value: new THREE.Color(tipColor) },
  };

  const mat = style === 'stylized-3d'
    ? new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: getToonGradient(), side: THREE.DoubleSide })
    : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82, side: THREE.DoubleSide });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uBaseColor = uniforms.uBaseColor;
    shader.uniforms.uTipColor = uniforms.uTipColor;

    shader.vertexShader = `
      uniform float uTime;
      varying float vBladeH;
    ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vBladeH = clamp(position.y / 0.42, 0.0, 1.0);
      vec4 wPos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float gust = sin(uTime * 1.9 + wPos.x * 0.35 + wPos.z * 0.28) * 0.55
                 + sin(uTime * 3.4 - wPos.x * 0.7 + wPos.z * 0.5) * 0.25;
      float bend = vBladeH * vBladeH;
      transformed.x += gust * 0.14 * bend;
      transformed.z += cos(uTime * 1.5 + wPos.z * 0.4) * 0.06 * bend;
      `
    );

    shader.fragmentShader = `
      uniform vec3 uBaseColor;
      uniform vec3 uTipColor;
      varying float vBladeH;
    ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      diffuseColor.rgb *= mix(uBaseColor, uTipColor, vBladeH);
      `
    );
  };

  const inst = new THREE.InstancedMesh(geo, mat, count);
  inst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  let placed = 0;

  for (let i = 0; i < count * 2 && placed < count; i++) {
    const angle = rand() * Math.PI * 2;
    const r = THREE.MathUtils.lerp(radiusInner, radiusOuter, Math.sqrt(rand()));
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const pathCenter = Math.sin(z * 0.14) * 2.2;
    if (Math.abs(x - pathCenter) < 1.35) continue;

    const y = heightAt(x, z);
    dummy.position.set(x, y - 0.02, z);
    dummy.rotation.set((rand() - 0.5) * 0.2, rand() * Math.PI * 2, (rand() - 0.5) * 0.2);
    const sc = 0.7 + rand() * 0.75;
    dummy.scale.set(sc, sc * (0.8 + rand() * 0.5), sc);
    dummy.updateMatrix();
    inst.setMatrixAt(placed++, dummy.matrix);
  }
  inst.count = placed;
  inst.instanceMatrix.needsUpdate = true;
  scene.add(inst);

  return {
    mesh: inst,
    update(t) {
      uniforms.uTime.value = t;
    },
  };
}

/**
 * Realistic GPU GLSL animated water surface with multi-wave ripples, Fresnel sky reflection,
 * sun specular glint, and shoreline/shallow tinting. Zero CPU vertex updates.
 */
export function createWaterSurface({
  width = 40,
  depth = 40,
  shallowColor = '#0ea5e9',
  deepColor = '#0f2942',
  sunDir = new THREE.Vector3(0.45, 0.45, -0.75).normalize(),
  position = [0, 0.2, 0],
} = {}) {
  const geo = new THREE.PlaneGeometry(width, depth, 64, 64);
  geo.rotateX(-Math.PI / 2);

  const uniforms = {
    uTime: { value: 0 },
    uShallow: { value: new THREE.Color(shallowColor) },
    uDeep: { value: new THREE.Color(deepColor) },
    uSunDir: { value: sunDir.clone().normalize() },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec3 vWaveNorm;

      void main() {
        vec3 p = position;
        float w1 = sin(p.x * 0.8 + uTime * 1.9) * cos(p.z * 0.65 - uTime * 1.4) * 0.055;
        float w2 = sin(p.x * 1.9 - p.z * 1.3 + uTime * 2.7) * 0.025;
        p.y += w1 + w2;

        float dx = cos(p.x * 0.8 + uTime * 1.9) * 0.8 * cos(p.z * 0.65 - uTime * 1.4) * 0.055
                 + cos(p.x * 1.9 - p.z * 1.3 + uTime * 2.7) * 1.9 * 0.025;
        float dz = sin(p.x * 0.8 + uTime * 1.9) * (-sin(p.z * 0.65 - uTime * 1.4)) * 0.65 * 0.055
                 - cos(p.x * 1.9 - p.z * 1.3 + uTime * 2.7) * 1.3 * 0.025;
        vWaveNorm = normalize(vec3(-dx, 1.0, -dz));

        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uSunDir;
      varying vec3 vWorldPos;
      varying vec3 vWaveNorm;

      void main() {
        vec3 N = normalize(vWaveNorm);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);

        vec3 base = mix(uDeep, uShallow, 0.35 + fresnel * 0.55);
        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 96.0);
        vec3 skyRefl = vec3(0.75, 0.88, 0.98);
        vec3 col = mix(base, skyRefl, fresnel * 0.55) + vec3(1.0, 0.95, 0.84) * spec * 0.9;
        gl_FragColor = vec4(col, 0.84 + fresnel * 0.14);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(...position);
  return {
    mesh,
    update(t) {
      uniforms.uTime.value = t;
    },
  };
}

/**
 * Soft glowing radial particle sprite texture (prevents square pixel dots).
 */
function createSoftParticleTexture() {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.65)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Floating atmospheric particles (soft glowing dust motes, fireflies, embers, snow).
 */
export function createAtmosphereParticles(scene, {
  count = 140,
  color = '#fef08a',
  size = 0.14,
  bounds = [28, 12, 28],
  speed = 0.35,
  seed = 909,
} = {}) {
  const rand = mulberry32(seed);
  const geo = new THREE.BufferGeometry();
  const base = new Float32Array(count * 3);
  const pos = new Float32Array(count * 3);
  const seeds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const x = (rand() - 0.5) * bounds[0];
    const y = 0.3 + rand() * bounds[1];
    const z = (rand() - 0.5) * bounds[2];
    base[i * 3] = pos[i * 3] = x;
    base[i * 3 + 1] = pos[i * 3 + 1] = y;
    base[i * 3 + 2] = pos[i * 3 + 2] = z;
    seeds[i] = Math.floor(rand() * 10000);
  }

  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color,
    map: createSoftParticleTexture(),
    size,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  scene.add(points);

  return {
    points,
    update(t) {
      const attr = geo.attributes.position;
      for (let i = 0; i < count; i++) {
        const s = seeds[i];
        attr.setXYZ(
          i,
          base[i * 3] + fbm1D(t * speed, 2, s) * 0.75,
          base[i * 3 + 1] + fbm1D(t * speed * 1.2, 2, s + 19) * 0.55,
          base[i * 3 + 2] + fbm1D(t * speed * 0.9, 2, s + 43) * 0.75
        );
      }
      attr.needsUpdate = true;
    },
  };
}

/**
 * Rich 3D Study / Documentary Desk environment with procedural walnut wood, plaster wall, and brushed brass lamp.
 */
export function createStudyDeskEnvironment({ width = 24, depth = 14 } = {}) {
  const g = new THREE.Group();

  const woodMaps = createProceduralPBRMaps({ type: 'wood', size: 256, repeat: 4, normalStrength: 1.5 });
  const deskMat = new THREE.MeshStandardMaterial({
    color: '#5c3a21',
    normalMap: woodMaps.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: woodMaps.roughnessMap,
    roughness: 0.58,
    metalness: 0.05,
  });
  const desk = new THREE.Mesh(new THREE.BoxGeometry(width, 0.4, depth), deskMat);
  desk.position.y = -0.2;
  desk.receiveShadow = true;
  g.add(desk);

  const wallMaps = createProceduralPBRMaps({ type: 'plaster', size: 256, repeat: 6, normalStrength: 1.2 });
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 2, 16),
    new THREE.MeshStandardMaterial({
      color: '#1e293b',
      normalMap: wallMaps.normalMap,
      normalScale: new THREE.Vector2(0.25, 0.25),
      roughnessMap: wallMaps.roughnessMap,
      roughness: 0.88,
    })
  );
  wall.position.set(0, 7.5, -depth * 0.5 - 2);
  wall.receiveShadow = true;
  g.add(wall);

  const brassMaps = createProceduralPBRMaps({ type: 'brushed_brass', size: 128, repeat: 2, normalStrength: 0.9 });
  const brass = new THREE.MeshStandardMaterial({
    color: '#d4af37',
    metalness: 0.88,
    roughness: 0.26,
    normalMap: brassMaps.normalMap,
    normalScale: new THREE.Vector2(0.2, 0.2),
    roughnessMap: brassMaps.roughnessMap,
  });
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.14, 24), brass);
  lampBase.position.set(-width * 0.34, 0.07, -depth * 0.28);
  const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 12), brass);
  lampStem.position.set(-width * 0.34, 1.15, -depth * 0.28);
  const lampShade = new THREE.Mesh(
    new THREE.ConeGeometry(0.65, 0.55, 24, 1, true),
    new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.35, side: THREE.DoubleSide })
  );
  lampShade.position.set(-width * 0.34 + 0.35, 2.1, -depth * 0.28 + 0.2);
  lampShade.rotation.z = -0.35;
  g.add(lampBase, lampStem, lampShade);

  return g;
}

/**
 * Rich 3D Nepali Courtyard environment with textured stone pavers, carved timber pillars, and brick plinths.
 */
export function createCourtyardEnvironment({ radius = 16 } = {}) {
  const g = new THREE.Group();
  const stoneMaps = createProceduralPBRMaps({ type: 'rock', size: 256, repeat: 6, normalStrength: 1.8 });
  const stone = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 0.3, 48),
    new THREE.MeshStandardMaterial({
      color: '#a8a29e',
      normalMap: stoneMaps.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: stoneMaps.roughnessMap,
      roughness: 0.88,
    })
  );
  stone.position.y = -0.15;
  stone.receiveShadow = true;
  g.add(stone);

  const woodMaps = createProceduralPBRMaps({ type: 'wood', size: 256, repeat: 3, normalStrength: 1.8 });
  const brickMat = new THREE.MeshStandardMaterial({
    color: '#991b1b',
    normalMap: stoneMaps.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.84,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: '#451a03',
    normalMap: woodMaps.normalMap,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughnessMap: woodMaps.roughnessMap,
    roughness: 0.72,
  });
  for (const x of [-5.2, 5.2]) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 1.1), brickMat);
    plinth.position.set(x, 0.3, -4.5);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.2, 12), woodMat);
    pillar.position.set(x, 2.7, -4.5);
    pillar.castShadow = true;
    g.add(plinth, pillar);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(12.4, 0.45, 0.8), woodMat);
  beam.position.set(0, 4.9, -4.5);
  beam.castShadow = true;
  g.add(beam);

  return g;
}
