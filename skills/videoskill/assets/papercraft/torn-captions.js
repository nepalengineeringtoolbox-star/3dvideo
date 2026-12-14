/**
 * Deterministic Torn-Paper Kinetic Subtitle & Hook Banner Overlay.
 * Renders directly onto a fixed full-screen 2D canvas synced to `stepTo(t)`
 * so Playwright captures crisp torn-white strips with red accent words.
 */
export function createTornCaptionOverlay({
  cues = [],
  hookBanner = null, // { text, start, end }
  accentWords = new Set(),
  scenes = [], // [{ start, end }] for automatic fast torn-paper wipe/split transitions
  transitionDuration = 0.28,
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.style.position = 'fixed';
  canvas.style.inset = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.pointerEvents = 'none';
  canvas.style.zIndex = '20';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  // Deterministic pseudo-random for jagged paper edge
  function tornRect(x, y, w, h, seed = 1) {
    ctx.beginPath();
    let s = seed >>> 0;
    const next = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return (s / 4294967296) - 0.5;
    };
    const stepX = 10;
    const stepY = 8;
    ctx.moveTo(x, y);
    for (let px = x; px <= x + w; px += stepX) ctx.lineTo(px, y + next() * 5);
    for (let py = y; py <= y + h; py += stepY) ctx.lineTo(x + w + next() * 6, py);
    for (let px = x + w; px >= x; px -= stepX) ctx.lineTo(px, y + h + next() * 5);
    for (let py = y + h; py >= y; py -= stepY) ctx.lineTo(x + next() * 6, py);
    ctx.closePath();
  }

  function pickAccentIndex(words) {
    for (let i = 0; i < words.length; i++) {
      const clean = words[i].replace(/[।,."?!]/g, '');
      if (accentWords.has(clean)) return i;
    }
    return words.length > 1 ? words.length - 1 : 0;
  }

  function drawTornTransition(c, w, h, p, mode, seed) {
    let s = seed >>> 0;
    const next = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return (s / 4294967296) - 0.5;
    };
    // Fast ease-in-out curve: closes/opens rapidly around p = 0.5
    const closeAmt = 1.0 - Math.abs(p * 2.0 - 1.0); // 0 -> 1 -> 0
    const eased = closeAmt < 0.5 ? 2 * closeAmt * closeAmt : 1 - Math.pow(-2 * closeAmt + 2, 2) / 2;

    c.save();
    const steps = 28;
    const dy = h / steps;
    const jagPts = [];
    for (let i = 0; i <= steps; i++) jagPts.push(next() * (w * 0.045));

    if (mode === 0) {
      // Torn-paper center split/rip (like reference frame_04)
      const gap = (1.0 - eased) * (w * 0.55);
      const drawHalf = (isLeft) => {
        const edgeX = isLeft ? (w * 0.5 - gap) : (w * 0.5 + gap);
        c.beginPath();
        c.moveTo(isLeft ? -20 : w + 20, -10);
        for (let i = 0; i <= steps; i++) {
          c.lineTo(edgeX + jagPts[i] * (isLeft ? 1 : -1), i * dy);
        }
        c.lineTo(isLeft ? -20 : w + 20, h + 10);
        c.closePath();
        c.fillStyle = '#0f172a';
        c.fill();
        c.lineWidth = Math.max(8, w * 0.012);
        c.strokeStyle = '#faf7f0';
        c.stroke();
      };
      drawHalf(true);
      drawHalf(false);
    } else {
      // Fast directional torn-paper wipe (left-to-right or right-to-left)
      const dir = mode === 1 ? 1 : -1;
      const xStart = dir > 0 ? -w * 0.15 : w * 1.15;
      const xEnd = dir > 0 ? w * 1.15 : -w * 0.15;
      const edgeX = xStart + (xEnd - xStart) * p;
      const stripW = w * 0.38;
      c.beginPath();
      for (let i = 0; i <= steps; i++) {
        const px = edgeX + jagPts[i];
        if (i === 0) c.moveTo(px, 0);
        else c.lineTo(px, i * dy);
      }
      for (let i = steps; i >= 0; i--) {
        c.lineTo(edgeX - dir * stripW + jagPts[i] * 0.8, i * dy);
      }
      c.closePath();
      c.fillStyle = '#1e1b4b';
      c.fill();
      c.lineWidth = Math.max(8, w * 0.012);
      c.strokeStyle = '#faf7f0';
      c.stroke();
    }
    c.restore();
  }

  function render(t, width, height) {
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.clearRect(0, 0, width, height);

    // Subtle dark edge vignette matching reference paper-theater style
    const vig = ctx.createRadialGradient(
      width * 0.5, height * 0.5, Math.min(width, height) * 0.34,
      width * 0.5, height * 0.5, Math.max(width, height) * 0.74
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(5,8,18,0.52)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    // Very fast-paced torn-paper wipe / split transitions at scene cuts
    if (scenes.length > 1) {
      const halfDur = transitionDuration * 0.5;
      for (let i = 1; i < scenes.length; i++) {
        const cutT = scenes[i].start;
        if (t >= cutT - halfDur && t <= cutT + halfDur) {
          const p = (t - (cutT - halfDur)) / transitionDuration; // 0 -> 1
          const mode = i % 3; // alternate split, wipe-left, wipe-right
          drawTornTransition(ctx, width, height, p, mode, i * 97 + 13);
          break;
        }
      }
    }

    // Optional torn yellow hook banner at top
    if (hookBanner && t >= hookBanner.start && t <= hookBanner.end) {
      const fontSize = Math.round(width * 0.056);
      ctx.font = `900 ${fontSize}px "Nirmala UI", "Noto Sans Devanagari", Impact, sans-serif`;
      const tw = ctx.measureText(hookBanner.text).width;
      const bw = Math.min(width * 0.88, tw + 68);
      const bh = fontSize * 1.65;
      const bx = (width - bw) * 0.5;
      const by = height * 0.10;

      ctx.save();
      ctx.translate(width * 0.5, by + bh * 0.5);
      ctx.rotate(-0.02);
      ctx.translate(-width * 0.5, -(by + bh * 0.5));
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      tornRect(bx, by, bw, bh, 42);
      ctx.fillStyle = '#facc15';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#18181b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hookBanner.text, width * 0.5, by + bh * 0.53);
      ctx.restore();
    }

    // Active 1-line kinetic subtitle on torn white paper strip
    const cue = cues.find((c) => t >= c.start && t <= c.end);
    if (!cue) return;

    const words = cue.text.trim().split(/\s+/);
    const accentIdx = pickAccentIndex(words);
    const fontSize = Math.round(width * 0.052);
    ctx.font = `900 ${fontSize}px "Nirmala UI", "Noto Sans Devanagari", Arial, sans-serif`;

    const spaceW = ctx.measureText(' ').width * 1.1;
    const wordWidths = words.map((w) => ctx.measureText(w).width);
    const totalW = wordWidths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, words.length - 1);

    const padX = 34;
    const bw = Math.min(width * 0.9, totalW + padX * 2);
    const bh = fontSize * 1.55;
    const bx = (width - bw) * 0.5;
    const by = height * 0.76;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 7;
    tornRect(bx, by, bw, bh, Math.floor(cue.start * 100) + 7);
    ctx.fillStyle = '#faf7f0';
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    let curX = (width - totalW) * 0.5;
    const cy = by + bh * 0.53;
    for (let i = 0; i < words.length; i++) {
      ctx.fillStyle = i === accentIdx ? '#dc2626' : '#111827';
      ctx.fillText(words[i], curX, cy);
      curX += wordWidths[i] + spaceW;
    }
    ctx.restore();
  }

  return { render };
}
