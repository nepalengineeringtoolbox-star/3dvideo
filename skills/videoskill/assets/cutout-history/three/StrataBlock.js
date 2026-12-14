import * as THREE from 'three';

export const DEFAULT_STRATA_LAYERS = [
  { name: 'Topsoil & Urban Fill', thickness: 1.0, color: 0x5c4a38, seismicAmp: 1.0 },
  { name: 'Lacustrine Soft Clay (Kalimati)', thickness: 2.6, color: 0x3b4754, seismicAmp: 1.8 },
  { name: 'Sand & Gravel Aquifer', thickness: 1.6, color: 0x8c6d46, seismicAmp: 0.7 },
  { name: 'Basement Bedrock', thickness: 2.0, color: 0x1e293b, seismicAmp: 0.15 },
];

/**
 * Creates a 3D extruded geological cross-section block with distinct sediment layers,
 * a vertical laser borehole drill, and a deterministic jelly-bowl seismic wave vertex shader.
 */
export class StrataBlock {
  /**
   * @param {object} [options]
   * @param {number} [options.width=24]
   * @param {number} [options.depth=24]
   * @param {Array} [options.layers=DEFAULT_STRATA_LAYERS]
   * @param {THREE.Plane[]} [options.clippingPlanes=[]]
   */
  constructor(options = {}) {
    this.width = options.width ?? 24;
    this.depth = options.depth ?? 24;
    this.layers = options.layers ?? DEFAULT_STRATA_LAYERS;
    this.clippingPlanes = options.clippingPlanes ?? [];

    this.group = new THREE.Group();
    this.seismicUniforms = {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uFreq: { value: 0.45 },
    };

    this._buildLayers();
    this._buildBorehole();
  }

  _makeSedimentBump(seed = 1) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const band = Math.sin(y * 0.38 + seed * 1.7) * 28 + Math.cos(y * 0.95) * 14;
      for (let x = 0; x < size; x++) {
        const grain = (((x * 374761393 ^ y * 668265263 ^ seed * 1442695041) >>> 0) % 255) / 255 - 0.5;
        const val = Math.max(0, Math.min(255, Math.round(128 + band + grain * 42)));
        const idx = (y * size + x) * 4;
        img.data[idx] = img.data[idx + 1] = img.data[idx + 2] = val;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    return tex;
  }

  _buildLayers() {
    let currentY = 0;
    this.totalHeight = this.layers.reduce((acc, l) => acc + l.thickness, 0);

    this.layers.forEach((layer, idx) => {
      const geom = new THREE.BoxGeometry(this.width, layer.thickness, this.depth, 40, 4, 40);
      const yCenter = currentY - layer.thickness / 2;
      currentY -= layer.thickness;

      const sedimentBump = this._makeSedimentBump(idx + 11);
      const mat = new THREE.MeshStandardMaterial({
        color: layer.color,
        bumpMap: sedimentBump,
        bumpScale: 0.14,
        roughness: 0.84,
        metalness: 0.06,
        clippingPlanes: this.clippingPlanes,
        clipShadows: true,
      });

      const amp = layer.seismicAmp ?? 1.0;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uSeismicTime = this.seismicUniforms.uTime;
        shader.uniforms.uSeismicIntensity = this.seismicUniforms.uIntensity;
        shader.uniforms.uSeismicFreq = this.seismicUniforms.uFreq;
        shader.uniforms.uLayerAmp = { value: amp };

        shader.vertexShader =
          `
          uniform float uSeismicTime;
          uniform float uSeismicIntensity;
          uniform float uSeismicFreq;
          uniform float uLayerAmp;
          ` + shader.vertexShader;

        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          float distFromCenter = length(position.xz);
          float bowlAtten = clamp(1.0 - distFromCenter / 16.0, 0.0, 1.0);
          float wave = sin(position.x * uSeismicFreq + uSeismicTime * 4.5)
                     * cos(position.z * uSeismicFreq - uSeismicTime * 3.8);
          float jelly = wave * uSeismicIntensity * uLayerAmp * (0.35 + 0.65 * bowlAtten);
          transformed.x += jelly * 0.45;
          transformed.y += jelly * 0.25;
          `
        );
      };

      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.y = yCenter;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    });
  }

  _buildBorehole() {
    this.boreholeGroup = new THREE.Group();
    const beamGeom = new THREE.CylinderGeometry(0.14, 0.14, this.totalHeight + 3, 16);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
    });
    this.laserBeam = new THREE.Mesh(beamGeom, beamMat);
    this.laserBeam.position.y = -(this.totalHeight + 3) / 2 + 2.0;
    this.laserBeam.scale.y = 0.001;

    const ringGeom = new THREE.RingGeometry(0.45, 0.72, 32);
    ringGeom.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    this.boreholeRing = new THREE.Mesh(ringGeom, ringMat);
    this.boreholeRing.position.y = 0.06;

    this.boreholeGroup.add(this.laserBeam, this.boreholeRing);
    this.boreholeGroup.position.set(0, 0, this.depth * 0.25);
    this.group.add(this.boreholeGroup);
  }

  /**
   * Animate laser borehole drill depth (0..1).
   */
  setBoreholeDepth(progress) {
    const p = Math.max(0.001, Math.min(1, progress));
    this.laserBeam.scale.y = p;
    this.laserBeam.position.y = 2.0 - (p * (this.totalHeight + 3)) / 2;
  }

  /**
   * Animate seismic jelly-bowl intensity (0..1.5).
   */
  setSeismicIntensity(val) {
    this.seismicUniforms.uIntensity.value = val;
  }

  /**
   * Deterministic shader time update.
   */
  update(t) {
    this.seismicUniforms.uTime.value = t;
    if (this.boreholeRing) {
      const pulse = 1 + 0.12 * Math.sin(t * 4.0);
      this.boreholeRing.scale.setScalar(pulse);
    }
  }
}
