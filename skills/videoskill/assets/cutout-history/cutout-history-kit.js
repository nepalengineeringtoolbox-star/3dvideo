import * as THREE from 'three';

/**
 * cutout-history-kit.js
 * Hybrid 2.5D ink-outlined vector & cutout puppet toolkit for VideoSkill.
 * Produces deterministic, luminous, cel-shaded 2D/2.5D documentary scenes in Three.js.
 */

export const PALETTE = {
  ink: '#231b2e',
  inkSoft: '#3d314a',
  parchment: '#f7ebd2',
  parchmentLight: '#fff8e8',
  parchmentDark: '#dcc397',
  woodDesk: '#8c5a3c',
  woodLight: '#b37b56',
  woodDark: '#593622',
  terracotta: '#e06d53',
  terracottaLit: '#f28b6b',
  terracottaDark: '#a84432',
  brickWarm: '#e67e5a',
  gold: '#f4c430',
  goldLight: '#ffe169',
  brass: '#d99b26',
  sageWall: '#b7d1b5',
  sageDark: '#7ba37d',
  crimson: '#c93b3b',
  crimsonLit: '#e05555',
  crimsonDark: '#8c1d24',
  skyIndigo: '#3b2d70',
  skyMagenta: '#d94f70',
  skyCoral: '#ff8e6e',
  skyPeach: '#ffd28f',
  mountainLit: '#fff0d4',
  mountainShadow: '#6b6599',
  mountainFarLit: '#f7b2bd',
  mountainFarShadow: '#735d99',
  hillTeal: '#2d4b6e',
  hillFront: '#1e3554',
  foliage: '#52b788',
  foliageLit: '#95d5b2',
  foliageDark: '#2d6a4f',
  turquoise: '#2ec4b6',
  cobalt: '#2b59c3',
  cream: '#fff9eb',
};

// ---------------------------------------------------------------------------
// Deterministic PRNG & Ink Drawing Helpers
// ---------------------------------------------------------------------------

export function seededRand(seed = 42) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Draw a canvas texture and return a Three.js Mesh with optional sepia->colorize shader.
 */
export function createInkPlane(wUnits, hUnits, drawFn, {
  pxWidth = 512,
  pxHeight = 512,
  sepia = 0.0,
  opacity = 1.0,
  transparent = true,
  doubleSide = false,
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = pxWidth;
  canvas.height = pxHeight;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, pxWidth, pxHeight);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const mat = new THREE.ShaderMaterial({
    transparent,
    depthWrite: !transparent,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: {
      uMap: { value: tex },
      uSepia: { value: sepia },
      uOpacity: { value: opacity },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uSepia;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(uMap, vUv);
        if (c.a < 0.02) discard;
        float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
        vec3 sep = vec3(lum * 1.08, lum * 0.90, lum * 0.68);
        vec3 finalRgb = mix(c.rgb, sep, clamp(uSepia, 0.0, 1.0));
        gl_FragColor = vec4(finalRgb, c.a * uOpacity);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wUnits, hUnits), mat);
  mesh.userData.material = mat;
  mesh.userData.canvas = canvas;
  mesh.userData.ctx = ctx;
  mesh.userData.texture = tex;
  return mesh;
}

export function setSepia(obj, sepiaAmount) {
  obj.traverse((child) => {
    if (child.material && child.material.uniforms && child.material.uniforms.uSepia) {
      child.material.uniforms.uSepia.value = sepiaAmount;
    }
  });
}

export function setOpacity(obj, opacity) {
  obj.traverse((child) => {
    if (child.material && child.material.uniforms && child.material.uniforms.uOpacity) {
      child.material.uniforms.uOpacity.value = opacity;
    }
  });
}

export function inkStroke(ctx, lineWidth = 3.5, color = PALETTE.ink) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
}

// ---------------------------------------------------------------------------
// Device 1: Seismograph / Ink Instrument Roll
// ---------------------------------------------------------------------------

export function createSeismographRoll({ width = 16, height = 9, pxWidth = 1280, pxHeight = 720 } = {}) {
  const group = new THREE.Group();
  const canvas = document.createElement('canvas');
  canvas.width = pxWidth;
  canvas.height = pxHeight;
  const ctx = canvas.getContext('2d');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  group.add(plane);

  function waveAmp(xNorm, t) {
    const distFromTip = Math.max(0, 1 - xNorm);
    const quakeStart = 0.35;
    const u = Math.max(0, (t - quakeStart) / 3.0);
    const env = Math.min(1, u * 1.15);
    const localTime = t - distFromTip * 3.5;
    if (localTime < 0.4) return Math.sin(localTime * 19) * 2.5;
    if (localTime < 1.3) {
      return Math.sin(localTime * 34) * 20 + Math.cos(localTime * 53) * 12;
    }
    return Math.sin(localTime * 42) * 90 * env + Math.sin(localTime * 71) * 44 * env;
  }

  function update(t) {
    const w = pxWidth;
    const h = pxHeight;

    // Luminous warm parchment with sunlit center
    const grad = ctx.createRadialGradient(w * 0.46, h * 0.5, 50, w * 0.46, h * 0.5, w * 0.68);
    grad.addColorStop(0, PALETTE.parchmentLight);
    grad.addColorStop(0.65, PALETTE.parchment);
    grad.addColorStop(1, PALETTE.parchmentDark);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle graph grid + calibration ticks
    ctx.strokeStyle = 'rgba(168, 120, 75, 0.14)';
    ctx.lineWidth = 1.5;
    for (let x = 0; x < w * 0.92; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 20);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 20; y < h; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w * 0.92, y);
      ctx.stroke();
    }

    // Previous drum tremor lines
    ctx.strokeStyle = 'rgba(92, 62, 46, 0.25)';
    ctx.lineWidth = 2;
    const rows = 5;
    for (let r = 1; r < rows; r++) {
      const yBase = (h / rows) * r;
      if (r === 3) continue;
      ctx.beginPath();
      for (let x = 0; x <= w * 0.92; x += 10) {
        const y = yBase + Math.sin(x * 0.035 + r * 2.1) * 4 + Math.cos(x * 0.11 + r) * 2;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Warm wooden frame on right + top brass roller bar
    ctx.fillStyle = PALETTE.woodDesk;
    ctx.fillRect(w * 0.925, 0, w * 0.075, h);
    ctx.fillStyle = PALETTE.woodLight;
    ctx.fillRect(w * 0.925, 0, 12, h);

    ctx.fillStyle = PALETTE.parchmentDark;
    ctx.fillRect(0, 0, w * 0.925, 22);
    inkStroke(ctx, 3);
    ctx.strokeRect(0, 0, w * 0.925, h);

    // Active ink trace (deep indigo-ink)
    const tipX = w * 0.54;
    const baseY = h * 0.60;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.8;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let tipY = baseY;
    for (let x = 0; x <= tipX; x += 3) {
      const y = baseY + waveAmp(x / tipX, t);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      tipY = y;
    }
    ctx.stroke();

    // Soft cast shadow under stylus arm
    ctx.save();
    ctx.translate(0, 14);
    ctx.strokeStyle = 'rgba(45, 28, 16, 0.22)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(w + 20, baseY - 40);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    ctx.restore();

    // Brass & steel stylus arm
    const armStartX = w + 10;
    const armStartY = baseY - 45;
    const jointX = tipX + (armStartX - tipX) * 0.28;
    const jointY = tipY + (armStartY - tipY) * 0.28;

    // Steel needle
    inkStroke(ctx, 8, '#a4abb5');
    ctx.beginPath();
    ctx.moveTo(jointX, jointY);
    ctx.lineTo(tipX + 18, tipY);
    ctx.stroke();
    inkStroke(ctx, 2.2, PALETTE.ink);
    ctx.stroke();

    // Brass rod + highlight
    inkStroke(ctx, 18, PALETTE.brass);
    ctx.beginPath();
    ctx.moveTo(armStartX, armStartY);
    ctx.lineTo(jointX, jointY);
    ctx.stroke();
    inkStroke(ctx, 5, PALETTE.goldLight);
    ctx.beginPath();
    ctx.moveTo(armStartX, armStartY - 3);
    ctx.lineTo(jointX, jointY - 3);
    ctx.stroke();
    inkStroke(ctx, 2.5, PALETTE.ink);
    ctx.beginPath();
    ctx.moveTo(armStartX, armStartY);
    ctx.lineTo(jointX, jointY);
    ctx.stroke();

    // Brass collar
    ctx.save();
    ctx.translate(jointX + 90, jointY - 6);
    ctx.rotate(Math.atan2(armStartY - tipY, armStartX - tipX));
    ctx.fillStyle = PALETTE.gold;
    ctx.fillRect(-10, -12, 22, 24);
    ctx.strokeRect(-10, -12, 22, 24);
    ctx.restore();

    // Needle nib block
    ctx.save();
    ctx.translate(tipX, tipY);
    ctx.rotate(Math.atan2(armStartY - tipY, armStartX - tipX));
    ctx.fillStyle = '#3b4252';
    ctx.fillRect(-4, -10, 24, 20);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-4, -10, 24, 20);
    ctx.fillStyle = PALETTE.goldLight;
    ctx.beginPath();
    ctx.moveTo(-4, -7);
    ctx.lineTo(-19, 0);
    ctx.lineTo(-4, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    tex.needsUpdate = true;
  }

  update(0);
  group.userData.update = update;
  return group;
}


// ---------------------------------------------------------------------------
// Device 2: Tactile Desk & Deckle-Edged Photo Reveal (Sepia -> Colorize)
// ---------------------------------------------------------------------------

