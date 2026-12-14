import { PALETTE_B_SVG, svgEl } from './SvgFilters.js';

/**
 * Creates a dashed telemetry callout pin with pulsing target ring and bilingual label.
 */
export function createCalloutPin(parent, options = {}) {
  const x = options.x ?? 960;
  const y = options.y ?? 540;
  const labelEn = options.labelEn ?? 'ELEVATION 1,400m';
  const labelNe = options.labelNe ?? 'काठमाडौं उपत्यका';
  const color = options.color ?? PALETTE_B_SVG.cyan;
  const dx = options.dx ?? 160;
  const dy = options.dy ?? -95;

  const g = svgEl('g', { opacity: 0 }, parent);

  // Pulsing target rings
  const ringOuter = svgEl(
    'circle',
    { cx: x, cy: y, r: 22, fill: 'none', stroke: color, 'stroke-width': 2, opacity: 0.65, filter: 'url(#cyan-glow)' },
    g
  );
  svgEl('circle', { cx: x, cy: y, r: 7, fill: color }, g);

  // Dashed leader line revealed via solid mask path
  const elbowX = x + dx * 0.45;
  const endX = x + dx;
  const endY = y + dy;
  const pathData = `M ${x} ${y} L ${elbowX} ${endY} L ${endX} ${endY}`;
  const leaderLen = Math.hypot(elbowX - x, endY - y) + Math.abs(endX - elbowX) + 8;

  const svgRoot = parent.ownerSVGElement || parent;
  const defs = svgRoot.querySelector('defs') || svgEl('defs', {}, svgRoot);
  const maskId = `leader-mask-${Math.round(x)}-${Math.round(y)}-${Math.round(dx)}`;
  const maskEl = svgEl('mask', { id: maskId }, defs);
  const maskPath = svgEl(
    'path',
    {
      d: pathData,
      fill: 'none',
      stroke: '#ffffff',
      'stroke-width': 8,
      'stroke-dasharray': leaderLen,
      'stroke-dashoffset': leaderLen,
    },
    maskEl
  );

  const leader = svgEl(
    'path',
    {
      d: pathData,
      fill: 'none',
      stroke: color,
      'stroke-width': 2.5,
      'stroke-dasharray': '8 6',
      mask: `url(#${maskId})`,
    },
    g
  );

  // Label card
  const cardW = options.cardWidth ?? 355;
  const cardH = 74;
  const cardX = dx >= 0 ? endX + 8 : endX - cardW - 8;
  const cardY = endY - cardH / 2;

  const cardGroup = svgEl('g', { opacity: 0 }, g);
  svgEl(
    'rect',
    {
      x: cardX,
      y: cardY,
      width: cardW,
      height: cardH,
      rx: 8,
      fill: 'rgba(15, 23, 42, 0.86)',
      stroke: color,
      'stroke-width': 2,
      filter: 'url(#soft-shadow)',
    },
    cardGroup
  );

  const textEn = svgEl(
    'text',
    {
      x: cardX + 16,
      y: cardY + 30,
      fill: PALETTE_B_SVG.offWhite,
      'font-family': 'Inter, Segoe UI, sans-serif',
      'font-size': 20,
      'font-weight': 700,
      'letter-spacing': '0.06em',
    },
    cardGroup
  );
  textEn.textContent = labelEn;

  const textNe = svgEl(
    'text',
    {
      x: cardX + 16,
      y: cardY + 56,
      fill: color,
      'font-family': 'Noto Sans Devanagari, Nirmala UI, sans-serif',
      'font-size': 18,
      'font-weight': 600,
    },
    cardGroup
  );
  textNe.textContent = labelNe;

  const drawState = { frac: 0 };

  return {
    group: g,
    ringOuter,
    leader,
    animateIn(tl, position = '+=0') {
      tl.fromTo(
        g,
        { opacity: 0, scale: 0.86, transformOrigin: `${x}px ${y}px` },
        { opacity: 1, scale: 1, duration: 0.45, ease: 'back.out(1.4)' },
        position
      );
      tl.to(
        drawState,
        {
          frac: 1,
          duration: 0.42,
          ease: 'power2.out',
          onUpdate: () => {
            maskPath.setAttribute('stroke-dashoffset', String(leaderLen * (1 - drawState.frac)));
          },
        },
        position
      );
      tl.fromTo(
        cardGroup,
        { opacity: 0, x: dx >= 0 ? -14 : 14 },
        { opacity: 1, x: 0, duration: 0.45, ease: 'power3.out' },
        `${position}+=0.22`
      );
      tl.to(
        ringOuter,
        {
          attr: { r: 34 },
          opacity: 0.15,
          duration: 1.4,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut',
        },
        position
      );
    },
  };
}

