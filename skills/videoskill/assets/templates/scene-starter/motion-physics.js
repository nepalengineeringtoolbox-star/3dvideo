/**
 * Deterministic Motion, Analytical Spring Physics & Continuity Helpers for VideoSkill.
 *
 * Every function is pure / closed-form in `t` so multi-worker Playwright chunks and
 * random-access `--preview` renders produce bit-identical motion at any timestamp.
 */

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, u) => a + (b - a) * u;

export function smootherstep(e0, e1, x) {
  const span = e1 - e0;
  if (Math.abs(span) < 1e-9) return x >= e1 ? 1 : 0;
  const t = clamp((x - e0) / span, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function easeOutExpo(u) {
  const x = clamp(u, 0, 1);
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

export function easeInOutSine(u) {
  const x = clamp(u, 0, 1);
  return -(Math.cos(Math.PI * x) - 1) * 0.5;
}

/**
 * Deterministic 1D integer hash in [0, 1).
 */
export function hash1D(i, seed = 1337) {
  let n = Math.imul(i | 0, 374761393) + Math.imul(seed | 0, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * Smooth C1 1D value noise in [-1, 1] — organic alternative to raw Math.sin.
 */
export function valueNoise1D(t, seed = 1337) {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  const a = hash1D(i, seed) * 2 - 1;
  const b = hash1D(i + 1, seed) * 2 - 1;
  return lerp(a, b, u);
}

/**
 * Multi-octave deterministic 1D fBm in roughly [-1, 1].
 */
export function fbm1D(t, octaves = 3, seed = 1337) {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise1D(t * freq, seed + o * 97);
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return norm > 0 ? sum / norm : 0;
}

/**
 * Exact closed-form second-order damped spring step response from 0 -> 1.
 * `hz` controls speed/stiffness; `zeta` controls overshoot (<1 underdamped, 1 critical, >1 overdamped).
 * `initialVelocity` < 0 adds subtle anticipation kick before moving toward target.
 */
export function springStepResponse(elapsed, { hz = 2.4, zeta = 0.62, initialVelocity = 0 } = {}) {
  if (elapsed <= 0) return 0;
  const w = 2 * Math.PI * Math.max(0.1, hz);
  const v0 = initialVelocity;

  if (zeta < 0.995) {
    const wd = w * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * w * elapsed);
    const b = (zeta * w - v0) / wd;
    const val = 1 - decay * (Math.cos(wd * elapsed) + b * Math.sin(wd * elapsed));
    return decay < 1e-4 ? 1 : val;
  }
  if (zeta <= 1.005) {
    const decay = Math.exp(-w * elapsed);
    const val = 1 - decay * (1 + (w - v0) * elapsed);
    return decay < 1e-4 ? 1 : val;
  }
  const sq = Math.sqrt(zeta * zeta - 1);
  const r1 = -w * (zeta - sq);
  const r2 = -w * (zeta + sq);
  const c1 = (v0 + r2) / (r1 - r2);
  const c2 = -1 - c1;
  const val = 1 + c1 * Math.exp(r1 * elapsed) + c2 * Math.exp(r2 * elapsed);
  return Math.abs(val - 1) < 1e-4 && elapsed > 2 / w ? 1 : val;
}

/**
 * Evaluate a deterministic LTI spring track over keyframes `[{ t, value, hz?, zeta?, anticipation? }]`.
 * Supports scalar numbers or numeric arrays (e.g. `[x, y, z]`).
 */
export function evalSpringTrack(keyframes, t, defaultOpts = {}) {
  if (!keyframes || keyframes.length === 0) return 0;
  const sorted = [...keyframes].sort((a, b) => a.t - b.t);
  const first = sorted[0].value;
  const isArr = Array.isArray(first);

  if (isArr) {
    const out = [...first];
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const cur = sorted[i];
      if (t <= cur.t) break;
      const r = springStepResponse(t - cur.t, {
        hz: cur.hz ?? defaultOpts.hz ?? 2.3,
        zeta: cur.zeta ?? defaultOpts.zeta ?? 0.62,
        initialVelocity: cur.anticipation ?? defaultOpts.anticipation ?? 0,
      });
      for (let k = 0; k < out.length; k++) {
        out[k] += (cur.value[k] - prev.value[k]) * r;
      }
    }
    return out;
  }

  let val = first;
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    if (t <= cur.t) break;
    const r = springStepResponse(t - cur.t, {
      hz: cur.hz ?? defaultOpts.hz ?? 2.3,
      zeta: cur.zeta ?? defaultOpts.zeta ?? 0.62,
      initialVelocity: cur.anticipation ?? defaultOpts.anticipation ?? 0,
    });
    val += (cur.value - prev.value) * r;
  }
  return val;
}

/**
 * Organic deterministic eyelid blink curve with irregular intervals, occasional double-blinks,
 * fast closure (60ms), brief hold (25ms), and smooth ease-out reopen (145ms).
 * Returns `{ closure: 0..1, lowerLidLift: 0..1 }`.
 */
export function evalBlink(t, seed = 1) {
  const slotDur = 3.2;
  const shifted = Math.max(0, t + (seed % 11) * 0.37);
  const slot = Math.floor(shifted / slotDur);
  const local = shifted - slot * slotDur;

  const jitter = hash1D(slot, seed * 17 + 3) * 1.15; // blink moment inside slot
  const blinkAt = 1.65 + jitter * 0.7;
  const hasDouble = hash1D(slot, seed * 31 + 9) > 0.82;

  const evalPulse = (dt) => {
    if (dt < 0 || dt > 0.24) return 0;
    if (dt < 0.06) return smootherstep(0, 0.06, dt);
    if (dt < 0.085) return 1;
    return 1 - easeOutExpo((dt - 0.085) / 0.155);
  };

  let closure = evalPulse(local - blinkAt);
  if (hasDouble) {
    closure = Math.max(closure, evalPulse(local - (blinkAt + 0.28)) * 0.92);
  }
  return { closure: clamp(closure, 0, 1), lowerLidLift: closure * 0.25 };
}

/**
 * Deterministic eye micro-saccades (rapid 45ms gaze shifts between brief fixations).
 * Prevents the "frozen mannequin stare".
 */
export function evalSaccade(t, seed = 1) {
  const fixDur = 1.45;
  const slot = Math.floor(t / fixDur);
  const local = t - slot * fixDur;

  const prevYaw = (hash1D(slot - 1, seed * 13 + 5) - 0.5) * 0.13;
  const nextYaw = (hash1D(slot, seed * 13 + 5) - 0.5) * 0.13;
  const prevPitch = (hash1D(slot - 1, seed * 29 + 11) - 0.5) * 0.065;
  const nextPitch = (hash1D(slot, seed * 29 + 11) - 0.5) * 0.065;

  const u = smootherstep(0, 0.055, local);
  const microDriftY = fbm1D(t * 0.55, 2, seed + 41) * 0.015;
  const microDriftP = fbm1D(t * 0.45, 2, seed + 83) * 0.008;

  return {
    yaw: lerp(prevYaw, nextYaw, u) + microDriftY,
    pitch: lerp(prevPitch, nextPitch, u) + microDriftP,
  };
}

/**
 * Lightweight deterministic speech coarticulation & gesture emphasis envelope.
 * Automatically leverages aligned word timestamps in `scene.segments` if present,
 * or synthesizes natural syllabic cadence with punctuation pauses from `scene.narration`.
 */
export function evalSpeechCadence(t, scene = null, seed = 1) {
  const start = scene?.start_sec ?? 0;
  const end = scene?.end_sec ?? (start + (scene?.duration_sec ?? 4));
  const dur = Math.max(0.2, end - start);
  const localT = t - start;
  const speakMargin = Math.min(0.12, dur * 0.08);

  if (localT < speakMargin || localT > dur - speakMargin) {
    return { jawOpen: 0, lipSpread: 0, lipPucker: 0, emphasis: 0, isSpeaking: false };
  }

  // Path A: use aligned segments/words if already generated by align_audio.py
  const segments = scene?.segments;
  if (Array.isArray(segments) && segments.length > 0) {
    let activeWord = null;
    for (const seg of segments) {
      if (t >= seg.start && t <= seg.end) {
        if (Array.isArray(seg.words) && seg.words.length > 0) {
          activeWord = seg.words.find((w) => t >= w.start && t <= w.end) || null;
        } else {
          activeWord = { start: seg.start, end: seg.end, word: seg.text || '' };
        }
        break;
      }
    }
    if (!activeWord) {
      return { jawOpen: 0.03, lipSpread: 0, lipPucker: 0, emphasis: 0, isSpeaking: false };
    }
    const wDur = Math.max(0.08, activeWord.end - activeWord.start);
    const wu = clamp((t - activeWord.start) / wDur, 0, 1);
    const env = Math.sin(wu * Math.PI);
    const syllables = Math.max(1, Math.round(wDur / 0.19));
    const syllWave = 0.55 + 0.45 * Math.sin(wu * syllables * Math.PI * 2 - Math.PI * 0.5);
    const h = hash1D(Math.round(activeWord.start * 100), seed);
    return {
      jawOpen: clamp(env * syllWave * (0.65 + h * 0.35), 0, 1),
      lipSpread: (fbm1D(t * 5.2, 2, seed + 17) + 0.15) * 0.5 * env,
      lipPucker: clamp((h > 0.65 ? 0.6 : 0.15) * env, 0, 1),
      emphasis: env * (wDur > 0.35 ? 0.85 : 0.45),
      isSpeaking: true,
    };
  }

  // Path B: zero-extra-step procedural syllabic envelope from narration rhythm
  const text = (scene?.narration || '').trim();
  const u = clamp(localT / dur, 0, 1);

  // Build soft pause dips around commas/periods/semicolons
  let pauseMask = 1.0;
  if (text.length > 8) {
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === ',' || ch === ';' || ch === '.' || ch === '!' || ch === '?' || ch === '।' || ch === '—') {
        const pU = (i + 0.5) / text.length;
        const dist = Math.abs(u - pU) * dur;
        const pWidth = ch === ',' ? 0.14 : 0.22;
        if (dist < pWidth) {
          pauseMask = Math.min(pauseMask, smootherstep(0.02, pWidth, dist));
        }
      }
    }
  }

  // Multi-harmonic syllabic cadence (~4.4 syllables/s with organic phrasing drift)
  const rateMod = 1 + fbm1D(t * 0.85, 2, seed + 5) * 0.18;
  const syllA = 0.5 + 0.5 * Math.sin(t * 24.5 * rateMod + seed * 1.7);
  const syllB = 0.5 + 0.5 * Math.sin(t * 15.2 + Math.cos(t * 4.1) * 1.3 + seed);
  const phraseEnv = clamp(0.55 + 0.45 * fbm1D(t * 1.9, 2, seed + 23), 0.15, 1.0);
  const edgeFade = smootherstep(0, 0.16, localT) * smootherstep(0, 0.16, dur - localT);

  const jawOpen = clamp((syllA * 0.62 + syllB * 0.38) * phraseEnv * pauseMask * edgeFade, 0, 1);
  const lipSpread = fbm1D(t * 4.8, 2, seed + 37) * 0.55 * pauseMask * edgeFade;
  const lipPucker = clamp((0.35 + 0.45 * fbm1D(t * 3.6, 2, seed + 61)) * (1 - Math.max(0, lipSpread)) * pauseMask * edgeFade, 0, 1);
  const emphasis = clamp(phraseEnv * pauseMask * edgeFade, 0, 1);

  return { jawOpen, lipSpread, lipPucker, emphasis, isSpeaking: pauseMask > 0.2 };
}

