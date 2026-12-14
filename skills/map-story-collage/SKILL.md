---
name: map-story-collage
description: Turn a voiceover into a 1920x1080 collage-style map story video drawn fully in code - one engraved paper map, a flying camera, halftone cut-outs, yellow paint, marker ink and ransom-note letters. Use for any history or geography story that moves across a map.
---

# Map story collage

The whole video lives on ONE engraved paper map. A keyframed camera flies between real places, and paper cut-outs, marker ink, yellow paint and ransom-note letters land on the words being spoken. Everything is drawn in code: no image model, no stock footage, no photos.

`scripts/` holds a complete working example, "How America bought Alaska" (44 s, Pacific-centred map). Copy it into the working folder and adapt it. Do not rewrite it from scratch. Copy its structure, not its story, places or jokes.

## 1. Inputs

- Ask for the topic, or pitch 3. A good topic is a real story that MOVES across a map (a purchase, a war, a voyage, a trade route, a border, how a country was made) and has one surprising TRUE number for the big reveal. Give each pitch with its hook, the places, the big number and a title that hides the ending.
- Ask: length (Short 25-45 s, the default, or long 2-4 min); frame (16:9, the default, or 9:16); voice (the user uploads an mp3, e.g. from ElevenLabs; if they have none, write the script and stop so they can record it).
- Ask if they have a sound-effects pack to upload.
- Tell them what is used: Python 3, numpy, OpenCV, Pillow, FFmpeg, Google Fonts, Natural Earth map data (public domain), CC0 sound effects. All free.

## 2. Research and script

- Check every fact with web searches. Prefer primary sources and reputable institutions. Hedge anything disputed. Compute distances yourself (great-circle), never guess.
- One short sentence per beat, real dates and numbers. No AI-sounding phrasing: no "not X but Y", no forced lists of three, no one-line morals.
- Show the script one line per beat, with word count, estimated duration, notes on anything disputed, and sources with links. Wait for the voiceover.

## 3. Setup

Copy `scripts/` into the working folder, put the voiceover there as `vo.mp3`, then fetch fonts and map data (GitHub is usually reachable from the sandbox):

```bash
mkdir -p fonts && cd fonts && B=https://raw.githubusercontent.com/google/fonts/main
curl -sfL -o caslon.ttf "$B/ofl/librecaslontext/LibreCaslonText%5Bwght%5D.ttf"
curl -sfL -o caslon_i.ttf "$B/ofl/librecaslontext/LibreCaslonText-Italic%5Bwght%5D.ttf"
curl -sfL -o marker.ttf "$B/apache/permanentmarker/PermanentMarker-Regular.ttf"
curl -sfL -o elite.ttf "$B/apache/specialelite/SpecialElite-Regular.ttf"
curl -sfL -o anton.ttf "$B/ofl/anton/Anton-Regular.ttf"
cd .. && mkdir -p geo && cd geo && B=https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson
for f in ne_50m_land ne_50m_admin_0_countries ne_50m_admin_0_boundary_lines_land; do curl -sfL -o $f.geojson "$B/$f.geojson"; done
```

Install numpy, opencv-python and Pillow if missing (`pip install --break-system-packages ...`), and check ffmpeg.

## 4. Files

| File | What it does | Change for a new story |
|---|---|---|
| `timing.py` | speech spans -> word frames (`timing.json`) | `SPANS` and `BEATS` |
| `atlas.py` | draws the engraved map once from Natural Earth, caches it with 4 mip levels | lon/lat window, featured region (`_alaska`), borders, `CITIES`, labels |
| `figures.py` | code-drawn cut-outs: king (smug/sad), crown, money bag, flag, clock, coin, gold pan, derrick, quill, documents, fish, tea chest... | add the props the story needs |
| `lib.py` | palette, paper, halftone cut-outs, marker ink, ransom letters, type | normally nothing |
| `scene.py` | timing loader, `cue()`, sheets, tags, newspaper clippings | normally nothing |
| `mapscene.py` | camera keyframes + every element of every beat | the story itself |
| `render.py` | 2 workers -> ffmpeg segments, SFX mix, mux to `out/map-story.mp4` | nothing |
| `sheet.py` | QC contact sheet: `python3 sheet.py 60,200,400 sheet.png` | nothing |

## 5. Timing

1. Try faster-whisper word timestamps first.
2. If the model download is blocked (common), run `ffmpeg -i vo.mp3 -af silencedetect=n=-35dB:d=0.15 -f null -`, map each speech span to its words from the script by hand, and let `timing.py` spread the words inside each span by syllables. Check the first and last span with a finer pass (`-40dB:d=0.03`).
3. Every cue is `cue(beat, "word", ±frames)`; repeated words use `nth=`. A beat starts 6 frames before its first word.

## 6. The look (keep exactly)

