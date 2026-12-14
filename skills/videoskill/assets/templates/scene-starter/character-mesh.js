import * as THREE from 'three';

/**
 * Create a smooth stylized cel-shading gradient map (no harsh jagged triangle bands).
 */
let _softToonGradient = null;
export function getSoftToonGradient() {
  if (_softToonGradient) return _softToonGradient;
  const width = 128;
  const data = new Uint8Array(width * 4);
  for (let i = 0; i < width; i++) {
    const u = i / (width - 1);
    // Smooth-stepped 4-band stylized ramp (Pixar/Spline-like soft cel transition)
    let shade;
    if (u < 0.25) {
      shade = 0.42 + 0.14 * smoothstep01(u / 0.25);
    } else if (u < 0.56) {
      shade = 0.56 + 0.22 * smoothstep01((u - 0.25) / 0.31);
    } else if (u < 0.86) {
      shade = 0.78 + 0.16 * smoothstep01((u - 0.56) / 0.30);
    } else {
      shade = 0.94 + 0.06 * smoothstep01((u - 0.86) / 0.14);
    }
    const v = Math.round(shade * 255);
    data[i * 4] = v;
    data[i * 4 + 1] = Math.min(255, Math.round(v * 0.99));
    data[i * 4 + 2] = Math.min(255, Math.round(v * 0.98 + 4));
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, width, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  _softToonGradient = tex;
  return tex;
}

function smoothstep01(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function gauss2(dx, dy, sx, sy) {
  return Math.exp(-((dx * dx) / (2 * sx * sx) + (dy * dy) / (2 * sy * sy)));
}

/**
 * Paint a rich 512x512 stylized skin & facial shading map aligned with `phiStart = -Math.PI/2`
 * (u = 0.5 is front +Z center, v = 0.5 is eye level).
 */
export function createFaceSkinTexture(skinColor = '#e2a97e', { beard = false, hairColor = '#1f1b18' } = {}) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const base = new THREE.Color(skinColor);
  const warmFlush = base.clone().lerp(new THREE.Color('#ef6c6c'), 0.26);
  const shadowTone = base.clone().multiplyScalar(0.80).lerp(new THREE.Color('#7c2d12'), 0.14);
  const highlightTone = base.clone().lerp(new THREE.Color('#fff5eb'), 0.18);

  const toHex = (c) => `#${c.getHexString()}`;

  // Base fill
  ctx.fillStyle = toHex(base);
  ctx.fillRect(0, 0, size, size);

  // Forehead & bridge highlight
  const fGlow = ctx.createRadialGradient(size * 0.5, size * 0.36, 8, size * 0.5, size * 0.38, size * 0.16);
  fGlow.addColorStop(0, `${toHex(highlightTone)}aa`);
  fGlow.addColorStop(1, `${toHex(base)}00`);
  ctx.fillStyle = fGlow;
  ctx.fillRect(0, 0, size, size);

  // Subtle under-eye & eye-socket AO shading
  for (const sx of [-1, 1]) {
    const ex = size * (0.5 + sx * 0.068);
    const ey = size * 0.49;
    const sock = ctx.createRadialGradient(ex, ey, 4, ex, ey, size * 0.058);
    sock.addColorStop(0, `${toHex(shadowTone)}55`);
    sock.addColorStop(1, `${toHex(base)}00`);
    ctx.fillStyle = sock;
    ctx.fillRect(0, 0, size, size);

    // Warm cheek flush
    const cx = size * (0.5 + sx * 0.092);
    const cy = size * 0.585;
    const cheek = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.068);
    cheek.addColorStop(0, `${toHex(warmFlush)}58`);
    cheek.addColorStop(1, `${toHex(base)}00`);
    ctx.fillStyle = cheek;
    ctx.fillRect(0, 0, size, size);
  }

  // Warm nose tip/bridge tint
  const nose = ctx.createRadialGradient(size * 0.5, size * 0.555, 2, size * 0.5, size * 0.555, size * 0.045);
  nose.addColorStop(0, `${toHex(warmFlush)}4a`);
  nose.addColorStop(1, `${toHex(base)}00`);
  ctx.fillStyle = nose;
  ctx.fillRect(0, 0, size, size);

  // Soft chin / jaw underside shadow
  const jawGrad = ctx.createLinearGradient(0, size * 0.68, 0, size * 0.95);
  jawGrad.addColorStop(0, `${toHex(base)}00`);
  jawGrad.addColorStop(1, `${toHex(shadowTone)}68`);
  ctx.fillStyle = jawGrad;
  ctx.fillRect(0, 0, size, size);

  // Optional subtle beard shadow if bearded
  if (beard) {
    const bCol = new THREE.Color(hairColor);
    const beardGrad = ctx.createRadialGradient(size * 0.5, size * 0.72, 16, size * 0.5, size * 0.72, size * 0.18);
    beardGrad.addColorStop(0, `${toHex(bCol)}88`);
    beardGrad.addColorStop(1, `${toHex(bCol)}00`);
    ctx.fillStyle = beardGrad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Paint a detailed radial iris texture (limbal ring, fiber striations, color gradient).
 */
export function createIrisTexture(eyeColor = '#3b2416') {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const half = size / 2;

  const base = new THREE.Color(eyeColor);
  const inner = base.clone().lerp(new THREE.Color('#f59e0b'), 0.25);
  const limbus = base.clone().multiplyScalar(0.32);

  // Sclera edge shadow gradient
  ctx.fillStyle = '#e5ebf2';
  ctx.fillRect(0, 0, size, size);

  // Soft iris disc
  const grad = ctx.createRadialGradient(half, half, size * 0.14, half, half, size * 0.48);
  grad.addColorStop(0, `#${inner.getHexString()}`);
  grad.addColorStop(0.62, `#${base.getHexString()}`);
  grad.addColorStop(0.92, `#${limbus.getHexString()}`);
  grad.addColorStop(1.0, `#${limbus.getHexString()}`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, size * 0.48, 0, Math.PI * 2);
  ctx.fill();

  // Radial iris fibers
  ctx.save();
  ctx.translate(half, half);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * size * 0.18, Math.sin(a) * size * 0.18);
    ctx.lineTo(Math.cos(a) * size * 0.44, Math.sin(a) * size * 0.44);
    ctx.stroke();
  }
  ctx.restore();

  // Crisp pupil
  ctx.fillStyle = '#09090b';
  ctx.beginPath();
  ctx.arc(half, half, size * 0.20, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Paint tailored garment fabric texture (subtle weave, placket seam, chest/hem shading).
 */
export function createGarmentTexture(color = '#2563eb', accentColor = '#f59e0b', { isPants = false } = {}) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const base = new THREE.Color(color);
  const dark = base.clone().multiplyScalar(0.76);
  const light = base.clone().lerp(new THREE.Color('#ffffff'), 0.12);

  // Subtle vertical light-to-hem gradient
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, `#${light.getHexString()}`);
  grad.addColorStop(0.55, `#${base.getHexString()}`);
  grad.addColorStop(1, `#${dark.getHexString()}`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Fine cotton/denim weave
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let y = 0; y < size; y += 4) {
    ctx.fillRect(0, y, size, 1);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.04)';
  for (let x = 0; x < size; x += 4) {
    ctx.fillRect(x, 0, 1, size);
  }

  if (!isPants) {
    // Center front placket + subtle stitching + pocket accent
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(size * 0.485, 0, size * 0.03, size);
    ctx.strokeStyle = `#${new THREE.Color(accentColor).getHexString()}66`;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(size * 0.478, 0);
    ctx.lineTo(size * 0.478, size * 0.75);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    // Outseam stitching
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(size * 0.25, 0);
    ctx.lineTo(size * 0.25, size);
    ctx.moveTo(size * 0.75, 0);
    ctx.lineTo(size * 0.75, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Paint directional strand texture for sculpted hair locks.
 */
export function createHairTexture(hairColor = '#1f1b18') {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const base = new THREE.Color(hairColor);
  const hi = base.clone().lerp(new THREE.Color('#ffffff'), 0.16);
  const lo = base.clone().multiplyScalar(0.65);

  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 140; i++) {
    const x = (i / 140) * size;
    ctx.strokeStyle = i % 3 === 0 ? `#${hi.getHexString()}44` : `#${lo.getHexString()}55`;
    ctx.lineWidth = 1.5 + (i % 3) * 0.7;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.quadraticCurveTo(x + Math.sin(i * 0.7) * 8, size * 0.5, x, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Build an anatomically sculpted head BufferGeometry (`phiStart = -PI/2` puts front face at u = 0.5, +Z).
 * Features tapered jawline/chin, recessed eye orbits, brow ridge, cheekbones, and integrated sculpted nose.
 */
export function createSculptedHeadGeometry(radius = 0.188) {
  const geo = new THREE.SphereGeometry(radius, 56, 44, -Math.PI * 0.5, Math.PI * 2);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / radius;
    const ny = y / radius;
    const nz = z / radius;

    // 1. Cranial/jaw proportions: fuller upper cranium, tapered jaw & rounded chin
    let sx = 0.90;
    let sy = 1.06;
    let sz = 0.96;

    if (ny < 0.05) {
      const jawT = smoothstep01((-ny + 0.05) / 1.05);
      sx *= 1.0 - 0.30 * jawT;
      sz *= 1.0 - 0.16 * jawT;
      // Pull chin forward slightly while tapering jaw underside
      if (nz > 0) z += radius * 0.075 * gauss2(nx, ny + 0.52, 0.34, 0.28);
    }
    if (ny > 0.15 && nz < 0.1) {
      // Back of cranium depth
      sz *= 1.05;
    }

    x *= sx;
    y *= sy;
    z *= sz;

    // Only sculpt facial features on the front hemisphere
    if (nz > 0.08) {
      const frontMask = smoothstep01((nz - 0.08) / 0.35);

      // 2. Recessed eye sockets so eyes sit naturally behind brow & cheeks
      const lSocket = gauss2(nx + 0.36, ny - 0.05, 0.22, 0.16);
      const rSocket = gauss2(nx - 0.36, ny - 0.05, 0.22, 0.16);
      z -= radius * 0.125 * (lSocket + rSocket) * frontMask;

      // 3. Brow ridge & glabella
      const brow = gauss2(nx, ny - 0.21, 0.52, 0.10);
      z += radius * 0.052 * brow * frontMask;

      // 4. Cheekbones
      const lCheek = gauss2(nx + 0.45, ny + 0.16, 0.24, 0.15);
      const rCheek = gauss2(nx - 0.45, ny + 0.16, 0.24, 0.15);
      z += radius * 0.068 * (lCheek + rCheek) * frontMask;
      x += Math.sign(nx) * radius * 0.028 * (lCheek + rCheek) * frontMask;

      // 5. Integrated sculpted nose bridge + tip + nostril wings
      const bridge = gauss2(nx, ny + 0.02, 0.10, 0.22);
      const tip = gauss2(nx, ny + 0.17, 0.11, 0.10);
      const wings = gauss2(Math.abs(nx) - 0.10, ny + 0.20, 0.08, 0.07);
      z += radius * (0.14 * bridge + 0.19 * tip + 0.05 * wings) * frontMask;

      // 6. Subtle muzzle / mouth mound & oral recess
      const mouthMound = gauss2(nx, ny + 0.41, 0.28, 0.16);
      const mouthCrease = gauss2(nx, ny + 0.42, 0.18, 0.045);
      z += radius * (0.065 * mouthMound - 0.055 * mouthCrease) * frontMask;
    }

    // Center head base smoothly near neck pivot
    pos.setXYZ(i, x, y + radius * 1.02, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Build layered, sculpted hair geometry (fitted crown cap + swept tapered locks + sideburns).
 */
export function buildSculptedHairGroup(hairMat, { hairStyle = 'short', accentMat = null } = {}) {
  const group = new THREE.Group();
  if (hairStyle === 'bald') return group;

  // Base sculpted hair cap wrapping crown & back of skull cleanly
  const capGeo = new THREE.SphereGeometry(0.188, 42, 30, -Math.PI * 0.5, Math.PI * 2);
  const pos = capGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nx = x / 0.188;
    const ny = y / 0.188;
    const nz = z / 0.188;

    // Follow head proportions + offset slightly proud (+7mm) where hair exists
    let sx = 0.90;
    let sy = 1.06;
    let sz = 0.98;
    if (ny < 0.05) {
      const jawT = smoothstep01((-ny + 0.05) / 1.05);
      sx *= 1.0 - 0.30 * jawT;
      sz *= 1.0 - 0.16 * jawT;
    }
    x *= sx;
    y *= sy;
    z *= sz;

    // Hairline mask: covers crown, back & sides cleanly while exposing forehead & eyebrows!
    const hairlineY = 0.56 - 0.18 * Math.abs(nx) - 0.72 * Math.max(0, -nz);
    const inHair = ny > hairlineY ? 1.0 : smoothstep01((ny - (hairlineY - 0.10)) / 0.10);
    const radialOut = 1.0 + 0.065 * inHair;
    // Tuck non-hair vertices slightly inside skull so face stays clean
    const tuck = inHair > 0.05 ? radialOut : 0.88;

    pos.setXYZ(i, x * tuck, y * tuck + 0.194, z * tuck - 0.004);
  }
  capGeo.computeVertexNormals();
  const cap = new THREE.Mesh(capGeo, hairMat);
  cap.castShadow = true;
  group.add(cap);

  // Helper to create curved tapered hair locks along a CatmullRomCurve3
  const makeLock = (pts, rMax = 0.032, segs = 18) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const tube = new THREE.TubeGeometry(curve, segs, rMax, 8, false);
    const tPos = tube.attributes.position;
    const radialSegs = 9;
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const center = curve.getPointAt(u);
      // Taper cleanly at root & tip with soft middle volume
      const scale = 0.28 + 0.72 * Math.sin(Math.pow(u, 0.75) * Math.PI);
      for (let r = 0; r < radialSegs; r++) {
        const idx = s * radialSegs + r;
        if (idx >= tPos.count) break;
        const vx = tPos.getX(idx) - center.x;
        const vy = tPos.getY(idx) - center.y;
        const vz = tPos.getZ(idx) - center.z;
        tPos.setXYZ(idx, center.x + vx * scale, center.y + vy * scale * 0.72, center.z + vz * scale);
      }
    }
    tube.computeVertexNormals();
    const m = new THREE.Mesh(tube, hairMat);
    m.castShadow = true;
    return m;
  };

  if (hairStyle === 'turban' && accentMat) {
    const turb = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.066, 14, 28), accentMat);
    turb.rotation.x = Math.PI * 0.42;
    turb.position.set(0, 0.30, -0.01);
    turb.castShadow = true;
    const fold = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.044, 12, 24), accentMat);
    fold.rotation.set(Math.PI * 0.38, 0.15, 0.22);
    fold.position.set(0, 0.33, 0.01);
    group.add(turb, fold);
    return group;
  }

  // Swept front/temple locks parted cleanly above eyebrows
  const frontLocks = [
    [[-0.03, 0.395, 0.04], [0.02, 0.378, 0.130], [0.088, 0.342, 0.160], [0.145, 0.298, 0.138]],
    [[-0.05, 0.390, 0.04], [-0.10, 0.360, 0.125], [-0.145, 0.312, 0.118], [-0.165, 0.250, 0.080]],
    [[0.04, 0.390, 0.04], [0.10, 0.360, 0.125], [0.145, 0.312, 0.118], [0.165, 0.250, 0.080]],
    // Sideburns framing ears
    [[-0.158, 0.25, 0.06], [-0.165, 0.19, 0.055], [-0.158, 0.135, 0.048]],
    [[0.158, 0.25, 0.06], [0.165, 0.19, 0.055], [0.158, 0.135, 0.048]],
  ];
  for (const pts of frontLocks) {
    group.add(makeLock(pts, 0.028, 14));
  }

  let hairPivot = null;
  if (hairStyle === 'bun') {
    hairPivot = new THREE.Group();
    hairPivot.position.set(0, 0.31, -0.155);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.082, 20, 16), hairMat);
    bun.scale.set(1.08, 0.92, 0.95);
    bun.position.set(0, 0.02, -0.02);
    bun.castShadow = true;
    hairPivot.add(bun);
    group.add(hairPivot);
  } else if (hairStyle === 'long') {
    hairPivot = new THREE.Group();
    hairPivot.position.set(0, 0.22, -0.14);
    for (const dx of [-0.11, -0.055, 0, 0.055, 0.11]) {
      const lenDrop = -0.34 + Math.abs(dx) * 0.4;
      hairPivot.add(makeLock([
        [dx, 0.04, 0.02],
        [dx * 1.15, lenDrop * 0.45, -0.03],
        [dx * 1.1, lenDrop, -0.01],
      ], 0.044, 16));
    }
    group.add(hairPivot);
  }

  group.userData.hairPivot = hairPivot;
  return group;
}

