import * as THREE from 'three';
import {
  clamp,
  lerp,
  smootherstep,
  fbm1D,
  springStepResponse,
  evalBlink,
  evalSaccade,
  evalSpeechCadence,
  solveTwoBoneLegAngles,
} from './motion-physics.js';
import { createContactShadow, createProceduralPBRMaps } from './pbr-pipeline.js';
import {
  getSoftToonGradient,
  createFaceSkinTexture,
  createIrisTexture,
  createGarmentTexture,
  createHairTexture,
  createSculptedHeadGeometry,
  buildSculptedHairGroup,
  buildLoftedSkinnedTorsoAndNeck,
  buildLoftedSkinnedArm,
  buildLoftedSkinnedLeg,
  buildSculptedHand,
  buildSculptedShoe,
} from './character-mesh.js';

/**
 * Stylized smooth-banded cel-shading gradient map for MeshToonMaterial.
 */
export function getToonGradient() {
  return getSoftToonGradient();
}

let _skinMaps = null;
let _fabricMaps = null;
function getMaterialMaps(kind) {
  if (kind === 'skin') {
    if (!_skinMaps) _skinMaps = createProceduralPBRMaps({ type: 'skin', size: 128, repeat: 2, normalStrength: 0.7 });
    return _skinMaps;
  }
  if (kind === 'fabric') {
    if (!_fabricMaps) _fabricMaps = createProceduralPBRMaps({ type: 'fabric', size: 128, repeat: 4, normalStrength: 1.1 });
    return _fabricMaps;
  }
  return null;
}

