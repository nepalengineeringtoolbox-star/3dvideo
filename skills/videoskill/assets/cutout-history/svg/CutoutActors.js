import { PALETTE_A, PALETTE_B_SVG, svgEl } from './SvgFilters.js';

/**
 * Creates a layered flat-vector Nepali pagoda silhouette for 2D Paubha / documentary scenes,
 * plus an optional wireframe overlay for match-cut morphs.
 */
export function createPagodaVector(parent, options = {}) {
  const x = options.x ?? 960;
  const y = options.y ?? 620;
  const scale = options.scale ?? 1;

  const g = svgEl('g', { transform: `translate(${x}, ${y}) scale(${scale})` }, parent);

  // Textured fill group
  const filled = svgEl('g', { filter: 'url(#soft-shadow)' }, g);
  // Plinth
  svgEl('rect', { x: -130, y: -30, width: 260, height: 30, fill: PALETTE_A.parchmentDark, stroke: PALETTE_A.ink, 'stroke-width': 3 }, filled);
  // Lower sanctum
  svgEl('rect', { x: -85, y: -120, width: 170, height: 90, fill: PALETTE_A.vermilion, stroke: PALETTE_A.ink, 'stroke-width': 3 }, filled);
  // Tier 1 roof
  svgEl('polygon', { points: '-145,-120 145,-120 95,-165 -95,-165', fill: PALETTE_A.goldLeaf, stroke: PALETTE_A.ink, 'stroke-width': 3 }, filled);
  // Upper sanctum
  svgEl('rect', { x: -58, y: -225, width: 116, height: 60, fill: PALETTE_A.vermilion, stroke: PALETTE_A.ink, 'stroke-width': 3 }, filled);
  // Tier 2 roof
  svgEl('polygon', { points: '-105,-225 105,-225 65,-265 -65,-265', fill: PALETTE_A.goldLeaf, stroke: PALETTE_A.ink, 'stroke-width': 3 }, filled);
  // Gajur pinnacle
  svgEl('polygon', { points: '-16,-265 16,-265 0,-325', fill: 'url(#gold-leaf-grad)', stroke: PALETTE_A.ink, 'stroke-width': 2.5 }, filled);

  // Wireframe overlay for match-cut morphs
  const wireframe = svgEl('g', { opacity: 0 }, g);
  svgEl('polygon', { points: '-145,-120 145,-120 95,-165 -95,-165', fill: 'none', stroke: PALETTE_B_SVG.cyan, 'stroke-width': 2, 'stroke-dasharray': '6 4' }, wireframe);
  svgEl('polygon', { points: '-105,-225 105,-225 65,-265 -65,-265', fill: 'none', stroke: PALETTE_B_SVG.cyan, 'stroke-width': 2, 'stroke-dasharray': '6 4' }, wireframe);
  svgEl('rect', { x: -85, y: -120, width: 170, height: 90, fill: 'none', stroke: PALETTE_B_SVG.cyan, 'stroke-width': 2 }, wireframe);

  return {
    group: g,
    filled,
    wireframe,
    /**
     * Match-cut morph from textured Paubha pagoda to scientific cyan wireframe.
     */
    morphToWireframe(tl, duration = 1.0, position = '+=0') {
      tl.to(filled, { opacity: 0, duration, ease: 'power2.inOut' }, position);
      tl.to(wireframe, { opacity: 1, duration, ease: 'power2.inOut' }, position);
    },
  };
}