- Palette: board #EFEBE3, ink #1D1C20, beige sheets #F1EDE4, ONE accent yellow #EDBD2E. Nothing else. Never a dark background.
- Map: sea = 4 coast-parallel lines (8/19/32/48 px) + wavy lines every 22 px; land = hatch every 22 px; featured region = cross-hatch every 13 px; 6 px coasts; dashed borders; dotted 10° graticule; compass rose; engraved Caslon labels in spaced capitals (italic for seas).
- Only draw borders that existed at the time of the story, and use period names (RUSSIAN EMPIRE, BRITISH NORTH AMERICA).
- Centre the projection on the story, not on Greenwich.
- The featured region paints yellow (multiplied at 90%) with a south-to-north sweep on the word that names it.
- Animate on twos. Every piece boils ±1.5 px / ±0.4° every 8 frames and arrives with a slap (1.1 -> 0.98 -> 1.0), never a fade.
- Title card top left on every beat: 560 px beige sheet, `FIG. 01` tag, Caslon 68 px typed 1 letter/frame, optional marker note. Yellow paper tags in Special Elite. Marker notes in Permanent Marker for the jokes. Ransom letters every 2-4 frames for the big number and the payoff. Yellow highlighter under key words.
- Ink is drawn in screen space from projected points every frame (constant 5-6 px weight), revealed along its path over 8-15 frames, 3 jitter variants cycled every 8 frames.
- Cut-outs: grayscale shapes -> 5 px 45° halftone -> 7 px white scissor edge -> soft shadow. Pinned to lon/lat + pixel offset at constant screen size. Movers ride their arrow's spline.
- Real people are generic cartoon figures named with a tag, never a likeness.
- Banned: other colours, real photos or likenesses, brand logos, copyrighted characters, burned-in subtitles, blank board past the map edge, invented facts, any frame where nothing moves.

## 7. Story shape

HOOK on the home region (zoom ~0.6): it paints yellow, the year lands in ransom letters -> PULL OUT wide (~0.25-0.32) to the far side with a dashed distance arc and tag -> CAUSES as arrows with dated tags and a prop each -> THE EVENT: zoom into the city (~1.35), pieces drop in, the big true number in ransom letters -> THE REACTION: the joke beat (clippings, a marker note) -> NEXT PLACE (~1.15) with a document riding the map on its verb -> CONSEQUENCES as ink X marks with "PLACE YEAR" tags -> PAYOFF: final wide, payoff line in ransom letters, the loser's sad cut-out, a bottom-centre sheet with the punch word. Hold 1.3 s after the last word.

Long videos: the same arc in connected chapters, each with its own FIG number. No padding.

## 8. Build loop

1. Before rendering anything, show a table of the beats (line / camera place and zoom / what lands on which word) and wait for an OK.
2. Edit `timing.py`, run it. If the beat count changes, `scene.py` reads it from `BEATS`.
3. Edit `atlas.py` / `figures.py` / `mapscene.py`. Delete `atlas_cache/` whenever the map changes.
4. Render 10-12 stills with `sheet.py` and LOOK at them. Fix overlaps, text off-frame, cards covering the action, empty stretches and blank map edges. Re-check the fixed frames.
5. `python3 render.py` (about 2 min for 45 s on 2 cores). Make a final contact sheet from the MP4 and check it.
6. Sound: the user's pack if uploaded, else CC0 library sounds from GitHub or npm (read each licence file). Only if none can be found, use the synthesized slap / marker / type / scribble / whoosh in `render.py` and say so. About 0.32 x the voice peak. Optional music bed under a free licence, about 14 dB below the voice; give the credit line if it is CC BY.
7. Send the MP4 and the contact sheet with a one-line caption (resolution, fps, length, audio) and a title that hides the ending. Say that coastlines are simplified.

## 9. Gotchas

- Natural Earth splits polygons at the 180th meridian. On a map that wraps past it, skip coast segments lying on the seam or a fake straight coastline appears (see `SEAM` in `atlas.py`).
- On a Pacific-centred map, western-hemisphere-only polygons shift +360; polygons straddling 0° (Europe, Africa) keep raw longitude. `wrap()` must match.
- Draw the map at least 25° beyond any shot, and check the widest shot first; zoomed-out shots need the map's full height too.
- The map image gets big fast. Keep it under about 50 megapixels (tune `K`, px per degree).
- At city zoom 0.2° is only ~16 px: space pieces with pixel offsets, not degrees.
- The title card owns the top-left corner: frame every shot so the action sits centre and right.
- Give every element an `until`, or one beat's tags pile onto the next.
- Check every pinned piece at both of its camera positions.
- A long pan between far places reads better through a zoomed-out midpoint keyframe.
- In 9:16, zoom in further, stack pieces vertically, and keep tags 120 px from the side edges.
- Every date, number and place on screen must be real.
