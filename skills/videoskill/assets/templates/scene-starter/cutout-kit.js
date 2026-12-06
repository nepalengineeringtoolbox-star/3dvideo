import * as THREE from 'three';

/**
 * Create a die-cut paper card with a cream outer rim and kraft cardboard backing
 * from any 2D canvas drawing callback `drawFn(ctx, w, h)`.
 */
export function createDieCutCard(wUnits, hUnits, drawFn, {
  pxWidth = 512,
  pxHeight = 512,
  depth = 0.05,
  kraftColor = '#c5a47e',
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = pxWidth;
  canvas.height = pxHeight;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, pxWidth, pxHeight);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const frontMat = new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.25,
    roughness: 0.9,
    metalness: 0.02,
  });

  const group = new THREE.Group();
  const front = new THREE.Mesh(new THREE.PlaneGeometry(wUnits, hUnits), frontMat);
  front.castShadow = true;
  front.receiveShadow = true;
  group.add(front);

  if (depth > 0) {
    const backMat = new THREE.MeshStandardMaterial({
      map: tex,
      color: kraftColor,
      transparent: true,
      alphaTest: 0.25,
      roughness: 0.94,
      metalness: 0.0,
    });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(wUnits, hUnits), backMat);
    back.position.z = -depth;
    back.castShadow = true;
    group.add(back);
  }
  return group;
}

/**
 * Create a jagged torn-paper vertical divider mesh for split-screen scenes.
 */
export function createTornDivider({ height = 8, width = 0.45, color = '#f6eedc', seed = 17 } = {}) {
  const shape = new THREE.Shape();
  const steps = 28;
  let a = seed >>> 0;
  const rand = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  shape.moveTo(-width / 2, -height / 2);
  for (let i = 0; i <= steps; i++) {
    const y = -height / 2 + (i / steps) * height;
    const x = -width / 2 + (rand() - 0.5) * 0.14;
    shape.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const y = -height / 2 + (i / steps) * height;
    const x = width / 2 + (rand() - 0.5) * 0.14;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01 });
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0.01 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Create a radial paper sunburst background for celebratory/hero reveals.
 */
export function createPaperSunburst({ rays = 18, radius = 8, colorA = '#4e7989', colorB = '#e4b04a' } = {}) {
  const group = new THREE.Group();
  const step = (Math.PI * 2) / rays;
  for (let i = 0; i < rays; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.96;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(Math.cos(a0) * radius, Math.sin(a0) * radius);
    shape.lineTo(Math.cos(a1) * radius, Math.sin(a1) * radius);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false });
    const mat = new THREE.MeshStandardMaterial({
      color: i % 2 === 0 ? colorA : colorB,
      roughness: 0.92,
      metalness: 0.02,
    });
    const ray = new THREE.Mesh(geo, mat);
    ray.position.z = (i % 2) * 0.03;
    ray.receiveShadow = true;
    group.add(ray);
  }
  return group;
}

/**
 * Create soft translucent sunbeam shafts streaming from a window.
 */
export function createSunbeams({ count = 3, color = '#fff2cf', opacity = 0.16 } = {}) {
  const group = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 10), mat);
    beam.position.set(1.2 + i * 0.9, 2.2 - i * 0.35, -0.4);
    beam.rotation.z = 0.58;
    group.add(beam);
  }
  return group;
}
