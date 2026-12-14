import * as THREE from 'three';
import { paperSheet, rng } from './paperkit-2d.js';
import { organicDrift, springStep, smootherstep } from './paper-motion.js';

/**
 * Create a fibrous, transparent-background cut-paper sprite plane.
 * Applies a subtle cotton-paper grain overlay + crisp pale cut-edge highlight
 * via alpha dilation, with zero rectangular cardstock border.
 */
export function createCutoutPlane(w, h, paintFn, {
  pxPerUnit = 140,
  seed = 1,
  alphaTest = 0.35,
  cutRim = true,
  rimColor = 'rgba(255, 248, 232, 0.78)',
  doubleSided = true,
} = {}) {
  const cw = Math.max(32, Math.round(w * pxPerUnit));
  const ch = Math.max(32, Math.round(h * pxPerUnit));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');

  // Transform into world units: X centered [-w/2, w/2], Y up [0, h]
  ctx.save();
  ctx.translate(cw * 0.5, ch);
  ctx.scale(pxPerUnit, -pxPerUnit);
  paintFn(ctx, w, h);
  ctx.restore();

  // Overlay subtle fibrous paper grain only where alpha > 0
  const grain = paperSheet({ size: 256, color: '#f6efe2', seed, fibres: 1, mottle: 0.06 });
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha = 0.24;
  const pat = ctx.createPattern(grain, 'repeat');
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, cw, ch);
  ctx.restore();

  // Optional pale die-cut paper edge around the opaque silhouette
  if (cutRim) {
    const rimCanvas = document.createElement('canvas');
    rimCanvas.width = cw;
    rimCanvas.height = ch;
    const rctx = rimCanvas.getContext('2d');
    const offsets = [[-2, 0], [2, 0], [0, -2], [0, 2], [-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]];
    for (const [ox, oy] of offsets) {
      rctx.drawImage(canvas, ox, oy);
    }
    rctx.globalCompositeOperation = 'source-in';
    rctx.fillStyle = rimColor;
    rctx.fillRect(0, 0, cw, ch);

    rctx.globalCompositeOperation = 'source-over';
    rctx.drawImage(canvas, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(rimCanvas, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const geo = new THREE.PlaneGeometry(w, h);
  geo.translate(0, h * 0.5, 0);

  const mat = new THREE.MeshLambertMaterial({
    map: tex,
    transparent: true,
    alphaTest,
    side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Draw a small brass-pin brad rivet on a Canvas2D context (in world units).
 */
export function drawBrassPin(ctx, x, y, r = 0.038) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#fde047';
  ctx.fill();
  ctx.lineWidth = r * 0.35;
  ctx.strokeStyle = '#92400e';
  ctx.stroke();
  ctx.restore();
}

/**
 * Build an articulated cut-paper puppet Group with separate joints:
 * torso, head, leftArm (upper + forearm), rightArm (upper + forearm), legs.
 */
export function createArticulatedPuppet({
  torso,
  head,
  upperArm,
  forearm,
  legs,
  shoulderY = 2.05,
  shoulderX = 0.42,
  armLen = 0.62,
  neckY = 2.25,
  hipY = 0.95,
  seed = 1,
} = {}) {
  const root = new THREE.Group();

  if (legs) {
    const legMesh = createCutoutPlane(legs.w, legs.h, legs.paint, { seed: seed + 1 });
    legMesh.position.set(0, 0, 0.0);
    root.add(legMesh);
    root.userData.legs = legMesh;
  }

  if (torso) {
    const torsoMesh = createCutoutPlane(torso.w, torso.h, torso.paint, { seed: seed + 2 });
    torsoMesh.position.set(0, hipY, 0.03);
    root.add(torsoMesh);
    root.userData.torso = torsoMesh;
  }

  if (head) {
    const headPivot = new THREE.Group();
    headPivot.position.set(0, neckY, 0.06);
    const headMesh = createCutoutPlane(head.w, head.h, head.paint, { seed: seed + 3 });
    headMesh.position.set(0, -0.05, 0);
    headPivot.add(headMesh);
    root.add(headPivot);
    root.userData.head = headPivot;
  }

  const buildArm = (sideSign, zOff, armSeed) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(sideSign * shoulderX, shoulderY, zOff);
    if (upperArm) {
      const uMesh = createCutoutPlane(upperArm.w, upperArm.h, upperArm.paint, { seed: armSeed });
      uMesh.position.set(0, -upperArm.h + 0.08, 0);
      shoulder.add(uMesh);
    }
    const elbow = new THREE.Group();
    elbow.position.set(0, -armLen, 0.02);
    if (forearm) {
      const fMesh = createCutoutPlane(forearm.w, forearm.h, forearm.paint, { seed: armSeed + 10 });
      fMesh.position.set(0, -forearm.h + 0.08, 0);
      elbow.add(fMesh);
    }
    shoulder.add(elbow);
    root.add(shoulder);
    return { shoulder, elbow };
  };

  if (upperArm || forearm) {
    root.userData.leftArm = buildArm(-1, 0.05, seed + 20);
    root.userData.rightArm = buildArm(1, 0.05, seed + 40);
  }
  root.userData.seed = seed;
  root.userData.baseHipY = hipY;
  root.userData.baseNeckY = neckY;

  return root;
}

/**
 * Natural, overlapping cut-paper puppet animation with breathing lift,
 * delayed forearm follow-through (brass-pin joint inertia), and organic head nods.
 */
export function animatePuppet(puppet, {
  pose = 'idle', // 'idle' | 'speak_explain' | 'walk' | 'wave' | 'point' | 'celebrate'
  isSpeaking = false,
  t = 0,
  seed = null,
} = {}) {
  const s = seed ?? puppet.userData?.seed ?? 7;
  const breath = organicDrift(t * 0.85, s + 3);
  const sway = organicDrift(t * 0.45, s + 17);
  const speechNod = isSpeaking ? organicDrift(t * 2.2, s + 51) * 0.055 : 0;

  const { torso, head, legs, leftArm, rightArm, baseHipY = 0.95, baseNeckY = 2.25 } = puppet.userData || {};

  if (torso) {
    torso.position.y = baseHipY + breath * 0.028 + (pose === 'walk' ? Math.abs(Math.sin(t * 4.5)) * 0.04 : 0);
    torso.rotation.z = sway * 0.035;
  }
  if (head) {
    head.position.y = baseNeckY + breath * 0.032;
    head.rotation.z = sway * 0.055 + speechNod;
    head.rotation.y = organicDrift(t * 0.62, s + 73) * 0.08;
  }
  if (legs && pose === 'walk') {
    legs.rotation.z = Math.sin(t * 4.5) * 0.06;
  }

  const driveArm = (arm, shAngle, elbLagAngle) => {
    if (!arm) return;
    arm.shoulder.rotation.z = shAngle;
    if (arm.elbow) arm.elbow.rotation.z = elbLagAngle;
  };

  if (pose === 'speak_explain') {
    const gL = organicDrift(t * 1.45, s + 101);
    const gR = organicDrift(t * 1.55, s + 202);
    const lagL = organicDrift((t - 0.16) * 1.45, s + 101);
    const lagR = organicDrift((t - 0.16) * 1.55, s + 202);
    driveArm(leftArm, -0.35 + gL * 0.25, -0.45 + lagL * 0.35);
    driveArm(rightArm, 0.38 + gR * 0.28, 0.48 + lagR * 0.38);
  } else if (pose === 'wave') {
    const w = Math.sin(t * 6.5);
    const wLag = Math.sin((t - 0.14) * 6.5);
    driveArm(leftArm, -0.14 + breath * 0.04, -0.12);
    driveArm(rightArm, 2.25 + w * 0.18, 0.38 + wLag * 0.32);
  } else if (pose === 'celebrate') {
    const c = organicDrift(t * 2.5, s + 31);
    driveArm(leftArm, -2.3 + c * 0.2, -0.25);
    driveArm(rightArm, 2.3 - c * 0.2, 0.25);
  } else if (pose === 'walk') {
    const w = Math.sin(t * 4.5);
    const wLag = Math.sin((t - 0.16) * 4.5);
    driveArm(leftArm, w * 0.36, -0.22 + wLag * 0.22);
    driveArm(rightArm, -w * 0.36, 0.22 - wLag * 0.22);
  } else {
    driveArm(leftArm, -0.12 + breath * 0.04, -0.14 + sway * 0.05);
    driveArm(rightArm, 0.12 - breath * 0.04, 0.14 + sway * 0.05);
  }
}

/**
 * 2.5D Layered Paper-Theater Backdrop with soft-blurred distant mountains,
 * glowing sun/moon, fibrous sky, and optional top-hanging canopy branches.
 */
export function createPaperTheaterBackdrop({
  width = 16,
  height = 20,
  skyTop = '#0f172a',
  skyBottom = '#1e3a8a',
  orbColor = '#fef08a',
  orbPos = [0.68, 0.76],
  mountainColors = ['#312e81', '#1e293b'],
  blurMountains = true,
  seed = 77,
} = {}) {
  const group = new THREE.Group();

  // 1. Sky + Sun/Moon plane
  const skyPlane = createCutoutPlane(width, height, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, skyBottom);
    grad.addColorStop(1, skyTop);
    ctx.fillStyle = grad;
    ctx.fillRect(-w * 0.5, 0, w, h);

    // Soft glowing sun/moon
    const ox = (orbPos[0] - 0.5) * w;
    const oy = orbPos[1] * h;
    const glow = ctx.createRadialGradient(ox, oy, 0.2, ox, oy, 3.4);
    glow.addColorStop(0, orbColor);
    glow.addColorStop(0.35, orbColor + 'aa');
    glow.addColorStop(1, orbColor + '00');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(ox, oy, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }, { pxPerUnit: 64, seed, cutRim: false, doubleSided: false });
  skyPlane.castShadow = false;
  skyPlane.position.set(0, -1, -7.5);
  group.add(skyPlane);

  // 2. Soft distant mountain ridge plane
  const r = rng(seed * 31 + 7);
  const mtnPlane = createCutoutPlane(width, height * 0.55, (ctx, w, h) => {
    if (blurMountains) ctx.filter = 'blur(3px)';
    mountainColors.forEach((col, idx) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(-w * 0.5, 0);
      const base = h * (0.68 - idx * 0.22);
      const steps = 8;
      for (let i = 0; i <= steps; i++) {
        const px = -w * 0.5 + (i / steps) * w;
        const py = base + (r() - 0.35) * 2.2;
        ctx.lineTo(px, py);
      }
      ctx.lineTo(w * 0.5, 0);
      ctx.closePath();
      ctx.fill();
    });
    ctx.filter = 'none';
  }, { pxPerUnit: 64, seed: seed + 2, cutRim: false });
  mtnPlane.castShadow = false;
  mtnPlane.position.set(0, 0, -5.8);
  group.add(mtnPlane);

  return group;
}

/**
 * Jagged torn-paper thought bubble (e.g. elephant illusion).
 */
export function createThoughtBubble(w, h, paintInner, { seed = 99 } = {}) {
  return createCutoutPlane(w, h, (ctx, bw, bh) => {
    const r = rng(seed);
    ctx.fillStyle = '#faf5eb';
    ctx.beginPath();
    const cx = 0;
    const cy = bh * 0.58;
    const rx = bw * 0.44;
    const ry = bh * 0.34;
    const pts = 32;
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const jag = 0.92 + r() * 0.14;
      const px = cx + Math.cos(a) * rx * jag;
      const py = cy + Math.sin(a) * ry * jag;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // Thought trail dots
    ctx.beginPath();
    ctx.arc(-bw * 0.22, bh * 0.19, bw * 0.065, 0, Math.PI * 2);
    ctx.arc(-bw * 0.32, bh * 0.07, bw * 0.04, 0, Math.PI * 2);
    ctx.fill();

    if (paintInner) paintInner(ctx, cx, cy, rx * 0.85, ry * 0.85);
  }, { pxPerUnit: 120, seed, cutRim: true });
}

/**
 * Fast-paced panning and zooming camera rig for paper-puppet scenes.
 * Uses analytical spring punch-in + smooth C2 pan + organic tripod breathing.
 */
export function fastPanZoomCamera(camera, t, sc, idx, {
  baseZ = 13.8,
  lookY = 1.9,
  camY = 2.35,
  panSpan = 1.15,
  zoomPunch = 2.1,
  handheld = 0.08,
} = {}) {
  const localT = Math.max(0, t - sc.start);
  const dur = Math.max(0.1, sc.end - sc.start);
  const u = Math.min(1, localT / dur);

  // Spring-settled snap-in over first ~0.35s (subtle natural bounce instead of rigid expo stop)
  const snapEase = springStep(localT, { hz: 2.8, zeta: 0.72 });

  const dir = idx % 2 === 0 ? 1 : -1;
  const startX = -dir * panSpan;
  const endX = dir * panSpan * 0.65;
  const panEase = smootherstep(0, 1, u);

  const driftX = organicDrift(t * 0.6, idx * 31 + 7) * handheld;
  const driftY = organicDrift(t * 0.75, idx * 47 + 13) * handheld * 0.65;

  const camX = startX + (endX - startX) * panEase + driftX;
  const zStart = baseZ + zoomPunch;
  const zTarget = baseZ - 1.1 * (0.3 + 0.7 * u);
  const camZ = zStart + (zTarget - zStart) * snapEase;
  const yBob = camY + Math.sin(u * Math.PI) * 0.22 + driftY;

  camera.position.set(camX, yBob, camZ);
  camera.lookAt(camX * 0.25, lookY, 0);
  return { focusPoint: [camX * 0.25, lookY, 0] };
}
