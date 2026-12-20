# TeachScene AI V1 System Design

## Current Studio architecture

### Numerical examples

Bridge measurements and compound-interest examples share [English number parsing](../prototype/spoken-numbers.mjs). The [ledger](../app/coin-ledger.ts) accepts an opening deposit after an introduction, applies explicit balances and carries the last balance forward. When a drawing uses coin symbols, generation corrects mismatched counts and approval rejects remaining mismatches. Zero and balances over 14 use labeled account diagrams. Free-form narration still needs review.

### Hosted services

Public mode requires explicit Atlas and S3 configuration. [Storage configuration](../app/storage-config.ts) keeps local defaults limited to loopback mode. The [HTTP readiness check](../scripts/check-readiness.mjs) exercises startup with an unresponsive database. The AWS SDK resolves the region and credentials and checks bucket versioning with a signed read-only request during initialization and readiness. Grant s3:GetBucketVersioning on the configured bucket. Object permissions still require export verification. Deployment probes should use `/api/v1/ready` or `/api/v1/health`. Only `/api/v1/live` is independent of workspace availability.

The final browser speech chunk and the Atlas project's queued state commit together. A missing active job claim rolls back both writes. Each Atlas library page reads the project rows, filtered count and render jobs sequentially in a single MongoDB snapshot session. Separate page requests get fresh snapshots. My Videos refreshes active renders every five seconds while visible and reloads the current filtered pages on focus. It follows fresh cursors and retains the last successful listing during network failures.

Use [project status](PROJECT-STATUS.md) for release evidence. The hosted design has four creator steps, Idea → Storyboard → Video → Share.

```text
Creator browser → Vercel rewrites → Render Docker service
                                      ├─ MongoDB Atlas (accounts, drafts, jobs and versions)
                                      ├─ Gemini (planning, storyboards and social captions)
                                      ├─ Private S3 (versioned MP4s)
                                      └─ Instagram (authorized publishing)
```

1. The [Node server](../app/server.ts) serves the React Studio, checks sessions and starts workers. [Vercel](../vercel.json) forwards requests. SQLite is the default local store. Atlas mode can also run locally for integration testing.
2. [Planning](../app/atlas-planning.ts) and [storyboards](../app/atlas-storyboards.ts) use distinct queues. Planning suggestions leave the draft unchanged until applied. Rendering uses an approved storyboard version.
3. In Atlas mode the browser synthesizes Kokoro speech and sends segments. The [Atlas worker](../app/atlas-renders.ts) prepares the timeline. For browser exports it releases the worker while a single Studio process holds staged files for the attempt. Closing the tab can interrupt work. A process restart may require a retry.
4. [Browser encoding](../app/browser-export.ts) produces the illustrated MP4. The [transfer handler](../app/browser-transfer.ts) checks ordered chunks and checksum. The worker verifies the media, saves it and commits a video version only while it owns the attempt. Server rendering remains available for fallback by configuration. The older server path exhausted memory on a 512 MB instance.
5. [Delivery](../app/video-routes.ts) checks ownership and verifies the stored object. [Instagram](../app/instagram-worker.ts) uses the selected export. Keep AWS and provider credentials on the server.

