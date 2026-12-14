/**
 * Kinetic Captions Overlay for VideoSkill.
 * Supports:
 *  - 'reels-pop' (default): word-by-word highlighted chunks with pop animation
 *  - 'cinematic': clean bottom-center subtitle pill
 */
export function createKineticCaptions({
  scenes = [],
  mode = 'reels-pop', // 'reels-pop' | 'cinematic'
  accentColor = '#facc15',
  wordsPerChunk = 4,
} = {}) {
  const container = document.createElement('div');
  Object.assign(container.style, {
    position: 'fixed',
    left: '0',
    right: '0',
    bottom: mode === 'reels-pop' ? '14%' : '6%',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    pointerEvents: 'none',
    zIndex: '50',
    padding: '0 8%',
    fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
  });

  const box = document.createElement('div');
  Object.assign(box.style, {
    textAlign: 'center',
    lineHeight: '1.35',
    maxWidth: '920px',
    transition: 'none',
  });
  container.appendChild(box);
  document.body.appendChild(container);

  // Pre-compute word chunks per scene (uses aligned segment words if present)
  const parsed = scenes.map((sc) => {
    const start = sc.start_sec ?? 0;
    const end = sc.end_sec ?? (start + (sc.duration_sec ?? 4));
    const alignedWords = [];
    if (Array.isArray(sc.segments)) {
      for (const seg of sc.segments) {
        if (Array.isArray(seg.words)) {
          for (const w of seg.words) {
            if (w.word) alignedWords.push({ text: w.word.trim(), start: w.start, end: w.end });
          }
        }
      }
    }

    let timedWords;
    if (alignedWords.length > 0) {
      timedWords = alignedWords.map((w, i) => ({
        ...w,
        chunkIdx: Math.floor(i / wordsPerChunk),
      }));
    } else {
      const words = (sc.narration || '').trim().split(/\s+/).filter(Boolean);
      const dur = Math.max(0.2, end - start);
      const step = dur / Math.max(1, words.length);
      timedWords = words.map((w, i) => ({
        text: w,
        start: start + i * step,
        end: start + (i + 1) * step,
        chunkIdx: Math.floor(i / wordsPerChunk),
      }));
    }
    return { start, end, timedWords };
  });

  return {
    update(t) {
      const activeScene = parsed.find((s) => t >= s.start && t <= s.end);
      if (!activeScene || activeScene.timedWords.length === 0) {
        box.innerHTML = '';
        box.style.display = 'none';
        return;
      }
      box.style.display = 'block';

      if (mode === 'cinematic') {
        const sentence = activeScene.timedWords.map((w) => w.text).join(' ');
        box.innerHTML = `<span style="
          display:inline-block;
          background:rgba(10,12,18,0.72);
          color:#f8fafc;
          padding:10px 20px;
          border-radius:10px;
          font-size:clamp(18px, 2.4vw, 28px);
          font-weight:600;
          letter-spacing:0.01em;
          box-shadow:0 6px 20px rgba(0,0,0,0.35);
        ">${sentence}</span>`;
        return;
      }

      // 'reels-pop': show current 3-4 word chunk with active word popped & highlighted
      let activeWord = activeScene.timedWords.find((w) => t >= w.start && t <= w.end);
      if (!activeWord) activeWord = activeScene.timedWords[activeScene.timedWords.length - 1];
      const chunk = activeScene.timedWords.filter((w) => w.chunkIdx === activeWord.chunkIdx);

      const html = chunk
        .map((w) => {
          const isCurrent = w === activeWord;
          const color = isCurrent ? accentColor : '#ffffff';
          const scale = isCurrent ? 'scale(1.14)' : 'scale(1)';
          const margin = isCurrent ? '0 11px' : '0 7px';
          return `<span style="
            display:inline-block;
            margin:${margin};
            color:${color};
            transform:${scale};
            font-size:clamp(26px, 4.2vw, 52px);
            font-weight:900;
            text-transform:uppercase;
            letter-spacing:0.02em;
            text-shadow:
              -2px -2px 0 #09090b,
               2px -2px 0 #09090b,
              -2px  2px 0 #09090b,
               2px  2px 0 #09090b,
               0px  5px 14px rgba(0,0,0,0.75);
          ">${w.text}</span>`;
        })
        .join(' ');

      box.innerHTML = html;
    },
    destroy() {
      container.remove();
    },
  };
}
