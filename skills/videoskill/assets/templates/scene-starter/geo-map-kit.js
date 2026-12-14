import * as THREE from 'three';

/**
 * Create a realistic satellite-textured 3D Earth with:
 * - 2K albedo, normal, and ocean specular maps
 * - Separate rotating semi-transparent cloud sphere
 * - Atmospheric Rayleigh-style Fresnel rim-glow shell
 * - Optional highlighted meridian rings (e.g. India 82.5E & Nepal 86.25E)
 */
export function createSatelliteEarth({
  radius = 2.6,
  albedoUrl = './assets/earth_atmos_2048.jpg',
  normalUrl = './assets/earth_normal_2048.jpg',
  specularUrl = './assets/earth_specular_2048.jpg',
  cloudsUrl = './assets/earth_clouds_1024.png',
} = {}) {
  const loader = new THREE.TextureLoader();
  const g = new THREE.Group();

  const albedo = loader.load(albedoUrl);
  albedo.colorSpace = THREE.SRGBColorSpace;
  const normalMap = loader.load(normalUrl);
  const specularMap = loader.load(specularUrl);
  const cloudsTex = loader.load(cloudsUrl);
  cloudsTex.colorSpace = THREE.SRGBColorSpace;

  const earthMat = new THREE.MeshPhysicalMaterial({
    map: albedo,
    normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: specularMap,
    roughness: 0.65,
    metalness: 0.06,
    clearcoat: 0.25,
    clearcoatRoughness: 0.38,
  });

  const earthMesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), earthMat);
  earthMesh.castShadow = true;
  earthMesh.receiveShadow = true;
  // Align Three.js SphereGeometry UV seam with standard lon/lat:
  // lon = 0 deg is at +X when rotation.y = -Math.PI/2, or compute directly in helper
  g.add(earthMesh);

  // Cloud layer
  const cloudMesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.014, 64, 48),
    new THREE.MeshStandardMaterial({
      map: cloudsTex,
      transparent: true,
      opacity: 0.72,
      roughness: 0.9,
      depthWrite: false,
    })
  );
  g.add(cloudMesh);

  // Atmospheric Fresnel rim glow
  const atmosMesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.055, 64, 48),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPos.xyz;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          float fresnel = pow(0.68 - dot(vNormal, normalize(vViewPos)), 3.2);
          gl_FragColor = vec4(0.28, 0.72, 1.0, 1.0) * clamp(fresnel, 0.0, 0.85);
        }
      `,
    })
  );
  g.add(atmosMesh);

  /**
   * Convert (latDeg, lonDeg) to 3D position on Three.js SphereGeometry
   * (where UV u=0.5 is lon=0 at +X, or standard equirectangular mapping).
   */
  function latLonToVec3(latDeg, lonDeg, r = radius * 1.02) {
    const phi = THREE.MathUtils.degToRad(90 - latDeg);
    const theta = THREE.MathUtils.degToRad(lonDeg + 180);
    return new THREE.Vector3(
      -r * Math.sin(phi) * Math.cos(theta),
      r * Math.cos(phi),
      r * Math.sin(phi) * Math.sin(theta)
    );
  }

  function addMeridianArc(lonDeg, color = '#facc15', tubeRadius = 0.022) {
    const pts = [];
    for (let lat = -85; lat <= 85; lat += 5) {
      pts.push(latLonToVec3(lat, lonDeg, radius * 1.022));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 48, tubeRadius, 8, false),
      new THREE.MeshBasicMaterial({ color })
    );
    earthMesh.add(mesh);
    return mesh;
  }

  g.userData = {
    earthMesh,
    cloudMesh,
    latLonToVec3,
    addMeridianArc,
    update(t) {
      cloudMesh.rotation.y = earthMesh.rotation.y + t * 0.025;
    },
  };
  return g;
}

/**
 * Parse a GeoJSON FeatureCollection and extrude real country polygons
 * into 3D beveled map meshes with crisp border lines.
 */
export function buildExtrudedGeoJSONMap(data, {
  scale = 0.085,
  depth = 0.16,
  highlightColors = {
    NPL: '#dc2626',
    IND: '#f97316',
    AUS: '#eab308',
    NZL: '#0ea5e9',
  },
  defaultColor = '#22c55e',
  centerLon = 0,
  centerLat = 15,
} = {}) {
  const g = new THREE.Group();

  const mats = new Map();
  function getMat(col) {
    if (!mats.has(col)) {
      mats.set(col, new THREE.MeshStandardMaterial({
        color: new THREE.Color(col),
        roughness: 0.52,
        metalness: 0.08,
      }));
    }
    return mats.get(col);
  }

  function ringToShape(ring) {
    const shape = new THREE.Shape();
    ring.forEach(([lon, lat], idx) => {
      const x = (lon - centerLon) * scale;
      const y = (lat - centerLat) * scale;
      if (idx === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
    return shape;
  }

  const featureMeshes = {};
  for (const feat of data.features || []) {
    const id = feat.id || feat.properties?.iso_a3 || feat.properties?.name;
    const geom = feat.geometry;
    if (!geom) continue;

    const polys = geom.type === 'Polygon' ? [geom.coordinates]
                : geom.type === 'MultiPolygon' ? geom.coordinates
                : [];
    const col = highlightColors[id] || defaultColor;
    const isHighlight = Boolean(highlightColors[id]);
    const featDepth = isHighlight ? depth * 2.2 : depth;
    const mat = getMat(col);
    const featGroup = new THREE.Group();

    for (const poly of polys) {
      const outer = poly[0];
      if (!outer || outer.length < 3) continue;
      const shape = ringToShape(outer);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: featDepth,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.015,
        bevelSegments: 2,
      });
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      featGroup.add(mesh);
    }
    g.add(featGroup);
    featureMeshes[id] = featGroup;
  }

  g.userData.features = featureMeshes;
  return g;
}

export async function createExtrudedGeoJSONMap(geojsonSource = './assets/world.geojson', opts = {}) {
  const data = typeof geojsonSource === 'string'
    ? await (await fetch(geojsonSource)).json()
    : geojsonSource;
  return buildExtrudedGeoJSONMap(data, opts);
}

/**
 * Create a Johnny Harris / Vox-style 3D Satellite-Relief Map cropped to any [minLon..maxLon, minLat..maxLat] region,
 * with real 2K NASA albedo + relief normal map, glowing GeoJSON country borders, and exact latLonToLocal() mapping.
 */
export function createSatelliteReliefMap(geojsonData, {
  albedoUrl = './assets/earth_atmos_2048.jpg',
  normalUrl = './assets/earth_normal_2048.jpg',
  minLon = -180,
  maxLon = 180,
  minLat = -65,
  maxLat = 75,
  width = 24,
  highlightColors = { NPL: '#ef4444', IND: '#f97316', AUS: '#eab308', NZL: '#38bdf8' },
  borderColor = '#e2e8f0',
} = {}) {
  const lonSpan = maxLon - minLon;
  const latSpan = maxLat - minLat;
  const height = width * (latSpan / lonSpan);

  const g = new THREE.Group();
  const loader = new THREE.TextureLoader();
  const albedo = loader.load(albedoUrl);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = 8;
  const normalMap = loader.load(normalUrl);

  // Crop UVs to [minLon..maxLon, minLat..maxLat] in equirectangular space
  const u0 = (minLon + 180) / 360;
  const u1 = (maxLon + 180) / 360;
  const v0 = (minLat + 90) / 180;
  const v1 = (maxLat + 90) / 180;

  const planeGeo = new THREE.PlaneGeometry(width, height, 48, 48);
  const uv = planeGeo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = THREE.MathUtils.lerp(u0, u1, uv.getX(i));
    const v = THREE.MathUtils.lerp(v0, v1, uv.getY(i));
    uv.setXY(i, u, v);
  }
  planeGeo.rotateX(-Math.PI / 2);

  const mapMesh = new THREE.Mesh(
    planeGeo,
    new THREE.MeshStandardMaterial({
      map: albedo,
      normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.72,
      metalness: 0.05,
    })
  );
  mapMesh.receiveShadow = true;
  g.add(mapMesh);

  // Dark slate map table bevel underneath
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.4, 0.3, height + 0.4),
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5, metalness: 0.3 })
  );
  slab.position.y = -0.16;
  slab.receiveShadow = true;
  g.add(slab);

  function latLonToLocal(lat, lon, y = 0.03) {
    const x = ((lon - minLon) / lonSpan - 0.5) * width;
    const z = (0.5 - (lat - minLat) / latSpan) * height;
    return new THREE.Vector3(x, y, z);
  }

  // Crisp GeoJSON border lines + subtle highlight fills
  const lineMat = new THREE.LineBasicMaterial({ color: borderColor, transparent: true, opacity: 0.55 });
  for (const feat of geojsonData.features || []) {
    const id = feat.id || feat.properties?.iso_a3;
    const geom = feat.geometry;
    if (!geom) continue;
    const polys = geom.type === 'Polygon' ? [geom.coordinates]
                : geom.type === 'MultiPolygon' ? geom.coordinates : [];
    const hlCol = highlightColors[id];

    for (const poly of polys) {
      const ring = poly[0];
      if (!ring || ring.length < 3) continue;
      // Skip polygons completely outside viewport
      const inBounds = ring.some(([lon, lat]) => lon >= minLon - 5 && lon <= maxLon + 5 && lat >= minLat - 5 && lat <= maxLat + 5);
      if (!inBounds) continue;

      const pts = ring.map(([lon, lat]) => latLonToLocal(
        THREE.MathUtils.clamp(lat, minLat, maxLat),
        THREE.MathUtils.clamp(lon, minLon, maxLon),
        hlCol ? 0.045 : 0.025
      ));
      const borderGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const border = new THREE.LineLoop(
        borderGeo,
        hlCol ? new THREE.LineBasicMaterial({ color: hlCol }) : lineMat
      );
      g.add(border);

      if (hlCol) {
        const shape = new THREE.Shape();
        ring.forEach(([lon, lat], idx) => {
          const p = latLonToLocal(
            THREE.MathUtils.clamp(lat, minLat, maxLat),
            THREE.MathUtils.clamp(lon, minLon, maxLon),
            0
          );
          if (idx === 0) shape.moveTo(p.x, -p.z);
          else shape.lineTo(p.x, -p.z);
        });
        const extGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false });
        extGeo.rotateX(-Math.PI / 2);
        const hlMesh = new THREE.Mesh(
          extGeo,
          new THREE.MeshStandardMaterial({
            color: hlCol,
            transparent: true,
            opacity: 0.55,
            roughness: 0.4,
          })
        );
        hlMesh.position.y = 0.01;
        hlMesh.castShadow = true;
        g.add(hlMesh);
      }
    }
  }

  g.userData = {
    width,
    height,
    latLonToLocal,
  };
  return g;
}

/**
 * Compute camera position & look target to frame a `(latDeg, lonDeg)` coordinate on a satellite globe.
 */
export function computeGeoCameraTarget(latDeg, lonDeg, { radius = 2.6, distance = 6.2, center = [0, 0, 0] } = {}) {
  const phi = THREE.MathUtils.degToRad(90 - latDeg);
  const theta = THREE.MathUtils.degToRad(lonDeg + 180);
  const nx = -Math.sin(phi) * Math.cos(theta);
  const ny = Math.cos(phi);
  const nz = Math.sin(phi) * Math.sin(theta);
  return {
    target: [center[0] + nx * radius * 0.65, center[1] + ny * radius * 0.65, center[2] + nz * radius * 0.65],
    cameraPos: [center[0] + nx * distance, center[1] + ny * distance, center[2] + nz * distance],
  };
}
