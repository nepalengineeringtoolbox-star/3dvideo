# Storyboard Schema (Multi-Shot & Phrase-Chunked)

`storyboard.json` is the contract between the plain-text script, Gemini TTS, procedural SFX, and the Three.js `scene.js`.

## Structure

```json
{
  "title": "How Band-Aid Was Invented",
  "style": "papercraft",
  "aspect": "9:16",
  "fps": 30,
  "voice": "Puck",
  "pad_between_scenes_sec": 0.45,
  "scenes": [
    {
      "id": "scene_01",
      "narration": "औंला काटिँदा झट्टै टाँसिने यो सानो ब्यान्डेज एक श्रीमान्‌को मायाले बनेको हो।",
      "highlights": ["ब्यान्डेज", "मायाले"],
      "caption_chunks": [
        { "text": "औंला काटिँदा", "highlights": ["औंला"] },
        { "text": "यो सानो ब्यान्डेज", "highlights": ["ब्यान्डेज"] },
        { "text": "श्रीमान्‌को मायाले बनेको हो", "highlights": ["मायाले"] }
      ],
      "shots": [
        {
          "id": "shot_01a",
          "weight": 0.5,
          "framing": "closeup",
          "visual_brief": "Close-up die-cut paper hand with Band-Aid; warm sunbeams; blurred kitchen."
        },
        {
          "id": "shot_01b",
          "weight": 0.5,
          "framing": "medium",
          "visual_brief": "Warm living room portrait of husband and wife jointed puppets."
        }
      ],
      "sfx": [
        { "type": "paper_flap", "offset": 0.15, "gain_db": -13 },
        { "type": "pop", "offset": 2.5, "gain_db": -14 }
      ]
    }
  ]
}
```

## Guidelines for High-Retention Reels
1. **3–6 Second Visual Shot Pacing**: Never hold a single static camera angle for 15+ seconds. Split longer narration beats into 2–3 `shots[]` (`closeup`, `medium`, `overhead`, `split`, `hero-sunburst`).
2. **Phrase-Level Captions (`caption_chunks`)**: Split narration into **2–5 word chunks** (1–2 lines max) so each torn-paper caption strip stays compact and punchy.
3. **SFX Restraint**: Keep 1–2 SFX cues per beat, `13–20 dB` below narration.