export function createDecklePhotoFrame({ width = 10.5, height = 6.5, seed = 7 } = {}) {
  const rand = seededRand(seed);
  const pad = 0.55;
  const w = width + pad * 2;
  const h = height + pad * 2;

  return createInkPlane(w, h, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    ctx.fillStyle = 'rgba(30, 18, 10, 0.30)';
    ctx.fillRect(22, 24, pw - 36, ph - 36);

    ctx.fillStyle = PALETTE.cream;
    ctx.beginPath();
    const stepsX = 48;
    const stepsY = 30;
    const m = 18;
    ctx.moveTo(m, m);
    for (let i = 1; i <= stepsX; i++) ctx.lineTo(m + (i / stepsX) * (pw - m * 2), m + (rand() - 0.5) * 6);
    for (let i = 1; i <= stepsY; i++) ctx.lineTo(pw - m + (rand() - 0.5) * 6, m + (i / stepsY) * (ph - m * 2));
    for (let i = stepsX; i >= 0; i--) ctx.lineTo(m + (i / stepsX) * (pw - m * 2), ph - m + (rand() - 0.5) * 6);
    for (let i = stepsY; i >= 0; i--) ctx.lineTo(m + (rand() - 0.5) * 6, m + (i / stepsY) * (ph - m * 2));
    ctx.closePath();
    ctx.fill();
    inkStroke(ctx, 3, '#c7b599');
    ctx.stroke();
  }, { pxWidth: 1024, pxHeight: 640 });
}

export function createDeskBackdrop({ width = 28, height = 18 } = {}) {
  return createInkPlane(width, height, (ctx, pw, ph) => {
    const grad = ctx.createRadialGradient(pw * 0.5, ph * 0.5, 60, pw * 0.5, ph * 0.5, pw * 0.65);
    grad.addColorStop(0, PALETTE.woodLight);
    grad.addColorStop(1, PALETTE.woodDark);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, pw, ph);

    ctx.strokeStyle = 'rgba(45, 24, 12, 0.22)';
    ctx.lineWidth = 3;
    for (let y = 80; y < ph; y += 110) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(pw, y);
      ctx.stroke();
    }
  }, { pxWidth: 1024, pxHeight: 640, transparent: false });
}

export function createRoundGlassesProp({ size = 3.2 } = {}) {
  return createInkPlane(size, size * 0.6, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    const r = ph * 0.34;
    const cy = ph * 0.55;
    const lx = pw * 0.28;
    const rx = pw * 0.72;

    ctx.strokeStyle = 'rgba(20, 12, 6, 0.28)';
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(lx + 6, cy + 8, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(rx + 6, cy + 8, r, 0, Math.PI * 2); ctx.stroke();

    ctx.fillStyle = 'rgba(180, 235, 245, 0.28)';
    ctx.beginPath(); ctx.arc(lx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(rx, cy, r, 0, Math.PI * 2); ctx.fill();

    inkStroke(ctx, 10, PALETTE.gold);
    ctx.beginPath(); ctx.arc(lx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(rx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(lx + r, cy);
    ctx.quadraticCurveTo(pw * 0.5, cy - 22, rx - r, cy);
    ctx.stroke();

    inkStroke(ctx, 3, PALETTE.ink);
    ctx.beginPath(); ctx.arc(lx, cy, r + 4, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(rx, cy, r + 4, 0, Math.PI * 2); ctx.stroke();
  }, { pxWidth: 512, pxHeight: 300 });
}

// ---------------------------------------------------------------------------
// Device 3: 2.5D Layered Parallax Horizon + Detailed Vector Peaks
// ---------------------------------------------------------------------------

export function createParallaxHorizon({ mood = 'sunset', width = 26, height = 14 } = {}) {
  const group = new THREE.Group();

  // Plane 0: Luminous Sunset / Daylight Sky + Horizon Sun Glow
  const sky = createInkPlane(width * 1.4, height * 1.3, (ctx, pw, ph) => {
    const grad = ctx.createLinearGradient(0, 0, 0, ph);
    if (mood === 'sunset') {
      grad.addColorStop(0, PALETTE.skyIndigo);
      grad.addColorStop(0.38, PALETTE.skyMagenta);
      grad.addColorStop(0.72, PALETTE.skyCoral);
      grad.addColorStop(1, PALETTE.skyPeach);
    } else {
      grad.addColorStop(0, '#4ea8de');
      grad.addColorStop(0.6, '#ade8f4');
      grad.addColorStop(1, '#fff3d6');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, pw, ph);

    // Soft radiant sun halo near horizon
    const sunGrad = ctx.createRadialGradient(pw * 0.52, ph * 0.72, 20, pw * 0.52, ph * 0.72, pw * 0.42);
    sunGrad.addColorStop(0, 'rgba(255, 240, 190, 0.55)');
    sunGrad.addColorStop(1, 'rgba(255, 200, 140, 0.0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, pw, ph);
  }, { pxWidth: 1024, pxHeight: 512, transparent: false });
  sky.position.z = -12;
  group.add(sky);

  // Plane 1: Far Himalayan Giants with jagged snow caps
  const farPeaks = createInkPlane(width * 1.25, height * 0.78, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    const peaks = [
      { x: 0.14, h: 0.78, w: 0.22 },
      { x: 0.34, h: 0.62, w: 0.16 },
      { x: 0.52, h: 0.92, w: 0.26 },
      { x: 0.72, h: 0.66, w: 0.18 },
      { x: 0.88, h: 0.82, w: 0.22 },
    ];
    for (const p of peaks) {
      const cx = pw * p.x;
      const topY = ph * (1 - p.h);
      const hw = pw * p.w * 0.5;
      // Left cool shadow face
      ctx.fillStyle = PALETTE.mountainFarShadow;
      ctx.beginPath();
      ctx.moveTo(cx, topY);
      ctx.lineTo(cx - hw, ph);
      ctx.lineTo(cx - hw * 0.12, ph);
      ctx.lineTo(cx - hw * 0.04, topY + ph * 0.35);
      ctx.closePath();
      ctx.fill();
      // Right warm lit face
      ctx.fillStyle = PALETTE.mountainFarLit;
      ctx.beginPath();
      ctx.moveTo(cx, topY);
      ctx.lineTo(cx - hw * 0.04, topY + ph * 0.35);
      ctx.lineTo(cx - hw * 0.12, ph);
      ctx.lineTo(cx + hw, ph);
      ctx.closePath();
      ctx.fill();
      // Crisp snow cap
      ctx.fillStyle = PALETTE.cream;
      ctx.beginPath();
      ctx.moveTo(cx, topY);
      ctx.lineTo(cx - hw * 0.26, topY + ph * 0.17);
      ctx.lineTo(cx - hw * 0.08, topY + ph * 0.12);
      ctx.lineTo(cx + hw * 0.06, topY + ph * 0.19);
      ctx.lineTo(cx + hw * 0.28, topY + ph * 0.18);
      ctx.closePath();
      ctx.fill();
    }
  }, { pxWidth: 1280, pxHeight: 512 });
  farPeaks.position.set(0, -0.4, -8.5);
  group.add(farPeaks);

  // Plane 2: Foreground cel-shaded ridge with jagged crest & ink outlines
  const mainPeaks = createInkPlane(width * 1.15, height * 0.68, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    const rand = seededRand(101);
    const count = 9;
    for (let i = 0; i < count; i++) {
      const cx = (i + 0.5) * (pw / count);
      const peakH = ph * (0.48 + rand() * 0.40);
      const topY = ph - peakH;
      const hw = (pw / count) * 0.76;
      const ridgeMidX = cx + (rand() - 0.5) * 28;
      const ridgeMidY = topY + peakH * 0.45;

      // Shadow face (periwinkle-violet)
      ctx.fillStyle = PALETTE.mountainShadow;
      ctx.beginPath();
      ctx.moveTo(cx, topY);
      ctx.lineTo(cx - hw, ph);
      ctx.lineTo(cx + 8, ph);
      ctx.lineTo(ridgeMidX, ridgeMidY);
      ctx.closePath();
      ctx.fill();

      // Sunlit face (warm golden cream)
      ctx.fillStyle = PALETTE.mountainLit;
      ctx.beginPath();
      ctx.moveTo(cx, topY);
      ctx.lineTo(ridgeMidX, ridgeMidY);
      ctx.lineTo(cx + 6, ph);
      ctx.lineTo(cx + hw, ph);
      ctx.closePath();
      ctx.fill();

      // Ink outlines + ridge line
      inkStroke(ctx, 4, PALETTE.ink);
      ctx.beginPath();
      ctx.moveTo(cx - hw, ph);
      ctx.lineTo(cx, topY);
      ctx.lineTo(cx + hw, ph);
      ctx.stroke();

      inkStroke(ctx, 2.5, PALETTE.inkSoft);
      ctx.beginPath();
      ctx.moveTo(cx, topY);
      ctx.lineTo(ridgeMidX, ridgeMidY);
      ctx.lineTo(cx + 6, ph);
      ctx.stroke();
    }
  }, { pxWidth: 1280, pxHeight: 512 });
  mainPeaks.position.set(0, -1.0, -5.0);
  group.add(mainPeaks);

  // Plane 3: Layered teal-indigo hills with pine silhouettes
  const hills = createInkPlane(width * 1.15, height * 0.40, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);

    // Mid hill
    ctx.fillStyle = PALETTE.hillTeal;
    ctx.beginPath();
    ctx.moveTo(0, ph);
    ctx.lineTo(0, ph * 0.38);
    ctx.bezierCurveTo(pw * 0.30, ph * 0.12, pw * 0.55, ph * 0.55, pw, ph * 0.25);
    ctx.lineTo(pw, ph);
    ctx.closePath();
    ctx.fill();

    // Front hill
    ctx.fillStyle = PALETTE.hillFront;
    ctx.beginPath();
    ctx.moveTo(0, ph);
    ctx.lineTo(0, ph * 0.58);
    ctx.bezierCurveTo(pw * 0.25, ph * 0.30, pw * 0.55, ph * 0.72, pw * 0.78, ph * 0.42);
    ctx.bezierCurveTo(pw * 0.90, ph * 0.30, pw * 0.96, ph * 0.50, pw, ph * 0.48);
    ctx.lineTo(pw, ph);
    ctx.closePath();
    ctx.fill();
    inkStroke(ctx, 3.5, PALETTE.ink);
    ctx.stroke();

    // Subtle pine silhouettes along ridge
    ctx.fillStyle = PALETTE.hillFront;
    for (let x = 60; x < pw - 60; x += 95) {
      const y = ph * 0.50 + Math.sin(x * 0.01) * 18;
      ctx.beginPath();
      ctx.moveTo(x, y - 34);
      ctx.lineTo(x - 14, y);
      ctx.lineTo(x + 14, y);
      ctx.closePath();
      ctx.fill();
    }
  }, { pxWidth: 1280, pxHeight: 340 });
  hills.position.set(0, -3.5, -2.0);
  group.add(hills);

  // Luminous wispy clouds (two parallax speeds)
  const cloudsFar = createInkPlane(width * 1.2, 2.8, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    ctx.strokeStyle = 'rgba(255, 224, 195, 0.48)';
    ctx.lineCap = 'round';
    for (const [x, y, len, lw] of [[90, 75, 260, 12], [480, 130, 340, 14], [890, 68, 250, 10]]) {
      ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y + 6); ctx.stroke();
    }
  }, { pxWidth: 1280, pxHeight: 200 });
  cloudsFar.position.set(0, 3.6, -6.8);
  group.add(cloudsFar);

  const cloudsNear = createInkPlane(width * 1.2, 2.4, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    ctx.fillStyle = 'rgba(255, 238, 214, 0.28)';
    for (const [cx, cy, rx, ry] of [[240, 100, 110, 26], [780, 80, 135, 30], [1100, 125, 95, 22]]) {
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }
  }, { pxWidth: 1280, pxHeight: 200 });
  cloudsNear.position.set(0, 2.9, -6.2);
  group.add(cloudsNear);

  // Floating sunlit dust motes
  const motes = [];
  for (let i = 0; i < 8; i++) {
    const mote = createInkPlane(0.18, 0.18, (ctx, pw, ph) => {
      ctx.clearRect(0, 0, pw, ph);
      ctx.fillStyle = 'rgba(255, 244, 196, 0.78)';
      ctx.beginPath(); ctx.arc(pw / 2, ph / 2, pw * 0.35, 0, Math.PI * 2); ctx.fill();
    }, { pxWidth: 32, pxHeight: 32 });
    mote.position.set(-7 + i * 2.0, -1.5 + (i % 3) * 1.4, -2.5);
    group.add(mote);
    motes.push(mote);
  }

  // Animated birds (wrap seamlessly across width)
  const birds = [];
  for (let i = 0; i < 5; i++) {
    const bird = createInkPlane(0.62, 0.42, (ctx, pw, ph) => {
      ctx.clearRect(0, 0, pw, ph);
      inkStroke(ctx, 7, PALETTE.ink);
      ctx.beginPath();
      ctx.moveTo(12, ph * 0.6);
      ctx.quadraticCurveTo(pw * 0.3, ph * 0.15, pw * 0.5, ph * 0.55);
      ctx.quadraticCurveTo(pw * 0.7, ph * 0.15, pw - 12, ph * 0.6);
      ctx.stroke();
    }, { pxWidth: 128, pxHeight: 96 });
    bird.position.set(-4 + i * 0.8, 1.2 + (i % 2) * 0.45, -3.5);
    group.add(bird);
    birds.push(bird);
  }

  group.userData.update = (t) => {
    cloudsFar.position.x = ((t * 0.18) % 4) - 2;
    cloudsNear.position.x = -((t * 0.28) % 4) + 2;
    farPeaks.position.x = Math.sin(t * 0.08) * 0.15;
    birds.forEach((b, idx) => {
      const span = 18;
      b.position.x = ((-6 + idx * 1.2 + t * 0.75) % span) - span * 0.5;
      b.position.y = 1.2 + (idx % 3) * 0.42 + Math.sin(t * 5 + idx * 1.4) * 0.14;
      b.scale.y = 0.55 + Math.abs(Math.sin(t * 8 + idx)) * 0.65;
    });
    motes.forEach((m, idx) => {
      m.position.y = -1.2 + (idx % 3) * 1.3 + Math.sin(t * 1.1 + idx) * 0.35;
      m.position.x = -7 + idx * 2.0 + Math.cos(t * 0.7 + idx) * 0.4;
    });
  };

  return group;
}


