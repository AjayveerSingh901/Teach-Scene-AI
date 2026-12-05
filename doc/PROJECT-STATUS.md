# TeachScene AI Project Status

Updated 5 December 2026.

This is the record of what has been implemented and checked. The [PRD](PRD.md), [API design](API-DESIGN.md), and [database design](DATABASE-DESIGN.md) describe planned behavior. The [Stitch canvas](https://stitch.withgoogle.com/projects/2018989880669039532) is the visual reference.

Update this document in the same change as each feature. Record the outcome, where it lives, how it was verified, and what is pending. Mark a feature **Verified** only after it has passed a relevant check. Record failures or verification limits when they apply.

## Feature status

| # | Feature | Status | Exit check |
| --- | --- | --- | --- |
| 1 | Local app scaffold | Verified | Start one server, load the React studio, and check the same-origin health route. |
| 2 | SQLite and My Videos | Verified | Create a blank project, list it, restart the app, and reopen it. |
| 3 | Idea and manual save | Verified | Save a topic, notes, or script. Recover acknowledged edits after a reload and handle a competing save. |
| 4 | Storyboard generation | Verified with live Gemini | A saved water-cycle idea produced a four-scene storyboard in the browser. |
| 5 | Storyboard revisions | Verified with live Gemini | A whole-storyboard edit succeeded in the browser and the previous version remained available. |
| 6 | Render approval and progress | Verified for circuit visuals | Approve a storyboard, track its render, and reopen the approved version with progress. |
| 7 | Video preview and MP4 download | Verified | Play, seek, mute, and download the same verified version. |
| 8 | Render recovery | Verified locally | Reopen an interrupted render, retry the approved storyboard, and retain the last verified video. |
| 9 | Caption-only edits | Verified locally | Produce a new MP4 after correcting text while keeping the original voiceover and timing. |
| 10 | Planning and reusable formats | Verified locally | Brainstorm from Idea or reuse only the teaching structure of an existing video. |
| 11 | Sharing board and post drafts | Verified locally | Download an exact video and draft, copy, and explicitly save its post caption for manual sharing. |
| 12 | First publishing connector | Instagram Publish now implemented, simulated QA passed | Verify a live Reel, the AI disclosure, and account reconnection. Scheduling follows live verification. |
| 13 | Public homepage | Verified | Check the responsive homepage, interactive demo, and session-aware navigation. |
| 14 | Local accounts and private workspaces | Verified | Sign up, sign in and out, and verify that one account cannot read or change another account’s projects or media. |
| 15 | My Videos dashboard | Verified | Start a draft, reopen work at the relevant stage, and retain an earlier verified video after a render failure. |
| 16 | Project deletion and homepage sign-out | Verified | Confirm deletion, check access to deleted resources, and sign out from the homepage. |
| 17 | Project navigation and render resume fixes | Verified | Show the browser 404, create a fresh draft after a deleted retry, and reopen the approved storyboard. |
| 18 | MP4 export for custom storyboards | Verified locally | Render, play, and download a narrated and captioned vertical MP4 from an approved diagram or process storyboard. |

The approved account screens now support the local studio. Hosted authentication and persistence are future product work.

## Build and hosting decisions

- The local studio includes the homepage, accounts, My Videos, and the first verified captioned MP4. SQLite is the local workspace database.
- Use MongoDB Atlas for the hosted product database. Media storage and its migration will be discussed separately.

## Evidence

- The standalone rendering prototype lives under `prototype/`. It is a separate entry point from the studio.

### Local app scaffold

- Entry point: `npm run dev` builds the TypeScript and React app and starts a single Node server on `http://127.0.0.1:3000`. It serves the studio shell and `GET /api/v1/health`.
- Implementation: `app/server.ts`, `app/studio.tsx`, and `scripts/build.mjs`. The studio health indicator calls the same-origin API.
- Verification: `npm run typecheck` and `npm run build` passed on Node 22.20.0. `npm test` passed all three existing prototype tests. A smoke check against `npm run dev` verified the studio HTML, JavaScript and CSS, the health response, HEAD handling, and rejection of unknown routes, unexpected hosts, and unsupported methods.
- Coverage: startup and HTTP checks. The approved homepage and project UI will be checked as they are built.

### SQLite and My Videos

- The dashboard creates a saved blank draft with **New video** and lists saved projects by update time. Each row opens a direct project URL with its saved title and input. The default database is `%LOCALAPPDATA%/TeachSceneAI/data/teachscene.sqlite`. Set `TEACHSCENE_DB_PATH` to use another file.
- Implementation: `app/projects.ts`, `app/project-routes.ts`, `app/project-types.ts`, and `app/studio.tsx`. The first SQLite migration creates the project, draft, and idempotency tables. The API supports `POST /api/v1/projects`, paginated `GET /api/v1/projects`, and `GET /api/v1/projects/{id}`.
- Verification: TypeScript, the production build, and all three prototype tests passed. HTTP smoke checks against the built server used an isolated SQLite file and verified creation, concurrent idempotent replay, input validation, pagination, the project page route, and reopening the same projects after a process restart. SQLite reported WAL mode and no foreign-key violations.
- Coverage: the built HTML and client bundle were served successfully. Browser interaction was not exercised. The project detail shows the saved draft. The initial Idea editor is recorded below.

### Initial Idea editor

- Open a project to edit its title, topic, notes, or draft script. The editor saves after a short pause and offers **Save now**, **Saving**, **Saved**, and retry feedback.
- A revision conflict keeps edits in the open tab. The creator can review the latest saved draft, choose it, or reapply their edited fields against it. The editor checks whether a lost save response had already committed the submitted values. Leaving with unsaved edits triggers the browser's leave-page guard.
- Implementation: `app/idea-editor.tsx`, `app/project-routes.ts`, and `app/projects.ts`. The PATCH route saves an immutable draft snapshot and advances the current revision in one SQLite transaction. Unchanged fields and no-op updates retain their existing values and revision. The previous schema remains readable.
- Verification: TypeScript, the production build, and all three prototype tests passed. An isolated local HTTP and SQLite run verified editing a project created under the previous schema, partial updates and clearing notes, competing saves, rebasing without losing the other edit, validation, project recency, and reopening the acknowledged revision after a process restart. The UI controls were checked in the built bundle. Browser interactions were not exercised.

### Storyboard generation

- From a saved idea, **Create storyboard** queues a durable job. The review screen shows ordered scenes, narration, planned motion, cues, review flags, and an estimated duration. At this milestone, the circuit example reused the verified prototype narration and custom ideas used opt-in Gemini. The product planning update below replaced that routing.
- SQLite migration 2 adds storyboard versions and jobs. The generation request records the exact saved idea revision and expected current storyboard. An older result remains reviewable without replacing the current board, and invalid results leave the last valid board available. Interrupted worker jobs can be reclaimed once their lease expires.
- Implementation: `app/storyboard-generator.ts`, `app/storyboard-store.ts`, `app/storyboard-review.tsx`, and the shared Gemini client in `prototype/gemini.mjs`.
- Verification: TypeScript, the production build, and all three timeline tests passed. An isolated HTTP and SQLite run verified the upgrade from migration 1, offline generation, idempotent replay, mocked Gemini generation, invalid-cue rejection, stale completion, saved versions across restart, and expired-lease recovery.
- Coverage: the review controls were checked in the built bundle. Browser interactions and live Gemini credentials were not exercised. The estimated duration uses narration word count. Audio timing and final video rendering are later milestones.

### Local startup fix

- An older studio process occupied port 3000 and served a build without storyboard generation. Startup now reports an occupied port clearly and opens the SQLite workspace only after binding successfully. The README documents how to stop the previous process or choose a different port.
- Verified that startup exits with the new message on occupied port 3000. The current build started on port 3001 with the default local workspace and served health, the project list, and the storyboard UI bundle. TypeScript, the build, and the three existing prototype tests passed.

### Storyboard revisions

- From the current storyboard, choose one scene or the whole storyboard and describe a change. Each accepted revision creates a new version with a parent link and highlights changed scenes. The previous version remains reviewable. This milestone introduced both an offline example revision and Gemini revisions. The product planning update below retired the example.
- Implementation: `app/storyboard-review.tsx`, `app/storyboard-generator.ts`, `app/storyboard-store.ts`, and `POST /api/v1/projects/{projectId}/storyboard-revisions`. SQLite migration 3 adds the instruction and optional scene target to persisted jobs. A stale or invalid revision leaves the current board intact.
- Verification: TypeScript, the production build, and three prototype tests passed. Isolated HTTP tests verified migration from schema 2, the offline revision, mocked Gemini edits for a single scene and whole storyboard, idempotent replay, unaffected scenes, version history, invalid and stale outcomes, and restart persistence. Browser interaction and live Gemini calls were not exercised.

### Render approval and progress

- **Generate video** approves the exact current storyboard and queues one durable render. The studio displays queued, narration, timing, rendering, verification, and ready states. My Videos reflects render status. Reopening a project restores progress from SQLite while the local server runs.
- The worker reuses the prototype's Windows narration, timing, Remotion render, and media verification. This milestone supports the circuit example and its compatible narration revisions. Unsupported visuals and blocking review flags are rejected before a job is queued.
- Implementation: `app/render-store.ts`, `app/render-progress.tsx`, `prototype/render-worker.mjs`, and `prototype/media.mjs`. SQLite migration 4 adds durable approval jobs and verified video records. The local media directory defaults to `media` alongside the SQLite file.
- Verification: TypeScript, the production build, and the three existing timeline tests passed. Real HTTP approval of a revised circuit storyboard generated a 109.5-second captioned, narrated vertical MP4 in an isolated workspace. The existing verification checked encoding and the switch cue. The test also checked stale approval rejection, duplicate approval replay, file size, SQLite references, and reopening the same verified video ID after restart. Additional approval checks rejected missing, unsupported, and blocked storyboards. Browser clicks were not exercised.

### Video preview and MP4 download

- A finished render opens **Video & Share**. Reopening a project with a ready video restores the preview. The browser player offers playback, seeking, and mute. The version selector lets the creator revisit an earlier render and download the MP4 for the selected version. The last verified video remains available while a new render is active or after it fails.
- Implementation: `app/video-preview.tsx`, `app/video-routes.ts`, and `app/render-store.ts`. Video metadata lists verified versions in approval order. Playback and download use the same saved artifact. The media routes compare the file's size and SHA-256 with its verified record and return an error if the file is missing or altered.
- Verification: TypeScript, the production build, and all three timeline tests passed. An isolated run of the built server used a copy of the previously verified 7,137,319-byte circuit explainer. Full playback and download responses matched the saved file byte for byte. The HTTP checks also covered seek ranges, HEAD, an out-of-bounds range, and recovery after restoring a missing or altered file. The preview controls were checked in the built client bundle. Browser playback and selecting between multiple rendered versions were not exercised.

### Review fixes

- Render approval now checks for a queued or running revision of the displayed storyboard within the approval transaction. This keeps a second tab or an API caller from starting a new render while that revision is pending. Existing approval replays still return the existing job.
- When the preview is following the latest video, finishing a render selects the new video and preserves the mute setting. A manually selected earlier video keeps its player, playback position, and download link. Selecting **Latest** resumes following new renders. **Earlier storyboard results** remains available in Idea and storyboard review after newer jobs complete and after reopening the project.
- Verification: TypeScript, the build, and all three existing tests passed. Isolated HTTP checks exercised queued and running revision conflicts, confirmed that rejected requests wrote neither a render nor an idempotency record, and verified replay of an existing render. Headless Chrome loaded the previously verified MP4 in a two-version fixture, switched to the newly ready version with mute preserved, and reopened the older video. It also opened a stale storyboard after seven later jobs had moved it outside recent job history.
- Preview regression check: In two headless Chrome tabs on the built studio, one followed the latest version and one selected an earlier MP4 from the second page. After a render was marked ready in the isolated database, the first tab switched automatically. The other kept its selection, player element, seek position, mute, and download URL, then loaded the new video when **Latest** was selected. Type checking, the build, and all three existing tests also passed.
- The design documents linked from this page and the README are eligible for Git so the links can resolve in a checkout that includes the documented snapshot.

### Public homepage

- The approved [Stitch screen](https://stitch.withgoogle.com/projects/2018989880669039532) is implemented at `/` with the dark-violet palette, Hanken Grotesk and Space Mono, and an interactive solar-eclipse hero. The page includes the example gallery, workflow, delivery section, FAQ, and closing **Create an explainer** button.
- The gallery links to the finished 109.5-second circuit explainer. The demo uses the same verified local MP4 with a poster, native playback and an exact download. All homepage assets are served locally. **Create an explainer** and **My videos** open `/studio` until public accounts are implemented. Existing project URLs keep opening the studio project editor.
- Implementation: `app/home.html`, `app/home.css`, `app/home.js`, and the existing build and server. The site's publishing copy reflects MP4 export today and describes direct publishing as planned.
- Verification: Type checking, the production build, and all three existing tests passed. Headless Chrome checked play, pause and scrubbing in the hero, the FAQ, circuit video metadata and seeking, local font loading, and layouts at 320, 390, 768 and 1440 pixels. HTTP checks confirmed exact fixture bytes and range handling. The homepage CTA, draft creation and return to My Videos worked end to end on an isolated local database.

### Homepage review fixes

- The Moon’s shadow now projects away from the Sun. Its footprint is clipped to Earth’s disk, and the captions change when the shadow reaches or leaves Earth. Both example links move focus to the player’s play/pause control. Homepage copy describes vertical explainers.
- Verification: Headless Chrome checked five positions on the eclipse timeline, used Enter on both example links and Tab to reach the scrubber, and exercised reduced-motion playback. The responsive layout, exact demo MP4, and studio handoff also passed. Type checking, the production build, and all three existing tests passed.

- Reduced-motion regression check: Pausing now redraws the exact frame for the current time. Headless Chrome confirmed that the Moon and shadow move from the reduced-motion keyframe to that exact position without advancing the playhead. Scrubbing during playback and reaching the end also produced the expected frames. Type checking, the production build, and all three existing tests passed.

### Initial repository baseline

- The first GitHub snapshot records the working local studio through verified MP4 preview and export, plus the reviewed Stitch homepage and its interactive and finished examples. It includes the source, linked design documents, and the circuit demo used on the homepage.
- Local credentials, installed dependencies, build output, and generated workspace artifacts are excluded from the repository. Public accounts, hosted persistence and deployment are still pending.

### Local accounts and private workspaces

- **Create an explainer** opens the approved Stitch sign-up screen. **Sign in** opens the returning-user screen. Both keep the circuit storyboard illustrations. Sign-up requires email, password and password confirmation. A successful account action opens **My videos**, or returns to a requested project if the account owns it.
- SQLite migration 5 stores accounts, sessions and project ownership. Passwords use salted scrypt. Local session cookies are HTTP-only and same-site. Sign-in rotates the session and sign-out revokes it. Project creation, drafts, storyboards, jobs, videos and private MP4 endpoints enforce ownership. Existing local projects stay in SQLite and can be assigned to the chosen local account with the [recovery command](../README.md#recover-projects-created-before-accounts).
- Verification: Type checking, the production build and all three timeline tests passed. Headless Chrome checked both Stitch screens at 320, 390, 1024 and 1440 pixels, password visibility, confirmation validation, sign-up, sign-out and sign-in. An isolated HTTP and SQLite run verified the migration, session rotation and revocation, persistence after restarting the server, invalid credentials, rate limiting, origin checks, and isolation for project edits, storyboard and job lookups, and private MP4 preview and download.
- Local scope: account creation uses email and password on the local Node server. Hosted accounts, MongoDB Atlas, email verification and password recovery remain pending.

### Account migration review fixes

- The local recovery command assigns pre-account projects to a chosen account in the same SQLite workspace. It preserves project IDs, drafts, storyboard and render history, and verified MP4 references. Projects with an existing owner stay assigned to that owner.
- Sign-up, sign-in, and visits to either account page while signed in return to a requested project only if the account owns it. Missing, unassigned, or other accounts’ projects lead to **My Videos**.
- Verification: Type checking, the production build, and all three existing tests passed. An isolated upgrade of a version 4 database verified recovery through the built command, invalid-account and repeat-run handling, account isolation, and ranged playback of a recovered video. HTTP checks covered redirects after sign-up, sign-in, and already-authenticated requests.

### Manual account testing

- Browser testing against an isolated local workspace covered the homepage sign-up link, password visibility, mismatched confirmation, account creation, project creation and save, sign-out, incorrect sign-in credentials, and return to an owned project after sign-in. A second account landed on an empty My Videos page when created from the owner's project link. Both account forms fit a 390-pixel browser viewport.
- Direct navigation to an inaccessible project originally showed a raw JSON 404. The browser now shows a **Project unavailable** page with a **Back to My Videos** link. Missing and inaccessible project URLs show the same page. The API retains its JSON 404 response.
- The recovery command rejected an unknown account, assigned one unowned project while preserving its draft revisions and the other project's owner, and recovered zero projects on a repeat run. The recovery fixture used the current schema. Type checking, the production build, and all three existing tests passed.

- Follow-up verification: Headless Chrome at 390 px displayed the styled 404 for another account’s project and followed the link back to My Videos. HTTP checks confirmed normal owner access, the signed-out redirect, matching HTML for missing and inaccessible projects, proper HEAD behavior, and the JSON API response. Type checking, the build, and all three existing tests passed.

### Mobile homepage and shared branding

- The phone layout uses a collapsible navigation menu, stacked hero actions on narrow screens, larger touch controls for the eclipse player, and a readable diagram legend. The menu closes after choosing a section and restores focus to its button when dismissed with Escape.
- The violet play-frame icon appears in the homepage, account pages, and studio. It also serves as the browser tab icon and has a matching home-screen PNG. The homepage, sign-up and sign-in share Hanken Grotesk headings and wordmarks. Account labels and inputs use Hanken Grotesk, with Space Mono reserved for storyboard metadata.
- Verification: Headless Chrome touch emulation checked the homepage at 320, 390, 430 and 700 pixels, including landscape, and both account forms at 320, 390 and 430 pixels. It exercised the mobile menu, section focus, Escape, touch playback and scrubbing, and navigation to sign-up. Desktop navigation, loaded icons and fonts, type checking, the build, and all three existing tests passed.

- Homepage session follow-up: Signed-in visitors see **My Videos** in the hero, header, and footer. The extra creation button and closing sign-up section are shown to signed-out visitors, who go to sign-up from all three creation links. Headless Chrome at 390 px verified the signed-in hero and opened the studio. HTTP checks verified all guest prompts before sign-in and after sign-out, and verified that an invalid session receives the guest homepage. Type checking, the build, and all three existing tests passed.

### Local account and mobile homepage checkpoint

- This snapshot includes the Stitch account screens, SQLite account and project isolation, legacy project recovery, the browser-friendly project 404, and the mobile homepage with shared branding and account-aware links.
- Keep SQLite for local development. The hosted product will use MongoDB Atlas once the persistence layer is implemented and verified. Media storage, public deployment, and the remaining studio features are separate milestones.

### My Videos dashboard

- The signed-in dashboard adapts the approved Stitch layout for real workspace data. The first visit offers **Create an explainer**. Saved project cards show the title, last draft update, current stage, and an action to reopen the project. A recent-project panel provides another way back to the last updated project.
- A draft opens in Idea, a storyboard based on the current draft opens for review, and a verified video opens in **Video & Share**. Queued and active renders show progress. A failed render shows **Needs attention** and keeps the last verified MP4 available when one exists. An earlier storyboard remains reachable from Idea after a draft update.
- Verification: Type checking, the build, and all three existing tests passed. Headless Chrome and an isolated SQLite workspace checked first-run creation, actual offline storyboard generation, draft and storyboard resume, simulated queued/running/failed render states, byte-range delivery from a previously verified MP4, account isolation, pagination, and layouts from 320 to 1440 pixels.

### Project deletion and homepage sign-out

- **Delete** on a My Videos card opens a project-specific confirmation. On confirmation, the project and its video versions disappear from the workspace. Direct browser, storyboard, job, and media links become inaccessible. SQLite migration 6 records the deletion and retains the records and MP4s on disk. An owner can repeat the request safely, and queued or running work blocks deletion.
- Signed-in visitors can **Sign out** from the homepage header, mobile menu, or footer. It revokes the current session and returns to the signed-out homepage.
- Verification: Type checking, the build, and all three existing tests passed. Chrome checked desktop and phone-width controls, confirmation, cancellation and quick reopening, and homepage sign-out. An isolated SQLite fixture and HTTP checks verified ownership, same-origin requests, active storyboard and render guards, repeat deletion, replay of a deleted create request, and denial of direct links while preserving the media file.

### Manual Idea saving and Gemini-only planning

- The planning screen writes changed fields only when the creator submits **Save idea**. Unsaved edits block storyboard creation and still trigger a leave-page warning. Existing save validation and conflict recovery apply to manual saves.
- The planning and storyboard screens removed example buttons and sample-mode prompts. New storyboard generation and revisions use Gemini with the explicitly saved idea. Old sample jobs cannot generate new boards. Existing projects, storyboards, and verified videos remain accessible. Export for newly generated visuals is pending.
- Verification: Type checking, the production build, and all three existing tests passed. Chrome confirmed typing produced no background write, **Save idea** persisted the revision, and storyboard creation unlocked after saving. A controlled Gemini response verified creation, review, and a scoped revision. Live generation returned Google HTTP 503 during verification, so successful live output remains unverified.

### Gemini capacity handling

- Gemini storyboard and revision requests retry HTTP 503 twice with increasing delays and a single request deadline. The studio explains upstream capacity, quota, or configuration failures while keeping the saved idea available.
- Type checking, the production build, and all three existing tests passed. A controlled provider test verified recovery after two busy responses, the retry limit, and the quota and configuration messages. Live generation probes received HTTP 503 from Google, including simple prompts and a Flash-Lite storyboard attempt. Live generation remains blocked by the provider response.

### Project navigation and render resume review

- Browser project links with a trailing slash or invalid ID now show the same **Project unavailable** page as other unavailable project links. Direct URLs for another account show **Back to My Videos**. The API retains its JSON errors.
- The dashboard retains the create request key after an uncertain failure and clears it after a definitive `PROJECT_DELETED` response. The next click starts a fresh draft.
- Reopening a queued or running render shows the storyboard used for approval. When another version is displayed, **View storyboard for this render** opens the approved version.
- Type checking, the production build, and all three existing tests passed. Chrome and an isolated SQLite workspace verified the two-account browser error and return link, a lost-response create retry followed by deletion and a new draft, and render progress for an earlier approved storyboard after a newer revision.

- Failed renders also show **View storyboard for this render** when another version is on screen. Chrome verified that the link opens the approved storyboard after failure while the project is open and after reopening it from My Videos. Type checking, the build, and all three existing tests passed.

### Storyboard generation and revision verification

- In a disposable workspace, a controlled Gemini response produced a three-scene storyboard from the explicitly saved draft. A targeted revision preserved the original version, kept the unaffected scenes identical, and made the revised version current.
- Live Gemini generation and an independent live revision of a saved storyboard each received HTTP 503 and ultimately timed out. The saved idea remained available after the generation failure, and the prior storyboard stayed current after the revision failure. Successful live output remains pending.

### 2026-12-03 Gemini storyboard recovery

- Switched the default to Gemini Flash-Lite after the prior model returned HTTP 503 and later timed out. The local model override still takes precedence.
- Clarified the narration word count after two live replies fell below the 60-second minimum. The existing 60 to 120 second validation still applies.
- Generated the saved water-cycle idea through the browser and revised its narration with live Gemini. The revised four-scene storyboard was estimated at 1:02, with the original accessible through version review. The model added review flags to three corrected scenes. The studio still shows video export pending for these visuals.

### Storyboard eligibility and Gemini credentials review fixes

- Storyboard review and render approval share the same eligibility check for circuit scene order, supported motion, cue validity, and blocking review flags. The studio shows the reason when the storyboard is blocked.
- Gemini HTTP 400 responses identifying an invalid API key now produce a non-retryable configuration error in generation and revision. Provider error bodies stay out of user-facing messages.
- Verification covered type checking, the production build, and all three existing tests. An isolated SQLite check compared eligibility and render approval for six invalid boards and confirmed a valid circuit board queued. Mocked Gemini responses exercised invalid and expired keys, unrelated JSON and non-JSON HTTP 400 responses, and quota errors in both generation and revision. Live Gemini and browser checks were not rerun.

### MP4 export for custom storyboards

- Custom storyboards can render diagram and process scenes with optional approved visual labels. The water-cycle composition animates evaporation, condensation, precipitation, and collection. Other topics use reusable diagram and process graphics. Motion and burned-in captions use the same word timings from the existing single Windows narrator. The render checks actual duration and provides specific feedback outside 60 to 120 seconds.
- The studio adapts the Stitch [Rendering](https://stitch.withgoogle.com/projects/2018989880669039532?screen=8ed7069c6b914897991f1c00673f553c) and [Ready](https://stitch.withgoogle.com/projects/2018989880669039532?screen=b87ca30595f644c8a016fd7396544c5e) screens. It shows live render stages, native preview controls, version choice, verified 1080 × 1920 MP4 specs, and download. Sharing and caption editing are future milestones.
- Verification: Type checking, production build, and four tests passed. A disposable local account and saved storyboard produced a 97.984-second, 1080 × 1920, 30 fps H.264/AAC MP4. The HTTP checks compared preview-range bytes to the MP4 download and reopened the same verified video after a server restart. The final Ready screen played that export in the browser. A separate live Gemini request produced a four-scene render-eligible storyboard with visual labels. The real render used the saved test storyboard.

### Custom storyboard export review fixes

- Custom render input and the render timeline retain the approved motion description and cue action alongside the narration cue.
- Storyboard revisions can remove visual labels with an empty array. Omitting the field preserves existing labels, and replacement labels use the existing validation.
- Type checking, the production build, and four tests passed. Mocked generation and revisions verified motion and cue action through render input serialization and timeline assembly, as well as label preservation, replacement, removal, and invalid input. MP4 encoding and browser playback were not rerun.

### Approved motion in exported animation

- The custom Remotion composition applies the approved direction at the narration cue. Diagram and process graphics and water-cycle foreground elements support fades, directional slides, pulses, growth, traces, highlighting, and still poses. Existing descriptions outside these actions use the default highlight. The storyboard prompts steer new and revised directions toward supported effects.
- Type checking, the production build, and five tests passed. Four short H.264 MP4s used the same storyboard timing with fade and slide directions for a labeled diagram and a water-cycle scene. Decoding frames before and after the cue confirmed distinct motion in both templates.

### Approved highlight targets

- A named highlight applies at the narration cue to the matching label or visible water-cycle element. Longer labels take priority over overlapping shorter labels, and references in the timing clause do not select extra targets. Existing scenes without a matching target retain the default emphasis.
- Type checking, the production build, and six tests passed. Four short MP4s changed only the approved target. Decoded frames confirmed distinct label highlights and distinct sun and cloud highlights at the same cue, with no target-dependent highlight before the cue.

### Manual studio QA on 3 December 2026

- An isolated browser run verified the My Videos dashboard and recent-project link, explicit Idea saving and two-tab conflict recovery, delete-dialog cancellation and focus return, and desktop and mobile homepage sign-out. The second account received **Project unavailable** with a working return link for the owner's project. An isolated API check confirmed soft deletion of a disposable draft and repeat deletion.
- Simulated Gemini responses supplied a four-scene water-cycle storyboard and a scoped revision. The original stayed accessible. The real render resumed after reopening the project and produced a 90.283-second 1080 × 1920, 30 fps H.264/AAC MP4. Browser playback, mute, download, and reopening the same verified video passed. Decoded frames confirmed the revised cloud highlight after its narration cue. Type checking, the build, and all six tests passed.
- This QA run found that the water-cycle export omitted approved visual labels such as **Sun** and **Water vapor**. The recovery milestone below restores those labels.

### Studio release sign-off on 3 December 2026

- QA and code review passed per the project owner. This release includes the My Videos dashboard, manual Idea saving, Gemini storyboard generation and revision, and custom MP4 export with approved motion and cue-driven highlights.
- The manual QA record above tracks the remaining water-cycle visual label display issue. Render recovery is the next feature milestone.

### Render recovery

- The local studio adapts the [Stitch Render Recovery screen](https://stitch.withgoogle.com/projects/2018989880669039532?screen=0162d65b2dcb44c187463612bc6ef106). Reopening a failed render shows the stopped stage, retry action, approved storyboard link, and preview or download for a previous verified video.
- Retry starts from narration using the same approved storyboard and settings. SQLite migration 7 records each failed attempt when it is retried and requeues the job with a new attempt number. The API uses the expected attempt and an idempotency key to prevent duplicate retries. Duration errors direct the creator back to the storyboard.
- Water-cycle exports now display the approved visual labels below the graphic, with named label highlights at the narration cue.
- Verification: A copied SQLite version 6 workspace upgraded to version 7. A real render was interrupted by stopping the server, reopened as failed, and retried once. The second attempt produced a verified 97.984-second MP4. The previous download stayed byte-identical, and both exports remained available after restart. HTTP checks covered replay, stale retry, invalid input, cross-account access, and nonretryable duration failures. A decoded frame showed **Sun** and **Water vapor**. Type checking, the build, all six tests, and React recovery-screen state checks passed. The in-app browser did not start during the interactive check.

### Render recovery review fixes

- Replaying a render approval stored before migration 7 supplies attempt 1 and normalizes interrupted or failed renders to retryable. The original approval snapshot and idempotency key still identify the same job.
- Duration recovery opens **Revise storyboard** when the current storyboard matches the saved idea. If the storyboard is stale or missing, **Edit idea** opens planning, where a new storyboard can be created. The approved storyboard for the failed render remains reviewable.
- Type checking, the production build, and all six tests passed. An isolated SQLite migration verified legacy queued, interrupted, and duration-failure approval replays and preserved their snapshots after a retry. A component harness exercised the action with current, stale, and missing storyboards. Browser and MP4 checks were not rerun.

### Manual render recovery QA on 3 December 2026

- In a copy of the earlier QA workspace, the browser approved a revised water-cycle storyboard. Stopping the QA server during encoding and reopening the project showed **Render recovery**, the stopped stage, and the approved storyboard. The previous MP4 played and its download matched the stored hash during the retry. Replaying the same retry returned attempt 2 and a stale retry returned 409. SQLite archived attempt 1 once.
- Attempt 2 produced one verified 90.283-second 1080 × 1920, 30 fps H.264/AAC export. Browser playback and switching between both verified versions passed. Decoded frames showed **Sun** and **Water vapor** beneath Evaporation before the cue and only **Sun** highlighted afterward, confirming the earlier label issue is fixed.
- Duration-failure fixtures confirmed that **Revise storyboard** opens the current version, **View storyboard for this render** opens the approved version, and **Edit idea** opens the updated saved draft for a stale storyboard. The recovery screen showed no horizontal overflow at 390 pixels. The storyboard revision used a simulated Gemini response. Type checking, the production build, and all six tests passed.

### Caption-only edits

- **Edit captions** opens the [Stitch caption editor](https://stitch.withgoogle.com/projects/2018989880669039532?screen=e97bb097070b46619e37525aff0bec83) from the selected verified MP4. The video and timecoded segment list share a cue preview. Saving queues a separate export. Cancel discards local edits.
- The worker preserves the saved frame timings and copies the base MP4 audio stream. The original export and caption timeline remain available. The revised version has its own video ID and a parent link. SQLite migration 8 preserves existing render and retry history.
- Type checking, the build, and seven tests passed. The browser check loaded the original video, sought to the second caption, showed the edited text in the synced preview, enabled Save, and confirmed Cancel restored the original caption.

- An isolated SQLite version 7 upgrade and real 97.984-second export passed. All 4,595 AAC packets matched their original data hashes, timestamps, and durations. The edited caption appeared in a decoded frame. Other caption text and timing matched exactly, the original download stayed byte-identical, and the new version reopened after restart. HTTP checks covered ownership, origin checks, duplicate and invalid edits, replay, and concurrent exports.

### Caption export graphics review fix

- Caption exports composite replacement text onto frames decoded from the selected base MP4. Only edited caption segments receive an overlay. The original caption card layout is retained for further edits, and the AAC track is copied from the same source file.
- Type checking, the production build, and eight tests passed, including coverage for successive edits and preservation of original frame ranges.

- A real 97.984-second export from an older MP4 preserved all 2,939 frames, the frame rate, video timing, and the payload and timestamps of all 4,595 AAC packets. Decoded samples confirmed the edited caption and retained graphics outside the caption area, with minor pixel differences from video encoding.

### Manual caption export QA on 3 December 2026

- In a disposable copy of the version 7 workspace, browser testing covered cue seek and edited text preview, blank and over-limit validation, Cancel, export progress after reopening, playback, and reopening the editor for both the source and revised versions. The editor fit the 390-pixel viewport. Both downloads matched their stored hashes. Request checks confirmed replay, the in-progress conflict, and account isolation.
- The 90.283-second caption-only export preserved the display timestamps and durations of all 2,708 video frames, and the payload hashes, timestamps, and durations of all 4,234 AAC packets. Only the two edited caption texts changed in the saved timeline. The new MP4 links to the source version. Type checking, the build, and all eight tests passed.
- Edited caption text is too small in the export. A punctuation-only correction reduced the text size, and an accepted 96-character caption rendered as a single line at 13 pixels in the 1080-pixel-wide video. The decoded frame shows unused space above and below the text inside the original caption card. The caption readability fix below resolves this finding.

### Caption readability review fix

- Edited text wraps inside the original caption card at the source font size. The renderer reduces the size only when the wrapped text exceeds the card height. Measurements use the fixed video canvas dimensions during renderer startup.
- Encoded samples from the two reported edits passed. The punctuation correction matched the original glyph heights, and the 96-character correction wrapped onto three lines. Type checking, the production build, and all eight tests passed.

### Render recovery and caption export release

- This snapshot includes render recovery and retries, caption editing and versioned MP4 export, preservation of the base video graphics and audio, and readable wrapping inside the original caption card.
- Manual QA passed the caption editing and export workflow. Follow-up encodes verified the readability fix for both reported cases. The punctuation-only correction kept the original text size, and the 96-character correction wrapped onto three lines.
- Release checks passed for type checking, the production build, and all eight tests. Planning and reusable formats remain the next milestone.

### Planning and reusable explainer formats

- The Idea screen adapts **Help me plan** and **Use a format** from the [Stitch canvas](https://stitch.withgoogle.com/projects/2018989880669039532). Planning uses the saved draft and keeps a private conversation. Adding a suggestion to notes leaves it editable until **Save idea** is pressed.
- A format snapshots three to eight generic teaching beats from one of the account’s verified exports. The draft keeps its own title, topic and notes. Storyboard generation uses the saved beats to determine the number and order of scenes. SQLite migration 9 stores planning jobs and format snapshots.
- Verification: the production build, type checking and all eight tests passed. An isolated version 8 workspace upgraded with no foreign-key violations. Simulated Gemini responses verified message replay, draft conflicts, account isolation, restart persistence, and a fresh Moon phases storyboard from a four-beat format. Browser interactions verified choosing and manually saving the format, sending a planning message, adding the reply to notes, and recovering the format and notes after reload. A live Gemini request was not made.

### Planning continuity and format titles

- Saving an idea keeps recent successful planning turns available for follow-up. Each turn retains its source revision, and Gemini receives the latest saved idea for the new request.
- The format picker displays the title of the storyboard used for the source export. Renaming or revising the project leaves that label tied to the exported version.
- Type checking, production build, and all eight tests passed. Isolated SQLite and mocked Gemini checks verified planning continuity across saves, current draft precedence in the prompt, project isolation, and export title stability after a rename. Browser and live Gemini checks were not repeated.

### Manual planning and format QA on 4 December 2026

- In a disposable browser workspace, a Moon phases draft reused four teaching beats from a water-cycle export and kept its own title, topic, and notes. Choosing or clearing a format required **Save idea**. The format picker retained the exported storyboard title after the source project was renamed. Simulated Gemini produced a four-scene Moon storyboard from the new idea and its saved beats.
- **Help me plan** blocked sending while the idea had unsaved edits. **Add to notes** preserved existing notes and required an explicit save. Earlier turns survived saving and reloading, and the next request carried the newest saved draft and the earlier turn. A simulated quota error kept the notes and allowed a follow-up. The other account saw its own empty format list, and both panels fit a 390-pixel viewport.
- The earlier two-tab QA found that **Refresh messages** left the draft stale and reopening cleared the unsent question. The planning recovery change below resolves this finding.
- SQLite upgraded to version 9 without foreign-key violations. Type checking, the build, and all eight tests passed. Two stills from the current caption renderer confirmed readable wrapping for the earlier punctuation and 96-character examples. This pass used simulated Gemini responses and did not produce another full caption MP4.

### Planning recovery after a competing save

- **Load latest saved idea** updates the draft in the open planning panel and keeps the unsent question. Sending stays blocked while the draft is stale. Loading preserves any local idea edits for manual save, and a failed load leaves the question and recovery action available.
- Two disposable Chrome tabs reproduced the conflict and verified recovery after a simulated failed load. The retained question was sent against the latest saved revision, and the mocked Gemini reply confirmed that revision. Type checking, the production build, and all eight tests passed. Live Gemini was not used.
- Manual retest on 4 December 2026 confirmed **Send message** stayed disabled after a competing save and after a simulated HTTP 503 on **Load latest saved idea**. Retrying the load preserved the question and enabled sending. A second two-tab case preserved a local note alongside the other tab's saved title, and sending stayed disabled until **Save idea**. Each question reached simulated Gemini once with the correct revision. The production build, type checking, and all eight tests passed.

### Planning and reusable formats release

- QA and code review passed on 4 December 2026. The release includes planning across draft saves, reusable formats labeled by their source export, and two-tab recovery that keeps unsent questions.

### Sharing board and post drafts

- **Video & Share** adapts the destination and composer screens from [Stitch](https://stitch.withgoogle.com/projects/2018989880669039532) for manual sharing. The selected verified version stays pinned in the composer and its MP4 remains available for download. The creator can edit, copy, and explicitly save a per-version post caption.
- Gemini reads the approved storyboard behind the selected version. **Apply draft** puts a suggestion into the editor. **Save draft** persists it in SQLite migration 10. A stale save offers the latest caption and keeps the local edit available. Connected publishing and scheduling remain the next milestone.
- Chrome at 390 pixels verified the older version’s download, caption editing, copy feedback, suggestion application, save and reopen, stale save recovery, and version isolation. The downloaded bytes matched the fixture MP4. An isolated migration from 9 to 10 retained both ready video versions with no foreign-key violations. API checks confirmed ownership, same-origin writes, and caption length validation. Simulated Gemini checked approved-source input and quota error recovery. Type checking, production build, and all eight existing tests passed.

### AI post-caption retry review fix

- Caption requests require an idempotency key per video version. Concurrent retries share the in-progress result, and SQLite replays completed suggestions even after a server restart. The browser keeps the pending key for a retry and uses a fresh key after receiving the suggestion.
- Mocked Gemini checks verified one provider call for overlapping retries and a dropped connection, replay after a restart, ownership checks, and a Chrome retry after a lost response. Regenerating after success started a new request. Type checking, the build, and all eight tests passed. Live Gemini was not used.


### Cross-instance AI caption retry fix

- Migration 11 adds a shared SQLite claim for in-flight caption generation. Studio instances sharing one database wait for the same-key result or replay it after completion. A different request for the same account waits for the active request to finish before it can start.
- Two local server processes with mocked Gemini verified one provider call for overlapping retries, shared replay, recovery after simulating an expired claim from a stopped process, and prevention of a replaced process overwriting the result. Migration from version 10 passed with no foreign-key violations. Type checking, production build, and all eight tests passed. Browser and live Gemini checks were not repeated.

### Manual sharing board QA on 4 December 2026

- A disposable browser run verified that the composer pins an older video, that **Apply draft** leaves the suggestion unsaved, and that **Copy caption** writes the exact caption. Saved captions stayed with their video versions. Both conflict choices worked across two browser tabs, canceling the discard prompt kept the edit, and the composer fit a 390-pixel viewport. A 2,200-character caption reopened intact, and 2,201 characters disabled saving. The pinned version's download matched its stored hash.
- A simulated quota error kept the typed caption through a successful retry. The suggestion used the approved storyboard title after the project was renamed. Two isolated servers verified cross-instance replay, one provider call for overlapping requests with the same key, a busy response for a different key, expired-claim recovery, and access denial for a second account. The copied workspace upgraded from SQLite version 9 to 11 with no foreign-key violations. Type checking, the production build, and all eight tests passed. Gemini responses were simulated.

### Sharing board and post drafts release

- QA and code review passed on 4 December 2026. This release includes manual sharing, per-version caption drafts, and AI suggestions with retry protection across studio instances.

### Instagram Reels publishing

- **Video & Share** adapts the connection, confirmation, and history screens from the [Stitch canvas](https://stitch.withgoogle.com/projects/2018989880669039532). Connect an Instagram professional account and explicitly confirm the pinned video version, account, and caption. The submitted Reel declares its AI usage.
- SQLite migration 12 stores encrypted local connections, expiring OAuth state, and publication attempts. Meta receives only a short-lived transfer URL for the selected verified MP4. The worker records the publish boundary before submission and reconciles uncertain outcomes by checking the existing container.
- Mocked Meta responses verified connection, disclosure, signed media transfer, exact-version confirmation and history at 390 pixels, idempotent replay, and recovery from a dropped publish response. A simulated browser authorization round trip restored the unsaved caption, and an isolated SQLite upgrade from version 11 to 12 kept both existing video versions. Type checking, the production build, and all eight existing tests passed. Live Instagram testing needs the Meta app, a Creator or Business tester account, and the HTTPS relay described in the [setup guide](../README.md#test-instagram-reels-publishing).

### Instagram publishing review fixes

- An explicit Meta token rejection marks the publish attempt as failed and prompts reconnection. The creator can review and confirm a fresh attempt afterward. Ambiguous submissions still require reconciliation.
- The OAuth return keeps the selected video in the URL during loading, offers a retry after a failed load, and recovers the unsaved caption when its composer opens. The recovery copy stays in the tab until the caption is saved or discarded.
- Type checking, the production build, and all eight tests passed. Chrome with mocked Meta verified the failed video load and caption recovery after a refresh during retry. The disposable API check verified a rejected token, reconnection, and a subsequent publish. Live Meta was not used.

- Reconnecting after reverting the caption to its saved text now clears the earlier recovery copy. A focused composer remount check confirmed that the reverted caption stays saved and that new unsaved text still recovers. Type checking, the production build, and all eight tests passed.

### Manual Instagram publishing QA on 4 December 2026

- A disposable browser run with simulated Meta verified canceled and successful authorization, restoration of the unsaved caption and selected older video, and review at 390 pixels. Editing the caption after review disabled publishing until a fresh review. The mock received the exact verified MP4 bytes, including a ranged response, the reviewed caption, and the AI-generated content disclosure. SQLite migration 12 preserved the existing video versions. Replay, duplicate prevention, and account isolation passed.
- A dropped publish response reconciled to **Published** with one provider publish call. The reconciled history still blocks a duplicate and has no **View Reel** link. A normal success after reconnect showed the link from the mock.
- On the updated build, two simulated video-load failures after authorization preserved the selected video in the URL and the unsaved caption through a reload and retry. Reverting to the saved caption before reconnect cleared the earlier recovery copy. A simulated token rejection showed **Action needed**. Reconnect preserved the caption and allowed a fresh review and successful publish. The fixture shortened the second run's processing wait. Type checking, the build, and all eight tests passed. Live Meta and the HTTPS relay remain unverified.

### Instagram publishing release

- QA and code review passed on 4 December 2026. The release includes Instagram connection, immediate Reel publishing, sharing history, and recovery after interrupted authorization or publication. Simulated QA passed. Live verification with Meta and the HTTPS relay remains pending.

### Homepage circuit demo removal

- Removed the finished circuit explainer, MP4 download link, and gallery reference from the homepage. A disposable server confirmed the page serves without the demo and its in-page links resolve. Type checking, the production build, and all eight tests passed.

### Homepage footer cleanup

- The homepage footer displays the TeachScene AI wordmark, tagline, and copyright. Removed its section links and account controls. A disposable server verified both signed-in and signed-out markup, including the header navigation and account controls. Type checking, the production build, and all eight tests passed.

### Redesigned My Videos and template settings

- Implemented the [revised My Videos Stitch screen](https://stitch.withgoogle.com/projects/2018989880669039532) with a responsive project grid, real verified video frames, render status and progress, title search, status filtering, sorting, and deletion from each project’s options menu. The mobile navigation opens Templates and Settings from a compact menu.
- Templates reuse teaching beats from the account’s verified exports. Settings lets each account save a default template or reset it to blank. The default applies when creating from My Videos. Existing drafts keep their saved formats.
- Chrome verified the desktop grid, 390-pixel mobile layout, decoded MP4 thumbnail, empty state, search beyond the initial page, delete cancellation and confirmation, and saving and resetting template settings. API checks verified ownership, ordering and pagination, default template creation, and replaying a creation after a preference change. An isolated SQLite upgrade from 12 to 13 preserved the workspace. Type checking, the production build, and all eight tests passed.

### Illustrated My Videos empty state

- Applied the latest Stitch empty-state design with the original circuit, eclipse, and DNA illustration, a centered welcome card, and a single **Create an explainer** action. The artwork is bundled locally.
- Chrome verified the illustration and layout at 390 and 1440 pixels and confirmed that the action opens a new project. The populated library and template settings passed the regression check. Type checking, the production build, and all eight tests passed.

### Redesigned Idea workspace

- Implemented the [updated Idea screens from Stitch](https://stitch.withgoogle.com/projects/2018989880669039532) with the project and workflow header, two-panel desktop editor, stacked mobile layout, and original workspace artwork. The tools use real planning messages and saved formats. The save status continues to reflect manual saving.
- Chrome at 1440 and 390 pixels verified the layout, input modes, unsent questions across tab changes, draft recovery, applying notes, and saved formats. Mocked Gemini verified planning and the transition to storyboard review. Type checking, the production build, and all eight tests passed.

### Redesigned Storyboard review

- Implemented the [approved Stitch Storyboard layouts](https://stitch.withgoogle.com/projects/2018989880669039532) for desktop, mobile, and revisions in progress. The review shows scene navigation, narration, motion directions, visual labels, motion cues, review flags, and earlier results.
- A pending revision highlights its scope and restores the submitted instruction after reload. Video generation stays disabled while the revision runs and when reviewing an earlier version.
- Chrome at 1440 and 390 pixels verified the responsive layouts, scene navigation and focus, earlier-version navigation, and a targeted revision from submission through completion with a simulated Gemini response. The production build, TypeScript check, and all eight tests passed.

### Shared homepage typography

- The homepage, account screens, and Studio use shared typography settings. Studio headings and wordmarks match the homepage weights and letter spacing. Hanken Grotesk is used for interface text, and Space Mono is used for details such as timings and counters.

- Chrome verified the loaded font, heading style, and viewport fit on the homepage, account screens, My Videos, Templates, Settings, Idea, and Storyboard. The Storyboard revision and navigation checks also passed. The production build, TypeScript check, and all eight tests passed.

- The typography follow-up increased the Storyboard and library titles to 36 px on desktop and 28 px on phones. The Idea title and Storyboard section labels also have stronger typography. Chrome confirmed the loaded font and measured title sizes on desktop and mobile, including the Storyboard at 320 px with no horizontal overflow. The production build, TypeScript check, and all eight tests passed.

### Video editing entry and planning dictation

- My Videos includes a visible Edit video action when a project has a verified export. The editing choices open captions for that export or show the storyboard it used. The caption editor guides the user through reviewing changes and starting a new export.

- Help me plan has a redesigned message composer with English browser dictation, stop and cancel controls, and typing available if the microphone is unavailable. Dictation adds editable text before sending.

- In Chrome at 390 pixels, verified the editing link, exact caption version, navigation to the source and current storyboards, and simulated dictation results, cancellation, and permission denial. Used an isolated workspace. Physical microphone access and MP4 re-encoding were outside this check. Production build, type checking, and all eight tests passed.

- The planning conversation now fills a single scrolling area directly above the compact composer. Short conversations size to their content, and long conversations open at the newest message. Chrome at 1440 and 390 pixels verified the layout, with transcript insertion, cancellation, and permission denial checked using simulated dictation. The production build, type check, and all eight tests passed.

### Topic-only Idea workflow

- The Idea page has one topic field. Create storyboard saves the topic and starts generation in one action. A failed generation keeps the topic and can be retried. New untitled projects take their title from the first line of the topic.
- Help me plan uses the topic currently in the editor without saving a draft. Add to topic appends a suggestion for review. SQLite migration 14 stores the topic sent with the planning request. Existing project data and planning turns are retained.
- A 390-pixel Chrome run with simulated Gemini verified planning with an unsaved topic, applying a suggestion, saving and creating a storyboard in one action, and retrying after failure. The production build, TypeScript check, and all eight tests passed.

### Motion cue recovery

- A diagram or process scene whose requested phrase is missing or repeated now starts its motion at the first spoken word and shows a nonblocking timing note. Valid cues keep their original timing.

- Simulated Gemini and speech alignment verified missing and repeated cues, exact cue timing, render eligibility, scoped revision, and blocking source warnings. The production build, TypeScript check, and all eight tests passed.

### Compact Idea form with topic title

- Create an explainer now has a required Topic title and a short optional explanation. The topic title is the project name in My Videos. Create storyboard still saves and generates in one action. Help me plan receives both fields, and Add to explanation adds chat suggestions to the optional box. Older project text remains available.

- Chrome at 390 and 1440 pixels verified the compact layout, title validation, title-only generation, chat suggestions, reopening saved fields, and opening older drafts. Gemini was simulated. The production build, TypeScript check, and all eight tests passed.

### Redesigned Video & Share

- Implemented the [Stitch Video & Share workspace](https://stitch.withgoogle.com/projects/2018989880669039532), using the Cinematic Dark desktop design and the mobile, rendering, recovery, and caption-editing variants. The vertical player, version selector, specifications, download, source storyboard, and recent sharing history use the selected export.

- Chrome at 1440 and 390 pixels verified a real MP4 first frame and playback, seeking, switching versions, mobile specs, caption and sharing entry, source storyboard navigation, rendering progress, and access to a previous export after a failure. A separate check verified seeking to a saved caption cue. The production build, TypeScript check, and all eight tests passed. Live Instagram publishing was outside this check.

### Review fixes for topic titles and planning

- Renaming an older draft preserves the original source text and notes as separate fields. The title can be saved and a storyboard generated even when the two fields together exceed 20,000 characters.
- Planning now sends the current title and explanation as a snapshot, including an explicitly cleared explanation. SQLite migration 15 stores the snapshot per planning job. Existing planning requests and drafts remain compatible.
- Chrome and simulated Gemini verified the reported 12,000-character source and notes case and confirmed the replacement title and empty explanation in the provider request. The production build, TypeScript check, and all eight tests passed.

### Edits to long legacy explanations

- SQLite migration 16 stores edited explanations in a field that accommodates the full legacy source and notes, including their separator. Storyboard generation uses the edited explanation. Opening an older draft preserves its original text.
- Chrome verified the upgrade from SQLite 15, a one-character edit resulting in a 24,003-character explanation, storyboard submission with the exact text in the simulated Gemini request, and persistence after reopening. The production build, TypeScript check, and all eight tests passed.

### Manual workspace redesign QA on 5 December 2026

- Browser checks covered homepage cleanup, library search, status filtering, alphabetical sort, decoded export thumbnails, mobile navigation, and the illustrated empty library. Saving a default template supplied four teaching beats to a new project, and resetting the default to blank persisted after reload.
- Title-only creation, planning from unsaved fields, simulated dictation with cancellation and permission denial, and adding a suggestion to the explanation passed. The 24,003-character legacy edit reached the provider fixture exactly and persisted. A separate planning request carried the renamed title and explicitly empty explanation. The copied workspace upgraded from schema 12 to 16 with no foreign-key violations.
- Storyboard navigation focused the selected scene at 320 pixels. Missing and repeated motion cues showed nonblocking notes, and a scoped revision retained its instruction through reload while blocking video generation. Delivery checks covered playback, keyboard seeking, five-second rewind, mute, switching versions, opening the selected export’s captions and seeking to a caption cue, source storyboard navigation, sharing entry, and duration-error recovery. Layout checks covered 320, 390, and 1440 pixels across the tested screens.
- Type checking, the production build, and all eight tests passed. The pass used existing verified MP4s and simulated Gemini and speech recognition. It did not generate a new MP4, use a physical microphone, or publish to Instagram.

### Workspace redesign approval

- The project owner confirmed that QA and code review passed on 5 December 2026. The approved changes cover the homepage cleanup, Studio library and templates, the Idea and Storyboard screens, video editing and delivery, and legacy draft recovery fixes.

- Live Instagram publishing remains pending.

## What we’ll build next
1. **Live Instagram verification.** Confirm a Reel, its disclosure, and reconnect behavior on a controlled account.
2. **Publishing schedules.** Add scheduling, rescheduling, and cancellation after the live check.

Hosted authentication, MongoDB Atlas, media storage, and deployment are future milestones.
