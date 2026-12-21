# TeachScene AI handover

21 December 2026. See prototype/mechanism-scenes.jsx for constrained motion and app/drawing-review.ts for Gemini review of generated custom drawings. The local artifacts/motion-fix/review.html uses live-generated lessons and a synthetic 15-second visual clock. Preserve the local count validation in app/storyboard-generator.ts when editing the compact Gemini schema.

Local V1 priority on 20 December 2026 is animation quality before V2. Start with the next task in [project status](PROJECT-STATUS.md). Named shots live in prototype/lesson-motion.mjs and prototype/lesson-video.jsx, including prototype/circuit-scenes.jsx. Custom drawings use prototype/illustrated-motion.mjs and prototype/illustrated-video.jsx. The planning and retry logic lives in app/storyboard-generator.ts. Preserve the website design. The local preview in artifacts/hybrid/preview.mp4 uses prepared scenes. On 21 December live local Gemini generated custom magnet scenes and named heart shots. A scoped heart revision passed. Keep multi-scene counts in local validation because bounded scene arrays exceeded Gemini's grammar budget. Keep the one-scene schema constraint for targeted edits. See project status for export evidence.

Updated 20 December 2026. Before rollout verify hosted Atlas and versioned S3 settings, including the AWS region and s3:GetBucketVersioning on the bucket. The signed readiness probe is read-only. Probe /api/v1/ready for availability and /api/v1/live for liveness. Run [readiness checks](../scripts/check-readiness.mjs) after the build and [Atlas checks](../scripts/check-atlas-ideas.mjs) with --chrome --readiness --export for local queue, library and export evidence. Local Chrome exported a four-scene coin lesson with the parents' matching explanation and notebook instruction preserved, showing 4, 8, 26 and 26 coins, with simulated Gemini and real local Kokoro. Next verify the hosted workflow using real Gemini. Currency support is deferred to v1.1. SQLite now migrates to v21. Published Reels retry missing links while the post is visible and the owner still has the source video and project. The worker clears the next check when it encounters a deleted source. The Atlas script checks that hiding history cancels retries. Read [project status](PROJECT-STATUS.md) for the next check. Confirm the revision running on Render separately from GitHub.

For approved teaching prompts and operation-specific sentences see [coin narration](../app/coin-narration.ts). For financial coin scenes under any title, start with the coinSteps plan and coinTemplate. Check the calculated rows against narration, diagrams and stacks. For a COIN_NARRATION_REVIEW flag, revise that scene with supported guidance and explicit coin steps. Confirm approval remains blocked until revision and check the revised narration before export. For untouched scenes migrated during a scoped revision, check coinSource against the saved explanation and prior opening balance. For legacy boards, trace [spoken amounts](../prototype/spoken-numbers.mjs), [transactions](../app/coin-ledger.ts) and [approval](../app/storyboard-render.ts). For blocked deletion, check planning as well as storyboard and render jobs. Run [the Atlas checks](../scripts/check-atlas-ideas.mjs) with a local MongoDB executable and simulated Gemini. The [SQLite regression](../prototype/planning-deletion.test.mjs) runs in the normal suite.

## Start a session

1. Read [AGENTS.md](../AGENTS.md), the current user request and [status](PROJECT-STATUS.md). Check the branch, recent commits and pending edits. This handover describes a baseline. Later commits may supersede it.
2. Read [decisions](ARCHITECTURE-DECISIONS.md) and [roadmap](ROADMAP.md). Check the relevant code and tests before proposing work. Use [history](DEVELOPMENT-HISTORY.md) for dated evidence.
3. If the owner asks to discuss, explain your findings and wait before changing files. If asked to implement, stay within the requested scope. Report any conflicting information.

## Product and creator journey

TeachScene AI lets registered creators make private educational explainers on the public website without depending on the owner's laptop. The goal is to show how something works through synchronized motion. For a braking lesson, the cars should move and stop at different positions. A list of labels alone misses the point.

| Step | What the creator does | What must survive |
| --- | --- | --- |
| My Videos | Sign up or sign in, create an explainer or reopen a project | Account ownership and previous exports |
| Idea | Enter a title and optional explanation. Optionally use Help me plan, dictate a question, or reuse a format. Create storyboard saves the draft and starts Gemini. | Current input, including a cleared explanation. Reuse teaching beats while keeping this project's subject. |
| Storyboard | Review automatic narration, scene visuals and motion. Request a scoped or whole revision. Choose a narrator and approve. | The exact approved version, even if a newer revision exists |
| Video | Keep the tab open for Kokoro speech, illustrated MP4 encoding and upload. Preview, download, cancel, retry, change voice or revise and reapprove. | Prior verified MP4s remain available. A successful re-render should select the new version. |
| Share | Draft or generate a post caption, review the selected video and Instagram account, then explicitly confirm publication. | Automatic on-screen captions stay separate. Reposting requires fresh confirmation. Removing history leaves Instagram untouched. |

## Where to investigate

- **Setup and deployment** — [README](../README.md), [system design](SYSTEM-DESIGN.md), [server](../app/server.ts). SQLite and Atlas have different execution paths. Test the affected one.
- **Missing chat or formats** — [Idea tools](../app/idea-tools.tsx), [dictation](../app/planning-composer.tsx), [Atlas workspace](../app/atlas-workspace.ts), [planning worker](../app/atlas-planning.ts), [format rules](../app/teaching-format.ts). Check the deployed revision before rebuilding a feature.
- **Wrong graphics** — [generator](../app/storyboard-generator.ts), [coin ledger](../app/coin-ledger.ts), [render input](../app/storyboard-render.ts), [composition](../prototype/custom-video.jsx). The prototype directory contains production code. Inspect the exported motion and audio.
- **Stalled export** — [progress](../app/render-progress.tsx), [browser speech](../app/browser-speech.ts), [browser export](../app/browser-export.ts), [Atlas queue](../app/atlas-renders.ts), [verification](../prototype/media.mjs). Identify the job, attempt and stage before diagnosing a failure.
- **Wrong MP4 or post** — [video selection](../app/video-preview.tsx), [delivery](../app/video-routes.ts), [composer](../app/post-composer.tsx), [Instagram worker](../app/instagram-worker.ts). Trace the selected video ID, checksum and stored S3 version.
- **Contracts** — [API](API-DESIGN.md), [database](DATABASE-DESIGN.md). Older design sections document original intent. Current handlers and tests establish implemented behavior.

## Owner's working preferences

Discuss new features first. Preserve approved [Stitch designs](https://stitch.withgoogle.com/projects/2018989880669039532) and existing test videos. Build locally, run targeted checks and the full suite, review the result, then update status and history. When manual testing is requested, give one concrete step at a time. Obtain explicit authorization for GitHub pushes and public posts. A push to main can trigger deployment.

Keep secrets in ignored environment files or hosting settings. Never share credentials, private media, signed URLs, cookies or customer data with another model. Give it repository access or sanitized copies of the relevant files. Do not assume it can see earlier chats or provider dashboards.

## Prompt for a new AI session

> Read AGENTS.md, doc/AI-HANDOVER.md and doc/PROJECT-STATUS.md. Check the current branch, recent commits, decisions and roadmap. Summarize the creator workflow, what has passed locally, what has been confirmed publicly and the single next task. Flag conflicts with the code. Discuss your findings with me before making changes.