// ---------------------------------------------------------------------------
// Device 4: Dramatic Window-Light Cast Shadow Hall (Luminous Ivory & Ruby)
// ---------------------------------------------------------------------------

export function createWindowShadowHall({ width = 18, height = 10 } = {}) {
  const group = new THREE.Group();

  const wall = createInkPlane(width, height, (ctx, pw, ph) => {
    // Bright warm ivory neoclassical wall
    ctx.fillStyle = '#f5ecd8';
    ctx.fillRect(0, 0, pw, ph);

    // Wainscoting + gold trim
    ctx.fillStyle = '#d4c3a3';
    ctx.fillRect(0, ph * 0.72, pw, ph * 0.28);
    ctx.fillStyle = PALETTE.gold;
    ctx.fillRect(0, ph * 0.71, pw, 8);

    // 4 Rich Ruby-Crimson damask panels
    const panels = 4;
    const margin = 70;
    const panelW = (pw - margin * (panels + 1)) / panels;
    for (let i = 0; i < panels; i++) {
      const px = margin + i * (panelW + margin);
      ctx.fillStyle = PALETTE.crimson;
      ctx.fillRect(px, 60, panelW, ph * 0.61);

      // Subtle damask diamond motif
      ctx.strokeStyle = 'rgba(255, 225, 105, 0.18)';
      ctx.lineWidth = 2;
      for (let gx = px + 36; gx < px + panelW - 20; gx += 52) {
        for (let gy = 95; gy < ph * 0.66; gy += 64) {
          ctx.beginPath();
          ctx.moveTo(gx, gy - 14);
          ctx.lineTo(gx + 12, gy);
          ctx.lineTo(gx, gy + 14);
          ctx.lineTo(gx - 12, gy);
          ctx.closePath();
          ctx.stroke();
        }
      }

      inkStroke(ctx, 6, PALETTE.gold);
      ctx.strokeRect(px, 60, panelW, ph * 0.61);
      inkStroke(ctx, 2.5, PALETTE.ink);
      ctx.strokeRect(px - 3, 57, panelW + 6, ph * 0.61 + 6);
    }

    // Fluted pilasters between panels
    for (let i = 0; i <= panels; i++) {
      const cx = margin * 0.5 + i * (panelW + margin);
      ctx.fillStyle = '#fff9eb';
      ctx.fillRect(cx - 14, 42, 28, ph * 0.68);
      inkStroke(ctx, 2, PALETTE.inkSoft);
      ctx.strokeRect(cx - 14, 42, 28, ph * 0.68);
      ctx.fillStyle = PALETTE.gold;
      ctx.fillRect(cx - 18, 34, 36, 12);
      ctx.fillRect(cx - 18, ph * 0.69, 36, 12);
    }

    // Bright checkered marble floor (ivory & slate-teal)
    const floorY = ph * 0.76;
    const cols = 14;
    const tileW = pw / cols;
    const tileH = (ph - floorY) / 3;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#fff9eb' : '#7b8fa1';
        ctx.fillRect(c * tileW, floorY + r * tileH, tileW + 1, tileH + 1);
      }
    }

    // Royal crimson carpet runner with gold border
    ctx.fillStyle = PALETTE.crimsonLit;
    ctx.beginPath();
    ctx.moveTo(pw * 0.36, floorY);
    ctx.lineTo(pw * 0.64, floorY);
    ctx.lineTo(pw * 0.74, ph);
    ctx.lineTo(pw * 0.26, ph);
    ctx.closePath();
    ctx.fill();
    inkStroke(ctx, 5, PALETTE.gold);
    ctx.stroke();
  }, { pxWidth: 1280, pxHeight: 720, transparent: false });
  wall.position.z = -3;
  group.add(wall);

  // Warm golden window-light beam & looming silhouette shadow
  const shadowOverlay = createInkPlane(width * 0.45, height * 0.92, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    ctx.fillStyle = 'rgba(255, 240, 180, 0.42)';
    ctx.beginPath();
    ctx.moveTo(pw * 0.08, ph);
    ctx.lineTo(pw * 0.08, ph * 0.25);
    ctx.arc(pw * 0.5, ph * 0.25, pw * 0.42, Math.PI, 0);
    ctx.lineTo(pw * 0.92, ph);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(42, 26, 46, 0.42)';
    ctx.beginPath();
    ctx.arc(pw * 0.48, ph * 0.28, pw * 0.09, 0, Math.PI * 2);
    ctx.moveTo(pw * 0.44, ph * 0.19);
    ctx.lineTo(pw * 0.48, ph * 0.05);
    ctx.lineTo(pw * 0.53, ph * 0.19);
    ctx.moveTo(pw * 0.25, ph);
    ctx.lineTo(pw * 0.30, ph * 0.40);
    ctx.lineTo(pw * 0.66, ph * 0.40);
    ctx.lineTo(pw * 0.72, ph);
    ctx.closePath();
    ctx.fill();
  }, { pxWidth: 512, pxHeight: 720 });
  shadowOverlay.position.set(2.4, -0.2, -2.85);
  group.add(shadowOverlay);

  group.userData.updateShadow = (t) => {
    shadowOverlay.position.x = 2.3 + Math.sin(t * 0.6) * 0.15;
    shadowOverlay.scale.x = 1.0 + Math.sin(t * 0.8) * 0.025;
  };

  return group;
}


