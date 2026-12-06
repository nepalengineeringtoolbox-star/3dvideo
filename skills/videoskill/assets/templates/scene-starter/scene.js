import * as THREE from 'three';
import { createDirector, easeInOutCubic, easeOutBack, mulberry32 } from './director.js';

// Example starter scene demonstrating deterministic timing & camera choreography.
// Replace with your storyboard's audio_manifest.json timings and 3D world.
const TOTAL_DURATION = 8.0;

const { scene, camera } = createDirector({
  totalDuration: TOTAL_DURATION,
  fov: 30,
  background: '#e9e2d0',
  onUpdate: updateScene,
});

// Lighting
const hemi = new THREE.HemisphereLight('#fff8eb', '#8c7d6b', 0.85);
scene.add(hemi);

const key = new THREE.DirectionalLight('#ffdfb0', 2.4);
key.position.set(14, 22, 12);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.near = 1;
key.shadow.camera.far = 80;
const d = 18;
key.shadow.camera.left = -d;
key.shadow.camera.right = d;
key.shadow.camera.top = d;
key.shadow.camera.bottom = -d;
scene.add(key);

// Ground
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(120, 120),
  new THREE.MeshStandardMaterial({ color: '#dcd2bd', roughness: 0.95, metalness: 0.0 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Sample animated props
const rand = mulberry32(42);
const pillars = [];
const palette = ['#d96b43', '#4e7989', '#e2a944', '#6b8e63'];
for (let i = 0; i < 6; i++) {
  const h = 1.8 + rand() * 2.5;
  const geo = new THREE.BoxGeometry(1.4, h, 1.4);
  geo.translate(0, h / 2, 0);
  const mat = new THREE.MeshStandardMaterial({
    color: palette[i % palette.length],
    roughness: 0.88,
    metalness: 0.02,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set((i - 2.5) * 2.4, 0, (rand() - 0.5) * 3.0);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  pillars.push({ mesh, delay: 0.3 + i * 0.22 });
}

function updateScene(t) {
  // Deterministic pop-up rise per pillar
  for (const p of pillars) {
    const u = Math.max(0, Math.min(1, (t - p.delay) / 0.9));
    const k = easeOutBack(u, 1.35);
    p.mesh.scale.set(1, Math.max(0.001, k), 1);
  }

  // Smooth camera glide
  const camU = easeInOutCubic(t / TOTAL_DURATION);
  camera.position.set(
    THREE.MathUtils.lerp(-10, 10, camU),
    THREE.MathUtils.lerp(11, 8.5, camU),
    THREE.MathUtils.lerp(20, 16, camU)
  );
  camera.lookAt(0, 1.6, 0);
}