function addStylizedRim(mat, rimColor = '#ffe4c4', rimStrength = 0.18) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: new THREE.Color(rimColor) };
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.fragmentShader = `
      uniform vec3 uRimColor;
      uniform float uRimStrength;
    ` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      float rimFresnel = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 3.0);
      gl_FragColor.rgb += uRimColor * rimFresnel * uRimStrength;
      #include <dithering_fragment>
      `
    );
  };
  return mat;
}

function makeMaterial(color, style = 'stylized-3d', opts = {}) {
  const { materialKind, rimStrength = 0.16, ...rest } = opts;
  const col = new THREE.Color(color);
  if (style === 'stylized-3d') {
    const mat = new THREE.MeshToonMaterial({
      color: col,
      gradientMap: getToonGradient(),
      ...rest,
    });
    if (rimStrength > 0) addStylizedRim(mat, '#fff3db', rimStrength);
    return mat;
  }
  if (style === 'pbr-cinematic' && materialKind === 'skin') {
    const maps = getMaterialMaps('skin');
    return new THREE.MeshPhysicalMaterial({
      color: col,
      roughness: rest.roughness ?? 0.50,
      metalness: 0.0,
      sheen: 0.35,
      sheenRoughness: 0.62,
      sheenColor: new THREE.Color('#ffcab0'),
      normalMap: maps.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughnessMap: maps.roughnessMap,
      ...rest,
    });
  }
  if (style === 'pbr-cinematic' && materialKind === 'fabric') {
    const maps = getMaterialMaps('fabric');
    return new THREE.MeshPhysicalMaterial({
      color: col,
      roughness: rest.roughness ?? 0.84,
      metalness: 0.0,
      sheen: 0.45,
      sheenRoughness: 0.72,
      normalMap: maps.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: maps.roughnessMap,
      ...rest,
    });
  }
  return new THREE.MeshStandardMaterial({
    color: col,
    roughness: style === 'papercraft' ? 0.92 : (rest.roughness ?? 0.65),
    metalness: style === 'papercraft' ? 0.0 : (rest.metalness ?? 0.05),
    ...rest,
  });
}

/**
 * Build a studio-grade articulated 3D character powered by a continuous `THREE.SkinnedMesh`
 * skeleton (seamless torso, shoulders, elbows, knees), sculpted anatomical face with recessed
 * eye sockets, textured radial irises, lash arcs, sculpted swept hair locks, articulated hands,
 * and tailored footwear.
 */
export function createStylizedCharacter({
  style = 'stylized-3d',
  skinColor = '#e2a97e',
  shirtColor = '#2563eb',
  pantsColor = '#1e293b',
  accentColor = '#f59e0b',
  hairColor = '#1f1b18',
  eyeColor = '#3b2416',
  hairStyle = 'short', // 'short' | 'bun' | 'long' | 'turban' | 'bald'
  beard = false,
  glasses = false,
  skirt = false,
  scale = 1.0,
  seed = 1,
} = {}) {
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  // Soft ground contact shadow
  const contactShadow = createContactShadow({ radius: 0.48, opacity: 0.40 });
  root.add(contactShadow);

  // Textures & Materials
  const faceSkinTex = createFaceSkinTexture(skinColor, { beard, hairColor });
  const shirtTex = createGarmentTexture(shirtColor, accentColor, { isPants: false });
  const pantsTex = createGarmentTexture(pantsColor, accentColor, { isPants: true });
  const hairTex = createHairTexture(hairColor);
  const irisTex = createIrisTexture(eyeColor);

  const faceSkinMat = makeMaterial('#ffffff', style, { map: faceSkinTex, materialKind: 'skin', rimStrength: 0.14 });
  const skinMat = makeMaterial(skinColor, style, { materialKind: 'skin', rimStrength: 0.14 });
  const shirtMat = makeMaterial('#ffffff', style, { map: shirtTex, materialKind: 'fabric', rimStrength: 0.18 });
  const pantsMat = makeMaterial('#ffffff', style, { map: pantsTex, materialKind: 'fabric', rimStrength: 0.12 });
  const accentMat = makeMaterial(accentColor, style, { materialKind: 'fabric', rimStrength: 0.16 });
  const hairMat = makeMaterial('#ffffff', style, { map: hairTex, roughness: 0.65, rimStrength: 0.18 });
  const shoeMat = makeMaterial('#27221e', style, { roughness: 0.58, rimStrength: 0.12 });
  const metalMat = makeMaterial('#d4af37', 'pbr-cinematic', { metalness: 0.85, roughness: 0.25 });

  // --- SKELETON HIERARCHY (exact bind coordinates matching lofted SkinnedMeshes) ---
  const hips = new THREE.Bone();
  hips.position.set(0, 0.90, 0);
  root.add(hips);

  const spine = new THREE.Bone();
  spine.position.set(0, 0.08, 0);
  hips.add(spine);

  const chest = new THREE.Bone();
  chest.position.set(0, 0.20, 0);
  spine.add(chest);

  const neck = new THREE.Bone();
  neck.position.set(0, 0.25, 0);
  chest.add(neck);

  const head = new THREE.Bone();
  head.position.set(0, 0.10, 0);
  neck.add(head);

  const lClav = new THREE.Bone();
  lClav.position.set(-0.07, 0.205, 0);
  chest.add(lClav);
  const lSh = new THREE.Bone();
  lSh.position.set(-0.132, 0, 0);
  lClav.add(lSh);
  const lElb = new THREE.Bone();
  lElb.position.set(-0.018, -0.22, 0);
  lSh.add(lElb);
  const lHandBone = new THREE.Bone();
  lHandBone.position.set(0, -0.24, 0);
  lElb.add(lHandBone);

  const rClav = new THREE.Bone();
  rClav.position.set(0.07, 0.205, 0);
  chest.add(rClav);
  const rSh = new THREE.Bone();
  rSh.position.set(0.132, 0, 0);
  rClav.add(rSh);
  const rElb = new THREE.Bone();
  rElb.position.set(0.018, -0.22, 0);
  rSh.add(rElb);
  const rHandBone = new THREE.Bone();
  rHandBone.position.set(0, -0.24, 0);
  rElb.add(rHandBone);

  const lHip = new THREE.Bone();
  lHip.position.set(-0.11, -0.05, 0);
  hips.add(lHip);
  const lKnee = new THREE.Bone();
  lKnee.position.set(0, -0.39, 0);
  lHip.add(lKnee);
  const lFootBone = new THREE.Bone();
  lFootBone.position.set(0, -0.39, 0);
  lKnee.add(lFootBone);

  const rHip = new THREE.Bone();
  rHip.position.set(0.11, -0.05, 0);
  hips.add(rHip);
  const rKnee = new THREE.Bone();
  rKnee.position.set(0, -0.39, 0);
  rHip.add(rKnee);
  const rFootBone = new THREE.Bone();
  rFootBone.position.set(0, -0.39, 0);
  rKnee.add(rFootBone);

  const bones = [
    hips, spine, chest, neck, head,
    lClav, lSh, lElb, lHandBone,
    rClav, rSh, rElb, rHandBone,
    lHip, lKnee, lFootBone,
    rHip, rKnee, rFootBone,
  ];
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  // --- CONTINUOUS SKINNED MESHES (Torso, Neck, Arms, Legs) ---
  root.add(buildLoftedSkinnedTorsoAndNeck(shirtMat, skinMat, accentMat, pantsMat, skeleton, {
    hips: 0, spine: 1, chest: 2, neck: 3, head: 4,
  }));
  root.add(buildLoftedSkinnedArm(-1, shirtMat, skinMat, accentMat, skeleton, {
    chest: 2, shoulder: 6, elbow: 7, hand: 8,
  }));
  root.add(buildLoftedSkinnedArm(1, shirtMat, skinMat, accentMat, skeleton, {
    chest: 2, shoulder: 10, elbow: 11, hand: 12,
  }));
  root.add(buildLoftedSkinnedLeg(-1, pantsMat, skeleton, {
    hips: 0, hip: 13, knee: 14, foot: 15,
  }));
  root.add(buildLoftedSkinnedLeg(1, pantsMat, skeleton, {
    hips: 0, hip: 16, knee: 17, foot: 18,
  }));

  // Tailored collar trim & diagonal sash/lapel anchored on chest/hips
  const collarTrim = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.018, 10, 22), accentMat);
  collarTrim.rotation.x = Math.PI * 0.52;
  collarTrim.position.set(0, 0.295, 0.008);
  chest.add(collarTrim);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.048, 0.024), metalMat);
  buckle.position.set(0, 0.045, 0.158);
  hips.add(buckle);

  let scarfPivot = null;
  if (accentColor) {
    scarfPivot = new THREE.Group();
    scarfPivot.position.set(-0.11, 0.27, -0.09);
    const tailGeo = new THREE.BoxGeometry(0.075, 0.30, 0.018);
    tailGeo.translate(0, -0.15, 0);
    const tail = new THREE.Mesh(tailGeo, accentMat);
    tail.castShadow = true;
    scarfPivot.add(tail);
    chest.add(scarfPivot);
  }

  let clothSkirt = null;
  if (skirt) {
    const skirtGeo = new THREE.CylinderGeometry(0.20, 0.34, 0.56, 24, 1, false);
    skirtGeo.scale(1.08, 1, 0.86);
    skirtGeo.translate(0, -0.26, 0);
    clothSkirt = new THREE.Mesh(skirtGeo, pantsMat);
    clothSkirt.castShadow = true;
    clothSkirt.receiveShadow = true;
    hips.add(clothSkirt);
  }

  // --- SCULPTED HANDS & SHOES ---
  const lHandRig = buildSculptedHand(-1, skinMat);
  lHandBone.add(lHandRig.hand);
  const rHandRig = buildSculptedHand(1, skinMat);
  rHandBone.add(rHandRig.hand);

  const lShoe = buildSculptedShoe(shoeMat);
  lFootBone.add(lShoe);
  const rShoe = buildSculptedShoe(shoeMat);
  rFootBone.add(rShoe);

  // --- SCULPTED ANATOMICAL HEAD & FACE (scaled cleanly for sleek proportions) ---
  const headVisual = new THREE.Group();
  headVisual.scale.setScalar(0.92);
  headVisual.position.set(0, 0.02, 0);
  head.add(headVisual);

  const headGeo = createSculptedHeadGeometry(0.188);
  const cranium = new THREE.Mesh(headGeo, faceSkinMat);
  cranium.castShadow = true;
  cranium.receiveShadow = false;
  headVisual.add(cranium);

  // Sculpted Ears tucked smoothly at sides of cranium
  const earGeo = new THREE.SphereGeometry(0.036, 14, 12);
  earGeo.scale(0.42, 1.15, 0.78);
  const leftEar = new THREE.Mesh(earGeo, skinMat);
  leftEar.position.set(-0.164, 0.168, -0.012);
  leftEar.rotation.y = -0.22;
  const rightEar = new THREE.Mesh(earGeo, skinMat);
  rightEar.position.set(0.164, 0.168, -0.012);
  rightEar.rotation.y = 0.22;
  headVisual.add(leftEar, rightEar);

  // Recessed Realistic Eyes with Radial Iris Texture, Lash Arc & Upper/Lower Eyelids
  const scleraMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.26, metalness: 0.0 });
  const irisMat = new THREE.MeshBasicMaterial({ map: irisTex });
  const catchMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const lashMat = new THREE.MeshBasicMaterial({ color: '#18181b' });
  const corneaMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.04,
    roughness: 0.06,
    clearcoat: 0.75,
    clearcoatRoughness: 0.08,
    depthWrite: false,
  });

  function buildEye(side) {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.058, 0.200, 0.148);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.028, 18, 14), scleraMat);
    sclera.scale.set(1.0, 1.0, 0.74);
    eyeGroup.add(sclera);

    const gazePivot = new THREE.Group();
    eyeGroup.add(gazePivot);

    // Slightly domed iris disc aligned cleanly with CircleGeometry UVs
    const irisGeo = new THREE.CircleGeometry(0.016, 22);
    const iPos = irisGeo.attributes.position;
    for (let i = 0; i < iPos.count; i++) {
      const ix = iPos.getX(i);
      const iy = iPos.getY(i);
      const rNorm = Math.min(1, Math.hypot(ix, iy) / 0.016);
      iPos.setZ(i, (1 - rNorm * rNorm) * 0.0045);
    }
    irisGeo.computeVertexNormals();
    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.position.set(0, 0, 0.0195);
    gazePivot.add(iris);

    const catchlight1 = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 6, 6), catchMat);
    catchlight1.position.set(0.005, 0.006, 0.0235);
    const catchlight2 = new THREE.Mesh(new THREE.SphereGeometry(0.0020, 6, 6), catchMat);
    catchlight2.position.set(-0.004, -0.004, 0.0235);
    gazePivot.add(catchlight1, catchlight2);

    const cornea = new THREE.Mesh(new THREE.SphereGeometry(0.0295, 16, 12), corneaMat);
    cornea.scale.set(1.0, 1.0, 0.76);
    eyeGroup.add(cornea);

    const upperLid = new THREE.Group();
    const upperLidCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.0315, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      skinMat
    );
    upperLidCap.scale.set(1.05, 1.06, 0.80);
    upperLid.add(upperLidCap);

    // Sleek dark upper eyelash rim framing the eye
    const lashGeo = new THREE.TorusGeometry(0.0305, 0.0026, 6, 16, Math.PI * 0.78);
    lashGeo.rotateZ(Math.PI * 0.11);
    lashGeo.rotateX(Math.PI * 0.48);
    const lash = new THREE.Mesh(lashGeo, lashMat);
    lash.scale.set(1.0, 1.0, 0.78);
    upperLid.add(lash);

    upperLid.rotation.x = -Math.PI * 0.42;
    eyeGroup.add(upperLid);

    const lowerLid = new THREE.Mesh(
      new THREE.SphereGeometry(0.0310, 16, 10, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.44),
      skinMat
    );
    lowerLid.scale.set(1.04, 1.05, 0.79);
    lowerLid.rotation.x = 0.24;
    eyeGroup.add(lowerLid);

    headVisual.add(eyeGroup);
    return { eyeGroup, gazePivot, iris, upperLid, lowerLid, eyelid: upperLid };
  }

  const leftEye = buildEye(-1);
  const rightEye = buildEye(1);

  // Sculpted Curved Eyebrows seated on brow ridge
  const browCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.022, -0.002, -0.003),
    new THREE.Vector3(0, 0.005, 0.002),
    new THREE.Vector3(0.022, -0.003, -0.004),
  ]);
  const browGeo = new THREE.TubeGeometry(browCurve, 10, 0.0068, 6, false);
  const leftBrow = new THREE.Mesh(browGeo, hairMat);
  leftBrow.position.set(-0.058, 0.242, 0.171);
  const rightBrow = new THREE.Mesh(browGeo, hairMat);
  rightBrow.position.set(0.058, 0.242, 0.171);
  headVisual.add(leftBrow, rightBrow);

  // Natural Sculpted Mouth & Curved Lips seated cleanly on the sculpted lip mound
  const mouthRoot = new THREE.Group();
  mouthRoot.position.set(0, 0.106, 0.160);
  headVisual.add(mouthRoot);

  const lipColor = new THREE.Color(skinColor).lerp(new THREE.Color('#a8424a'), 0.54);
  const lipMat = makeMaterial(lipColor, style, { roughness: 0.42, rimStrength: 0.08 });
  const cavityMat = new THREE.MeshBasicMaterial({ color: '#2b090e' });
  const teethMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });

  const cavity = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 8), cavityMat);
  cavity.scale.set(1.25, 0.42, 0.34);
  cavity.position.set(0, 0, -0.001);
  mouthRoot.add(cavity);

  const upperTeeth = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.008, 0.010), teethMat);
  upperTeeth.position.set(0, 0.0045, 0.005);
  mouthRoot.add(upperTeeth);

  const upperLipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.024, -0.002, -0.006),
    new THREE.Vector3(-0.009, 0.004, 0.005),
    new THREE.Vector3(0, 0.0025, 0.007),
    new THREE.Vector3(0.009, 0.004, 0.005),
    new THREE.Vector3(0.024, -0.002, -0.006),
  ]);
  const upperLip = new THREE.Mesh(new THREE.TubeGeometry(upperLipCurve, 14, 0.0062, 7, false), lipMat);
  upperLip.position.set(0, 0.006, 0.006);
  mouthRoot.add(upperLip);

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.002, -0.036);
  mouthRoot.add(jawPivot);

  const lowerLipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.021, 0.001, -0.005),
    new THREE.Vector3(0, -0.004, 0.006),
    new THREE.Vector3(0.021, 0.001, -0.005),
  ]);
  const lowerLip = new THREE.Mesh(new THREE.TubeGeometry(lowerLipCurve, 12, 0.0064, 7, false), lipMat);
  lowerLip.position.set(0, -0.006, 0.042);
  jawPivot.add(lowerLip);

  // Sculpted Hair Locks + Sideburns + Optional Beard/Glasses
  const hairGroup = buildSculptedHairGroup(hairMat, { hairStyle, accentMat });
  headVisual.add(hairGroup);
  const hairPivot = hairGroup.userData?.hairPivot || null;

  if (glasses) {
    const rimMat = makeMaterial('#334155', 'pbr-cinematic', { metalness: 0.72, roughness: 0.22 });
    const lFrame = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.0045, 8, 20), rimMat);
    lFrame.position.set(-0.058, 0.200, 0.168);
    const rFrame = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.0045, 8, 20), rimMat);
    rFrame.position.set(0.058, 0.200, 0.168);
    const bridgeBar = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.040, 6), rimMat);
    bridgeBar.rotation.z = Math.PI * 0.5;
    bridgeBar.position.set(0, 0.202, 0.170);
    headVisual.add(lFrame, rFrame, bridgeBar);
  }

  root.userData.rig = {
    root,
    skeleton,
    contactShadow,
    hips,
    spine,
    chest,
    neck,
    head,
    headVisual,
    hairGroup,
    hairPivot,
    scarfPivot,
    clothSkirt,
    leftEye,
    rightEye,
    leftBrow,
    rightBrow,
    mouth: mouthRoot,
    cavity,
    upperLip,
    jawPivot,
    leftArm: {
      clavicle: lClav,
      shoulder: lSh,
      elbow: lElb,
      hand: lHandBone,
      thumbPivot: lHandRig.thumbPivot,
      fingersPivot: lHandRig.fingersPivot,
      side: -1,
    },
    rightArm: {
      clavicle: rClav,
      shoulder: rSh,
      elbow: rElb,
      hand: rHandBone,
      thumbPivot: rHandRig.thumbPivot,
      fingersPivot: rHandRig.fingersPivot,
      side: 1,
    },
    leftLeg: { hip: lHip, knee: lKnee, foot: lFootBone },
    rightLeg: { hip: rHip, knee: rKnee, foot: rFootBone },
    seed,
  };

  return root;
}

function setHandPose(arm, shape = 'relaxed', t = 0) {
  if (!arm?.fingersPivot || !arm?.thumbPivot) return;
  const micro = fbm1D(t * 1.4, 2, arm.side * 19 + 7) * 0.08;
  let curl = 0.42 + micro;
  let thumbCurl = 0.22;
  if (shape === 'open') {
    curl = 0.12 + micro * 0.6;
    thumbCurl = 0.06;
  } else if (shape === 'point') {
    curl = 0.85;
    thumbCurl = 0.45;
  } else if (shape === 'fist') {
    curl = 1.25;
    thumbCurl = 0.65;
  } else if (shape === 'pray') {
    curl = 0.05;
    thumbCurl = 0.05;
  }
  arm.fingersPivot.rotation.x = -curl;
  arm.thumbPivot.rotation.x = -thumbCurl;
}

/**
 * Drive facial expressions, organic blinking, eye saccades, and coarticulated jaw/lip speech.
 */
export function setExpression(character, emotion = 'neutral', t = 0, isSpeaking = false, speechOpts = null) {
  const rig = character.userData?.rig;
  if (!rig) return;
  const { leftEye, rightEye, leftBrow, rightBrow, mouth, cavity, jawPivot, seed } = rig;

  const blink = evalBlink(t, seed);
  const happySquint = emotion === 'happy' ? 0.16 : 0;
  const upperOpen = -Math.PI * 0.42;
  const upperClosed = 0.14;
  const upperAngle = lerp(upperOpen, upperClosed, clamp(blink.closure + happySquint * 0.25, 0, 1));
  const lowerAngle = 0.24 - blink.lowerLidLift * 0.32 - happySquint * 0.20;

  leftEye.upperLid.rotation.x = upperAngle;
  rightEye.upperLid.rotation.x = upperAngle;
  leftEye.lowerLid.rotation.x = lowerAngle;
  rightEye.lowerLid.rotation.x = lowerAngle;

  const saccade = evalSaccade(t, seed);
  if (leftEye.gazePivot && rightEye.gazePivot) {
    leftEye.gazePivot.rotation.set(saccade.pitch, saccade.yaw, 0);
    rightEye.gazePivot.rotation.set(saccade.pitch, saccade.yaw, 0);
  }

  const cadence = isSpeaking
    ? evalSpeechCadence(t, speechOpts?.scene || { start_sec: 0, end_sec: t + 10 }, seed)
    : { jawOpen: 0, lipSpread: 0, lipPucker: 0, emphasis: 0, isSpeaking: false };

  const emLift = cadence.emphasis * 0.007;
  let browY = 0.242 + emLift;
  let browTilt = 0;
  if (emotion === 'happy') { browY = 0.250 + emLift; browTilt = -0.09; }
  else if (emotion === 'sad' || emotion === 'worried') { browY = 0.242 + emLift; browTilt = 0.22; }
  else if (emotion === 'surprised') { browY = 0.264; browTilt = -0.12; }
  else if (emotion === 'determined' || emotion === 'angry') { browY = 0.232 + emLift * 0.5; browTilt = -0.26; }
  else if (emotion === 'thoughtful') { browY = 0.246; browTilt = 0.10; }

  leftBrow.position.y = browY;
  rightBrow.position.y = browY;
  leftBrow.rotation.z = browTilt;
  rightBrow.rotation.z = -browTilt;

  if (jawPivot && cavity) {
    if (isSpeaking && cadence.isSpeaking) {
      const open = cadence.jawOpen;
      jawPivot.rotation.x = open * 0.34;
      cavity.scale.set(1.20 + cadence.lipSpread * 0.3 - cadence.lipPucker * 0.25, 0.30 + open * 1.5, 0.32);
      mouth.scale.set(1.0 + cadence.lipSpread * 0.14 - cadence.lipPucker * 0.16, 1.0, 1.0);
      mouth.rotation.z = 0;
    } else if (emotion === 'surprised') {
      jawPivot.rotation.x = 0.30;
      cavity.scale.set(0.85, 1.65, 0.32);
      mouth.scale.set(0.84, 1.0, 1.0);
      mouth.rotation.z = 0;
    } else if (emotion === 'happy') {
      jawPivot.rotation.x = 0.07;
      cavity.scale.set(1.38, 0.55, 0.30);
      mouth.scale.set(1.14, 1.0, 1.0);
      mouth.rotation.z = 0;
    } else if (emotion === 'sad' || emotion === 'worried') {
      jawPivot.rotation.x = 0.02;
      cavity.scale.set(1.0, 0.28, 0.28);
      mouth.scale.set(0.92, 0.9, 1.0);
      mouth.rotation.z = 0.07;
    } else {
      jawPivot.rotation.x = 0.01;
      cavity.scale.set(1.05, 0.22, 0.26);
      mouth.scale.set(1.0, 1.0, 1.0);
      mouth.rotation.z = 0;
    }
  }
}

function evaluatePoseAngles(pose, t, seed = 1, walkOpts = {}) {
  const breath = fbm1D(t * 0.85, 2, seed + 3);
  const shift = fbm1D(t * 0.42, 2, seed + 17);
  const drift = fbm1D(t * 0.65, 2, seed + 41);

  const a = {
    hipsY: 0.885 + breath * 0.008,
    hipsRx: 0,
    hipsRy: shift * 0.04,
    hipsRz: shift * 0.025,
    spineRx: 0.025 + breath * 0.02,
    spineRy: -shift * 0.035,
    spineRz: -shift * 0.018,
    neckRx: -breath * 0.012,
    headRx: fbm1D(t * 0.55, 2, seed + 61) * 0.042,
    headRy: fbm1D(t * 0.38, 2, seed + 79) * 0.085,
    headRz: drift * 0.032,
    lClavZ: -0.02 - breath * 0.022,
    rClavZ: 0.02 + breath * 0.022,
    lShX: 0.06 + drift * 0.04,
    lShY: 0.04,
    lShZ: -0.14 - breath * 0.02,
    lElbX: -0.24 - breath * 0.03,
    lElbZ: 0,
    lHandPose: 'relaxed',
    rShX: 0.06 - drift * 0.04,
    rShY: -0.04,
    rShZ: 0.14 + breath * 0.02,
    rElbX: -0.24 + breath * 0.03,
    rElbZ: 0,
    rHandPose: 'relaxed',
    lHipX: -0.02,
    lHipZ: 0.02,
    lKneeX: 0.04,
    lFootX: -0.02,
    rHipX: 0.02,
    rHipZ: -0.02,
    rKneeX: 0.04,
    rFootX: -0.02,
    skirtRx: breath * 0.02,
    hairRx: 0.04 + breath * 0.03,
    scarfRx: 0.06 + fbm1D(t * 1.3, 2, seed + 93) * 0.06,
  };

  if (pose === 'walk') {
    const speed = walkOpts.speed ?? 4.6;
    const stride = walkOpts.stride ?? 0.46;
    const armSwing = walkOpts.armSwing ?? 0.42;
    const phase = walkOpts.phase ?? (t * speed);

    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const bounce = Math.abs(Math.cos(phase));

    a.hipsY = 0.855 + bounce * 0.038;
    a.hipsRy = s * 0.095;
    a.hipsRz = c * 0.038;
    a.spineRx = 0.075 + Math.abs(s) * 0.02;
    a.spineRy = -s * 0.11;
    a.spineRz = -c * 0.022;
    a.headRx = -0.045 - bounce * 0.02;
    a.headRy = s * 0.022;

    const computeLeg = (legPhase) => {
      const cyc = ((legPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const stanceFrac = 0.56;
      const stanceRad = stanceFrac * Math.PI * 2;
      let footZ, footY, footPitch;
      if (cyc < stanceRad) {
        const u = cyc / stanceRad;
        footZ = lerp(stride * 0.66, -stride * 0.66, u);
        footY = -0.745;
        footPitch = lerp(0.22, -0.30, u * u);
      } else {
        const u = (cyc - stanceRad) / (Math.PI * 2 - stanceRad);
        footZ = lerp(-stride * 0.66, stride * 0.66, smootherstep(0, 1, u));
        footY = -0.745 + Math.sin(u * Math.PI) * 0.14;
        footPitch = lerp(-0.30, 0.22, u);
      }
      const ik = solveTwoBoneLegAngles(footY, footZ, 0.39, 0.39);
      return {
        hipX: ik.hipPitch,
        kneeX: ik.kneeBend,
        footX: -(ik.hipPitch + ik.kneeBend) + footPitch,
      };
    };

    const legL = computeLeg(phase);
    const legR = computeLeg(phase + Math.PI);
    a.lHipX = legL.hipX;
    a.lKneeX = legL.kneeX;
    a.lFootX = legL.footX;
    a.rHipX = legR.hipX;
    a.rKneeX = legR.kneeX;
    a.rFootX = legR.footX;

    const lagL = Math.sin(phase - 0.35);
    const lagR = Math.sin(phase + Math.PI - 0.35);
    a.lClavZ = -0.03 - s * 0.03;
    a.rClavZ = 0.03 + s * 0.03;
    a.lShX = -s * armSwing;
    a.rShX = s * armSwing;
    a.lShZ = -0.16;
    a.rShZ = 0.16;
    a.lElbX = -0.28 - Math.max(0, -lagL) * 0.34;
    a.rElbX = -0.28 - Math.max(0, -lagR) * 0.34;
    a.skirtRx = 0.06 + Math.abs(s) * 0.05;
    a.hairRx = 0.12 + bounce * 0.10;
    a.scarfRx = 0.20 + bounce * 0.14;
    return a;
  }

  if (pose === 'speak_explain') {
    const g1 = fbm1D(t * 1.45, 2, seed + 101);
    const g2 = fbm1D(t * 1.72, 2, seed + 202);
    a.hipsRz = 0.028 + shift * 0.018;
    a.spineRx = 0.04 + breath * 0.015;
    a.spineRy = g1 * 0.08;
    a.headRy = g2 * 0.11;
    a.headRx = fbm1D(t * 2.1, 2, seed + 303) * 0.055;
    a.lClavZ = -0.06 - g1 * 0.03;
    a.rClavZ = 0.07 + g2 * 0.035;
    a.lShX = -0.45 + g1 * 0.20;
    a.lShY = 0.14;
    a.lShZ = -0.24 - g2 * 0.06;
    a.lElbX = -0.82 + g2 * 0.22;
    a.lHandPose = 'open';
    a.rShX = -0.58 - g2 * 0.22;
    a.rShY = -0.14;
    a.rShZ = 0.26 + g1 * 0.06;
    a.rElbX = -0.90 + g1 * 0.22;
    a.rHandPose = 'open';
  } else if (pose === 'wave') {
    const w = Math.sin(t * 6.8 + fbm1D(t * 1.2, 2, seed) * 0.5);
    a.spineRz = -0.05;
    a.headRz = 0.08;
    a.headRy = -0.06;
    a.rClavZ = 0.14;
    a.rShX = -0.22;
    a.rShZ = 2.28;
    a.rElbZ = 0.42 + w * 0.34;
    a.rHandPose = 'open';
    a.lShX = 0.08;
    a.lShZ = -0.16;
    a.lElbX = -0.26;
  } else if (pose === 'point') {
    const bob = fbm1D(t * 1.2, 2, seed + 55) * 0.04;
    a.spineRy = -0.14;
    a.headRy = -0.08;
    a.rClavZ = 0.08;
    a.rShX = -1.30 + bob;
    a.rShY = -0.12;
    a.rShZ = 0.16;
    a.rElbX = -0.16;
    a.rHandPose = 'point';
    a.lShX = 0.06;
    a.lShZ = -0.16;
    a.lElbX = -0.24;
  } else if (pose === 'pray') {
    a.spineRx = 0.06;
    a.headRx = 0.14;
    a.lClavZ = -0.04;
    a.rClavZ = 0.04;
    a.lShX = -0.74;
    a.lShY = 0.34;
    a.lShZ = -0.12;
    a.lElbX = -1.16;
    a.lHandPose = 'pray';
    a.rShX = -0.74;
    a.rShY = -0.34;
    a.rShZ = 0.12;
    a.rElbX = -1.16;
    a.rHandPose = 'pray';
  } else if (pose === 'carry_yoke') {
    a.spineRx = 0.10;
    a.lClavZ = -0.10;
    a.rClavZ = 0.10;
    a.lShX = -0.84;
    a.lShY = 0.10;
    a.lShZ = -0.52;
    a.lElbX = -1.34;
    a.lHandPose = 'fist';
    a.rShX = -0.84;
    a.rShY = -0.10;
    a.rShZ = 0.52;
    a.rElbX = -1.34;
    a.rHandPose = 'fist';
  } else if (pose === 'celebrate') {
    const bounce = Math.abs(Math.sin(t * 4.5));
    a.hipsY = 0.885 + bounce * 0.045;
    a.lClavZ = -0.14;
    a.rClavZ = 0.14;
    a.lShX = -0.22;
    a.lShZ = -2.35 - fbm1D(t * 3.0, 2, seed + 12) * 0.18;
    a.lElbX = -0.28;
    a.lHandPose = 'open';
    a.rShX = -0.22;
    a.rShZ = 2.35 + fbm1D(t * 3.0, 2, seed + 24) * 0.18;
    a.rElbX = -0.28;
    a.rHandPose = 'open';
  } else if (pose === 'think') {
    a.hipsRz = -0.025;
    a.headRx = 0.08;
    a.headRz = 0.07;
    a.rClavZ = 0.04;
    a.rShX = -0.95;
    a.rShY = -0.28;
    a.rShZ = 0.10;
    a.rElbX = -1.48;
    a.rHandPose = 'relaxed';
    a.lShX = 0.10;
    a.lShZ = -0.15;
    a.lElbX = -0.45;
  }

  return a;
}

function applyEvaluatedAngles(character, a, t) {
  const rig = character.userData?.rig;
  if (!rig) return;

  rig.hips.position.y = a.hipsY;
  rig.hips.rotation.set(a.hipsRx, a.hipsRy, a.hipsRz);
  if (rig.contactShadow) {
    const lift = Math.max(0, a.hipsY - 0.86);
    rig.contactShadow.scale.setScalar(1 + lift * 1.4);
  }

  // Split spine curvature smoothly across lumbar spine & thoracic chest
  rig.spine.rotation.set(a.spineRx * 0.45, a.spineRy * 0.45, a.spineRz * 0.45);
  rig.chest.rotation.set(a.spineRx * 0.55, a.spineRy * 0.55, a.spineRz * 0.55);
  rig.neck.rotation.set(a.neckRx, 0, 0);
  rig.head.rotation.set(a.headRx, a.headRy, a.headRz);

  rig.leftArm.clavicle.rotation.z = a.lClavZ;
  rig.rightArm.clavicle.rotation.z = a.rClavZ;

  rig.leftArm.shoulder.rotation.set(a.lShX, a.lShY, a.lShZ);
  rig.leftArm.elbow.rotation.set(a.lElbX, 0, a.lElbZ);
  setHandPose(rig.leftArm, a.lHandPose, t);

  rig.rightArm.shoulder.rotation.set(a.rShX, a.rShY, a.rShZ);
  rig.rightArm.elbow.rotation.set(a.rElbX, 0, a.rElbZ);
  setHandPose(rig.rightArm, a.rHandPose, t);

  rig.leftLeg.hip.rotation.set(a.lHipX, 0, a.lHipZ);
  rig.leftLeg.knee.rotation.set(a.lKneeX, 0, 0);
  rig.leftLeg.foot.rotation.set(a.lFootX, 0, 0);

  rig.rightLeg.hip.rotation.set(a.rHipX, 0, a.rHipZ);
  rig.rightLeg.knee.rotation.set(a.rKneeX, 0, 0);
  rig.rightLeg.foot.rotation.set(a.rFootX, 0, 0);

  if (rig.clothSkirt) rig.clothSkirt.rotation.x = a.skirtRx;
  if (rig.hairPivot) rig.hairPivot.rotation.x = a.hairRx;
  if (rig.scarfPivot) rig.scarfPivot.rotation.x = a.scarfRx;
}

function blendPoseAngles(a, b, w) {
  const out = {};
  for (const k of Object.keys(a)) {
    if (typeof a[k] === 'number' && typeof b[k] === 'number') {
      out[k] = lerp(a[k], b[k], w);
    } else {
      out[k] = w >= 0.5 ? b[k] : a[k];
    }
  }
  return out;
}

export function applyIdleBreathing(character, t, phase = 0) {
  const rig = character.userData?.rig;
  if (!rig) return;
  const a = evaluatePoseAngles('idle', t + phase, rig.seed);
  rig.hips.position.y = a.hipsY;
  rig.hips.rotation.set(a.hipsRx, a.hipsRy, a.hipsRz);
  rig.spine.rotation.set(a.spineRx * 0.45, a.spineRy * 0.45, a.spineRz * 0.45);
  rig.chest.rotation.set(a.spineRx * 0.55, a.spineRy * 0.55, a.spineRz * 0.55);
  rig.head.rotation.set(a.headRx, a.headRy, a.headRz);
  rig.leftArm.clavicle.rotation.z = a.lClavZ;
  rig.rightArm.clavicle.rotation.z = a.rClavZ;
  if (rig.hairPivot) rig.hairPivot.rotation.x = a.hairRx;
  if (rig.scarfPivot) rig.scarfPivot.rotation.x = a.scarfRx;
}

export function applyWalkCycle(character, t, opts = {}) {
  const rig = character.userData?.rig;
  if (!rig) return;
  const a = evaluatePoseAngles('walk', t, rig.seed, opts);
  applyEvaluatedAngles(character, a, t);
}

export function applyPose(character, pose = 'idle', t = 0) {
  const rig = character.userData?.rig;
  if (!rig) return;
  const a = evaluatePoseAngles(pose, t, rig.seed);
  applyEvaluatedAngles(character, a, t);
}

export function applyGroundedWalk(character, {
  startPos = [0, 0, -2.4],
  endPos = [0, 0, 0.2],
  startT = 0,
  endT = 5,
  stepLength = 0.62,
  stride = 0.46,
  groundHeightAt = null,
} = {}, t = 0) {
  const dur = Math.max(0.01, endT - startT);
  const rawU = clamp((t - startT) / dur, 0, 1);
  const u = smootherstep(0, 1, rawU);

  const x = lerp(startPos[0], endPos[0], u);
  const z = lerp(startPos[2], endPos[2], u);
  const baseY = groundHeightAt ? groundHeightAt(x, z) : lerp(startPos[1], endPos[1], u);
  character.position.set(x, baseY, z);

  const dx = endPos[0] - startPos[0];
  const dz = endPos[2] - startPos[2];
  const totalDist = Math.hypot(dx, dz);
  if (totalDist > 1e-4) {
    character.rotation.y = Math.atan2(dx, dz);
  }

  const traveled = totalDist * u;
  const phase = (traveled / Math.max(0.25, stepLength)) * Math.PI;
  const walkEnv = smootherstep(0, 0.08, rawU) * smootherstep(0, 0.12, 1 - rawU);
  const rig = character.userData?.rig;
  if (!rig) return;
  const walkAngles = evaluatePoseAngles('walk', t, rig.seed, { phase, stride });
  const idleAngles = evaluatePoseAngles('idle', t, rig.seed);
  applyEvaluatedAngles(character, blendPoseAngles(idleAngles, walkAngles, walkEnv), t);
}

export function animateCharacterTimeline(character, scenes = [], t = 0, {
  blendWindow = 0.42,
  useSpringOvershoot = true,
  walkOpts = {},
} = {}) {
  const rig = character.userData?.rig;
  if (!rig || scenes.length === 0) return null;

  let idx = scenes.length - 1;
  for (let i = 0; i < scenes.length; i++) {
    if (t >= scenes[i].start_sec && t <= scenes[i].end_sec) {
      idx = i;
      break;
    }
  }

  const cur = scenes[idx];
  const prev = idx > 0 ? scenes[idx - 1] : null;
  const curPose = cur.pose || 'idle';

  if (curPose === 'walk' && (cur.walkFrom || cur.walkTo)) {
    applyGroundedWalk(character, {
      startPos: cur.walkFrom || [0, 0, -2.2],
      endPos: cur.walkTo || [0, 0, 0.2],
      startT: cur.start_sec,
      endT: cur.end_sec,
      groundHeightAt: walkOpts.groundHeightAt || null,
      ...walkOpts,
    }, t);
    const speech = evalSpeechCadence(t, cur, rig.seed);
    setExpression(character, cur.emotion || 'neutral', t, speech.isSpeaking, { scene: cur });
    return cur;
  }

  const curAngles = evaluatePoseAngles(curPose, t, rig.seed, walkOpts);

  let finalAngles = curAngles;
  const sinceCut = t - cur.start_sec;
  const prevPoseRaw = prev ? (prev.pose || 'idle') : 'idle';
  const prevEffectivePose = (prevPoseRaw === 'walk' && (prev?.walkFrom || prev?.walkTo || walkOpts.walkEndsIdle))
    ? 'idle'
    : prevPoseRaw;

  if (prev && sinceCut >= 0 && sinceCut < blendWindow && prevEffectivePose !== curPose) {
    const prevAngles = evaluatePoseAngles(prevEffectivePose, t, rig.seed, walkOpts);
    const w = useSpringOvershoot
      ? clamp(springStepResponse(sinceCut, { hz: 2.1, zeta: 0.78 }), 0, 1.04)
      : smootherstep(0, blendWindow, sinceCut);
    finalAngles = blendPoseAngles(prevAngles, curAngles, w);
  }

  applyEvaluatedAngles(character, finalAngles, t);

  const speech = evalSpeechCadence(t, cur, rig.seed);
  setExpression(character, cur.emotion || 'neutral', t, speech.isSpeaking, { scene: cur });
  return cur;
}

/**
 * Full Multi-Clip GLB + Mixamo + Procedural Facial/Head Overlay Director.
 */
export async function loadGLBCharacter(url, {
  scale = 1.0,
  clipIndex = 0,
  dracoPath = 'https://cdn.jsdelivr.net/npm/three@0.186.0/examples/jsm/libs/draco/',
  extraClips = {},
  boneOverlay = {},
  morphOverlay = {},
  seed = 7,
} = {}) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();

  try {
    const { DRACOLoader } = await import('three/addons/loaders/DRACOLoader.js');
    const draco = new DRACOLoader();
    draco.setDecoderPath(dracoPath);
    loader.setDRACOLoader(draco);
  } catch { /* optional */ }

  try {
    const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
    loader.setMeshoptDecoder(MeshoptDecoder);
  } catch { /* optional */ }

  const gltf = await loader.loadAsync(url);
  const model = gltf.scene;
  model.scale.setScalar(scale);

  const skinnedMeshes = [];
  const boneMap = {};
  model.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (obj.morphTargetDictionary) skinnedMeshes.push(obj);
    }
    if (obj.isBone && obj.name) {
      boneMap[obj.name] = obj;
    }
  });

  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  const clipList = gltf.animations || [];
  clipList.forEach((clip, i) => {
    const key = clip.name || `clip_${i}`;
    actions[key] = mixer.clipAction(clip);
    if (i === clipIndex) actions.__default = actions[key];
  });

  for (const [name, animUrl] of Object.entries(extraClips)) {
    const animGltf = await loader.loadAsync(animUrl);
    if (animGltf.animations?.[0]) {
      const clip = animGltf.animations[0];
      actions[name] = mixer.clipAction(clip);
    }
  }

  const defaultAction = actions.__default || Object.values(actions)[0] || null;
  if (defaultAction) defaultAction.play();

  const baseBoneRot = {};
  for (const [role, bName] of Object.entries(boneOverlay)) {
    if (boneMap[bName]) baseBoneRot[role] = boneMap[bName].rotation.clone();
  }

  return {
    model,
    mixer,
    actions,
    boneMap,
    stepAnimation(t, { clipTimeline = null, isSpeaking = false, scene = null } = {}) {
      for (const [role, bName] of Object.entries(boneOverlay)) {
        if (boneMap[bName] && baseBoneRot[role]) {
          boneMap[bName].rotation.copy(baseBoneRot[role]);
        }
      }

      if (Array.isArray(clipTimeline) && clipTimeline.length > 0) {
        for (const act of Object.values(actions)) {
          act.enabled = false;
          act.setEffectiveWeight(0);
        }
        for (let i = 0; i < clipTimeline.length; i++) {
          const seg = clipTimeline[i];
          const fade = seg.fade ?? 0.35;
          const nextSeg = clipTimeline[i + 1];
          const inWindow = t >= seg.start && t <= (nextSeg ? seg.end + fade : seg.end);
          if (!inWindow) continue;

          const act = actions[seg.clip] || defaultAction;
          if (!act) continue;

          let w = 1.0;
          if (i > 0 && t - seg.start < fade) {
            w = Math.min(w, smootherstep(0, fade, t - seg.start));
          }
          if (nextSeg && t > seg.end - fade * 0.5) {
            w = Math.min(w, 1 - smootherstep(0, fade, t - (seg.end - fade * 0.5)));
          }
          if (w <= 0.001) continue;

          act.enabled = true;
          act.play();
          act.setEffectiveWeight(w);
          act.time = Math.max(0, t - seg.start) * (seg.timeScale ?? 1.0);
        }
        mixer.update(0);
      } else if (defaultAction) {
        defaultAction.enabled = true;
        defaultAction.setEffectiveWeight(1);
        mixer.setTime(t);
      }

      const blink = evalBlink(t, seed);
      const saccade = evalSaccade(t, seed);
      const cadence = isSpeaking ? evalSpeechCadence(t, scene, seed) : { jawOpen: 0, emphasis: 0 };

      if (boneOverlay.head && boneMap[boneOverlay.head]) {
        const b = boneMap[boneOverlay.head];
        b.rotation.y += saccade.yaw * 0.35 + fbm1D(t * 0.45, 2, seed) * 0.05;
        b.rotation.x += cadence.emphasis * 0.04 + fbm1D(t * 0.65, 2, seed + 9) * 0.025;
      }
      if (boneOverlay.jaw && boneMap[boneOverlay.jaw]) {
        boneMap[boneOverlay.jaw].rotation.x += cadence.jawOpen * 0.28;
      }
      for (const eyeRole of ['leftEye', 'rightEye']) {
        if (boneOverlay[eyeRole] && boneMap[boneOverlay[eyeRole]]) {
          boneMap[boneOverlay[eyeRole]].rotation.y += saccade.yaw;
          boneMap[boneOverlay[eyeRole]].rotation.x += saccade.pitch;
        }
      }
      for (const sm of skinnedMeshes) {
        const dict = sm.morphTargetDictionary;
        if (morphOverlay.blink && dict[morphOverlay.blink] != null) {
          sm.morphTargetInfluences[dict[morphOverlay.blink]] = blink.closure;
        }
        if (morphOverlay.mouth && dict[morphOverlay.mouth] != null) {
          sm.morphTargetInfluences[dict[morphOverlay.mouth]] = cadence.jawOpen;
        }
      }
    },
  };
}