// ---------------------------------------------------------------------------
// Detailed Newari Pagoda & Durbar Square Backdrop
// ---------------------------------------------------------------------------

export function createPagodaFacade({ width = 15, height = 8.5 } = {}) {
  const group = new THREE.Group();

  // Layer 0: Luminous sky backdrop
  const sky = createInkPlane(width, height, (ctx, pw, ph) => {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, ph * 0.85);
    skyGrad.addColorStop(0, '#72bfe3');
    skyGrad.addColorStop(0.65, '#c4e7f2');
    skyGrad.addColorStop(1, '#fff3d6');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, pw, ph);
  }, { pxWidth: 1024, pxHeight: 512, transparent: false });
  sky.position.z = -0.06;
  group.add(sky);

  // Layer 1: Drifting clouds + flying birds in sky
  const clouds = createInkPlane(width * 1.15, height * 0.35, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    ctx.fillStyle = 'rgba(255, 252, 242, 0.75)';
    for (const [cx, cy, rx, ry] of [[220, 90, 95, 28], [280, 82, 65, 22], [720, 70, 110, 30], [1080, 110, 85, 24]]) {
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }
  }, { pxWidth: 1280, pxHeight: 256 });
  clouds.position.set(0, height * 0.30, -0.04);
  group.add(clouds);

  const birds = [];
  for (let i = 0; i < 4; i++) {
    const bird = createInkPlane(0.48, 0.32, (ctx, pw, ph) => {
      ctx.clearRect(0, 0, pw, ph);
      inkStroke(ctx, 6, PALETTE.ink);
      ctx.beginPath();
      ctx.moveTo(10, ph * 0.6);
      ctx.quadraticCurveTo(pw * 0.3, ph * 0.15, pw * 0.5, ph * 0.55);
      ctx.quadraticCurveTo(pw * 0.7, ph * 0.15, pw - 10, ph * 0.6);
      ctx.stroke();
    }, { pxWidth: 128, pxHeight: 96 });
    bird.position.set(-3.5 + i * 0.65, height * 0.33 + (i % 2) * 0.35, -0.02);
    group.add(bird);
    birds.push(bird);
  }

  // Layer 2: Transparent-sky buildings, pagoda, and stone courtyard
  const architecture = createInkPlane(width, height, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);

    // Brick buildings with sunlit coral-terracotta & Newari lattice windows
    const bldgW = pw * 0.28;
    for (const bx of [pw * 0.04, pw * 0.36, pw * 0.68]) {
      ctx.fillStyle = PALETTE.terracotta;
      ctx.fillRect(bx, ph * 0.24, bldgW, ph * 0.59);
      // Sunlit right edge highlight
      ctx.fillStyle = PALETTE.terracottaLit;
      ctx.fillRect(bx + bldgW - 22, ph * 0.24, 22, ph * 0.59);

      // Subtle brick course lines
      ctx.strokeStyle = 'rgba(130, 45, 30, 0.28)';
      ctx.lineWidth = 1.5;
      for (let by = ph * 0.28; by < ph * 0.80; by += 24) {
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + bldgW, by); ctx.stroke();
      }

      inkStroke(ctx, 3.5);
      ctx.strokeRect(bx, ph * 0.24, bldgW, ph * 0.59);

      // Terracotta roof with tile ridges
      ctx.fillStyle = PALETTE.terracottaDark;
      ctx.beginPath();
      ctx.moveTo(bx - 18, ph * 0.25);
      ctx.lineTo(bx + 18, ph * 0.14);
      ctx.lineTo(bx + bldgW - 18, ph * 0.14);
      ctx.lineTo(bx + bldgW + 18, ph * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Carved Newari lattice windows (Aankhijhyal)
      for (let c = 0; c < 3; c++) {
        const wx = bx + 30 + c * (bldgW * 0.30);
        const wy = ph * 0.33;
        ctx.fillStyle = PALETTE.woodDesk;
        ctx.fillRect(wx - 4, wy - 4, 56, 70);
        ctx.fillStyle = '#33221a';
        ctx.fillRect(wx + 4, wy + 4, 40, 54);
        // Lattice crossbars
        inkStroke(ctx, 2, PALETTE.woodLight);
        ctx.beginPath();
        ctx.moveTo(wx + 24, wy + 4); ctx.lineTo(wx + 24, wy + 58);
        ctx.moveTo(wx + 4, wy + 31); ctx.lineTo(wx + 44, wy + 31);
        ctx.stroke();
        inkStroke(ctx, 2.5);
        ctx.strokeRect(wx - 4, wy - 4, 56, 70);
      }

      // Ground-floor shopfront stalls with colorful awnings
      ctx.fillStyle = PALETTE.turquoise;
      ctx.fillRect(bx + 18, ph * 0.64, bldgW - 36, 18);
      inkStroke(ctx, 2.5);
      ctx.strokeRect(bx + 18, ph * 0.64, bldgW - 36, 18);
    }

    // Center 3-tier Newari Pagoda Temple
    const cx = pw * 0.58;
    const tiers = [
      { y: 0.60, w: 270, h: 92 },
      { y: 0.43, w: 205, h: 76 },
      { y: 0.28, w: 148, h: 64 },
    ];
    // Stepped brick plinth
    ctx.fillStyle = '#d9b99b';
    ctx.fillRect(cx - 155, ph * 0.74, 310, ph * 0.09);
    inkStroke(ctx, 3);
    ctx.strokeRect(cx - 155, ph * 0.74, 310, ph * 0.09);

    for (const tier of tiers) {
      const ty = ph * tier.y;
      ctx.fillStyle = PALETTE.crimsonLit;
      ctx.fillRect(cx - tier.w * 0.35, ty, tier.w * 0.7, tier.h);
      ctx.strokeRect(cx - tier.w * 0.35, ty, tier.w * 0.7, tier.h);

      // Sloped pagoda roof with gold trim
      ctx.fillStyle = PALETTE.terracottaDark;
      ctx.beginPath();
      ctx.moveTo(cx - tier.w * 0.56, ty + 8);
      ctx.lineTo(cx - tier.w * 0.36, ty - 28);
      ctx.lineTo(cx + tier.w * 0.36, ty - 28);
      ctx.lineTo(cx + tier.w * 0.56, ty + 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Gold eave trim
      inkStroke(ctx, 3, PALETTE.gold);
      ctx.beginPath();
      ctx.moveTo(cx - tier.w * 0.56, ty + 8);
      ctx.lineTo(cx + tier.w * 0.56, ty + 8);
      ctx.stroke();
      inkStroke(ctx, 3);
    }

    // Golden Gajur spire
    ctx.fillStyle = PALETTE.goldLight;
    ctx.beginPath();
    ctx.moveTo(cx - 18, ph * 0.23);
    ctx.lineTo(cx, ph * 0.09);
    ctx.lineTo(cx + 18, ph * 0.23);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sunlit stone courtyard floor with paving lines
    ctx.fillStyle = '#e8d5b5';
    ctx.fillRect(0, ph * 0.83, pw, ph * 0.17);
    ctx.strokeStyle = 'rgba(92, 62, 46, 0.25)';
    ctx.lineWidth = 2;
    for (let sx = 0; sx < pw; sx += 90) {
      ctx.beginPath(); ctx.moveTo(sx, ph * 0.83); ctx.lineTo(sx - 40, ph); ctx.stroke();
    }
    inkStroke(ctx, 3);
    ctx.beginPath(); ctx.moveTo(0, ph * 0.83); ctx.lineTo(pw, ph * 0.83); ctx.stroke();
  }, { pxWidth: 1280, pxHeight: 720, transparent: true });
  architecture.position.z = 0;
  group.add(architecture);

  group.userData.update = (t) => {
    clouds.position.x = Math.sin(t * 0.25) * 0.65;
    birds.forEach((b, idx) => {
      b.position.x = ((-4.5 + idx * 0.9 + t * 0.8) % 10) - 5;
      b.position.y = height * 0.32 + (idx % 2) * 0.3 + Math.sin(t * 6 + idx) * 0.1;
      b.scale.y = 0.55 + Math.abs(Math.sin(t * 8 + idx)) * 0.6;
    });
  };

  return group;
}

// ---------------------------------------------------------------------------
// Real-World Landmark Library (Authentic Silhouettes & Proportions)
// ---------------------------------------------------------------------------

/**
 * Render an authentic real-world landmark in 2.5D ink-outlined vector style.
 * Supported built-ins: 'pashupatinath', 'eiffel-tower', 'singha-durbar'
 * (falls back to 'pashupatinath' or custom drawFn).
 */