/**
 * Loft a continuous, multi-bone SkinnedMesh tube from an array of cross-section rings:
 * `[{ center: [x,y,z], rx, rz, boneA, boneB, weightB, v, pinchBack? }]`.
 */
export function buildLoftedSkinnedMesh(rings, segs, material, skeleton) {
  const ringCount = rings.length;
  const cols = segs + 1;
  const vertCount = ringCount * cols;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const skinIndices = new Uint16Array(vertCount * 4);
  const skinWeights = new Float32Array(vertCount * 4);
  const indices = [];

  for (let r = 0; r < ringCount; r++) {
    const ring = rings[r];
    const [cx, cy, cz] = ring.center;
    const rx = ring.rx;
    const rz = ring.rz ?? rx;
    const wB = Math.max(0, Math.min(1, ring.weightB ?? 0));
    const wA = 1 - wB;
    const bA = ring.boneA ?? 0;
    const bB = ring.boneB ?? bA;

    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const ang = u * Math.PI * 2 - Math.PI * 0.5; // u=0.5 front +Z
      const idx = r * cols + s;
      const px = cx + Math.cos(ang) * rx;
      const pz = cz + Math.sin(ang) * rz;

      positions[idx * 3] = px;
      positions[idx * 3 + 1] = cy;
      positions[idx * 3 + 2] = pz;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = ring.v ?? (r / Math.max(1, ringCount - 1));

      skinIndices[idx * 4] = bA;
      skinIndices[idx * 4 + 1] = bB;
      skinIndices[idx * 4 + 2] = 0;
      skinIndices[idx * 4 + 3] = 0;

      skinWeights[idx * 4] = wA;
      skinWeights[idx * 4 + 1] = wB;
      skinWeights[idx * 4 + 2] = 0;
      skinWeights[idx * 4 + 3] = 0;
    }
  }

  const descending = (rings[ringCount - 1].center[1] - rings[0].center[1]) < 0;
  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * cols + s;
      const b = a + 1;
      const c = (r + 1) * cols + s;
      const d = c + 1;
      if (descending) {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.bind(skeleton);
  return mesh;
}