/**
 * Analytical 2-bone IK solver in the sagittal/local plane (returns local hip/knee flexion angles).
 * `dx`, `dy` are target offsets from the hip joint (dy is negative below hip), `L1` upper leg, `L2` lower leg.
 * `bendSign` = +1 for knee bending forward (+Z in Three.js standard rig).
 */
export function solveTwoBoneLegAngles(dy, dz, L1 = 0.42, L2 = 0.40) {
  const maxReach = (L1 + L2) * 0.992;
  const minReach = Math.abs(L1 - L2) + 0.02;
  const dist = clamp(Math.hypot(dy, dz), minReach, maxReach);

  // Law of cosines for knee bend angle (0 = straight, >0 = bent backward at shin)
  const cosKnee = clamp((L1 * L1 + L2 * L2 - dist * dist) / (2 * L1 * L2), -1, 1);
  const kneeInterior = Math.acos(cosKnee);
  const kneeBend = Math.max(0, Math.PI - kneeInterior); // positive = shin swings backward

  // Hip pitch so thigh points toward foot
  const targetAngle = Math.atan2(dz, -dy); // + when foot is forward (+Z)
  const cosAlpha = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const alpha = Math.acos(cosAlpha);

  // In Three.js rig: negative rotation.x on hip swings leg forward (+Z); positive rotation.x on knee swings shin back (-Z)
  const hipPitch = -(targetAngle + alpha);
  return { hipPitch, kneeBend };
}

