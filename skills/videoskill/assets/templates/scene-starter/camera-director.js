import * as THREE from 'three';
import { smootherstep, easeOutExpo, fbm1D, clamp, lerp } from './motion-physics.js';

const _pos = new THREE.Vector3();
const _tgt = new THREE.Vector3();

/**
 * Compute organic, deterministic handheld camera breathing offset using multi-octave fBm
 * (never repetitive pure sine waves). Returns translational + rotational micro-drift.
 */
export function handheldOffset(t, amount = 0.04) {
  if (amount <= 0) return { dx: 0, dy: 0, dz: 0, rx: 0, ry: 0, roll: 0 };
  return {
    dx: fbm1D(t * 0.65, 3, 101) * amount,
    dy: fbm1D(t * 0.82, 3, 202) * amount * 0.72,
    dz: fbm1D(t * 0.52, 2, 303) * amount * 0.55,
    rx: fbm1D(t * 0.78, 2, 404) * amount * 0.25,
    ry: fbm1D(t * 0.70, 2, 505) * amount * 0.25,
    roll: fbm1D(t * 0.42, 2, 606) * amount * 0.18,
  };
}

function evalShotEase(u, easing = 'cinematic') {
  if (easing === 'linear') return u;
  if (easing === 'easeOut') return easeOutExpo(u);
  if (easing === 'cubic') {
    const x = clamp(u, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
  // Default 'cinematic': quintic C2 smootherstep with gentle settle
  return smootherstep(0, 1, u);
}

/**
 * Evaluate a single camera shot or multi-shot list at global time `t`.
 * Supports:
 *   { start, end, from, to, targetFrom, targetTo, fovFrom, fovTo, easing, handheld, orbitDeg, path, focusTarget }
 * Returns `{ focusPoint, focusDistance, activeShot }` so `pbr-pipeline` Depth-of-Field can track focus smoothly!
 */
export function updateCameraDirector(camera, shots, t) {
  if (!shots || shots.length === 0) return null;

  let active = shots[shots.length - 1];
  for (const s of shots) {
    if (t >= s.start && t <= s.end) {
      active = s;
      break;
    }
  }

  const dur = Math.max(0.001, active.end - active.start);
  const rawU = clamp((t - active.start) / dur, 0, 1);
  const u = evalShotEase(rawU, active.easing || 'cinematic');

  if (active.path && active.path.length >= 3) {
    const curve = new THREE.CatmullRomCurve3(
      active.path.map((p) => new THREE.Vector3(...p)),
      false,
      'centripetal'
    );
    curve.getPointAt(u, _pos);
  } else {
    const from = active.from || [0, 2.2, 6];
    const to = active.to || from;
    _pos.set(
      lerp(from[0], to[0], u),
      lerp(from[1], to[1], u),
      lerp(from[2], to[2], u)
    );
  }

  const tf = active.targetFrom || [0, 1.3, 0];
  const tt = active.targetTo || tf;
  _tgt.set(
    lerp(tf[0], tt[0], u),
    lerp(tf[1], tt[1], u),
    lerp(tf[2], tt[2], u)
  );

  // Optional orbital arc around target
  if (active.orbitDeg) {
    const rad = THREE.MathUtils.degToRad(active.orbitDeg * (u - 0.5));
    const relX = _pos.x - _tgt.x;
    const relZ = _pos.z - _tgt.z;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    _pos.x = _tgt.x + relX * cos - relZ * sin;
    _pos.z = _tgt.z + relX * sin + relZ * cos;
  }

  // Organic handheld breathing
  const h = handheldOffset(t, active.handheld ?? 0.036);
  camera.position.set(_pos.x + h.dx, _pos.y + h.dy, _pos.z + h.dz);

  // Dynamic FOV pull
  const fovFrom = active.fovFrom ?? active.fov ?? 38;
  const fovTo = active.fovTo ?? fovFrom;
  const nextFov = lerp(fovFrom, fovTo, u);
  if (Math.abs(camera.fov - nextFov) > 0.01) {
    camera.fov = nextFov;
    camera.updateProjectionMatrix();
  }

  camera.lookAt(_tgt.x + h.rx, _tgt.y + h.ry, _tgt.z);
  if (h.roll !== 0) {
    camera.rotateZ(h.roll);
  }

  const focusPoint = active.focusTarget || [_tgt.x, _tgt.y, _tgt.z];
  const focusDistance = Math.hypot(
    camera.position.x - focusPoint[0],
    camera.position.y - focusPoint[1],
    camera.position.z - focusPoint[2]
  );

  return { focusPoint, focusDistance, activeShot: active };
}

/**
 * Mathematically frame a 3D object/group using its Box3 bounding volume
 * so it NEVER clips out of frame regardless of 16:9 or 9:16 aspect ratio.
 */
export function computeFramedShot(object3D, camera, {
  start = 0,
  end = 5,
  azimuthFrom = -18,
  azimuthTo = 18,
  elevationDeg = 20,
  padding = 1.28,
  fovFrom = 38,
  fovTo = 34,
  handheld = 0.03,
  captionSafeVerticalOffset = null,
} = {}) {
  const box = new THREE.Box3().setFromObject(object3D);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  const isVertical = (camera.aspect || 1.777) < 0.9;
  const safeShift = captionSafeVerticalOffset ?? (isVertical ? -size.y * 0.08 : 0);
  const lookY = center.y + safeShift;

  const halfH = Math.max(0.25, size.y * 0.5);
  const halfW = Math.max(0.25, Math.max(size.x, size.z) * 0.5);
  const vFov = THREE.MathUtils.degToRad(Math.min(fovFrom, fovTo));
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * (camera.aspect || 1.777));

  const distV = (halfH * padding) / Math.tan(vFov / 2);
  const distH = (halfW * padding) / Math.tan(hFov / 2);
  const dist = Math.max(distV, distH) + Math.max(size.x, size.z) * 0.35;

  const elev = THREE.MathUtils.degToRad(elevationDeg);
  const az1 = THREE.MathUtils.degToRad(azimuthFrom);
  const az2 = THREE.MathUtils.degToRad(azimuthTo);

  const posFrom = [
    center.x + dist * Math.cos(elev) * Math.sin(az1),
    lookY + dist * Math.sin(elev),
    center.z + dist * Math.cos(elev) * Math.cos(az1),
  ];
  const posTo = [
    center.x + dist * 0.92 * Math.cos(elev) * Math.sin(az2),
    lookY + dist * 0.92 * Math.sin(elev),
    center.z + dist * 0.92 * Math.cos(elev) * Math.cos(az2),
  ];

  return {
    start,
    end,
    from: posFrom,
    to: posTo,
    targetFrom: [center.x, lookY, center.z],
    targetTo: [center.x, lookY, center.z],
    fovFrom,
    fovTo,
    handheld,
  };
}

/**
 * Generate a dynamic multi-shot sequence for a scene automatically
 * with caption-safe framing in 9:16 vertical mode and smooth cinematic focal pulls.
 */
export function buildMultiShotSequence(start, end, subject = [0, 1.25, 0], isVertical = false) {
  const dur = end - start;
  const zScale = isVertical ? 1.35 : 1.0;
  const yCaptionOffset = isVertical ? -0.14 : 0.0;
  const [sx, sy, sz] = subject;

  if (dur < 4.5) {
    return [
      {
        start,
        end,
        from: [sx - 1.35, sy + 0.55, sz + 4.3 * zScale],
        to: [sx + 0.85, sy + 0.32, sz + 3.0 * zScale],
        targetFrom: [sx, sy + yCaptionOffset, sz],
        targetTo: [sx, sy + 0.1 + yCaptionOffset, sz],
        fovFrom: 40,
        fovTo: 34,
        orbitDeg: 14,
        handheld: 0.038,
      },
    ];
  }

  const cut1 = start + dur * 0.44;
  const cut2 = start + dur * 0.77;
  return [
    {
      // Shot 1: Wide establishing arc
      start,
      end: cut1,
      from: [sx - 2.5, sy + 1.35, sz + 6.0 * zScale],
      to: [sx - 0.55, sy + 0.75, sz + 4.4 * zScale],
      targetFrom: [sx, sy - 0.08 + yCaptionOffset, sz],
      targetTo: [sx, sy + 0.08 + yCaptionOffset, sz],
      fovFrom: 42,
      fovTo: 37,
      orbitDeg: 12,
      handheld: 0.036,
    },
    {
      // Shot 2: Medium tracking push
      start: cut1,
      end: cut2,
      from: [sx + 1.55, sy + 0.35, sz + 3.3 * zScale],
      to: [sx + 0.48, sy + 0.40, sz + 2.45 * zScale],
      targetFrom: [sx, sy + 0.18 + yCaptionOffset, sz],
      targetTo: [sx, sy + 0.24 + yCaptionOffset, sz],
      fovFrom: 36,
      fovTo: 31,
      orbitDeg: -10,
      handheld: 0.032,
    },
    {
      // Shot 3: Dramatic close-up on face & gesturing hands
      start: cut2,
      end,
      from: [sx - 0.52, sy + 0.36, sz + 2.45 * zScale],
      to: [sx - 0.18, sy + 0.38, sz + 2.0 * zScale],
      targetFrom: [sx, sy + 0.28, sz],
      targetTo: [sx, sy + 0.30, sz],
      fovFrom: 34,
      fovTo: 30,
      handheld: 0.024,
    },
  ];
}
