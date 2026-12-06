# VideoSkill

An Agent Skill that turns a plain-text narration or story script into a complete, audio-synced 3D animated MP4 video.

Combines:
- **[xikhar/papercraft](https://github.com/xikhar/papercraft)** — handcrafted pop-up cardstock aesthetics, matte paper textures, cut edges, world-tinted soft shadows, tilt-shift macro lens, and hinge motion.
- **[CloudAI-X/threejs-skills](https://github.com/CloudAI-X/threejs-skills)** — modern Three.js `r186` PBR materials, custom shaders, post-processing, instancing, and camera choreography.
- **Gemini TTS + Procedural SFX + Deterministic Capture** — voiceover generation via Gemini API (`.env`), zero-dependency procedural sound effects, `.srt` / burned-in subtitles, and frame-by-frame Playwright + FFmpeg rendering.

## Installation

Install into your coding agent with the `skills` CLI:

```bash
npx skills add subashadhikari01-ops/videoskill
```

## Prerequisites

- **Python 3.10+** with Playwright (`pip install playwright && playwright install chromium`)
- **FFmpeg** on `PATH`
- **Gemini API Key** in `.env`:
  ```bash
  cp .env.example .env
  # Edit .env and set GEMINI_API_KEY=...
  ```

## Supported Features

- **Input**: Plain-text narration or story script (automatically segmented into timed scenes).
- **Styles**: `papercraft` (default), `pbr-cinematic`, `low-poly`, `stylized-toon`, `sci-fi-neon`.
- **Gemini TTS Voices**: `Kore`, `Puck`, `Charon`, `Fenrir`, `Aoede`, `Zephyr`, `Leda`, `Orus`.
- **Sound Effects**: Procedural WAV synthesis (`paper_flap`, `pop`, `whoosh`, `chime`, `thud`, `sparkle`, `ambient_wind`, `ambient_hum`) + custom WAV mixing.
- **Formats**: `1080p` (16:9), `9:16` (`reel` / `shorts`), `1:1` (`square`), `4k`, `720p`, or custom `WxH`.
- **Subtitles**: Auto-generated `.srt` + optional `--burn-subs` hardcoding.

## License

MIT — includes vendored MIT-licensed `papercraft` library modules from `xikhar/papercraft`.
