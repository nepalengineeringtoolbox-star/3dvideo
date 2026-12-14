# Style Reference: Engraved Map Story Collage (`map-collage`)

Use this guide when `style` is `"map-collage"` (ideal for history, geography, borders, trade routes, voyages, or time-zone stories that move across a map).

It bundles the complete `map-story-collage` Python + OpenCV + Pillow + Natural Earth engine in `assets/map-collage/`.

## 1. The Visual Look
- **Palette**: Warm paper board `#EFEBE3`, deep ink `#1D1C20`, beige sheets `#F1EDE4`, and ONE accent yellow `#EDBD2E`. Never a dark background.
- **Engraved Map (`atlas.py`)**: Drawn once from Natural Earth GeoJSON (`ne_50m_land`, `ne_50m_admin_0_countries`, `ne_50m_admin_0_boundary_lines_land`) with 4 mip levels, 4 coast-parallel sea lines, land hatching, dashed borders, dotted 10° graticule, compass rose, and engraved Caslon labels. Featured region paints yellow (`#EDBD2E` multiplied at 90%) with a sweep on the word that names it.
- **Halftone Cut-Outs (`figures.py`, `lib.py`)**: Code-drawn grayscale shapes → 5 px 45° halftone → 7 px white scissor edge → soft shadow, pinned to `(lon, lat)` + pixel offset.
- **Motion & Typography**: Smooth full-rate Catmull-Rom `cam_spline` camera flights with subtle tripod drift (`lib.py`), spring-settled cut-out landings (`slap`: `1.11 -> 0.978 -> 1.006 -> 1.0`) and tactile boil (`±1.5 px` / `±0.4°` every 8 frames) on twos, `FIG. 01` beige title cards (Caslon), marker notes (Permanent Marker), and ransom-note letters (Anton) for big numbers/years.

## 2. Quick Workflow (`assets/map-collage/`)
1. Copy `assets/map-collage/` into your project folder alongside `vo.mp3` (or `mix.wav`), and fetch Google Fonts (`caslon.ttf`, `marker.ttf`, `elite.ttf`, `anton.ttf`) + Natural Earth GeoJSON into `fonts/` and `geo/`.
2. **Word Timing (`timing.py` / `scripts/align_audio.py`)**: Map every spoken word to its exact frame; drive every element with `cue(beat, "word", ±frames)`.
3. **QC Contact Sheet (`sheet.py`)**: Render 10–12 audit frames into a single grid image (`python sheet.py 60,200,400 sheet.png`) and inspect for overlaps, off-frame text, or blank map edges before full render.
4. **Parallel Render (`render.py`)**: Renders multi-worker segments (`--workers N`, optional `--motion-blur`) + SFX mix into `out/map-story.mp4`.
