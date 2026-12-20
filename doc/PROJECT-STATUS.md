# TeachScene AI project status

Reviewed 20 December 2026. Local checks passed for title-independent coin plans, narration and export validation, Atlas upload acceptance, cancellation of hidden Reel link retries and Studio copy. All 73 tests passed. New and imported coin narration share one catalog. Ambiguous legacy commentary blocks approval until the scene is revised. Scoped edits preserve untouched legacy explanations and qualitative teaching text while recalculating balances. Mock worker checks confirm deleted projects and missing videos stop Reel link retries. Local Chrome exported an 80.94-second revised coin lesson at 1080 × 1920 with simulated Gemini and real Kokoro speech. Scoped legacy edits preserving explanations, narration duration and balance commentary have regression coverage. Hosted verification remains open. Start with the [AI handover](AI-HANDOVER.md) for the user journey, implementation map and working agreements.

## Next task

**Verify the hosted Idea panel.** Check which commit Render is serving. Sign in through the [public site](https://teach-scene-ai.vercel.app/) with a test account that has a verified export. Open a disposable Idea, ask Help me plan a question with real Gemini, reload to confirm history, try Dictate with permission, then select Use a format. Confirm that the title and explanation stay intact. Record the deployed revision and results. No Instagram publication is required.

## Release evidence

**Local verification, 15 December 2026.** All 64 tests, typechecking and both builds passed. Coin and bridge narration share number parsing. Explicit balances and late opening deposits determine coin drawings. Large balances use account diagrams. SQLite and Atlas block deletion during planning. See [history](DEVELOPMENT-HISTORY.md) for the local MP4 and database checks.

| Evidence | What is known |
| --- | --- |
| GitHub baseline | Local and remote main both pointed to [ebdce16](https://github.com/AjayveerSingh901/Teach-Scene-AI/commit/ebdce162e9cb396a11cc533388c4184c2ea32a99) before the coin and planning update. Verify the current remote and served revisions independently. |
| Earlier local checks | Chrome exercised the Idea panel against a local MongoDB replica set with simulated Gemini and speech recognition. The queue checks included real MP4 verification and simulated storage. |
| Public evidence from the owner | The owner reported a completed public video after earlier server failures. A Share screenshot showed a connected account and published Reel. These observations predate the latest push. |
| Still unconfirmed | Deployment of the latest revision, live planning and microphone behavior, private S3 delivery across refreshes and account boundaries, and live repost recovery. No public services were checked during this documentation review. |

## Implemented in main

- **Idea** — Topic title, optional explanation, planning history and reusable teaching formats on SQLite and Atlas. Browser dictation depends on device support and permission.
- **Storyboard** — Gemini generation and revision, illustrated lessons, supported coin calculations, motion cues, voice selection and approval. Check the actual visuals for new topics.
- **Video** — Hosted Atlas with configured S3 defaults to browser encoding for illustrated exports. Browser Kokoro, automatic captions, cancellation, retries, narrator replacement and previous versions are supported. Keep the tab open through verification.
- **Recovery and storage** — Atlas releases the worker during browser encoding. A completed MP4 may resume uploading from cached bytes on the same browser during an active session. New S3 exports retain the verified version ID. Older records rely on current-object checksum verification.
- **Share** — Per-export drafts, AI caption suggestions, Instagram connection, publishing, explicit repost review, copy link and history-only removal. Scheduling remains V2.

## Follow-up checks

1. Run concurrent exports on two test projects. Close one tab during encoding and check that the other finishes. Interrupt a completed MP4 upload and check recovery. Verify cancellation and a legacy narrator change.
2. Test authenticated playback, seeking and download on a real private test object. Compare its checksum, verify persistence and confirm anonymous and cross-account requests are denied.
3. Check version selection through Share and review repost and history removal with a test account. Get explicit approval before publishing anything.

The 13 December memory failure on server release `0613ae2` is historical. Check Render events and application logs for the affected attempt. A server health response alone cannot verify an export. See [development history](DEVELOPMENT-HISTORY.md) and [system design](SYSTEM-DESIGN.md).

[Setup and tests](../README.md) · [Decisions](ARCHITECTURE-DECISIONS.md) · [Roadmap](ROADMAP.md) · [Agent instructions](../AGENTS.md)
