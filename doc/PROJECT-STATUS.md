# TeachScene AI project status

Updated 14 December 2026 · V1 render reliability

**MP4 verification (local).** Both tracks must start at zero and match the expected duration and end within two frames. Real MP4 regressions passed.

**Narration labels (local).** Kokoro voices display names only, including previously saved exports. Voice selection and audio are unchanged.

**Render reliability (local).** Atlas frees the worker during browser encoding. Kokoro rejects oversized words before queueing and identifies the scene. Older exports and retryable failures support narrator selection. Compound-interest revisions carry coin transactions through later illustrations. All 58 tests passed.

**Upload recovery (local).** Expired Atlas leases are released independently of queue polling. New S3 exports retain their verified version for playback, downloads and Instagram. The same browser can resume cached uploads during an active session. Prebuilt composition copies are cleaned after rendering. All 62 tests passed.

**Pre-push review.** Invalid whole-coin calculations now identify the affected scene. Inconsistent partial uploads reset to byte zero so the browser can resend its cached MP4. The local suite covers both cases.

**Next task.** Check Help me plan and Use a format with live Gemini and microphone permission after deployment. Verify two concurrent browser exports against Atlas and private S3, including closing one tab. Check legacy narrator selection in Chrome. Check the local Share flow with a test account. Verify caption editing, explicit repost review, and removal from history. Keep scheduled publishing in V2.

**Deployment checks.** Check the deployed revision and sign in through the intended public URL. Use a disposable project to test a private S3 upload, authenticated playback, seeking, download and Share. Compare the downloaded checksum with the approved export and confirm that anonymous and cross-account requests cannot read the object.

**Public testing.** The rounded panel fix applies to newly rendered illustrated videos. Existing MP4s keep their original frames. Hosted Atlas with a configured S3 bucket now defaults to browser encoding for illustrated videos in the working tree. Set TEACHSCENE_BROWSER_EXPORT=false to roll back. Deployment and live verification remain pending. The last observed hosted full render on `0613ae2` ran out of memory.