export function createLandmark(name = 'pashupatinath', { width = 12, height = 8 } = {}) {
  const key = String(name).toLowerCase().trim();
  const group = new THREE.Group();

  // Animated sky behind landmark
  const sky = createInkPlane(width, height, (ctx, pw, ph) => {
    const grad = ctx.createLinearGradient(0, 0, 0, ph * 0.85);
    grad.addColorStop(0, '#6ec1e4');
    grad.addColorStop(0.6, '#bce4f5');
    grad.addColorStop(1, '#fff2d6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, pw, ph);
  }, { pxWidth: 1024, pxHeight: 640, transparent: false });
  sky.position.z = -0.06;
  group.add(sky);

  const clouds = createInkPlane(width * 1.15, height * 0.35, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    ctx.fillStyle = 'rgba(255, 252, 245, 0.78)';
    for (const [cx, cy, rx, ry] of [[210, 95, 90, 26], [760, 75, 115, 30], [1080, 115, 85, 22]]) {
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }
  }, { pxWidth: 1280, pxHeight: 256 });
  clouds.position.set(0, height * 0.30, -0.04);
  group.add(clouds);

  const birds = [];
  for (let i = 0; i < 3; i++) {
    const bird = createInkPlane(0.46, 0.30, (ctx, pw, ph) => {
      ctx.clearRect(0, 0, pw, ph);
      inkStroke(ctx, 6, PALETTE.ink);
      ctx.beginPath();
      ctx.moveTo(10, ph * 0.6);
      ctx.quadraticCurveTo(pw * 0.3, ph * 0.15, pw * 0.5, ph * 0.55);
      ctx.quadraticCurveTo(pw * 0.7, ph * 0.15, pw - 10, ph * 0.6);
      ctx.stroke();
    }, { pxWidth: 128, pxHeight: 96 });
    bird.position.set(-3 + i * 0.8, height * 0.33 + (i % 2) * 0.3, -0.02);
    group.add(bird);
    birds.push(bird);
  }

  const structure = createInkPlane(width, height, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    const cx = pw * 0.5;

    if (key.includes('eiffel')) {
      // --- EIFFEL TOWER (Open-lattice wrought-iron legs, scalloped arch, 3 decks, Parisian trees) ---
      // Champ de Mars lawn, gravel promenade & Haussmann tree silhouettes
      ctx.fillStyle = PALETTE.foliage;
      ctx.fillRect(0, ph * 0.84, pw, ph * 0.16);
      ctx.fillStyle = PALETTE.foliageDark;
      for (const tx of [pw * 0.10, pw * 0.18, pw * 0.25, pw * 0.75, pw * 0.82, pw * 0.90]) {
        ctx.beginPath(); ctx.arc(tx, ph * 0.82, 46, Math.PI, 0); ctx.fill();
        inkStroke(ctx, 2.5); ctx.stroke();
      }
      ctx.fillStyle = '#f2e4c9';
      ctx.beginPath();
      ctx.moveTo(cx - 210, ph * 0.84);
      ctx.lineTo(cx + 210, ph * 0.84);
      ctx.lineTo(cx + 290, ph);
      ctx.lineTo(cx - 290, ph);
      ctx.closePath();
      ctx.fill();
      inkStroke(ctx, 2.5); ctx.stroke();

      const topY = ph * 0.07;
      const d3Y = ph * 0.21;
      const d2Y = ph * 0.46;
      const d1Y = ph * 0.67;
      const baseY = ph * 0.86;
      const ironLit = '#a88368';
      const ironMid = '#7d5c49';
      const ironDark = '#4a352a';

      // Helper to draw an open-lattice girder between two left/right edge curves
      const drawTrussBand = (yTop, hwTop, yBot, hwBot, steps, fillCol) => {
        // Outer & inner leg strips (leaving sky visible in center!)
        const stripWTop = Math.max(10, hwTop * 0.34);
        const stripWBot = Math.max(14, hwBot * 0.34);
        ctx.fillStyle = fillCol;
        inkStroke(ctx, 3);
        // Left leg
        ctx.beginPath();
        ctx.moveTo(cx - hwTop, yTop);
        ctx.lineTo(cx - hwTop + stripWTop, yTop);
        ctx.lineTo(cx - hwBot + stripWBot, yBot);
        ctx.lineTo(cx - hwBot, yBot);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        // Right leg (shaded)
        ctx.fillStyle = ironMid;
        ctx.beginPath();
        ctx.moveTo(cx + hwTop - stripWTop, yTop);
        ctx.lineTo(cx + hwTop, yTop);
        ctx.lineTo(cx + hwBot, yBot);
        ctx.lineTo(cx + hwBot - stripWBot, yBot);
        ctx.closePath();
        ctx.fill(); ctx.stroke();

        // X-bracing inside each leg + delicate center cross-ties
        inkStroke(ctx, 2, ironDark);
        for (let i = 0; i < steps; i++) {
          const u0 = i / steps;
          const u1 = (i + 1) / steps;
          const yy0 = yTop + (yBot - yTop) * u0;
          const yy1 = yTop + (yBot - yTop) * u1;
          const o0 = hwTop + (hwBot - hwTop) * u0;
          const o1 = hwTop + (hwBot - hwTop) * u1;
          const in0 = o0 - (stripWTop + (stripWBot - stripWTop) * u0);
          const in1 = o1 - (stripWTop + (stripWBot - stripWTop) * u1);
          ctx.beginPath();
          // Left leg X
          ctx.moveTo(cx - o0, yy0); ctx.lineTo(cx - in1, yy1);
          ctx.moveTo(cx - in0, yy0); ctx.lineTo(cx - o1, yy1);
          // Right leg X
          ctx.moveTo(cx + o0, yy0); ctx.lineTo(cx + in1, yy1);
          ctx.moveTo(cx + in0, yy0); ctx.lineTo(cx + o1, yy1);
          ctx.stroke();
        }
      };

      // Base -> 1st Deck (4 splayed legs + ornate scalloped arch)
      drawTrussBand(d1Y, 102, baseY, 198, 5, ironLit);
      // Decorative iron arch under 1st deck
      inkStroke(ctx, 8, ironMid);
      ctx.beginPath();
      ctx.arc(cx, baseY + 12, 134, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      inkStroke(ctx, 2.5, ironDark);
      ctx.stroke();

      // 1st Deck -> 2nd Deck
      drawTrussBand(d2Y, 56, d1Y, 96, 6, ironLit);

      // 2nd Deck -> 3rd Deck (tapered shaft with fine X-lattice)
      ctx.fillStyle = ironLit;
      ctx.beginPath();
      ctx.moveTo(cx - 18, d3Y);
      ctx.lineTo(cx + 18, d3Y);
      ctx.lineTo(cx + 50, d2Y);
      ctx.lineTo(cx - 50, d2Y);
      ctx.closePath();
      ctx.fill();
      inkStroke(ctx, 3); ctx.stroke();
      inkStroke(ctx, 1.8, ironDark);
      for (let i = 0; i < 8; i++) {
        const u0 = i / 8, u1 = (i + 1) / 8;
        const y0 = d3Y + (d2Y - d3Y) * u0, y1 = d3Y + (d2Y - d3Y) * u1;
        const w0 = 18 + 32 * u0, w1 = 18 + 32 * u1;
        ctx.beginPath();
        ctx.moveTo(cx - w0, y0); ctx.lineTo(cx + w1, y1);
        ctx.moveTo(cx + w0, y0); ctx.lineTo(cx - w1, y1);
        ctx.stroke();
      }

      // 3 Detailed Observation Decks with railings & window slits
      for (const [dy, dw, dh] of [[d1Y - 8, 224, 22], [d2Y - 7, 124, 18], [d3Y - 6, 48, 16]]) {
        ctx.fillStyle = ironLit;
        ctx.fillRect(cx - dw * 0.5, dy, dw, dh);
        // Upper parapet railing
        ctx.fillStyle = '#c49b7d';
        ctx.fillRect(cx - dw * 0.52, dy - 6, dw * 1.04, 7);
        inkStroke(ctx, 2.5);
        ctx.strokeRect(cx - dw * 0.5, dy, dw, dh);
        ctx.strokeRect(cx - dw * 0.52, dy - 6, dw * 1.04, 7);
        // Observation window slits
        ctx.fillStyle = ironDark;
        for (let wx = cx - dw * 0.42; wx < cx + dw * 0.40; wx += 14) {
          ctx.fillRect(wx, dy + 5, 7, dh - 10);
        }
      }

      // Top cupola & broadcast spire
      ctx.fillStyle = ironMid;
      ctx.beginPath();
      ctx.arc(cx, d3Y - 12, 14, Math.PI, 0);
      ctx.fill(); inkStroke(ctx, 2.5); ctx.stroke();
      inkStroke(ctx, 4.5, PALETTE.ink);
      ctx.beginPath();
      ctx.moveTo(cx, d3Y - 26);
      ctx.lineTo(cx, topY - 10);
      ctx.stroke();
    } else if (key.includes('singha') || key.includes('palace')) {
      // --- SINGHA DURBAR (Neoclassical white colonnade, arched windows, balustrade, fountain) ---
      ctx.fillStyle = PALETTE.foliage;
      ctx.fillRect(0, ph * 0.78, pw, ph * 0.22);
      // Facade wings + balustrade parapet
      ctx.fillStyle = PALETTE.cream;
      ctx.fillRect(pw * 0.08, ph * 0.36, pw * 0.84, ph * 0.42);
      inkStroke(ctx, 3);
      ctx.strokeRect(pw * 0.08, ph * 0.36, pw * 0.84, ph * 0.42);
      // Wing arched windows
      for (const side of [-1, 1]) {
        for (let w = 0; w < 4; w++) {
          const wx = cx + side * (210 + w * 78);
          for (const wy of [ph * 0.42, ph * 0.60]) {
            ctx.fillStyle = '#364958';
            ctx.fillRect(wx - 14, wy, 28, 46);
            inkStroke(ctx, 2);
            ctx.strokeRect(wx - 14, wy, 28, 46);
          }
        }
      }
      // Central portico & pediment
      ctx.fillStyle = '#ede3cf';
      ctx.fillRect(cx - 150, ph * 0.30, 300, ph * 0.48);
      ctx.strokeRect(cx - 150, ph * 0.30, 300, ph * 0.48);
      ctx.fillStyle = PALETTE.cream;
      ctx.beginPath();
      ctx.moveTo(cx - 170, ph * 0.30);
      ctx.lineTo(cx, ph * 0.16);
      ctx.lineTo(cx + 170, ph * 0.30);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      for (let i = -2; i <= 2; i++) {
        ctx.fillStyle = PALETTE.cream;
        ctx.fillRect(cx + i * 56 - 10, ph * 0.30, 20, ph * 0.48);
        ctx.strokeRect(cx + i * 56 - 10, ph * 0.30, 20, ph * 0.48);
      }
      ctx.fillStyle = PALETTE.goldLight;
      ctx.beginPath(); ctx.arc(cx, ph * 0.13, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else {
      // --- PASHUPATINATH TEMPLE (Detailed 2-tier golden pagoda, Bagmati ghats, Nandi, shrines, struts) ---
      // Shimmering Bagmati River + ripples
      const riverGrad = ctx.createLinearGradient(0, ph * 0.84, 0, ph);
      riverGrad.addColorStop(0, '#3e9cb8');
      riverGrad.addColorStop(1, '#226b87');
      ctx.fillStyle = riverGrad;
      ctx.fillRect(0, ph * 0.84, pw, ph * 0.16);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 2.5;
      for (const [rx, ry, rw] of [[140, ph * 0.89, 120], [420, ph * 0.94, 160], [820, ph * 0.90, 140], [1040, ph * 0.95, 110]]) {
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + rw, ry); ctx.stroke();
      }

      // Stone Aryaghat terrace & descending ghat steps
      ctx.fillStyle = '#e0cba8';
      ctx.fillRect(pw * 0.08, ph * 0.72, pw * 0.84, ph * 0.13);
      inkStroke(ctx, 3);
      ctx.strokeRect(pw * 0.08, ph * 0.72, pw * 0.84, ph * 0.13);
      // Ghat stairs
      ctx.fillStyle = '#c9b089';
      for (let s = 0; s < 4; s++) {
        ctx.fillRect(pw * 0.14, ph * (0.74 + s * 0.025), pw * 0.72, ph * 0.025);
        ctx.strokeRect(pw * 0.14, ph * (0.74 + s * 0.025), pw * 0.72, ph * 0.025);
      }

      // Flanking small stone Shikhara shrines along the ghat
      for (const sx of [pw * 0.19, pw * 0.81]) {
        ctx.fillStyle = '#d4be9e';
        ctx.fillRect(sx - 34, ph * 0.60, 68, ph * 0.12);
        ctx.strokeRect(sx - 34, ph * 0.60, 68, ph * 0.12);
        ctx.beginPath();
        ctx.moveTo(sx - 38, ph * 0.60);
        ctx.quadraticCurveTo(sx - 20, ph * 0.48, sx, ph * 0.44);
        ctx.quadraticCurveTo(sx + 20, ph * 0.48, sx + 38, ph * 0.60);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = PALETTE.goldLight;
        ctx.beginPath(); ctx.arc(sx, ph * 0.43, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }

      // Stepped brick sanctum plinth
      ctx.fillStyle = PALETTE.terracotta;
      ctx.fillRect(cx - 178, ph * 0.61, 356, ph * 0.11);
      ctx.strokeRect(cx - 178, ph * 0.61, 356, ph * 0.11);

      // Lower sanctum walls with brick courses & silver/gold doorway + Torana arch
      ctx.fillStyle = PALETTE.crimsonLit;
      ctx.fillRect(cx - 124, ph * 0.44, 248, ph * 0.17);
      ctx.strokeStyle = 'rgba(110, 20, 20, 0.35)';
      ctx.lineWidth = 1.5;
      for (let by = ph * 0.47; by < ph * 0.60; by += 14) {
        ctx.beginPath(); ctx.moveTo(cx - 124, by); ctx.lineTo(cx + 124, by); ctx.stroke();
      }
      inkStroke(ctx, 3);
      ctx.strokeRect(cx - 124, ph * 0.44, 248, ph * 0.17);

      // Ornate Golden Torana & Sanctuary Door
      ctx.fillStyle = PALETTE.goldLight;
      ctx.fillRect(cx - 32, ph * 0.49, 64, ph * 0.12);
      ctx.strokeRect(cx - 32, ph * 0.49, 64, ph * 0.12);
      ctx.fillStyle = '#3b1c12';
      ctx.fillRect(cx - 20, ph * 0.51, 40, ph * 0.10);
      ctx.fillStyle = PALETTE.gold;
      ctx.beginPath();
      ctx.arc(cx, ph * 0.49, 32, Math.PI, 0);
      ctx.closePath();
      ctx.fill(); ctx.stroke();

      // Carved wooden roof struts (Tundal) under lower roof
      inkStroke(ctx, 4, PALETTE.woodDark);
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * 32, ph * 0.49);
        ctx.lineTo(cx + i * 44, ph * 0.44);
        ctx.stroke();
      }

      // Two signature golden-gilded pagoda roofs with hanging bells
      for (const [ry, rw, rh] of [[ph * 0.44, 360, 58], [ph * 0.27, 244, 50]]) {
        // Left sunlit gold slope, right warm amber-gold
        ctx.fillStyle = PALETTE.goldLight;
        ctx.beginPath();
        ctx.moveTo(cx - rw * 0.56, ry + 8);
        ctx.lineTo(cx - rw * 0.34, ry - rh);
        ctx.lineTo(cx, ry - rh);
        ctx.lineTo(cx, ry + 8);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = PALETTE.brass;
        ctx.beginPath();
        ctx.moveTo(cx, ry - rh);
        ctx.lineTo(cx + rw * 0.34, ry - rh);
        ctx.lineTo(cx + rw * 0.56, ry + 8);
        ctx.lineTo(cx, ry + 8);
        ctx.closePath();
        ctx.fill();

        inkStroke(ctx, 3.5);
        ctx.beginPath();
        ctx.moveTo(cx - rw * 0.56, ry + 8);
        ctx.lineTo(cx - rw * 0.34, ry - rh);
        ctx.lineTo(cx + rw * 0.34, ry - rh);
        ctx.lineTo(cx + rw * 0.56, ry + 8);
        ctx.closePath();
        ctx.stroke();

        // Hanging bells along eaves
        ctx.fillStyle = PALETTE.goldLight;
        for (let bx = cx - rw * 0.48; bx <= cx + rw * 0.48; bx += 36) {
          ctx.beginPath(); ctx.arc(bx, ry + 13, 4.5, 0, Math.PI * 2); ctx.fill();
        }

        // Upper tier wall
        if (ry > ph * 0.30) {
          ctx.fillStyle = PALETTE.terracotta;
          ctx.fillRect(cx - 84, ph * 0.28, 168, ph * 0.11);
          inkStroke(ctx, 3);
          ctx.strokeRect(cx - 84, ph * 0.28, 168, ph * 0.11);
        }
      }

      // Golden Nandi Bull silhouette on stone pedestal in front
      ctx.fillStyle = '#e0cba8';
      ctx.fillRect(cx - 110, ph * 0.68, 56, ph * 0.04);
      inkStroke(ctx, 2.5);
      ctx.strokeRect(cx - 110, ph * 0.68, 56, ph * 0.04);
      ctx.fillStyle = PALETTE.gold;
      ctx.beginPath();
      ctx.ellipse(cx - 82, ph * 0.66, 20, 12, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx - 66, ph * 0.64, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      // Multi-tiered Golden Gajur pinnacle
      ctx.fillStyle = PALETTE.goldLight;
      ctx.beginPath();
      ctx.moveTo(cx - 20, ph * 0.20);
      ctx.lineTo(cx, ph * 0.05);
      ctx.lineTo(cx + 20, ph * 0.20);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, ph * 0.11, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }, { pxWidth: 1280, pxHeight: 720, transparent: true });
  structure.position.z = 0;
  group.add(structure);

  group.userData.update = (t) => {
    clouds.position.x = Math.sin(t * 0.22) * 0.6;
    birds.forEach((b, idx) => {
      b.position.x = ((-4.2 + idx * 1.1 + t * 0.75) % 9.5) - 4.75;
      b.position.y = height * 0.33 + (idx % 2) * 0.28 + Math.sin(t * 6 + idx) * 0.1;
      b.scale.y = 0.55 + Math.abs(Math.sin(t * 8 + idx)) * 0.6;
    });
  };

  return group;
}

// ---------------------------------------------------------------------------
// Dense City Sinking Cutout (Multi-Plane Urban Skyline + Sinking Motion)
// ---------------------------------------------------------------------------

/**
 * Create a dense, multi-layered 2.5D Kathmandu city cutout that visibly sinks
 * downward over time against a fixed mountain/sky backdrop and depth ruler.
 */
export function createDenseCitySink({ width = 16, height = 9 } = {}) {
  const group = new THREE.Group();

  // Fixed sky + distant Himalayan silhouettes
  const sky = createInkPlane(width * 1.1, height * 1.1, (ctx, pw, ph) => {
    const g = ctx.createLinearGradient(0, 0, 0, ph);
    g.addColorStop(0, '#5a9ec9');
    g.addColorStop(0.6, '#b8e0f0');
    g.addColorStop(1, '#fff0d4');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, pw, ph);
    // Distant hills
    ctx.fillStyle = '#736d99';
    ctx.beginPath();
    ctx.moveTo(0, ph * 0.62);
    ctx.lineTo(pw * 0.18, ph * 0.42);
    ctx.lineTo(pw * 0.36, ph * 0.56);
    ctx.lineTo(pw * 0.58, ph * 0.38);
    ctx.lineTo(pw * 0.80, ph * 0.54);
    ctx.lineTo(pw, ph * 0.44);
    ctx.lineTo(pw, ph);
    ctx.lineTo(0, ph);
    ctx.closePath();
    ctx.fill();
  }, { pxWidth: 1024, pxHeight: 576, transparent: false });
  sky.position.z = -0.35;
  group.add(sky);

  // Drifting clouds + birds
  const clouds = createInkPlane(width * 1.15, height * 0.32, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    ctx.fillStyle = 'rgba(255, 252, 245, 0.78)';
    for (const [cx, cy, rx, ry] of [[220, 90, 95, 26], [700, 75, 115, 28], [1080, 105, 90, 24]]) {
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }
  }, { pxWidth: 1280, pxHeight: 220 });
  clouds.position.set(0, height * 0.30, -0.25);
  group.add(clouds);

  // Dense multi-building Kathmandu skyline cutout (moves downward!)
  const cityGroup = new THREE.Group();
  const backBuildings = createInkPlane(width, height * 0.78, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    const rand = seededRand(88);
    for (let x = 20; x < pw - 40; x += 68) {
      const bw = 54 + rand() * 32;
      const bh = ph * (0.34 + rand() * 0.36);
      const by = ph * 0.82 - bh;
      const cols = ['#d98c6c', '#e6c29f', '#c9d6df', '#e06d53', '#b7d1b5'];
      ctx.fillStyle = cols[Math.floor(rand() * cols.length)];
      ctx.fillRect(x, by, bw, bh);
      inkStroke(ctx, 2.5);
      ctx.strokeRect(x, by, bw, bh);
      ctx.fillStyle = '#364958';
      for (let wy = by + 12; wy < ph * 0.78; wy += 20) {
        for (let wx = x + 9; wx < x + bw - 14; wx += 16) {
          ctx.fillRect(wx, wy, 9, 12);
        }
      }
    }
  }, { pxWidth: 1280, pxHeight: 560 });
  backBuildings.position.set(0, -0.7, -0.15);
  cityGroup.add(backBuildings);

  const frontCity = createInkPlane(width, height * 0.75, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    const rand = seededRand(314);
    for (let x = 35; x < pw - 60; x += 92) {
      const bw = 72 + rand() * 34;
      const bh = ph * (0.28 + rand() * 0.32);
      const by = ph * 0.82 - bh;
      const cols = [PALETTE.terracotta, '#f0e2c8', PALETTE.terracottaLit, '#d9e3ea'];
      ctx.fillStyle = cols[Math.floor(rand() * cols.length)];
      ctx.fillRect(x, by, bw, bh);
      inkStroke(ctx, 3);
      ctx.strokeRect(x, by, bw, bh);
      ctx.fillStyle = '#2b3a4a';
      for (let wy = by + 14; wy < ph * 0.78; wy += 24) {
        for (let wx = x + 12; wx < x + bw - 18; wx += 20) {
          ctx.fillRect(wx, wy, 11, 14);
        }
      }
    }
    // Center pagoda silhouette amidst dense houses
    const cx = pw * 0.50;
    ctx.fillStyle = PALETTE.crimsonLit;
    ctx.fillRect(cx - 42, ph * 0.56, 84, ph * 0.26);
    inkStroke(ctx, 3); ctx.strokeRect(cx - 42, ph * 0.56, 84, ph * 0.26);
    for (const [ry, rw] of [[ph * 0.56, 126], [ph * 0.44, 92]]) {
      ctx.fillStyle = PALETTE.terracottaDark;
      ctx.beginPath();
      ctx.moveTo(cx - rw * 0.55, ry + 6);
      ctx.lineTo(cx - rw * 0.32, ry - 22);
      ctx.lineTo(cx + rw * 0.32, ry - 22);
      ctx.lineTo(cx + rw * 0.55, ry + 6);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
    // Ground slab
    ctx.fillStyle = '#594433';
    ctx.fillRect(0, ph * 0.82, pw, ph * 0.18);
    ctx.strokeRect(0, ph * 0.82, pw, ph * 0.18);
  }, { pxWidth: 1280, pxHeight: 540 });
  frontCity.position.set(0, -0.8, 0.0);
  cityGroup.add(frontCity);
  group.add(cityGroup);

  // Fixed reference horizon line & downward sinking arrows
  const hud = createInkPlane(width, height, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    // Dashed original ground reference line
    ctx.strokeStyle = PALETTE.goldLight;
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    ctx.beginPath(); ctx.moveTo(40, ph * 0.78); ctx.lineTo(pw - 40, ph * 0.78); ctx.stroke();
    ctx.setLineDash([]);
    // Downward arrows
    ctx.fillStyle = PALETTE.crimsonLit;
    inkStroke(ctx, 2.5);
    for (const ax of [pw * 0.20, pw * 0.50, pw * 0.80]) {
      ctx.beginPath();
      ctx.moveTo(ax - 12, ph * 0.12);
      ctx.lineTo(ax + 12, ph * 0.12);
      ctx.lineTo(ax + 12, ph * 0.22);
      ctx.lineTo(ax + 24, ph * 0.22);
      ctx.lineTo(ax, ph * 0.29);
      ctx.lineTo(ax - 24, ph * 0.22);
      ctx.lineTo(ax - 12, ph * 0.22);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
  }, { pxWidth: 1280, pxHeight: 720 });
  hud.position.z = 0.2;
  group.add(hud);

  group.userData.update = (t) => {
    clouds.position.x = Math.sin(t * 0.2) * 0.6;
    const sink = Math.min(0.85, t * 0.14);
    cityGroup.position.y = -sink;
  };

  return group;
}

