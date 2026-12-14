import * as THREE from 'three';
import { createDirector } from './director.js';
import {
  createStylizedCharacter,
  animateCharacterTimeline,
} from './character-rig.js';
import {
  createSkyDome,
  createCinematicLighting,
  createTerrain,
  createDriftingClouds,
  createForestProps,
  createInstancedGrass,
  createAtmosphereParticles,
} from './environment-kit.js';
import { setupIBL, createPBRComposer } from './pbr-pipeline.js';
import { updateCameraDirector, buildMultiShotSequence } from './camera-director.js';
import { createKineticCaptions } from './kinetic-captions.js';

const SCENES = [
  {
    id: 'scene_01',
    start_sec: 0,
    end_sec: 5.0,
    narration: 'Every great story begins with a single step into an unknown world.',
    emotion: 'determined',
    pose: 'walk',
    walkFrom: [0, 0, -2.2],
    walkTo: [0, 0, 0.2],
  },
  {
    id: 'scene_02',
    start_sec: 5.0,
    end_sec: 10.0,
    narration: 'With expressive characters and living worlds, every frame feels alive.',
    emotion: 'happy',
    pose: 'speak_explain',
  },
];

const TOTAL_DURATION = 10.0;

const { width: initW, height: initH } = (() => {
  const p = new URLSearchParams(location.search);
  const s = p.get('size');
  if (s && /^\d+x\d+$/i.test(s)) {
    const [w, h] = s.toLowerCase().split('x').map(Number);
    return { width: w, height: h };
  }
  return { width: window.innerWidth, height: window.innerHeight };
})();

let composerApi = null;

const { scene, camera, renderer } = createDirector({
  totalDuration: TOTAL_DURATION,
  fov: 38,
  background: '#1e3a8a',
  onUpdate,
  onRender: () => {
    if (composerApi) composerApi.render();
    else renderer.render(scene, camera);
  },
  onReset,
});

// Subtle IBL + Bokeh DoF + Bloom + Film Grade
setupIBL(renderer, scene, { intensity: 0.45 });
composerApi = createPBRComposer(renderer, scene, camera, initW, initH, {
  bloomStrength: 0.18,
  dof: { enabled: true, focusDistance: 4.5, focalRange: 5.5, maxBlur: 3.4 },
});

// 1. Living 3D Environment
scene.add(createSkyDome({ topColor: '#1e3a8a', horizonColor: '#fde68a', sunColor: '#fffbeb' }));
createCinematicLighting(scene, { mood: 'golden', fogDensity: 0.011 });
const terrain = createTerrain({ style: 'stylized-3d', seed: 101 });
scene.add(terrain.mesh);
const clouds = createDriftingClouds(scene, { count: 10, seed: 42 });
const forest = createForestProps(scene, { count: 24, style: 'stylized-3d', heightAt: terrain.heightAt });
const grass = createInstancedGrass(scene, { count: 1400, style: 'stylized-3d', heightAt: terrain.heightAt });
const particles = createAtmosphereParticles(scene, { count: 120, color: '#fef08a' });

// 2. Detailed 3D Articulated Character (crisp cel-shaded toon by default)
const hero = createStylizedCharacter({
  style: 'stylized-3d',
  skinColor: '#e2a97e',
  shirtColor: '#2563eb',
  pantsColor: '#1e293b',
  accentColor: '#f59e0b',
  hairStyle: 'short',
  scale: 1.0,
  seed: 7,
});
scene.add(hero);

// 3. Dynamic Multi-Shot Camera Choreography
const isVertical = initH > initW;
const shots = [
  ...buildMultiShotSequence(0, 5.0, [0, 1.25, 0], isVertical),
  ...buildMultiShotSequence(5.0, 10.0, [0, 1.3, 0.2], isVertical),
];

// 4. Reels / YouTube Kinetic Captions
const captions = createKineticCaptions({
  scenes: SCENES,
  mode: 'reels-pop',
  accentColor: '#facc15',
});

function onReset() {
  hero.position.set(0, 0, -2.2);
  hero.rotation.set(0, 0, 0);
}

function onUpdate(t) {
  clouds.update(t);
  forest.update(t);
  grass.update(t);
  particles.update(t);

  const active = animateCharacterTimeline(hero, SCENES, t, {
    walkOpts: { groundHeightAt: terrain.heightAt },
  });
  if (active?.pose !== 'walk') {
    hero.position.set(0, terrain.heightAt(0, 0.2), 0.2);
    hero.rotation.y = 0;
  }

  const camState = updateCameraDirector(camera, shots, t);
  composerApi.update(t, { focusPoint: camState?.focusPoint });
  captions.update(t);
}

// Register deterministic continuity audit (camera cuts are explicit shot boundaries)
const shotCuts = shots.slice(1).map((s) => s.start);
window.__videoDirector.registerContinuityEvaluator((sampleT) => {
  onUpdate(sampleT);
  const rig = hero.userData.rig;
  return {
    pos: [camera.position.x, camera.position.y, camera.position.z],
    fov: camera.fov,
    joints: {
      heroZ: hero.position.z,
      lShoulderX: rig.leftArm.shoulder.rotation.x,
      rShoulderX: rig.rightArm.shoulder.rotation.x,
      lHipX: rig.leftLeg.hip.rotation.x,
      rHipX: rig.rightLeg.hip.rotation.x,
    },
  };
});

// Expose cuts helper for continuity check
window.__videoDirectorCuts = shotCuts;