/**
 * Loft a continuous anatomical torso (tunic hem -> waist -> ribcage -> broad shoulders -> collar)
 * and a separate skinned neck (chest -> neck -> head base) so spine twists never crack or pinch.
 */
export function buildLoftedSkinnedTorsoAndNeck(shirtMat, skinMat, accentMat, pantsMat, skeleton, boneIds) {
  const { hips, spine, chest, neck, head } = boneIds;

  const torsoRings = [
    { center: [0, 0.85, 0], rx: 0.215, rz: 0.165, boneA: hips, boneB: spine, weightB: 0.15, v: 0.02 },
    { center: [0, 0.92, 0], rx: 0.195, rz: 0.150, boneA: hips, boneB: spine, weightB: 0.45, v: 0.14 },
    { center: [0, 1.01, 0], rx: 0.175, rz: 0.138, boneA: spine, boneB: spine, weightB: 0, v: 0.28 },
    { center: [0, 1.15, 0], rx: 0.205, rz: 0.156, boneA: spine, boneB: chest, weightB: 0.55, v: 0.52 },
    { center: [0, 1.30, 0], rx: 0.226, rz: 0.164, boneA: chest, boneB: chest, weightB: 0, v: 0.72 },
    { center: [0, 1.38, 0], rx: 0.220, rz: 0.154, boneA: chest, boneB: chest, weightB: 0, v: 0.84 },
    { center: [0, 1.435, 0], rx: 0.175, rz: 0.128, boneA: chest, boneB: neck, weightB: 0.12, v: 0.92 },
    { center: [0, 1.475, 0], rx: 0.112, rz: 0.095, boneA: chest, boneB: neck, weightB: 0.35, v: 0.97 },
    { center: [0, 1.495, 0], rx: 0.078, rz: 0.075, boneA: chest, boneB: neck, weightB: 0.50, v: 1.00 },
  ];
  const torsoMesh = buildLoftedSkinnedMesh(torsoRings, 26, shirtMat, skeleton);

  // Pelvis / upper trousers hip wrap so hips & legs merge seamlessly
  const pelvisRings = [
    { center: [0, 0.80, 0], rx: 0.195, rz: 0.155, boneA: hips, boneB: hips, weightB: 0, v: 0.2 },
    { center: [0, 0.91, 0], rx: 0.196, rz: 0.152, boneA: hips, boneB: hips, weightB: 0, v: 0.6 },
    { center: [0, 0.96, 0], rx: 0.180, rz: 0.142, boneA: hips, boneB: spine, weightB: 0.25, v: 0.9 },
  ];
  const pelvisMesh = buildLoftedSkinnedMesh(pelvisRings, 22, pantsMat, skeleton);

  // Waist belt + metallic buckle weighted to hips/spine
  const beltRings = [
    { center: [0, 0.915, 0], rx: 0.204, rz: 0.158, boneA: hips, boneB: spine, weightB: 0.35, v: 0.1 },
    { center: [0, 0.975, 0], rx: 0.196, rz: 0.152, boneA: hips, boneB: spine, weightB: 0.50, v: 0.9 },
  ];
  const beltMesh = buildLoftedSkinnedMesh(beltRings, 24, accentMat, skeleton);

  // Smooth anatomical neck connecting chest collar up into head jaw base
  const neckRings = [
    { center: [0, 1.43, 0], rx: 0.078, rz: 0.078, boneA: chest, boneB: neck, weightB: 0.40, v: 0.0 },
    { center: [0, 1.49, 0], rx: 0.064, rz: 0.066, boneA: neck, boneB: neck, weightB: 0, v: 0.45 },
    { center: [0, 1.56, 0], rx: 0.060, rz: 0.064, boneA: neck, boneB: head, weightB: 0.55, v: 0.85 },
    { center: [0, 1.61, 0], rx: 0.068, rz: 0.072, boneA: head, boneB: head, weightB: 0, v: 1.0 },
  ];
  const neckMesh = buildLoftedSkinnedMesh(neckRings, 20, skinMat, skeleton);

  const g = new THREE.Group();
  g.add(pelvisMesh, torsoMesh, beltMesh, neckMesh);
  return g;
}