/**
 * Create a punchy, high-contrast Q&A callout popup card with springy pop-in animation.
 * Call `card.userData.popUpdate(localT)` each frame (starts popping at t=0).
 */
export function createTextPopup(headline, subline = '', {
  width = 6.8,
  height = 1.55,
  accent = PALETTE.goldLight,
  bg = 'rgba(26, 20, 38, 0.90)',
} = {}) {
  const card = createInkPlane(width, height, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    // Drop shadow
    ctx.fillStyle = 'rgba(12, 8, 20, 0.45)';
    ctx.beginPath(); ctx.roundRect(14, 16, pw - 22, ph - 22, 22); ctx.fill();
    // Main card
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.roundRect(8, 8, pw - 22, ph - 22, 22); ctx.fill();
    inkStroke(ctx, 4.5, accent);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (subline) {
      ctx.fillStyle = accent;
      ctx.font = 'bold 34px "Nirmala UI", "Mangal", sans-serif';
      ctx.fillText(headline, pw / 2, ph * 0.36);
      ctx.fillStyle = PALETTE.cream;
      ctx.font = 'bold 24px "Nirmala UI", "Mangal", sans-serif';
      ctx.fillText(subline, pw / 2, ph * 0.68);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 38px "Nirmala UI", "Mangal", sans-serif';
      ctx.fillText(headline, pw / 2, ph * 0.48);
    }
  }, { pxWidth: 820, pxHeight: 190 });

  card.userData.popUpdate = (localT) => {
    const u = Math.max(0, Math.min(1, localT / 0.28));
    const c3 = 2.70158;
    const s = u >= 1 ? 1 : 1 + c3 * Math.pow(u - 1, 3) + 1.70158 * Math.pow(u - 1, 2);
    card.scale.set(s, s, 1);
  };

  return card;
}