See [runtime settings](../README.md#hosted-browser-export), [data model](DATABASE-DESIGN.md) and [V2 decisions](ROADMAP.md).

## Historical local design

The following sections preserve the original laptop-first specification. Use the current guide above for hosted behavior.

**Purpose** Build the local TeachScene AI studio around the verified video pipeline.\
**Product scope** [V1 PRD](PRD.md) · **Prototype** [Pipeline outline](PIPELINE-OUTLINE.md)

## 1. Architecture Decisions

V1 runs on one Windows laptop. The creator moves through **Idea → Storyboard → Video & Publish**. The first build milestone ends with a playable, verified MP4. Instagram publishing and scheduling follow as a separate integration in V1.

| Decision | V1 design | Why |
| --- | --- | --- |
| Application | One local Node.js server serves the React UI and application API from the same origin. Use TypeScript for new application code and reuse the existing JavaScript pipeline. | A single app startup and one local workspace are enough for initial development. |
| Background work | The server dispatches jobs. A separate renderer process handles one media job at a time and reports status to the server. | Rendering can take minutes. A separate process keeps the UI responsive and allows failed renders to be recovered. |
| Persistence | SQLite owns project state, immutable version references, and durable jobs. Private local files hold WAVs, timeline files, and MP4s. | The app can recover from a restart and reuse files without storing large media in SQLite. |
| Storyboards | Start the local studio with sample content. Enable live Gemini storyboards when generation and revision pass validation. | The same storyboard contract lets both paths exercise the creator workflow. |
| Voice | Use Sarah for the live ElevenLabs path and Windows speech for the local sample path. Each approved video uses one fixed narrator and voice configuration. | Keeping one narrator avoids a change in voice across scenes and makes audio reuse predictable. |
| Render clock | Use the generated narration and its word timings as the source for captions, scene boundaries, and motion cues. | A change to a spoken line can move the later scenes, captions, and cues together. |

## 2. Runtime and Component Boundaries

```mermaid
flowchart LR
    Browser["Creator in browser"] --> Server["Local Node server"]
    Server --> SQLite[("SQLite")]
    Server --> Files[("Private local media")]
    Server --> Gemini["Gemini storyboard service"]
    Server --> Worker["Renderer child process"]
    Worker --> Speech["Selected speech provider"]
    Worker --> Remotion["Remotion and headless Chrome"]
    Worker --> Files
    Server --> Meta["Instagram publishing connector"]
```

| Component | Responsibilities |
| --- | --- |
| **Browser studio** | Edit ideas, review and revise storyboards, approve renders, display progress, and preview the exact verified MP4. Reopen a project after reload using saved server state. |
| **Local server** | Serve the UI, validate requests, save drafts, freeze versions at approval, read and write SQLite, and expose verified media to the browser. It owns job transitions and final publication of local artifacts. |
| **Storyboard service** | Build a provider request from the current project or an explicit storyboard revision. Parse and validate the result before it becomes a reviewable draft. |
| **Job dispatcher** | Find queued work, claim it durably, track attempts, and start or recover the appropriate worker. Storyboard requests can progress while one media render runs. |
| **Renderer child** | Generate or reuse narration, build the timeline, render Remotion frames, and verify the resulting media under a job attempt directory. It reports stage outputs and failures to the parent. |
| **Publishing connector** | After qualification, connect an Instagram professional account and handle confirmed publish jobs. It owns upload, provider status checks, and uncertain submission reconciliation. |

The server is the sole writer to SQLite. The renderer sends progress events and artifact manifests over process IPC. A process crash leaves the server and the job record available. If the parent stops, the child exits on IPC disconnect. Staging paths are unique to the attempt so a stale process cannot replace an artifact from a newer attempt.

## 3. Creator Flow and State Ownership

| Surface | System behavior |
| --- | --- |
| **Idea** | Save inputs and optional planning messages as project revisions. Request a new storyboard against the input revision the creator actually submitted. |
| **Storyboard** | Display the ordered visual plan, narration, review flags, and estimated runtime. A conversational edit creates a new version tied to the version being revised. Apply it as the current draft only if the base version is still current. Preserve a completed result based on a stale version so the creator can review it. |
| **Video & Publish** | Approve the selected storyboard version and observe the render job. Preview, download, or request corrections against a specific ready artifact. During a new render, the last ready video remains usable. |
| **My videos** | List saved projects with the latest draft, active job, last ready video, and post status. Restore the relevant step when a project is reopened. |

The browser sends the last acknowledged revision on an autosave. The server rejects stale edits with the current revision and enough context to recover the pending input. **Saved** means the server acknowledged the write. If autosave temporarily fails, keep the editable text and show a recovery action.

On **Generate video**, freeze the storyboard version and selected render settings. Store approval and enqueue the render in the same SQLite transaction, then return a job ID. Repeated submissions of that approval resolve to the same job. Edits after approval create new drafts independently of the running job.

```mermaid
sequenceDiagram
    participant UI as Browser
    participant Server as Local server
    participant DB as SQLite
    participant Worker as Renderer
    UI->>Server: Approve the displayed storyboard version
    Server->>DB: Save approval and queue job together
    Server-->>UI: Job accepted with stable ID
    Server->>Worker: Start attempt with immutable inputs
    loop While the render runs
        Worker-->>Server: Stage or progress update
        UI->>Server: Read job state
        Server-->>UI: Latest saved state
    end
    Worker-->>Server: Verified artifact and manifest
    Server->>DB: Record ready version after file promotion
    UI->>Server: Preview or download the selected version
```

## 4. Video Pipeline and Version Rules

1. **Validate the approved input.** Check the schema and the semantics. Each scene has a stable ID, approved narration, a supported visual type and parameters, and critical motion cues that point to identifiable phrases. Reject ambiguous or unsupported actions before spending time rendering. Use sample fixtures while the general-purpose Gemini storyboard path is being qualified. JSON schema validates shape. TeachScene AI validates the scene's meaning and renderability. [Gemini structured output](https://aistudio.google.com/docs/structured-output)
2. **Synthesize and align.** Produce one audio artifact and its measured duration and timed words for each approved passage. Normalize provider events into a common format that retains the creator's display text. Keep audio and alignment together. Report incomplete or unresolvable timing before a render starts. Test acronyms, numbers, and repeated phrases before treating the live adapter as qualified. [ElevenLabs timing API](https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps)
3. **Build a shared timeline.** Use measured audio for scene starts, caption intervals, and the frame on which each visual cue begins. Round cumulative offsets to 30 fps at the composition boundary. Validate the measured 60–120 second output range and the 150 ms tolerance for sampled cues. If narration cannot fit through reasonable pacing or pauses, return the scene for revision.
4. **Render motion and captions.** Feed the validated timeline into React and Remotion. The renderer draws approved components and animates them as a function of the current frame. Start with the existing circuit diagram, then qualify process, comparison, chart, and text-callout components from the PRD. Render the captions into the video with safe margins. [Remotion rendering](https://www.remotion.dev/docs/renderer/render-media)
5. **Verify and promote.** Check the 1080 × 1920 H.264/AAC MP4 at 30 fps, track integrity, and actual duration with FFprobe. Use extracted frames to inspect critical cue transitions and readability. Store the verified output under its immutable video version. Preview, download, and publication all use that artifact.

| Change | Reuse and invalidation |
| --- | --- |
| Visual change | Reuse approved audio and word alignment. Resolve changed visual cues against the same offsets and create a new render. |
| Caption-text correction | Keep spoken audio and the caption timing. Check layout and render a new MP4. |
| Spoken line or delivery change | Regenerate affected speech and word timing. Recalculate downstream scene and caption offsets. Regenerate a larger contiguous passage if a splice changes pacing or voice continuity. |
| Narrator or voice settings change | Generate a new consistent voiceover for that video. Keep the old approved version and its output available. |
| Renderer or template change | Reuse matching speech artifacts and rebuild the visual render using the new renderer inputs. |

A reusable narration checkpoint must match approved text, provider, voice, settings, and alignment format. The render identity also includes timeline, template, and output settings. Persist the inputs used for each job so a restart or provider setting change cannot silently alter a previously approved render.

## 5. Storage and Artifact Lifecycle

Use a configurable app-data directory. The Windows default is **%LOCALAPPDATA%/TeachSceneAI**. Keep SQLite and media on a local disk outside the source checkout. Keep temporary and final media on the same volume so a completed artifact can be renamed into its final location. The API and database design documents will specify request shapes, tables, indexes, and constraints. [SQLite local storage](https://www.sqlite.org/whentouse.html)

| Location | Role |
| --- | --- |
| **data/** | SQLite database and migration state. Keep a consistent backup of the database with its referenced media. |
| **media/** | Immutable verified videos and retained audio or timing referenced by active projects or versions. |
| **work/** | Attempt-specific scratch files and resumable checkpoints, including narration, timelines, and staged videos. |
| **exports/** | Optional creator-facing copies. The private version is the source used for preview and publishing. |

Store relative media keys in SQLite. The server resolves them within the configured root and streams selected videos with byte-range support for seeking. Keep a ready video while its project or a confirmed or unresolved publication refers to it. Clean up only unreferenced scratch files after the recovery window.

File moves and SQLite transactions have different commit boundaries. Verify the staged file, record its identity, and move it into its immutable location before marking the video Ready. After a crash between the move and database completion, compare the file with the stored attempt and manifest before promoting it or cleaning it up. If a referenced file is missing or corrupt, surface an actionable error and use an earlier valid version when available.

## 6. Jobs, Recovery, and Diagnostics

Render stages are **Queued → Narrating → Timing → Rendering → Verifying → Ready**. Use a recoverable lease with an attempt ID and heartbeat. The server accepts progress or completion only from the current attempt. Record the stage as it changes. Show a real render percentage once Remotion reports one. The browser polls the saved status and reattaches on reload.

| Failure | Expected system response |
| --- | --- |
| Storyboard provider unavailable or response invalid | Keep the last reviewable storyboard. Apply bounded retries to transient failures and report validation failures with the affected scene or input. |
| Renderer crashes or the laptop restarts | Inspect the lease and matching checkpoints. Continue from the most recent valid stage or restart the failed stage. Keep incomplete output out of the ready list. |
| Speech returns audio without reliable alignment | Stop before composition, identify the affected passage, and provide a retry or revision action. |
| The owner approves twice or reloads while waiting | Resolve the original approval to its durable job and display the saved progress. |
| Disk full or media verification fails | Retain the previous ready output and surface the storage or render issue. Retry only when the underlying condition has cleared or the creator asks to retry. |

Log stage names, stable job IDs, attempt counts, elapsed time, and error categories. Exclude keys, tokens, raw narration, and signed media URLs. Use these records to diagnose failures and benchmark time to a ready video on the laptop.

## 7. Instagram Integration

After the local MP4 milestone passes, test the official Instagram publishing path with one controlled Business or Creator account. Verify the login route, permissions, media delivery, and any required AI media disclosure before enabling direct publishing. For a route that fetches a media URL, expose only the selected verified MP4 at a time-limited HTTPS URL that Meta can fetch. The browseable site and local API stay on localhost. Where the applicable disclosure needs an Instagram control the API cannot supply, provide MP4 export for manual completion. [Meta Content Publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing) · [Meta AI media labeling](https://about.fb.com/news/2024/04/metas-approach-to-labeling-ai-generated-content-and-manipulated-media/)

A confirmation binds the verified video version, platform account ID, caption, and scheduled UTC instant with its named time zone. A queued job can be edited or canceled before submission is committed. A revised video becomes the target only through an explicit replacement confirmation. The local worker must be running and online. If the machine wakes after the allowed time, show the missed schedule and offer reschedule or Publish now.

Persist submission intent and Meta container or media IDs as they become available. After a timeout with an unknown outcome, reconcile with the provider before sending another publish request. Hold the artifact during reconciliation. Treat a confirmed publish and permalink lookup as separate outcomes.

## 8. Security and Accessibility

- Bind to loopback. Validate the expected Host and Origin for browser mutations and serve the UI and API from the same origin. Keep provider keys and OAuth tokens in local server-side configuration or protected credential storage. Pass only the selected speech configuration to the renderer process.
- Validate scene data, component parameters, resource identifiers, and paths at their respective boundaries. Render text as text and scope each private media response to its selected artifact.
- Use keyboard-accessible controls, visible focus, text progress and errors, and readable contrast. Check the rendered captions at phone size and keep important diagram labels clear of the caption region. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

## 9. Build Sequence and Acceptance

| Milestone | Exit checks |
| --- | --- |
| **1. Local browser workflow** | Create, autosave, review, revise, approve, render, preview, and download a sample explainer in the browser. Close and reopen the tab mid-render and recover the same job. |
| **2. Recovery and generation quality** | Kill and restart a render, test a duplicate approval, and test two tabs editing the same draft. Verify voice and caption reuse on visual edits, timing updates on spoken edits, and readable output near both duration limits. |
| **3. Live content and voice** | Qualify Gemini generation and revision for representative topics. Verify a complete output using Sarah once the live storyboard path passes, then compare pacing, pronunciation, and sync with the local sample. |
| **4. Instagram publishing** | Prove immediate and scheduled publication on the controlled account. Confirm cancel, reschedule, missed-time handling, and reconciliation after an ambiguous response. |

### Verified prototype evidence

The two circuit videos used a sample storyboard and Windows speech. They encoded to **105.45 s** and **109.55 s** at 1080 × 1920 and 30 fps. Changing one opening line reused four of five audio tracks and moved the downstream switch cue by **4.13 s**. The decoded switch transition began about **17 ms** after its speech marker in both videos. Across all planned cues, the largest frame-rounding offset was **30 ms**. The revised render took about **5 min 30 s** on the tested laptop. The single-sentence Sarah test produced usable audio and timestamps. The complete Gemini-to-Sarah render remains to be verified.

The existing sample also identified two editorial fixes before production use. Group captions at natural phrase boundaries and make the teaching label match the diagram's state around the switch transition.

### Inputs for the next two documents

The **API design** will specify the browser contracts and error responses for project revisions, storyboard operations, approved renders, job status, and artifact access. The **database design** will map the logical records, version references, idempotency rules, leases, and artifact states to SQLite. Review the two documents together before implementing migrations or request handlers.
