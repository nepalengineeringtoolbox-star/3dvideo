import * as THREE from 'three';
import { MasterTimeline, EASE } from 'cutout-history/engine/MasterTimeline.js';
import {
  TerrainBuilder,
  createDocumentaryAtmosphere,
  animateCameraOrbit,
} from 'cutout-history/three/TerrainBuilder.js';
import { StrataBlock } from 'cutout-history/three/StrataBlock.js';
import { installSvgDefs, PALETTE_A, svgEl } from 'cutout-history/svg/SvgFilters.js';
import { createPaubhaScroll } from 'cutout-history/svg/PaubhaScroll.js';
import {
  createCalloutPin,
  createCompassRose,
  createDepthComparisonWidget,
} from 'cutout-history/svg/VectorCallouts.js';
import { createPagodaVector } from 'cutout-history/svg/CutoutActors.js';

const canvas = document.getElementById('webgl-canvas');
const svgRoot = document.getElementById('svg-overlay');

// 1. WebGL Renderer (1920x1080, clipping enabled for geological cross-sections)
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(1920, 1080, false);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1920 / 1080, 0.1, 220);
const lookTarget = new THREE.Vector3(0, 1.5, 0);

const { composer } = createDocumentaryAtmosphere(scene, camera, renderer);

// Front clipping plane for geological cross-section slice
const slicePlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 30);

// 2. Three.js Macro Geography + Strata Cutaway
const terrain = new TerrainBuilder({
  width: 56,
  depth: 56,
  segments: 140,
  maxHeight: 11,
  initialWaterLevel: 3.4,
  clippingPlanes: [slicePlane],
});
scene.add(terrain.group);

const strata = new StrataBlock({
  width: 24,
  depth: 24,
  clippingPlanes: [slicePlane],
});
strata.group.position.set(0, 0.2, 0);
scene.add(strata.group);

// 3. SVG Overlay (Paubha Scroll + Cartographic Callouts)
installSvgDefs(svgRoot);

const scroll = createPaubhaScroll(svgRoot, { mode: 'parchment' });
const pagoda = createPagodaVector(scroll.content, { x: 960, y: 690, scale: 1.05 });

const titleText = svgEl(
  'text',
  {
    x: 960,
    y: 250,
    'text-anchor': 'middle',
    fill: PALETTE_A.vermilion,
    'font-family': 'Georgia, serif',
    'font-size': 48,
    'font-weight': 700,
    opacity: 0,
  },
  scroll.content
);
titleText.textContent = 'THE ANCIENT LAKE & THE LIVING EARTH';

const compass = createCompassRose(svgRoot, 1790, 125);
const pin = createCalloutPin(svgRoot, {
  x: 960,
  y: 470,
  dx: 220,
  dy: -110,
  labelEn: 'LACUSTRINE BASIN · 1,400m',
  labelNe: 'प्राचीन कालीमाटी उपत्यका',
});
const depthWidget = createDepthComparisonWidget(svgRoot, {
  x: 90,
  y: 660,
  title: 'BASIN DEPTH PROFILE',
  aboveLabel: '72m Tower',
  belowLabel: '300m+ Clay',
});

// 4. GSAP Master Timeline (60fps deterministic)
const master = new MasterTimeline({
  fps: 60,
  onRender: (t) => {
    terrain.update(t);
    strata.update(t);
    if (composer) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  },
});

const tl = master.timeline;

// Continuous 3D camera motion across the full 10s sequence
animateCameraOrbit(camera, lookTarget, tl, {
  startAngle: 0.45,
  endAngle: 1.15,
  startRadius: 34,
  endRadius: 23,
  startY: 16,
  endY: 9.5,
  duration: 10.0,
  position: 0,
});

// Phase 1 (0.0s - 3.2s): Palette A Paubha Scroll Unroll + Pagoda Match-Cut
master.addLabel('paubha_intro', 0);
master.addSfxCue('scroll_unroll', 0.1);
scroll.unroll(tl, 1.3, 0, EASE.entrance);
tl.to(titleText, { opacity: 1, duration: 0.8, ease: EASE.entrance }, 0.8);
pagoda.morphToWireframe(tl, 0.9, 2.1);

// Phase 2 (3.2s - 6.0s): Spatial Wipe (Scroll Rolls Up -> 3D Basin Terrain + Water Drain)
master.addLabel('spatial_wipe', 3.2);
scroll.rollUp(tl, 1.0, 3.2, EASE.exit);
compass.animateIn(tl, 3.8);
master.addSfxCue('water_rush', 4.0);
terrain.setWaterLevel(0.9, 2.4, tl, 4.0);
master.addSfxCue('ui_pop', 4.5);
pin.animateIn(tl, 4.5);

// Phase 3 (6.0s - 10.0s): Cross-Section Slice + Borehole + Seismic Jelly-Bowl
master.addLabel('strata_slice', 6.0);
tl.to(slicePlane, { constant: 6.5, duration: 1.8, ease: EASE.camera }, 6.0);
depthWidget.animateIn(tl, 6.4);

const boreholeProxy = { depth: 0 };
tl.to(
  boreholeProxy,
  {
    depth: 1,
    duration: 1.6,
    ease: EASE.entrance,
    onUpdate: () => strata.setBoreholeDepth(boreholeProxy.depth),
  },
  6.8
);

master.addSfxCue('seismic_rumble', 7.6);
const seismicProxy = { intensity: 0 };
tl.to(
  seismicProxy,
  {
    intensity: 1.15,
    duration: 1.2,
    ease: 'sine.inOut',
    onUpdate: () => strata.setSeismicIntensity(seismicProxy.intensity),
  },
  7.6
);

master.markReady();