// ---------------------------------------------------------------------------
// 2D Cutout Puppet Character Rig (Detailed Cel-Shaded)
// ---------------------------------------------------------------------------

export function createCutoutPuppet({
  outfit = 'townsperson',
  scale = 1.0,
  facing = 1,
  customLayers = null,
} = {}) {
  const root = new THREE.Group();
  root.scale.set(scale * facing, scale, scale);

  const paletteMap = {
    'royal': { coat: PALETTE.cobalt, pants: '#1d2d50', trim: PALETTE.goldLight, skin: '#eab88f', hat: 'none' },
    'pm-regalia': { coat: '#332940', pants: '#231b2e', trim: PALETTE.goldLight, skin: '#edc09a', hat: 'shreepech' },
    'porter': { coat: PALETTE.cobalt, pants: '#fff5e1', trim: PALETTE.terracotta, skin: '#dba177', hat: 'topi' },
    'guard': { coat: '#2b4162', pants: '#2b4162', trim: PALETTE.cream, skin: '#e0aa82', hat: 'shako' },
    'townsperson': { coat: PALETTE.crimsonLit, pants: '#2f3e5c', trim: PALETTE.goldLight, skin: '#e0aa82', hat: 'topi' },
  };
  const cfg = paletteMap[outfit] || paletteMap.townsperson;

  function makePart(w, h, drawFn, pxW = 192, pxH = 256) {
    return createInkPlane(w, h, drawFn, { pxWidth: pxW, pxHeight: pxH, doubleSide: true });
  }

  // Legs
  const legL = new THREE.Group();
  legL.position.set(-0.16, 0.95, -0.02);
  const legLMesh = makePart(0.32, 0.95, (ctx, pw, ph) => {
    ctx.fillStyle = cfg.pants;
    ctx.fillRect(pw * 0.25, 4, pw * 0.5, ph * 0.84);
    inkStroke(ctx, 5);
    ctx.strokeRect(pw * 0.25, 4, pw * 0.5, ph * 0.84);
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.roundRect(pw * 0.20, ph * 0.84, pw * 0.65, ph * 0.13, 8);
    ctx.fill();
  }, 128, 256);
  legLMesh.position.y = -0.45;
  legL.add(legLMesh);
  root.add(legL);

  const legR = legL.clone();
  legR.position.set(0.16, 0.95, 0.02);
  root.add(legR);

  // Arms (positioned cleanly at shoulder sockets)
  const armL = new THREE.Group();
  armL.position.set(-0.34, 0.96, -0.03);
  const armLMesh = makePart(0.28, 0.9, (ctx, pw, ph) => {
    ctx.fillStyle = cfg.coat;
    ctx.beginPath();
    ctx.roundRect(pw * 0.24, 6, pw * 0.52, ph * 0.78, 12);
    ctx.fill();
    inkStroke(ctx, 5);
    ctx.stroke();
    // Cuff trim
    ctx.fillStyle = cfg.trim;
    ctx.fillRect(pw * 0.24, ph * 0.72, pw * 0.52, ph * 0.08);
  }, 128, 224);
  armLMesh.position.y = -0.34;
  armL.add(armLMesh);

  // Articulated Hand (wrist pivot)
  const handL = new THREE.Group();
  handL.position.set(0, -0.72, 0.01);
  const handLMesh = makePart(0.24, 0.26, (ctx, pw, ph) => {
    ctx.fillStyle = cfg.skin;
    ctx.beginPath();
    ctx.ellipse(pw * 0.5, ph * 0.55, pw * 0.28, ph * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    inkStroke(ctx, 5);
    ctx.stroke();
    // Thumb articulation hint
    ctx.beginPath();
    ctx.arc(pw * 0.72, ph * 0.45, pw * 0.12, -0.5, Math.PI * 0.8);
    ctx.stroke();
  }, 96, 96);
  handLMesh.position.y = -0.06;
  handL.add(handLMesh);
  armL.add(handL);

  const armR = armL.clone();
  armR.position.set(0.34, 0.96, 0.04);
  const handR = armR.children[1];

  // Torso
  const torso = new THREE.Group();
  torso.position.set(0, 0.95, 0);
  const torsoMesh = makePart(0.92, 1.18, (ctx, pw, ph) => {
    if (customLayers && customLayers.drawTorso) {
      customLayers.drawTorso(ctx, pw, ph, cfg);
      return;
    }
    ctx.fillStyle = cfg.coat;
    ctx.beginPath();
    ctx.moveTo(pw * 0.16, ph * 0.08);
    ctx.lineTo(pw * 0.84, ph * 0.08);
    ctx.lineTo(pw * 0.90, ph * 0.94);
    ctx.lineTo(pw * 0.10, ph * 0.94);
    ctx.closePath();
    ctx.fill();
    inkStroke(ctx, 5);
    ctx.stroke();

    // Collar & vertical sash/placket
    ctx.fillStyle = cfg.trim;
    ctx.fillRect(pw * 0.45, ph * 0.10, pw * 0.10, ph * 0.80);
    inkStroke(ctx, 3);
    ctx.strokeRect(pw * 0.45, ph * 0.10, pw * 0.10, ph * 0.80);

    // Belt
    ctx.fillStyle = PALETTE.woodDark;
    ctx.fillRect(pw * 0.12, ph * 0.58, pw * 0.76, ph * 0.09);
    ctx.fillStyle = PALETTE.goldLight;
    ctx.fillRect(pw * 0.43, ph * 0.57, pw * 0.14, ph * 0.11);

    if (outfit === 'royal' || outfit === 'pm-regalia') {
      ctx.fillStyle = PALETTE.goldLight;
      ctx.fillRect(pw * 0.10, ph * 0.05, pw * 0.20, ph * 0.09);
      ctx.fillRect(pw * 0.70, ph * 0.05, pw * 0.20, ph * 0.09);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i === 1 ? PALETTE.turquoise : PALETTE.goldLight;
        ctx.beginPath();
        ctx.arc(pw * (0.26 + i * 0.08), ph * 0.32, 9, 0, Math.PI * 2);
        ctx.fill();
        inkStroke(ctx, 2);
        ctx.stroke();
      }
    }
  }, 256, 320);
  torsoMesh.position.y = 0.55;
  torso.add(torsoMesh);
  torso.add(armL);
  torso.add(armR);
  root.add(torso);

  // Head
  const head = new THREE.Group();
  head.position.set(0, 1.12, 0.03);
  const headMesh = makePart(0.86, 0.96, (ctx, pw, ph) => {
    if (customLayers && customLayers.drawHead) {
      customLayers.drawHead(ctx, pw, ph, cfg);
      return;
    }
    // Ears
    ctx.fillStyle = cfg.skin;
    inkStroke(ctx, 4);
    ctx.beginPath(); ctx.arc(pw * 0.24, ph * 0.58, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(pw * 0.76, ph * 0.58, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Face
    ctx.fillStyle = cfg.skin;
    ctx.beginPath();
    ctx.ellipse(pw * 0.5, ph * 0.58, pw * 0.26, ph * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    inkStroke(ctx, 5);
    ctx.stroke();

    // Eye sockets (skin-toned base when customLayers not used; animated eyes sit on top)
    if (!customLayers || !customLayers.drawHead) {
      // Static brows
      inkStroke(ctx, 4.5);
      ctx.beginPath();
      ctx.moveTo(pw * 0.33, ph * 0.46); ctx.lineTo(pw * 0.46, ph * 0.48);
      ctx.moveTo(pw * 0.54, ph * 0.48); ctx.lineTo(pw * 0.67, ph * 0.46);
      ctx.stroke();
    }

    // Nose hint
    inkStroke(ctx, 3, '#b57b56');
    ctx.beginPath();
    ctx.moveTo(pw * 0.50, ph * 0.56);
    ctx.lineTo(pw * 0.53, ph * 0.63);
    ctx.lineTo(pw * 0.49, ph * 0.64);
    ctx.stroke();

    if (outfit === 'pm-regalia') {
      ctx.fillStyle = '#fff9eb';
      ctx.beginPath();
      ctx.ellipse(pw * 0.42, ph * 0.69, 22, 7, -0.2, 0, Math.PI * 2);
      ctx.ellipse(pw * 0.58, ph * 0.69, 22, 7, 0.2, 0, Math.PI * 2);
      ctx.fill();
      inkStroke(ctx, 3);
      ctx.stroke();
    } else {
      inkStroke(ctx, 3.5);
      ctx.beginPath();
      ctx.moveTo(pw * 0.44, ph * 0.71);
      ctx.lineTo(pw * 0.56, ph * 0.71);
      ctx.stroke();
    }

    // Headwear
    if (cfg.hat === 'shreepech') {
      ctx.fillStyle = PALETTE.goldLight;
      ctx.fillRect(pw * 0.26, ph * 0.28, pw * 0.48, ph * 0.14);
      inkStroke(ctx, 4);
      ctx.strokeRect(pw * 0.26, ph * 0.28, pw * 0.48, ph * 0.14);
      // Emerald jewel
      ctx.fillStyle = PALETTE.turquoise;
      ctx.beginPath(); ctx.arc(pw * 0.5, ph * 0.35, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // White plumes
      ctx.fillStyle = PALETTE.cream;
      ctx.beginPath();
      ctx.ellipse(pw * 0.5, ph * 0.14, pw * 0.22, ph * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (cfg.hat === 'topi') {
      ctx.fillStyle = '#3d314a';
      ctx.beginPath();
      ctx.moveTo(pw * 0.27, ph * 0.36);
      ctx.lineTo(pw * 0.32, ph * 0.20);
      ctx.lineTo(pw * 0.70, ph * 0.22);
      ctx.lineTo(pw * 0.73, ph * 0.36);
      ctx.closePath();
      ctx.fill();
      inkStroke(ctx, 4);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#4a3121';
      ctx.beginPath();
      ctx.arc(pw * 0.5, ph * 0.44, pw * 0.27, Math.PI, 0);
      ctx.fill();
      inkStroke(ctx, 4);
      ctx.stroke();
    }
  }, 256, 288);
  headMesh.position.y = 0.35;
  head.add(headMesh);

  // Dedicated Animated Eyes Overlay (always blinks & glances)
  const eyeGroup = new THREE.Group();
  eyeGroup.position.set(0, 0.30, 0.02);
  const scleraMesh = makePart(0.36, 0.12, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    for (const ex of [pw * 0.25, pw * 0.75]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.ellipse(ex, ph * 0.5, pw * 0.17, ph * 0.38, 0, 0, Math.PI * 2); ctx.fill();
      inkStroke(ctx, 3);
      ctx.stroke();
    }
  }, 160, 64);
  const pupilMesh = makePart(0.36, 0.12, (ctx, pw, ph) => {
    ctx.clearRect(0, 0, pw, ph);
    for (const ex of [pw * 0.25, pw * 0.75]) {
      ctx.fillStyle = PALETTE.ink;
      ctx.beginPath(); ctx.arc(ex, ph * 0.5, ph * 0.24, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(ex + 3, ph * 0.42, ph * 0.09, 0, Math.PI * 2); ctx.fill();
    }
  }, 160, 64);
  pupilMesh.position.z = 0.005;
  eyeGroup.add(scleraMesh);
  eyeGroup.add(pupilMesh);
  head.add(eyeGroup);

  torso.add(head);

  const phaseOffset = (outfit.charCodeAt(0) || 0) * 0.37;
  root.userData.rig = { torso, head, armL, armR, handL, handR, legL, legR, eyeGroup, pupilMesh };

  function updateAliveFeatures(t) {
    const lt = t + phaseOffset;
    // Periodic natural blink every ~3.2s
    const blinkCycle = lt % 3.2;
    const blinkScale = blinkCycle > 3.04 ? Math.max(0.08, Math.abs(Math.cos((blinkCycle - 3.04) * 19.6))) : 1.0;
    eyeGroup.scale.y = blinkScale;
    // Subtle pupil glance
    pupilMesh.position.x = Math.sin(lt * 1.3) * 0.014;
    // Breathing chest micro-scale
    torsoMesh.scale.y = 1.0 + Math.sin(lt * 2.4) * 0.015;
    // Independent hand articulation
    handL.rotation.z = Math.sin(lt * 3.1) * 0.18;
    handR.rotation.z = -Math.cos(lt * 2.8) * 0.22;
  }

  root.userData.update = (t) => {
    updateAliveFeatures(t);
  };

  root.userData.setWalkCycle = (t, speed = 5.5) => {
    const s = Math.sin(t * speed);
    legL.rotation.z = s * 0.35;
    legR.rotation.z = -s * 0.35;
    armL.rotation.z = -s * 0.28;
    armR.rotation.z = s * 0.28;
    torso.position.y = 0.95 + Math.abs(Math.cos(t * speed)) * 0.05;
    head.rotation.z = Math.sin(t * speed * 0.5) * 0.04;
    updateAliveFeatures(t);
  };

  root.userData.setIdleGesture = (t) => {
    torso.rotation.z = Math.sin(t * 1.4) * 0.02;
    head.rotation.z = Math.sin(t * 1.1) * 0.05;
    armR.rotation.z = 0.25 + Math.sin(t * 2.1) * 0.14;
    armL.rotation.z = -0.15 + Math.cos(t * 1.6) * 0.05;
    updateAliveFeatures(t);
  };

  return root;
}
