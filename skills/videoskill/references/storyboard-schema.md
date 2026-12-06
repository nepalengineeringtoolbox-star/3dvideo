# Storyboard Schema

`storyboard.json` is the contract between the plain-text script, Gemini TTS, procedural SFX, and the Three.js `scene.js`.

## Structure

```json
{
  "title": "How Volcanoes Shape Islands",
  "style": "papercraft",
  "aspect": "1080p",
  "fps": 30,
  "voice": "Kore",
  "pad_between_scenes_sec": 0.45,
  "ambient": {
    "type": "wind",
    "gain_db": -26
  },
  "scenes": [
    {
      "id": "scene_01",
      "narration": "Deep beneath the ocean floor, molten rock pushes upward through the crust.",
      "visual_brief": "Dark teal ocean floor paper diorama; glowing magma cracks open at center; bubbles rise.",
      "mood": "dusk",
      "camera": {
        "from": [0, 22, 34],
        "to": [0, 16, 24],
        "targetFrom": [0, 1, 0],
        "targetTo": [0, 2, 0],
        "fov": 28,
        "easing": "easeInOutCubic"
      },
      "sfx": [
        { "type": "ambient_rumble", "offset": 0.0, "duration": 2.5, "gain_db": -16 },
        { "type": "paper_flap", "offset": 0.6, "gain_db": -14 }
      ]
    },
    {
      "id": "scene_02",
      "narration": "Layer by layer, cooled lava stacks into a towering volcanic island.",
      "visual_brief": "Folded charcoal-and-rust volcano cone rises on hinges; smoke puffs curl upward.",
      "mood": "golden",
      "camera": {
        "from": [14, 15, 22],
        "to": [-10, 14, 22],
        "targetFrom": [0, 3, 0],
        "targetTo": [0, 4, 0],
        "fov": 26,
        "easing": "easeInOutCubic"
      },
      "sfx": [
        { "type": "pop", "offset": 0.15, "gain_db": -12 },
        { "type": "whoosh", "offset": 1.4, "gain_db": -15 }
      ]
    }
  ]
}
```

## Guidelines for Breaking Down Plain-Text Scripts
1. **Sentence / Beat Grouping**: Group 1–2 sentences per scene (~10–30 words, 4–10 seconds spoken).
2. **Camera Continuity**: Either cut cleanly between scenes (different angle/framing) or match `scene[i].camera.to` to `scene[i+1].camera.from` for a continuous glide.
3. **Visual Anchors**: Every noun in the narration should map to a concrete 3D prop, card, or particle effect in `visual_brief`.
4. **SFX Restraint**: Use 1–2 SFX cues per scene, spaced at least `0.5s` apart, kept `14–20 dB` below narration so speech stays crystal clear.
