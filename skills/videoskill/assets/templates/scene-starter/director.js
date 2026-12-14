import * as THREE from 'three';
import {
  smootherstep,
  easeOutExpo,
  fbm1D,
  evalSpringTrack,
  checkSceneContinuity,
} from './motion-physics.js';

export { smootherstep, easeOutExpo, fbm1D, evalSpringTrack, checkSceneContinuity };

/**
 * Deterministic PRNG (Mulberry32) so scattered props, stars, and particles
 * look identical across every frame and capture run.
 */
export function mulberry32(seed = 1337) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const easeInOutCubic = (u) => {
  const x = Math.max(0, Math.min(1, u));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

export const easeOutBack = (u, overshoot = 1.70158) => {
  const x = Math.max(0, Math.min(1, u));
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + overshoot * Math.pow(x - 1, 2);
};

/**
 * Create a deterministic Three.js director bound to window.__videoDirector.
 * Supports ?capture=1&size=WxH for Playwright frame-stepping or live preview.
 */
export function createDirector({
  totalDuration = 10,
  fov = 32,
  background = '#f7f0e2',
  shadows = true,
  toneMapping = THREE.ACESFilmicToneMapping,
  exposure = 1.0,
  onUpdate,
  onRender,
  onReset,
}) {
  const params = new URLSearchParams(location.search);
  const isCapture = params.has('capture');
  const quality = params.get('quality') || 'balanced'; // 'balanced' | 'ultra'
  const sizeStr = params.get('size');
  let width = window.innerWidth;
  let height = window.innerHeight;
  if (sizeStr && /^\d+x\d+$/i.test(sizeStr)) {
    const [w, h] = sizeStr.toLowerCase().split('x').map(Number);
    width = w;
    height = h;
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(isCapture ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = toneMapping;
  renderer.toneMappingExposure = exposure;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);

  const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 500);
  camera.position.set(0, 12, 22);
  camera.lookAt(0, 1, 0);

  let lastT = 0;

  function stepTo(t) {
    const dt = Math.max(0, t - lastT);
    lastT = t;
    if (onUpdate) onUpdate(t, dt, { scene, camera, renderer, width, height });
    if (onRender) {
      onRender({ scene, camera, renderer });
    } else {
      renderer.render(scene, camera);
    }
  }

  function reset() {
    lastT = 0;
    if (onReset) onReset();
    stepTo(0);
  }

  let continuityEvaluator = null;

  window.__videoDirector = {
    ready: false,
    totalDuration,
    stepTo,
    reset,
    getSize: () => ({ width, height }),
    getQuality: () => quality,
    registerContinuityEvaluator: (fn) => { continuityEvaluator = fn; },
    checkContinuity: (opts = {}) => {
      if (continuityEvaluator) {
        return checkSceneContinuity(continuityEvaluator, { duration: totalDuration, ...opts });
      }
      // Fallback: sample camera state directly across timeline
      return checkSceneContinuity((sampleT) => {
        stepTo(sampleT);
        return {
          pos: [camera.position.x, camera.position.y, camera.position.z],
          rot: [camera.rotation.x, camera.rotation.y, camera.rotation.z],
          fov: camera.fov,
        };
      }, { duration: totalDuration, ...opts });
    },
  };

  queueMicrotask(() => {
    window.__videoDirector.ready = true;
    if (!isCapture) {
      window.addEventListener('resize', () => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      });

      const start = performance.now();
      function loop(now) {
        const elapsed = ((now - start) / 1000) % totalDuration;
        stepTo(elapsed);
        requestAnimationFrame(loop);
      }
      requestAnimationFrame(loop);
    } else {
      stepTo(0);
    }
  });

  return { scene, camera, renderer, stepTo, reset };
}