/**
 * Loft an arm along `[shoulder -> elbow -> wrist]` seamlessly weighted across `[chest, shoulder, elbow]`.
 */
export function buildLoftedSkinnedArm(side, shirtMat, skinMat, accentMat, skeleton, boneIds) {
  const { chest, shoulder, elbow, hand } = boneIds;
  const sx = side * 0.202;
  const sy = 1.385;

  // Sleeve: tucked cleanly inside shoulder socket -> natural deltoid curve -> rolled cuff above elbow
  const sleeveRings = [
    { center: [side * 0.125, sy + 0.015, 0], rx: 0.062, rz: 0.058, boneA: chest, boneB: shoulder, weightB: 0.35, v: 0.95 },
    { center: [sx, sy - 0.018, 0], rx: 0.058, rz: 0.055, boneA: chest, boneB: shoulder, weightB: 0.85, v: 0.84 },
    { center: [sx + side * 0.014, sy - 0.085, 0], rx: 0.053, rz: 0.051, boneA: shoulder, boneB: shoulder, weightB: 0, v: 0.65 },
    { center: [sx + side * 0.018, sy - 0.17, 0], rx: 0.048, rz: 0.047, boneA: shoulder, boneB: elbow, weightB: 0.20, v: 0.35 },
    { center: [sx + side * 0.018, sy - 0.19, 0], rx: 0.051, rz: 0.050, boneA: shoulder, boneB: elbow, weightB: 0.30, v: 0.28 },
    { center: [sx + side * 0.018, sy - 0.20, 0], rx: 0.041, rz: 0.041, boneA: shoulder, boneB: elbow, weightB: 0.35, v: 0.25 },
  ];
  const sleeveMesh = buildLoftedSkinnedMesh(sleeveRings, 18, shirtMat, skeleton);

  // Bare forearm: inside sleeve -> smooth elbow -> muscle swell -> wrist welded into palm
  const forearmRings = [
    { center: [sx + side * 0.018, sy - 0.14, 0], rx: 0.041, rz: 0.041, boneA: shoulder, boneB: elbow, weightB: 0.15, v: 0.9 },
    { center: [sx + side * 0.018, sy - 0.22, 0], rx: 0.042, rz: 0.042, boneA: shoulder, boneB: elbow, weightB: 0.55, v: 0.72 },
    { center: [sx + side * 0.018, sy - 0.29, 0], rx: 0.043, rz: 0.042, boneA: elbow, boneB: elbow, weightB: 0, v: 0.50 },
    { center: [sx + side * 0.018, sy - 0.39, 0], rx: 0.033, rz: 0.031, boneA: elbow, boneB: elbow, weightB: 0, v: 0.22 },
    { center: [sx + side * 0.018, sy - 0.475, 0], rx: 0.028, rz: 0.024, boneA: elbow, boneB: hand ?? elbow, weightB: 0.65, v: 0.05 },
  ];
  const forearmMesh = buildLoftedSkinnedMesh(forearmRings, 16, skinMat, skeleton);

  // Subtle rolled cuff trim band
  const cuffRings = [
    { center: [sx + side * 0.018, sy - 0.175, 0], rx: 0.052, rz: 0.051, boneA: shoulder, boneB: elbow, weightB: 0.25, v: 0.8 },
    { center: [sx + side * 0.018, sy - 0.196, 0], rx: 0.052, rz: 0.051, boneA: shoulder, boneB: elbow, weightB: 0.32, v: 0.2 },
  ];
  const cuffMesh = buildLoftedSkinnedMesh(cuffRings, 18, accentMat, skeleton);

  const g = new THREE.Group();
  g.add(sleeveMesh, cuffMesh, forearmMesh);
  return g;
}

