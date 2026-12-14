export const SVG_NS = 'http://www.w3.org/2000/svg';

export const PALETTE_A = {
  parchment: '#f2e6cf',
  parchmentDark: '#dfcaa0',
  lapisNight: '#152842',
  goldLeaf: '#e6b450',
  vermilion: '#b83b2a',
  turquoise: '#2a8c82',
  ink: '#231b2e',
};

export const PALETTE_B_SVG = {
  cyan: '#38bdf8',
  amber: '#f59e0b',
  offWhite: '#f8fafc',
  charcoal: '#1e293b',
};

/**
 * Create an SVG element with attributes and optionally append to a parent.
 */
export function svgEl(tag, attrs = {}, parent = null) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) {
      el.setAttribute(k, String(v));
    }
  }
  if (parent) parent.appendChild(el);
  return el;
}

/**
 * Injects documentary SVG <defs>: paper grain (feTurbulence), drop shadow (feDropShadow),
 * gold-leaf/ember glow (feGaussianBlur), wood-grain gradients, and parchment/lapis gradients.
 */
export function installSvgDefs(svgRoot) {
  let defs = svgRoot.querySelector('defs');
  if (!defs) {
    defs = svgEl('defs', {}, svgRoot);
  }

  defs.innerHTML = `
    <filter id="paper-grain" x="0%" y="0%" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="3" seed="7" result="noise"/>
      <feColorMatrix type="matrix" values="
        0 0 0 0 0.85
        0 0 0 0 0.78
        0 0 0 0 0.65
        0 0 0 0.08 0" in="noise" result="coloredNoise"/>
      <feComposite operator="in" in2="SourceGraphic"/>
      <feBlend mode="multiply" in2="SourceGraphic"/>
    </filter>

    <filter id="soft-shadow" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#0b1320" flood-opacity="0.45"/>
    </filter>

    <filter id="gold-glow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="6" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>

    <filter id="cyan-glow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="4" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>

    <linearGradient id="parchment-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f6ecd8"/>
      <stop offset="55%" stop-color="#f2e6cf"/>
      <stop offset="100%" stop-color="#e3d0ab"/>
    </linearGradient>

    <linearGradient id="lapis-grad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#1a3254"/>
      <stop offset="100%" stop-color="#0f1d33"/>
    </linearGradient>

    <linearGradient id="wood-roller-grad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#4a2b18"/>
      <stop offset="28%" stop-color="#7c4b2b"/>
      <stop offset="55%" stop-color="#5c341c"/>
      <stop offset="85%" stop-color="#8b5835"/>
      <stop offset="100%" stop-color="#3a2010"/>
    </linearGradient>

    <linearGradient id="gold-leaf-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f7d988"/>
      <stop offset="50%" stop-color="#e6b450"/>
      <stop offset="100%" stop-color="#b88424"/>
    </linearGradient>
  `;

  return defs;
}
