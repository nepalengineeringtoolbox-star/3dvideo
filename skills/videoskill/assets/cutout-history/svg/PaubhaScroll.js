import { PALETTE_A, svgEl } from './SvgFilters.js';

/**
 * Builds a traditional Nepali/South Asian Paubha/Thangka scroll overlay with:
 * - Parchment / Deep Lapis background
 * - Ornate mandala border & symmetrical lotus petals
 * - Swirling Newar-style clouds
 * - Hanging wooden scroll rollers that unroll/roll-up via animated <clipPath>
 */
export function createPaubhaScroll(svgRoot, options = {}) {
  const x = options.x ?? 180;
  const y = options.y ?? 70;
  const width = options.width ?? 1560;
  const height = options.height ?? 940;
  const mode = options.mode ?? 'parchment'; // 'parchment' | 'lapis'
  const clipId = options.clipId ?? `paubha-clip-${Math.floor(x)}-${Math.floor(y)}`;

  const defs = svgRoot.querySelector('defs') || svgEl('defs', {}, svgRoot);
  const clipPath = svgEl('clipPath', { id: clipId }, defs);
  const clipRect = svgEl(
    'rect',
    { x: x - 40, y, width: width + 80, height: 0 },
    clipPath
  );

  const root = svgEl('g', { id: options.id ?? 'paubha-scroll' }, svgRoot);
  const content = svgEl('g', { 'clip-path': `url(#${clipId})`, filter: 'url(#soft-shadow)' }, root);

  // Scroll parchment/lapis body
  svgEl(
    'rect',
    {
      x,
      y,
      width,
      height,
      rx: 6,
      fill: mode === 'lapis' ? 'url(#lapis-grad)' : 'url(#parchment-grad)',
      stroke: PALETTE_A.goldLeaf,
      'stroke-width': 4,
    },
    content
  );

  // Inner vermilion + turquoise framing borders
  svgEl(
    'rect',
    {
      x: x + 22,
      y: y + 22,
      width: width - 44,
      height: height - 44,
      fill: 'none',
      stroke: PALETTE_A.vermilion,
      'stroke-width': 3,
    },
    content
  );
  svgEl(
    'rect',
    {
      x: x + 36,
      y: y + 36,
      width: width - 72,
      height: height - 72,
      fill: 'none',
      stroke: PALETTE_A.turquoise,
      'stroke-width': 2,
      'stroke-dasharray': '12 6',
    },
    content
  );

  // Symmetrical corner lotus rosettes
  const corners = [
    [x + 68, y + 68],
    [x + width - 68, y + 68],
    [x + 68, y + height - 68],
    [x + width - 68, y + height - 68],
  ];
  corners.forEach(([cx, cy]) => {
    const lotus = svgEl('g', { transform: `translate(${cx}, ${cy})`, filter: 'url(#gold-glow)' }, content);
    for (let i = 0; i < 8; i++) {
      svgEl(
        'path',
        {
          d: 'M 0 0 C -10 -18, -8 -34, 0 -42 C 8 -34, 10 -18, 0 0 Z',
          fill: i % 2 === 0 ? PALETTE_A.goldLeaf : PALETTE_A.vermilion,
          opacity: 0.85,
          transform: `rotate(${i * 45})`,
        },
        lotus
      );
    }
    svgEl('circle', { cx: 0, cy: 0, r: 9, fill: PALETTE_A.turquoise, stroke: PALETTE_A.goldLeaf, 'stroke-width': 2 }, lotus);
  });

  // Swirling Newar-style clouds (top left & top right)
  const cloudGroup = svgEl('g', { opacity: 0.72 }, content);
  const drawNewarCloud = (cx, cy, flip = 1) => {
    svgEl(
      'path',
      {
        d: `M ${cx} ${cy}
            c ${30 * flip} -28, ${75 * flip} -26, ${92 * flip} 4
            c ${26 * flip} -14, ${58 * flip} 4, ${50 * flip} 28
            c ${-18 * flip} 12, ${-55 * flip} 10, ${-82 * flip} 4
            c ${-25 * flip} 14, ${-68 * flip} 6, ${-60 * flip} -36 Z`,
        fill: mode === 'lapis' ? PALETTE_A.turquoise : '#fff8ea',
        stroke: PALETTE_A.goldLeaf,
        'stroke-width': 2.5,
      },
      cloudGroup
    );
  };
  drawNewarCloud(x + 150, y + 130, 1);
  drawNewarCloud(x + width - 150, y + 130, -1);

  // Central ornate mandala ring (subtle watermark)
  const mandala = svgEl(
    'g',
    {
      transform: `translate(${x + width / 2}, ${y + height / 2})`,
      opacity: mode === 'lapis' ? 0.24 : 0.16,
    },
    content
  );
  svgEl('circle', { r: 220, fill: 'none', stroke: PALETTE_A.goldLeaf, 'stroke-width': 3 }, mandala);
  svgEl('circle', { r: 170, fill: 'none', stroke: PALETTE_A.vermilion, 'stroke-width': 2, 'stroke-dasharray': '8 8' }, mandala);
  for (let i = 0; i < 16; i++) {
    svgEl(
      'path',
      {
        d: 'M 0 -170 L 14 -215 L -14 -215 Z',
        fill: PALETTE_A.goldLeaf,
        transform: `rotate(${i * 22.5})`,
      },
      mandala
    );
  }

  // Top & bottom hanging wooden scroll rollers
  const topRoller = createRoller(x - 36, y - 16, width + 72);
  const bottomRoller = createRoller(x - 36, y - 16, width + 72);
  root.appendChild(topRoller);
  root.appendChild(bottomRoller);

  const state = { progress: 0 };
  const applyProgress = (p) => {
    state.progress = Math.max(0, Math.min(1, p));
    const currentH = height * state.progress;
    clipRect.setAttribute('height', String(currentH));
    bottomRoller.setAttribute('transform', `translate(0, ${currentH})`);
  };
  applyProgress(0);

  return {
    root,
    content,
    unroll(tl, duration = 1.4, position = 0, ease = 'power3.out') {
      tl.to(
        state,
        {
          progress: 1,
          duration,
          ease,
          onUpdate: () => applyProgress(state.progress),
        },
        position
      );
    },
    rollUp(tl, duration = 1.2, position = '+=0', ease = 'power3.in') {
      tl.to(
        state,
        {
          progress: 0,
          duration,
          ease,
          onUpdate: () => applyProgress(state.progress),
        },
        position
      );
      tl.to(root, { opacity: 0, duration: 0.25, ease: 'power2.out' }, `${position}+=${Math.max(0, duration - 0.15)}`);
    },
  };
}

function createRoller(x, y, width) {
  const g = svgEl('g', { filter: 'url(#soft-shadow)' });
  svgEl(
    'rect',
    {
      x,
      y,
      width,
      height: 30,
      rx: 15,
      fill: 'url(#wood-roller-grad)',
      stroke: '#2c170b',
      'stroke-width': 2,
    },
    g
  );
  // Gold end caps
  svgEl('rect', { x: x - 12, y: y + 3, width: 18, height: 24, rx: 6, fill: 'url(#gold-leaf-grad)' }, g);
  svgEl('rect', { x: x + width - 6, y: y + 3, width: 18, height: 24, rx: 6, fill: 'url(#gold-leaf-grad)' }, g);
  return g;
}