/**
 * Loft a continuous leg (`hips -> thigh -> knee -> calf -> ankle`) with smooth knee & hip deformation.
 */
export function buildLoftedSkinnedLeg(side, pantsMat, skeleton, boneIds) {
  const { hips, hip, knee, foot } = boneIds;
  const lx = side * 0.11;

  const legRings = [
    { center: [lx * 0.92, 0.92, 0], rx: 0.098, rz: 0.092, boneA: hips, boneB: hip, weightB: 0.40, v: 0.98 },
    { center: [lx, 0.85, 0], rx: 0.092, rz: 0.088, boneA: hips, boneB: hip, weightB: 0.82, v: 0.88 },
    { center: [lx, 0.67, 0], rx: 0.078, rz: 0.076, boneA: hip, boneB: hip, weightB: 0, v: 0.65 },
    { center: [lx, 0.51, 0], rx: 0.064, rz: 0.064, boneA: hip, boneB: knee, weightB: 0.35, v: 0.48 },
    { center: [lx, 0.46, 0], rx: 0.060, rz: 0.061, boneA: hip, boneB: knee, weightB: 0.65, v: 0.42 },
    { center: [lx, 0.34, 0], rx: 0.062, rz: 0.063, boneA: knee, boneB: knee, weightB: 0, v: 0.28 },
    { center: [lx, 0.18, 0], rx: 0.048, rz: 0.048, boneA: knee, boneB: knee, weightB: 0, v: 0.12 },
    { center: [lx, 0.07, 0], rx: 0.044, rz: 0.044, boneA: knee, boneB: foot, weightB: 0.35, v: 0.02 },
  ];
  return buildLoftedSkinnedMesh(legRings, 18, pantsMat, skeleton);
}