/**
 * Creates a clean cartographic compass rose in the top-right corner.
 */
export function createCompassRose(parent, x = 1790, y = 125, radius = 52) {
  const g = svgEl('g', { transform: `translate(${x}, ${y})`, opacity: 0 }, parent);
  svgEl('circle', { r: radius, fill: 'rgba(15, 23, 42, 0.72)', stroke: PALETTE_B_SVG.cyan, 'stroke-width': 2 }, g);
  svgEl('circle', { r: radius - 8, fill: 'none', stroke: PALETTE_B_SVG.offWhite, 'stroke-width': 1, 'stroke-dasharray': '3 5', opacity: 0.6 }, g);
  svgEl('polygon', { points: `0,${-radius + 10} 9,0 0,8 -9,0`, fill: PALETTE_B_SVG.amber }, g);
  svgEl('polygon', { points: `0,${radius - 10} 9,0 0,-8 -9,0`, fill: PALETTE_B_SVG.offWhite, opacity: 0.55 }, g);
  const nLabel = svgEl('text', { x: 0, y: -radius - 10, 'text-anchor': 'middle', fill: PALETTE_B_SVG.offWhite, 'font-family': 'Inter, sans-serif', 'font-size': 16, 'font-weight': 700 }, g);
  nLabel.textContent = 'N';

  return {
    group: g,
    animateIn(tl, position = 0) {
      tl.fromTo(g, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.8, ease: 'back.out(1.4)' }, position);
    },
  };
}

/**
 * Creates a clean comparison silhouette widget (e.g. Dharahara / building height vs. basin clay depth).
 */
export function createDepthComparisonWidget(parent, options = {}) {
  const x = options.x ?? 80;
  const y = options.y ?? 640;
  const g = svgEl('g', { transform: `translate(${x}, ${y})`, opacity: 0 }, parent);

  svgEl('rect', { x: 0, y: 0, width: 360, height: 340, rx: 12, fill: 'rgba(15, 23, 42, 0.84)', stroke: PALETTE_B_SVG.cyan, 'stroke-width': 2, filter: 'url(#soft-shadow)' }, g);

  const title = svgEl('text', { x: 24, y: 38, fill: PALETTE_B_SVG.offWhite, 'font-family': 'Inter, sans-serif', 'font-size': 18, 'font-weight': 700 }, g);
  title.textContent = options.title ?? 'SCALE COMPARISON';

  // Ground line
  svgEl('line', { x1: 24, y1: 150, x2: 336, y2: 150, stroke: PALETTE_B_SVG.amber, 'stroke-width': 2, 'stroke-dasharray': '6 4' }, g);

  // Building silhouette above ground
  svgEl('rect', { x: 74, y: 74, width: 32, height: 76, fill: PALETTE_B_SVG.offWhite, opacity: 0.9 }, g);
  svgEl('polygon', { points: '90,54 78,74 102,74', fill: PALETTE_B_SVG.amber }, g);
  const bLabel = svgEl('text', { x: 90, y: 174, 'text-anchor': 'middle', fill: PALETTE_B_SVG.offWhite, 'font-size': 14, 'font-family': 'Inter, sans-serif' }, g);
  bLabel.textContent = options.aboveLabel ?? '72m Tower';

  // Borehole / clay depth bar below ground
  svgEl('rect', { x: 230, y: 150, width: 28, height: 155, fill: PALETTE_B_SVG.cyan, opacity: 0.78 }, g);
  const dLabel = svgEl('text', { x: 244, y: 138, 'text-anchor': 'middle', fill: PALETTE_B_SVG.cyan, 'font-size': 14, 'font-family': 'Inter, sans-serif', 'font-weight': 700 }, g);
  dLabel.textContent = options.belowLabel ?? '300m+ Clay';

  return {
    group: g,
    animateIn(tl, position = '+=0') {
      tl.fromTo(g, { opacity: 0, y: y + 40 }, { opacity: 1, y, duration: 0.8, ease: 'power3.out' }, position);
    },
  };
}
