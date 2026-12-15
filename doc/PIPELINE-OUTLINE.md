# TeachScene AI Pipeline Outline

> This document covers the original circuit proof. See [current Studio architecture](SYSTEM-DESIGN.md) for browser narration, encoding and hosted delivery.
> The circuit fixture does not exercise [compound-interest calculations](SYSTEM-DESIGN.md#numerical-examples). Run the [lesson regressions](../prototype/lesson-motion.test.mjs) for those checks.

The first slice produces a 60–120 second circuit explainer and a revised version locally. The finished MP4 is 1080 × 1920 at 30 fps, with H.264 video, AAC audio and open captions. The proof starts from an approved storyboard and exercises the generation contracts behind the three-step studio.

| Stage | Input | Output and checks |
| --- | --- | --- |
| Plan | Circuit topic, or approved sample storyboard | Ordered scenes with stable IDs, titles, narration, a supported visual type and one exact cue phrase. Validate scene count, cue uniqueness and visual type. |
| Narrate | One approved scene at a time | WAV audio and word timings from that exact audio. In live mode, Gemini generates the plan and ElevenLabs supplies audio and character alignment. Use deterministic fixture text and local Windows speech for the offline provider-free check. |
| Synchronize | Actual audio duration and words for each scene | One composition timeline in integer frames. Caption segments and diagram animation derive from the same source timing. Round absolute positions instead of rounding and adding each scene duration. |
| Render and verify | Validated composition and local audio | Remotion renders a local MP4 and stills around the key cue. Verify frame and audio metadata, effective runtime, caption layout and cue offset before accepting the artifact. |

For the revision, change only the first scene’s opening sentence. Reuse the remaining scene audio, recalculate their global offsets, and confirm the switch animation and captions land correctly in both renders. The timing target is 150 ms from the intended narration cue, including for downstream scenes after the edit.

Keep the approved storyboard, shared timeline, timing report, stills and MP4 together in the ignored artifacts folder. The benchmark records whether each artifact came from local or live providers so its results can be interpreted correctly.