/**
 * Build an anatomically sculpted beveled hand (rounded palm + opposable thumb + 4 tapered fingers).
 */
export function buildSculptedHand(side, skinMat) {
  const hand = new THREE.Group();

  // Beveled trapezoidal palm
  const palmShape = new THREE.Shape();
  palmShape.moveTo(-0.022, 0.0);
  palmShape.lineTo(0.022, 0.0);
  palmShape.quadraticCurveTo(0.029, -0.028, 0.026, -0.056);
  palmShape.lineTo(-0.026, -0.056);
  palmShape.quadraticCurveTo(-0.029, -0.028, -0.022, 0.0);

  const palmGeo = new THREE.ExtrudeGeometry(palmShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 3,
  });
  palmGeo.translate(0, 0, -0.008);
  const palm = new THREE.Mesh(palmGeo, skinMat);
  palm.castShadow = true;
  hand.add(palm);

  const makeFinger = (r, len) => {
    const pts = [
      new THREE.Vector2(0.002, 0),
      new THREE.Vector2(r, -0.004),
      new THREE.Vector2(r * 0.92, -len * 0.5),
      new THREE.Vector2(r * 0.78, -len * 0.9),
      new THREE.Vector2(0.001, -len),
    ];
    const g = new THREE.LatheGeometry(pts, 10);
    const m = new THREE.Mesh(g, skinMat);
    m.castShadow = true;
    return m;
  };

  // Opposable thumb
  const thumbPivot = new THREE.Group();
  thumbPivot.position.set(-side * 0.024, -0.020, 0.006);
  const thumb = makeFinger(0.0082, 0.036);
  thumb.rotation.z = -side * 0.48;
  thumbPivot.add(thumb);
  hand.add(thumbPivot);

  // 4 individually proportioned fingers
  const fingersPivot = new THREE.Group();
  fingersPivot.position.set(0, -0.056, 0);
  const specs = [
    { x: -0.020, r: 0.0068, len: 0.042 },
    { x: -0.007, r: 0.0072, len: 0.048 },
    { x: 0.007, r: 0.0068, len: 0.044 },
    { x: 0.020, r: 0.0058, len: 0.035 },
  ];
  for (const sp of specs) {
    const f = makeFinger(sp.r, sp.len);
    f.position.set(sp.x * side, 0.004, 0);
    fingersPivot.add(f);
  }
  hand.add(fingersPivot);

  return { hand, thumbPivot, fingersPivot };
}

