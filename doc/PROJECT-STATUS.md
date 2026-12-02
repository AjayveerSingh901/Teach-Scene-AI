# TeachScene AI Project Status

Updated 2 December 2026.

This is the record of what has been implemented and checked. The [PRD](PRD.md), [API design](API-DESIGN.md), and [database design](DATABASE-DESIGN.md) describe planned behavior. The [Stitch canvas](https://stitch.withgoogle.com/projects/2018989880669039532) is the visual reference.

Update this document in the same change as each feature. Record the outcome, where it lives, how it was verified, and what is pending. Mark a feature **Verified** only after it has passed a relevant check. Record failures or verification limits when they apply.

## Development sequence

| # | Feature | Status | Exit check |
| --- | --- | --- | --- |
| 1 | Local app scaffold | Verified | Start one server, load the React studio, and check the same-origin health route. |
| 2 | SQLite and My Videos | Verified | Create a blank project, list it, restart the app, and reopen it. |
| 3 | Idea and autosave | Verified | Save a topic, notes, or script. Recover acknowledged edits after a reload and handle a competing save. |
| 4 | Storyboard generation | Verified | Turn the saved idea into one reviewable storyboard with narration and planned motion. |
| 5 | Storyboard revisions | Verified | Revise a scene conversationally while retaining the previous valid version. |
| 6 | Render approval and progress | Verified | Approve one exact storyboard, reuse the existing pipeline, and observe the job through verification. |
| 7 | Video preview and MP4 download | Verified | Play, seek, mute, and download the same verified version. |
| 8 | Render recovery | Planned | Resume or retry an interrupted render and retain the last verified video. |
| 9 | Caption-only edits | Planned | Produce a new MP4 after correcting text while keeping the original voiceover and timing. |
| 10 | Planning and reusable formats | Planned | Brainstorm from Idea or reuse only the teaching structure of an existing video. |
| 11 | Sharing board and post drafts | Planned | Select an exact video, download it, and review and edit an optional AI-generated post caption when a compatible destination is available. |
| 12 | First publishing connector | Planned | Confirm one supported destination, verify publish and supported scheduling, and reconcile uncertain outcomes in sharing history. |
| 13 | Public homepage | Verified | Build the approved homepage and its demo. The local creation CTA opens the studio. |

Live sign-in and account creation are future public-account work. The approved account screens provide a design reference.

## Build and hosting decisions

- A playable captioned MP4 completed the first studio milestone. Product work now starts with the public homepage and account flow. SQLite stays the local workspace database.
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
- Coverage: the built HTML and client bundle were served successfully. Browser interaction was not exercised. The project detail shows the saved draft. Editing and autosave are the next feature.

### Idea and autosave

- Open a project to edit its title, topic, notes, or draft script. The editor saves after a short pause and offers **Save now**, **Saving**, **Saved**, and retry feedback.
- A revision conflict keeps edits in the open tab. The creator can review the latest saved draft, choose it, or reapply their edited fields against it. The editor checks whether a lost save response had already committed the submitted values. Leaving with unsaved edits triggers the browser's leave-page guard.
- Implementation: `app/idea-editor.tsx`, `app/project-routes.ts`, and `app/projects.ts`. The PATCH route saves an immutable draft snapshot and advances the current revision in one SQLite transaction. Unchanged fields and no-op updates retain their existing values and revision. The previous schema remains readable.
- Verification: TypeScript, the production build, and all three prototype tests passed. An isolated local HTTP and SQLite run verified editing a project created under the previous schema, partial updates and clearing notes, competing saves, rebasing without losing the other edit, validation, project recency, and reopening the acknowledged revision after a process restart. The UI controls were checked in the built bundle. Browser interactions were not exercised.

### Storyboard generation

- From a saved idea, **Create storyboard** queues a durable job. The review screen shows ordered scenes, narration, planned motion, cues, review flags, and an estimated duration. The offline circuit example reuses the verified prototype narration. Custom ideas use opt-in Gemini mode.
- SQLite migration 2 adds storyboard versions and jobs. The generation request records the exact saved idea revision and expected current storyboard. An older result remains reviewable without replacing the current board, and invalid results leave the last valid board available. Interrupted worker jobs can be reclaimed once their lease expires.
- Implementation: `app/storyboard-generator.ts`, `app/storyboard-store.ts`, `app/storyboard-review.tsx`, and the shared Gemini client in `prototype/gemini.mjs`.
- Verification: TypeScript, the production build, and all three timeline tests passed. An isolated HTTP and SQLite run verified the upgrade from migration 1, offline generation, idempotent replay, mocked Gemini generation, invalid-cue rejection, stale completion, saved versions across restart, and expired-lease recovery.
- Coverage: the review controls were checked in the built bundle. Browser interactions and live Gemini credentials were not exercised. The estimated duration uses narration word count. Audio timing and final video rendering are later milestones.

### Local startup fix

- An older studio process occupied port 3000 and served a build without storyboard generation. Startup now reports an occupied port clearly and opens the SQLite workspace only after binding successfully. The README documents how to stop the previous process or choose a different port.
- Verified that startup exits with the new message on occupied port 3000. The current build started on port 3001 with the default local workspace and served health, the project list, and the storyboard UI bundle. TypeScript, the build, and the three existing prototype tests passed.

### Storyboard revisions

- From the current storyboard, choose one scene or the whole storyboard and describe a change. Each accepted revision creates a new version with a parent link and highlights changed scenes. The previous version remains reviewable. Offline mode offers the existing circuit opening-sentence example. Gemini mode accepts custom revision instructions.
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

Next product feature: Sign-up and sign-in. Render recovery and the remaining studio features stay in the backlog.