/**
 * Automated continuity checker: verifies there are no NaNs, unintended position teleports,
 * or hard angle jumps outside declared `cuts` timestamps.
 *
 * `evalFn(t)` may return `{ pos: [x,y,z], rot: [rx,ry,rz], fov, joints: { name: angle } }`.
 */
export function checkSceneContinuity(evalFn, {
  duration = 10,
  fps = 30,
  cuts = [],
  maxPosStep = 0.75,
  maxAngleStep = 0.55,
  maxFovStep = 5.0,
} = {}) {
  const n = Math.max(2, Math.round(duration * fps));
  const scale = 30 / Math.max(1, fps);
  const limPos = maxPosStep * scale;
  const limAng = maxAngleStep * scale;
  const limFov = maxFovStep * scale;

  const issues = [];
  const angDiff = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
  const isCutBetween = (t0, t1) => cuts.some((c) => c > t0 - 1e-4 && c <= t1 + 1e-4);

  let prev = evalFn(0);
  let prevT = 0;

  for (let i = 1; i <= n; i++) {
    const t = (i / n) * duration;
    const cur = evalFn(t);

    const checkFinite = (arr, label) => {
      if (!arr) return;
      for (let k = 0; k < arr.length; k++) {
        if (!Number.isFinite(arr[k])) {
          issues.push({ t: +t.toFixed(3), kind: 'nan', field: `${label}[${k}]`, delta: NaN });
        }
      }
    };
    checkFinite(cur?.pos, 'pos');
    checkFinite(cur?.rot, 'rot');
    if (cur?.fov != null && !Number.isFinite(cur.fov)) {
      issues.push({ t: +t.toFixed(3), kind: 'nan', field: 'fov', delta: NaN });
    }

    if (!isCutBetween(prevT, t)) {
      if (prev?.pos && cur?.pos) {
        const dp = Math.hypot(cur.pos[0] - prev.pos[0], cur.pos[1] - prev.pos[1], cur.pos[2] - prev.pos[2]);
        if (dp > limPos) issues.push({ t: +t.toFixed(3), kind: 'pos_jump', field: 'pos', delta: +dp.toFixed(3) });
      }
      if (prev?.rot && cur?.rot) {
        for (let k = 0; k < 3; k++) {
          const da = angDiff(prev.rot[k], cur.rot[k]);
          if (da > limAng) issues.push({ t: +t.toFixed(3), kind: 'rot_jump', field: `rot[${k}]`, delta: +da.toFixed(3) });
        }
      }
      if (prev?.fov != null && cur?.fov != null) {
        const df = Math.abs(cur.fov - prev.fov);
        if (df > limFov) issues.push({ t: +t.toFixed(3), kind: 'fov_jump', field: 'fov', delta: +df.toFixed(2) });
      }
      if (prev?.joints && cur?.joints) {
        for (const key of Object.keys(cur.joints)) {
          if (prev.joints[key] != null && cur.joints[key] != null) {
            const dj = angDiff(prev.joints[key], cur.joints[key]);
            if (dj > limAng) issues.push({ t: +t.toFixed(3), kind: 'joint_snap', field: key, delta: +dj.toFixed(3) });
          }
        }
      }
    }

    prev = cur;
    prevT = t;
  }

  return { ok: issues.length === 0, issues };
}