**Hosting checks.** The [documented Vercel URL](https://teach-scene-ai.vercel.app/) redirected to Vercel Authentication. Render returned 200 for health and 401 for signed-out stream and download requests. A 403 on a nonexistent S3 key does not establish privacy for a real export. Local AWS credentials were unavailable, so private uploads and signed delivery remain unverified.

| Start here | Purpose |
| --- | --- |
| [Agent instructions](../AGENTS.md) · [Local setup](../README.md) | Working agreements, setup and checks |
| [Decisions](ARCHITECTURE-DECISIONS.md) · [Roadmap](ROADMAP.md) | Why this approach, what is agreed and what remains open |
| [Development history](DEVELOPMENT-HISTORY.md) | Detailed checks, earlier releases, fixes and superseded plans |
| [PRD](PRD.md) · [System design](SYSTEM-DESIGN.md) · [API](API-DESIGN.md) · [Database](DATABASE-DESIGN.md) · [Pipeline](PIPELINE-OUTLINE.md) | Design references. Check current code and evidence before relying on older contracts. |
| [Stitch](https://stitch.withgoogle.com/projects/2018989880669039532) | UI design reference |

## Product and workflow

TeachScene AI is a public product for making short educational videos. Any registered creator should be able to generate a real video in a private workspace. Keep sign-up and generation available to public users. The owner’s laptop must not be required for production.

1. Sign in, open **My Videos**, and choose **Create an explainer**.
2. In **Idea**, enter a topic title and optionally explain the desired focus. **Create storyboard** saves the idea and starts Gemini generation in one action.
3. In **Storyboard**, review the narration, illustrated scenes and motion cues. Revise a scene or the whole storyboard, choose one narrator, then approve a version.
4. In **Video**, follow progress, cancel or recover, and preview or download the selected verified export. A new render must preserve previous successful versions.
5. In **Share**, draft a post for that exact export. The post caption is independent of the automatic on-screen captions.

## What works and where

Local browser exports now draw the rounded panel outline above the artwork. Re-render existing videos to see the fix.

| Area | Evidence and remaining work |
| --- | --- |
| Homepage, accounts, private projects | Public sign-up and Studio smoke checks passed. Atlas account and project data survived restart. Cross-account access was denied. |
| Idea, planning and formats | Atlas planning history and saved formats passed local MongoDB and Chrome checks with simulated Gemini and dictation. Public deployment pending. |
| Storyboards and motion | Gemini generation and revision tested against Atlas development data. Illustrated motion and synchronized lessons reviewed locally. A label-only test fixture cannot establish visual quality. |
| Narration | SQLite can use local Node Kokoro. Atlas uses browser Kokoro with ten US/UK voices. Nine segments completed in the public eclipse test. A paused upload resumed on reload. |
| Studio browser export | Opt-in local SQLite flow verified in desktop Chrome from storyboard approval through Kokoro narration, MP4 verification, download and Share. Atlas with browser Kokoro and browser encoding produced a playable 66.54-second local MP4. Final Share and cancellation assertions need reconfirmation. |
| Browser export prototype | Local desktop Chrome encoded both animated lessons with captions and prepared Kokoro audio at 1080p and 720p. Uses fixtures outside Studio. Mobile and background tabs remain untested. |
| Video and recovery | Local exports, version selection, cancellation and retries tested. Local Atlas-mode test produced a 69.85-second H.264/AAC MP4 using a mirrored model and disk storage. Full hosted export is blocked. |
| Private media | Version-specific S3 validation and signing tested with mocks. Verify a completed public upload, playback, download and persistence before declaring delivery live. |
| Social publishing | Per-export drafts, AI caption suggestions and Instagram connection/publishing code exist. The owner screenshot shows @teachsceneai connected and a published Reel. Local changes add Repost Reel, Copy link and history-only removal. Live repost verification is pending. Scheduling is V2. |

## Production incident to remember

On 13 December 2026, **How a Solar Eclipse Happens** exposed three separate issues. Keep their diagnoses separate when investigating future errors.

| Release | Observation | Outcome |
| --- | --- | --- |
| `29c9732` | An already-rendering project could match a queue claim without changing its status. | Worker accepts matching ownership. A mismatched job still rolls back. Later attempts advanced past the queue. |
| `326214d` | Attempt 4 failed during bundling with a memory error and SIGABRT after 166 seconds. | Added phase and memory diagnostics. Moved shared bundling into the next Docker build. |
| `0613ae2` | Attempt 5 reached encoding in 22 seconds and 70% at 1,801 seconds. Render Events confirmed the 512 MB instance ran out of memory and restarted at 11:46 PM IST. | Prebuilding resolved the earlier bundling failure. Full hosted rendering remains unreliable. The approved storyboard was accessible after restart. |

The last sample showed zero OOM kills before the restart. Check both application logs and instance events. A successful deployment or a completed narration is insufficient evidence of a finished video.

## Current implementation map

| Responsibility | Files |
| --- | --- |
| Node.js, TypeScript and React Studio | [Server](../app/server.ts), [Studio](../app/studio.tsx), [Idea](../app/idea-editor.tsx), [Storyboard](../app/storyboard-review.tsx) |
| Accounts, data and jobs | [Atlas workspace](../app/atlas-workspace.ts), [Atlas storyboards](../app/atlas-storyboards.ts), [Atlas renders](../app/atlas-renders.ts), [SQLite renders](../app/render-store.ts) |
| Gemini to approved animation | [Generator](../app/storyboard-generator.ts), [Render input](../app/storyboard-render.ts), [Timeline](../prototype/timeline.mjs), [Composition](../prototype/custom-video.jsx), [Illustrations](../prototype/illustrated-video.jsx) |
| Speech and progress | [Voices](../app/narration-voices.ts), [Browser speech](../app/browser-speech.ts), [Kokoro worker](../app/kokoro-worker.js), [Progress](../app/render-progress.tsx) |
| Local browser integration | [Encoder](../app/browser-encoder.jsx), [Browser client](../app/browser-export.ts), [Transfer](../app/browser-transfer.ts), [Chrome test](../scripts/browser-export/studio-check.mjs) |
| Rendering and delivery | [Render worker](../prototype/render-worker.mjs), [Media](../prototype/media.mjs), [Atlas storage](../app/atlas-media.ts), [Video routes](../app/video-routes.ts), [Preview](../app/video-preview.tsx) |
| Share | [Post composer](../app/post-composer.tsx), [Instagram routes](../app/instagram-routes.ts), [Publishing worker](../app/instagram-worker.ts) |

Despite its name, `prototype/` contains production rendering code. The standalone circuit proof is separate from Studio.

## Runtime and configuration

GitHub `main` feeds the hosted deployment. [Vercel rewrites](../vercel.json) forward requests to the Node app on Render. [Docker](../Dockerfile) prepares the shared Remotion bundle. The browser uploads speech segments to the authenticated API. Atlas stages audio and job state. The new browser path sends ordered MP4 chunks to a single worker for verification and private storage. Server rendering remains available for rollback.

| Scope | Configuration names |
| --- | --- |
| Local SQLite | `TEACHSCENE_PORT`, `TEACHSCENE_DB_PATH`, `TEACHSCENE_MEDIA_DIR`, `TEACHSCENE_LOCAL_KOKORO`, `TEACHSCENE_BROWSER_EXPORT` |
| Hosted service | `PORT`, `TEACHSCENE_PUBLIC_ORIGIN`, `TEACHSCENE_UPSTREAM_HOST`, `TEACHSCENE_STORAGE=atlas`, `MONGODB_URI`, `MONGODB_DATABASE` |
| Storyboards | `GEMINI_API_KEY`, optional `GEMINI_MODEL` |
| Rendering and private storage | `REMOTION_BROWSER_EXECUTABLE`, `TEACHSCENE_VIDEO_BUNDLE`, `TEACHSCENE_S3_BUCKET`, `AWS_REGION` and server-side AWS credentials |
| Instagram | See [configuration and callback paths](../README.md#test-instagram-reels-publishing). |

Use an ignored local environment file or hosting secrets. Never put credentials, signed URLs, session cookies or private customer data in handovers.

## Verification and maintenance

The local prototype passed TypeScript, the app build, 49 tests and the full Chrome export check. FFprobe confirmed four full H.264/AAC videos at 30 fps. See [history](DEVELOPMENT-HISTORY.md) for timings and limitations. Production is unchanged.

Run `npm.cmd run typecheck`, `npm.cmd run build` and `npm.cmd test` for code changes. For export work, also inspect the actual file and compare the approved motion, audio, captions and duration. Record which services were live or mocked. Update this summary and [history](DEVELOPMENT-HISTORY.md) in the same change as the work.
