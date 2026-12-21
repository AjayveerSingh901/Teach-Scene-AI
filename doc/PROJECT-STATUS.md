# TeachScene AI project status

21 December 2026. Ambiguous heart pump titles use custom drawings. The staged release includes drawing review and all four mechanism exports. A clean export of the Git index passed npm ci, typechecking, both builds and 79 tests.

21 December 2026. Local Gemini produced zipper, pinhole camera, pendulum and fixed pulley shots plus a custom canyon echo. The echo triggered a targeted redraw and second review. Custom drawings are checked against narration and sampled motion before approval. Review adds provider requests and can miss subtle errors. The hosted site has not been tested for these changes.

21 December 2026. Heart and refrigeration shots require a full topic match. Live Gemini produced four custom refrigerator magnet scenes and four named heart shots. A scoped heart revision passed. Local validation enforces scene and coin limits while Gemini receives a simpler schema. Chrome exported a 69.83-second magnet MP4 with local Kokoro audio. Both builds, typechecking and 79 tests passed. Hosted verification remains open.

21 December 2026. Motion retries preserve drawing layout, repeating actions preview through the available scene duration, and common heart questions select the heart lesson. Both local builds, typechecking and 78 tests passed with simulated generation.

20 December 2026, local V1 animation update. The hybrid renderer adds eight refrigeration and circulation shots, eight reusable symbols and four continuous actions. Local Chrome encoded a 71.57-second narrated sample. All 78 tests, typechecking and build passed. The fixture used prepared scenes and the generator tests used simulated Gemini. No deployment.

Prior baseline reviewed 20 December 2026. All 77 local tests, typechecking and both builds passed. Hosted startup rejects SQLite and missing S3 settings. Startup and readiness check Atlas and signed S3 bucket versioning. A simulated outage returned 503 and recovered without a restart. The library reads each Atlas page from one snapshot, including job details and the filtered count. Chrome confirmed My Videos updates active renders across multiple pages and refreshes on focus. The local replica set verified atomic queue changes and rollback. The three deferred narration issues remain open. See the [AI handover](AI-HANDOVER.md) and [development history](DEVELOPMENT-HISTORY.md).

## Next task

**Prioritize animation quality before V2.** Review the five live-generated lessons in artifacts/motion-fix/review.html locally. Check more unseen mechanisms with captions hidden and track incorrect matches, review latency and unsupported visuals. The hosted checks below remain pending.

**Verify hosted persistence and readiness.** After an authorized deployment, confirm the serving commit, /api/v1/ready, Atlas project retention and access to the same versioned S3 export after a restart.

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