/**
 * Build a sculpted shoe/boot (rubber sole welt + contoured upper + rounded toe cap).
 */
export function buildSculptedShoe(shoeMat, soleColor = '#e2e8f0') {
  const foot = new THREE.Group();

  const soleShape = new THREE.Shape();
  soleShape.moveTo(-0.044, -0.048);
  soleShape.quadraticCurveTo(-0.048, 0.03, -0.040, 0.115);
  soleShape.quadraticCurveTo(0, 0.155, 0.040, 0.115);
  soleShape.quadraticCurveTo(0.048, 0.03, 0.044, -0.048);
  soleShape.quadraticCurveTo(0, -0.062, -0.044, -0.048);

  const soleGeo = new THREE.ExtrudeGeometry(soleShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 2,
  });
  soleGeo.rotateX(Math.PI * 0.5);
  const soleMat = new THREE.MeshStandardMaterial({ color: soleColor, roughness: 0.72 });
  const sole = new THREE.Mesh(soleGeo, soleMat);
  sole.position.set(0, -0.046, 0);
  sole.castShadow = true;
  foot.add(sole);

  const upperGeo = new THREE.SphereGeometry(0.046, 18, 14);
  upperGeo.scale(0.95, 0.72, 1.85);
  const upper = new THREE.Mesh(upperGeo, shoeMat);
  upper.position.set(0, -0.026, 0.042);
  upper.castShadow = true;
  foot.add(upper);

  const ankleCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.045, 16), shoeMat);
  ankleCollar.position.set(0, -0.005, -0.002);
  ankleCollar.castShadow = true;
  foot.add(ankleCollar);

  return foot;
}
