import gsap from 'gsap';

/**
 * Standard documentary easing curves.
 * Avoid `linear` for UI and characters.
 */
export const EASE = {
  entrance: 'power3.out',
  exit: 'power3.in',
  pin: 'back.out(1.4)',
  ambient: 'sine.inOut',
  camera: 'power2.inOut',
};

/**
 * Deterministic GSAP Master Timeline controller for 1920x1080 @ 60fps rendering.
 * Bridges both `window.seekToFrame(frame, fps)` and `window.__videoDirector.stepTo(t)`
 * so Playwright/Puppeteer can step frame-by-frame deterministically.
 */
export class MasterTimeline {
  /**
   * @param {object} [options]
   * @param {number} [options.fps=60]
   * @param {number} [options.duration=10] - Fallback duration if timeline has no tweens yet
   * @param {(t: number, frame: number) => void} [options.onRender] - Called after every deterministic seek
   */
  constructor(options = {}) {
    this.fps = options.fps ?? 60;
    this.fallbackDuration = options.duration ?? 10;
    this.onRender = options.onRender ?? null;
    this.timeline = gsap.timeline({ paused: true });
    this.sfxMarkers = [];
    this._firedMarkers = new Set();

    // Pause GSAP's internal ticker so wall-clock time never drifts frame capture
    gsap.ticker.sleep();

    this._installGlobals();
  }

  /**
   * Register a procedural SFX / foley cue on the master timeline.
   * Logs timestamp and records it in `window.__sfxMarkers`.
   *
   * @param {string} cueName - e.g. 'scroll_unroll', 'water_rush', 'seismic_rumble', 'ui_pop'
   * @param {number|string} position - GSAP timeline position (seconds or label)
   * @param {object} [meta]
   */
  addSfxCue(cueName, position, meta = {}) {
    const marker = { cue: cueName, position, time: null, ...meta };
    this.sfxMarkers.push(marker);

    this.timeline.call(
      () => {
        const t = Number(this.timeline.time().toFixed(4));
        marker.time = t;
        const key = `${cueName}@${t}`;
        if (!this._firedMarkers.has(key)) {
          this._firedMarkers.add(key);
          console.log(JSON.stringify({ type: 'sfx_cue', cue: cueName, time: t, ...meta }));
        }
      },
      null,
      position
    );
    return this;
  }

  /**
   * Add a named label to the master timeline.
   * @param {string} name
   * @param {number|string} [position]
   */
  addLabel(name, position) {
    this.timeline.addLabel(name, position);
    return this;
  }

  /**
   * Seek deterministically to a specific time in seconds.
   * @param {number} t
   */
  seekToTime(t) {
    const clamped = Math.max(0, t);
    this.timeline.time(clamped, false);
    const frame = Math.round(clamped * this.fps);
    if (this.onRender) {
      this.onRender(clamped, frame);
    }
  }

  /**
   * Seek deterministically to an exact integer frame.
   * @param {number} frame
   * @param {number} [fps=this.fps]
   */
  seekToFrame(frame, fps = this.fps) {
    const safeFps = fps > 0 ? fps : 60;
    const t = frame / safeFps;
    this.seekToTime(t);
  }

  /**
   * Total duration of the master timeline in seconds.
   */
  getDuration() {
    const d = this.timeline.duration();
    return d > 0 ? d : this.fallbackDuration;
  }

  /**
   * Mark the scene ready for capture_video.py after all scenes/tweens are registered.
   */
  markReady() {
    if (typeof window !== 'undefined') {
      window.__sfxMarkers = this.sfxMarkers;
      if (window.__videoDirector) {
        window.__videoDirector.ready = true;
      }
    }
    this.seekToFrame(0, this.fps);
    return this;
  }

  _installGlobals() {
    if (typeof window === 'undefined') return;

    window.seekToFrame = (frame, fps = this.fps) => {
      this.seekToFrame(frame, fps);
    };

    window.__masterTimeline = this;
    window.__sfxMarkers = this.sfxMarkers;

    window.__videoDirector = {
      ready: false,
      stepTo: (t) => {
        this.seekToTime(t);
      },
      getDuration: () => this.getDuration(),
    };
  }
}
