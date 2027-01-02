# Big screen sound effects

The sound effects are CC0 1.0 (public domain): free to use, no credit required.
They were trimmed, faded and levelled for the big screen.

| File | Original | From |
|---|---|---|
| sold-gavel.mp3 | `freesound/gavel-1` (first hit) | npm `game-sound-effects` 0.2.6: Freesound clips marked CC0 in the FSD50K dataset |
| garage-engine-start.mp3 | `opengameart/car_start-1` | npm `game-sound-effects` 0.2.6: OpenGameArt, CC0 |
| garage-horn.mp3 | `opengameart/car_horn-1` | npm `game-sound-effects` 0.2.6: OpenGameArt, CC0 |
| garage-skid.mp3 | `freesound/tire_skid-1` | npm `game-sound-effects` 0.2.6: Freesound (FSD50K), CC0 |
| garage-clang.mp3 | `impact-sounds/impactMetal_heavy_000` | npm `game-sound-effects` 0.2.6: Kenney, Impact Sounds, CC0 |
| garage-stamp.mp3 | `029-stamp.wav` | npm `media-cut-workbench-sounds-sfx` 0.1.0: Kenney, Impact Sounds, CC0 |

## The "Sold!" voice

`sold-voice.mp3` was spoken by the Kokoro-82M speech model (Apache-2.0,
hexgrad; ONNX weights from npm `kokoro-q8-shards` 1.0.0, voice `am_fenrir`
from npm `kokoro-js` 1.2.1), made offline and checked with a speech
recogniser. It is not a recording of a real person.

The engine rumble, shutter rattle, whoosh and the deep boom under the gavel
are made in the browser (`src/app/admin/(display)/auction/[id]/display/garage-sound.ts`).
