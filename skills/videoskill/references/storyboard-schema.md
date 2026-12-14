# Storyboard Schema

`storyboard.json` is the contract between the plain-text script, Gemini/ElevenLabs TTS, procedural SFX, and the Three.js `scene.js`.

## Structure

```json
{
  "title": "How Volcanoes Shape Islands",
  "style": "stylized-3d",
  "captions": "reels-pop",
  "aspect": "9:16",
  "fps": 30,
  "voice": "Kore",
  "pad_between_scenes_sec": 0.4,
  "ambient": {
    "type": "wind",
    "gain_db": -26
  },
  "scenes": [
    {
      "id": "scene_01",
      "narration": "Every great discovery begins with a single step into an unknown world.",
      "visual_brief": "Hero walks along a sunlit 3D forest path; golden dust motes drift through swaying trees.",
      "mood": "golden",
      "character": {
        "emotion": "determined",
        "pose": "walk"
      },
      "shots": [
        {
          "split": 0.0,
          "from": [-2.6, 1.8, 6.2],
          "to": [-0.6, 1.3, 4.4],
          "targetFrom": [0, 1.1, 0],
          "targetTo": [0, 1.25, 0],
          "fovFrom": 42,
          "fovTo": 36,
          "orbitDeg": 12
        },
        {
          "split": 0.55,
          "from": [1.2, 1.4, 2.8],
          "to": [0.3, 1.45, 2.0],
          "targetFrom": [0, 1.35, 0],
          "targetTo": [0, 1.4, 0],
          "fovFrom": 34,
          "fovTo": 29
        }
      ],
      "sfx": [
        { "type": "whoosh", "offset": 0.1, "gain_db": -16 }
      ]
    }
  ]
}
```

## Guidelines
1. **Core Styles**: Set `"style"` to `"stylized-3d"` (default), `"pbr-cinematic"`, `"papercraft"`, `"paper-puppet"`, `"cutout-history"`, or `"map-collage"`.
2. **Multi-Shot Camera**: Use `shots[]` (or `buildMultiShotSequence` in `camera-director.js`) so scenes cut dynamically between wide establishing, medium tracking, and close-up angles.
3. **Expressive Characters & Grounded Motion**: Specify `character.emotion` (`neutral`, `happy`, `sad`, `worried`, `surprised`, `determined`, `angry`, `thoughtful`) and `character.pose` (`idle`, `walk`, `speak_explain`, `wave`, `point`, `pray`, `carry_yoke`, `celebrate`, `think`), plus optional `walkFrom` / `walkTo` coordinates for foot-grounded 2-bone IK walks.
4. **SFX Restraint**: Use 1–2 SFX cues per scene, kept `14–20 dB` below narration.
