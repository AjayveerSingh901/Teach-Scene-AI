# TeachScene AI development history

Use [project status](PROJECT-STATUS.md) for current behavior. The original progress record follows in full. Older feature tables, instructions and next steps describe their release at the time. New entries follow the original record.

## Original record through 13 December 2026

# TeachScene AI Project Status

Updated 13 December 2026.

This is the record of what has been implemented and checked. The [PRD](PRD.md), [API design](API-DESIGN.md), and [database design](DATABASE-DESIGN.md) describe planned behavior. The [Stitch canvas](https://stitch.withgoogle.com/projects/2018989880669039532) is the visual reference.

Update this document in the same change as each feature. Record the outcome, where it lives, how it was verified, and what is pending. Mark a feature **Verified** only after it has passed a relevant check. Record failures or verification limits when they apply.

## Animation release check (13 December 2026)

The creator reviewed the locally generated video and approved the animation update for GitHub. The local production build, TypeScript check and all 42 tests passed. Public deployment and end-to-end production generation still need verification.

Next, choose a narration provider other than Azure Speech. Existing provider code and credentials are unchanged in this release. After configuration, test the public Studio from sign-in through storyboard, narration, rendering, playback and MP4 download.

## From prototype to the live Studio

TeachScene AI helps educators, creators, and brands turn an idea into a short educational video with narration, synchronized motion graphics, and automatic on-screen captions. The creator enters a topic, reviews one combined script and storyboard, approves a render, then opens Video or Share.

| Milestone | What we built | Verification |
| --- | --- | --- |
| Product definition and design | V1 PRD, system design, API and database contracts, and Stitch designs for the homepage, account screens, and Studio. | The approved designs informed the responsive site and creator workflow. |
| Working video prototype | Remotion rendering, narrated scenes, motion cues and captions on the same timeline, and vertical MP4 export. Added supported motion scenes for examples such as braking distance and solar eclipses. | The local prototype and Studio produced and played verified MP4s. |
| Private creator workspace | Responsive homepage, sign-up and sign-in, account-scoped My Videos, project search and deletion, and separate Idea, Storyboard, Video, and Share screens. | Local browser checks covered account isolation and project navigation. Public smoke checks covered account creation, private Studio access, and sign-out. |
| Idea to approved video | Topic title and optional explanation, Gemini storyboard generation, scene-level or whole-storyboard revisions, voice selection, render progress and cancellation, recovery, and versioned re-rendering. Video previews and downloads the selected export. | Live Gemini generation and revision passed in the Atlas development workspace. Local browser and rendering checks covered narration, playback, recovery, and previous exports. |
| Planning and sharing | Optional AI planning and reusable teaching formats in SQLite Studio. Share adds per-export post drafts, AI caption suggestions, manual download and copy, and an Instagram connection and immediate Reel publishing flow. | Planning and format reuse were checked locally. Instagram OAuth and publishing were checked with simulated Meta responses. |
| Atlas and S3 integration | Atlas support for accounts, projects, storyboards, rendering, post drafts and Instagram. S3 support for private, version-specific playback, downloads, and Instagram handoff. | Atlas development and simulated S3 checks passed. The public deployment still needs production storage and provider configuration. |
| Public deployment | GitHub main deploys to Vercel, which routes the public site to the Node app and workers on Render. | The public page and assets loaded. Secure cookies, sign-up, private Studio access, and sign-out passed from the production URL. |

**Current live state** The [public site](https://teach-scene-ai.vercel.app/) uses MongoDB Atlas on Render. Hosted account and project persistence passed a controlled restart. Hosted Gemini, ElevenLabs, S3, and live Instagram publishing are pending. Automatic on-screen captions are part of rendering. Manual video-caption editing was removed from the Video screen, and Share post captions are a separate feature.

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

The account screens run locally and on the public deployment. Durable storage for hosted accounts and projects is the next milestone.

## Build and hosting decisions

- The local studio includes the homepage, accounts, My Videos, and the first verified captioned MP4. SQLite is the local workspace database.
- Use MongoDB Atlas for the hosted product database and private, versioned S3 for hosted exports.
- Verified the staging Atlas connection from the local workstation. The application database user authenticated with `readWrite` on `teachscene_staging` and passed a read-only connectivity and collection-list check. SQLite remains the default. The opt-in Atlas preview runs accounts, drafts, and storyboard generation and revision against staging.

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

### Refined Idea workspace from Stitch

- Applied the [filled desktop and mobile Idea designs](https://stitch.withgoogle.com/projects/2018989880669039532). The form has clearer field guidance and a single storyboard action. Sign out lives in the Account menu. Help me plan shows real chat replies, dictation state, and feedback when a suggestion is added. Use a format displays the creator’s saved formats and the selected name alongside Create storyboard.
- Chrome at 320, 390, and 1440 pixels verified layout, account-menu keyboard dismissal and sign-out, simulated dictation and cancellation, applying a suggestion, and selecting a real saved format, keeping its name after reload, and generating a storyboard. Gemini and browser speech recognition were simulated. The production build, TypeScript check, and all eight tests passed.

### Braking-distance motion graphics

- Added a braking-distance visual with approach, reaction, braking, and comparison phases. Both cars animate on the same distance scale. The storyboard stores the approved phase and cue, and the render worker times the cars, distance markers, and captions to measured narration. Existing diagram and process scenes keep their rendering behavior.
- The normal project, storyboard, approval, and download flow produced an 83.947-second, 1080 × 1920 H.264 MP4 with AAC narration at 30 fps. The example used simulated Gemini and real local speech. Decoded frames confirmed both cars moved and the reaction, braking, and total markers appeared on their exact cue frames. Chrome played the export muted in a 390-pixel viewport. The production build, TypeScript check, and all ten tests passed.
- This release adds the braking-distance illustration. Live Gemini selection remains a pending check.

### Shared Studio header

- Applied the Idea header to My Videos, Templates, Settings, Storyboard, and Video & Share, including caption editing, rendering, and recovery. Project screens display the title and active workflow step. Library screens display the active section. Sign out is in the same Account menu throughout.
- Chrome verified the shared styling, responsive layout at 320, 390, and 1440 pixels, section and workflow state, keyboard dismissal, and sign-out. The production build, TypeScript check, and all ten tests passed.

### Separate Video and Share screens

- The workflow now uses Idea, Storyboard, Video, and Share. The [Stitch Video layouts](https://stitch.withgoogle.com/projects/2018989880669039532) cover desktop and mobile preview, rendering, and recovery. The standalone Share screen uses the project’s existing composer and sharing history designs with a compact selected-export preview and the live connector states.
- Continue to Share and Back to Video open the same export. Instagram callback links keep the export selected and retain the existing unsaved-caption recovery. Playback speed ranges from 0.5× to 2× and applies only to the preview.
- Chrome at 320, 390, and 1440 pixels verified playback rate, export switching, navigation, caption draft recovery, and render recovery. Disconnected, review, and published states were checked using simulated Instagram responses. The production build, TypeScript check, and all ten tests passed.

### Solar eclipse motion graphics

- Added a second topic-specific animation using the homepage eclipse as the visual reference. Export scenes animate the Sun, Moon, Earth, and shadow through approach, alignment, footprint, and departure. The storyboard stores the phase and starts motion from the recorded narration cue. The illustration is marked as a diagram and is not to scale. [NASA eclipse geometry](https://science.nasa.gov/eclipses/geometry/)
- A scoped revision with a simulated Gemini response changed the scene title and preserved the approved visual phase and spoken cue even when the response omitted the phase. Type checking, the production build, and all twelve tests passed.
- The local studio generated and downloaded a 74.24-second vertical 1080 × 1920 MP4 at 30 fps with H.264 video and AAC narration. The downloaded bytes matched the saved export hash. Decoded frames showed the Moon move and the shadow reach and leave Earth. The run used simulated Gemini and local Windows speech. Live model selection remains unverified.

### Compact Video playback controls

- Moved playback controls into a single bar below the preview. The bar includes play and pause, a scrubber with elapsed and total time, mute, a playback options menu, and fullscreen. Playback speed and five-second rewind are in the options menu.
- Verified play, pause, seeking, timing, mute, speed, rewind, and Escape dismissal in Chrome using the eclipse MP4. The bar fit at 320, 390, and 1440 pixels. Headless Chrome received the fullscreen request and denied it, so entering fullscreen remains unverified. The production build, TypeScript check, and all twelve tests passed.
- Moved the Video aspect-ratio label above the preview to clear the title in the video. Chrome confirmed the label and controls stayed outside the picture at 320, 390, and 1440 pixels. The build, TypeScript check, and all twelve tests passed.

### Diagram slide clipping

- Limited the slide distance for generic diagram and process graphics to the space available inside their panels. The animation retains its approved direction and spoken cue. Existing MP4s require a new render to pick up the change.
- Rendered the DNS diagram before, during, and after the slide and checked that the label border stayed inside the panel in each frame. The production build, TypeScript check, and all thirteen tests passed.

### Storyboard duration recovery

- Create storyboard now requests one automatic correction when the generated narration falls outside the 60–120-second estimate. The correction uses the original topic and format with feedback on the measured length, within the original provider time budget. If the second estimate still falls outside the range, the UI shows the measured length and keeps the idea available for retry.
- Simulated Gemini responses for the Water Cycle confirmed recovery from 48 and 128 seconds, a single request for an in-range result, a clear failure after a second out-of-range result, and unchanged quota handling. The build, TypeScript check, and all thirteen tests passed.

### Rendering screen redesign

- Applied the desktop, mobile, and narration states from the [TeachScene AI Stitch project](https://stitch.withgoogle.com/projects/2018989880669039532). The new panel shows the live stage and percentage when known, a stage checklist, desktop scanning illustration, and a Back to My Videos action. The shared Studio header, approved storyboard link, previous export actions, and render recovery remain available.
- Chrome checks at 320, 390, and 1440 pixels used disposable render jobs. Verified determinate progress, indeterminate narration, verification, caption-only stages, attempt number, reduced motion, returning to My Videos with the render still active, opening a previous export, and navigation to the approved storyboard. The build, TypeScript check, and all thirteen tests passed.

### Narration voice picker

- Added Sarah and George as English narration choices with short Listen samples on the Storyboard screen. Sarah is the default when ElevenLabs is configured. The Windows narrator remains available. The server caches the fixed preview clip for each ElevenLabs voice until restart.
- SQLite migration 17 records the selected voice and model per approved storyboard. Rendering and retries use that voice for every spoken scene and align motion and captions from the resulting audio. Caption-only exports inherit the saved voice and reuse the original audio. Previously saved exports still use their original narrator. To choose a different narrator after approval, create a new storyboard revision.
- The configured ElevenLabs account returned audio and timing for both voices. Chrome at 320, 390, and 1440 pixels verified the default, switching voices, sample playback, and approval with George. An isolated migration preserved older exports and caption-only narrator inheritance. A simulated provider rejection followed by a retry kept George for every scene and produced a verified 66.667-second MP4 with aligned cue and caption frames. The build, TypeScript check, and all thirteen tests passed.
- ElevenLabs lists December 31, 2026 as the retirement date for these legacy voices. [ElevenLabs voice retirement notice](https://elevenlabs.io/docs/help-center/product/voices/my-voices/what-are-default-voices)

### Caption export selection

- Video follows the caption job submitted for the selected export. A successful correction pins the new MP4 so playback, download, and Continue to Share use the same version. A failed correction keeps the source selected. A manual version change takes precedence over a pending correction.
- Chrome checks with disposable SQLite job results covered the pinned return from Share, successful selection and reload, failed export, and choosing a different version during rendering. The build, TypeScript check, and all thirteen tests passed.
- Moved caption job tracking and the selected Video URL into the project editor so leaving Video for Storyboard preserves the pending selection. Disposable Chrome checks verified success and failure while Video was unmounted, a refresh of the corrected export, and a manual version change during rendering. The build, TypeScript check, and all thirteen tests passed.
- Open latest export now clears the previous preview selection after a failed video detail request. Chrome simulated a failed corrected-export detail request with a successful version list and confirmed that the player, download, and Share all point to the corrected MP4 after recovery. The build, TypeScript check, and all thirteen tests passed.

### 6 December manual QA regression

- Tested the current Studio build in Chromium against a disposable copy of the local workspace. The filled Idea and Video layouts had no horizontal overflow at 320 and 390 pixels. Verified the shared Account menu, Escape dismissal and library sign-out, applying a planning suggestion, and reusing a teaching format while keeping the new topic.
- Verified one automatic correction for a short storyboard. The eclipse correction succeeded, and a second out-of-range response kept the idea and displayed the 19.2-second estimate. The braking storyboard saved all four phases. An eclipse alignment revision preserved its phase when the fixture response omitted it and kept the other scenes intact. Played the existing vertical braking and eclipse MP4s and checked representative frames. The generic diagram slide bounds check passed in the test suite.
- Verified Sarah as the default, the Sarah and George sample controls, and the Windows option. A simulated George narration failure showed recovery. Retry kept the same voice and model, displayed attempt 2 and progress, and opened the verified video fixture.
- Verified playback, end seeking, mute, 1.5× speed, five-second rewind, fullscreen entry and exit, and Escape dismissal of playback options. Share used the exact selected export, copied and saved a caption, warned before leaving with unsaved changes, and returned to the same Video. Reload preserved the selected export.
- Verified that a caption correction completed while the storyboard was open and became the selected Video and Share export. A simulated failure kept its source and created no video. Manually selecting an older export during another caption job kept that selection after the job succeeded. Open latest export recovered from a missing pinned video and aligned playback, download and Share.
- The production build, TypeScript check and all 13 tests passed. No new defects reproduced in these checks. Gemini, ElevenLabs preview responses, and render job outcomes used fixtures. This pass did not re-encode the MP4s or verify live provider availability, Instagram OAuth or publishing. Scheduling remains future work.

### Video edit and re-render actions

- The Video dashboard shows Edit video and Re-render video. Edit video opens the storyboard used for the selected export. Creators can revise that storyboard when it uses the current saved idea, or create a fresh storyboard from the latest idea and approve it with a narrator. Caption generation remains automatic. The existing caption editing UI no longer appears in Video.
- Re-render creates a new job from the selected export’s approved storyboard and saved narrator. Progress, retry, and verification use the existing render workflow. A successful render opens the new export while keeping previous versions available. SQLite migration 18 stores re-render provenance and earlier storyboard revision ancestry.
- Disposable Chrome and SQLite checks verified the actions at 320, 390, and 1440 pixels, re-render source and voice, idempotent retry, active-render conflict, unrelated-project rejection, playback and Share selection, an earlier storyboard revision, and approval of a fresh storyboard. Gemini generation and render completion used fixtures. The production build, TypeScript check, and all thirteen tests passed.

### Render cancellation

- Added Cancel rendering to the Video progress screen. Cancellation stops queued or active narration and rendering, prevents a cancelled attempt from publishing an export, and keeps the approved storyboard and previous MP4.
- The endpoint checks project ownership and the attempt number. It saves a retryable cancellation outcome and revokes the worker claim. The worker uses the abort signal for local speech and ElevenLabs requests, and uses Remotion’s cancellation signal for encoding. [Remotion cancellation API](https://www.remotion.dev/docs/renderer/make-cancel-signal)
- In disposable Chrome and SQLite, cancelled a queued attempt and a running local Remotion encode, verified that no new MP4 was published, replayed cancellation, rejected a stale attempt, and opened the previous export. The build, TypeScript check, and all thirteen tests passed.
- Render polling now follows newer attempts of the same job and ignores stale responses. Disposable Chrome checks simulated another tab cancelling and restarting between polls. The first tab followed both a running retry and a retry that had already completed, then selected the new export for playback, download, and Share. The production build, TypeScript check, and all thirteen tests passed.
- Open previous video pins the exact earlier export and opens its preview without the render pipeline. My Videos retains the project’s recovery action. Chrome with disposable render results verified the selected video, download and Share, refresh, separate recovery, and selection after a background retry completed. The build, TypeScript check, and all thirteen tests passed.
- My Videos now gives render cards with an existing export a direct Open previous video action alongside Open recovery or View progress. Chrome verified that the library link opens the latest verified export in a clean preview, including after refresh, and that the recovery link still opens the render task. The build, TypeScript check, and all thirteen tests passed.
- Intentional cancellation now exits render progress. Video opens the previous export when one exists. A first render returns to Storyboard, where creators can choose Render again. My Videos classifies the project by its available export or saved storyboard after cancellation. Chrome verified both destinations, refresh, direct restart, and continued recovery access for an actual failure. The production build, TypeScript check, and all thirteen tests passed.
- Render recovery retries now track and select their successful export even after the project was reloaded with the source video pinned. Chrome with simulated render results confirmed that a failed retry keeps the source and a successful retry updates the Video URL, playback, download, and Share. The build, TypeScript check, and all thirteen tests passed.

### Release verification

- The project owner confirmed that code review and QA passed for the current Studio changes, including the Idea and Video updates, topic-specific motion graphics, narration selection, and render cancellation and recovery. The checks and fixture limitations are recorded above.
- Live Gemini selection for the braking and eclipse visuals and live Instagram publishing remain pending.

### Instagram connection setup

- Share shows a disabled Connect Instagram button and setup guidance when the Studio has no Meta configuration. With configuration in place, the button starts the existing Instagram authorization flow and returns to the selected export. Download MP4 and Copy caption remain available for manual posting.
- The Meta app draft uses the Instagram content-management use case. Meta requires the owner to accept its terms to create the app. The app credentials, tester setup, and public HTTPS callback are pending live verification.
- The production build, TypeScript check, and all 13 existing tests passed.

### Instagram Unified Login

- Meta linked the TeachScene AI development app to its Business Portfolio and requires Unified Login for this app. Share uses the configured Meta login dialog, exchanges the authorization code on the server, and looks up the single Instagram account the user shared. Existing Instagram Login configurations remain supported. Changing login configuration requires reconnecting.
- TypeScript, the production build, and all 13 existing tests passed. Focused checks with mocked Graph responses verified the OAuth parameters, account lookup, ambiguity handling, token expiration and encryption, and the Reel container request. Live publishing remains unverified. [Meta setup guide](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started)
- Created and verified the selected Instagram Login Compatible configuration for Reel publishing in Meta. It requests an Instagram account, `instagram_basic`, and `instagram_content_publish`, with a 60-day system-user token. The app ID, configuration ID, Graph API version, and encryption key are set in the local environment file. The Meta App Secret, HTTPS callback, tester invitation, and live authorization remain pending.

### Atlas accounts and drafts preview

- Set `TEACHSCENE_STORAGE=atlas` to run sign-up, sign-in, sessions, My Videos, and draft creation, edits, and deletion against MongoDB Atlas. The Idea screen offers Save draft in this mode. The local SQLite Studio keeps its existing Create storyboard flow.
- Atlas uses a unique normalized email, expiring sessions, owner-scoped project reads and writes, transactional draft revisions, and durable replay of project creation requests. The preview does not start the SQLite workers or open the local workspace. Existing SQLite projects were not imported.
- Live Atlas staging and isolated SQLite HTTP checks passed for sign-up, duplicate email, invalid password, session revocation, two-account isolation, concurrent create replay, concurrent draft conflicts, library search, restart persistence, direct sign-in return, and deleted-create replay. Disposable Atlas records were removed. The production build, TypeScript check, and all 13 existing tests passed. Browser verification, hosted rollout, storyboards, media storage, renders, and publishing in Atlas remain pending.

### Atlas storyboard generation and revision

- Atlas mode now uses the same **Create storyboard** and **Request a revision** actions as SQLite. It saves the source draft revision, current storyboard pointer, scene revisions, and original versions. The Atlas review screen shows storyboard actions and leaves video generation for the next milestone.
- The Atlas worker claims jobs with a lease and only commits while its claim is current. Requests with the same key replay the recorded job. Equivalent work shares an active job. A finished job for an older draft remains accessible in Earlier results. A saved newer draft or storyboard takes precedence.
- Verified live Gemini generation and a scene-only revision against Atlas staging. Both versions stayed accessible to the owner after restarting, with access denied to a second account. Simulated Gemini checks verified expired-lease recovery, one saved result, replay, and retention when the draft changes. An isolated Chrome run with simulated Gemini verified one-click generation, scene revision, reload, and **Review previous version**. Disposable staging records were cleaned up. TypeScript, the production build, and all 13 existing tests passed.

### Atlas rendering and MP4 delivery

- Atlas Studio stores render jobs and verified export metadata in MongoDB. The render worker runs Remotion outside the HTTP request. Video serves local Atlas exports from disk or redirects authorized requests to private S3 exports when a bucket is configured.
- The project owner confirmed the render and playback flow manually. FFmpeg and FFprobe can now run from PATH on Linux or be set explicitly with TEACHSCENE_FFMPEG_PATH and TEACHSCENE_FFPROBE_PATH. Hosted S3 delivery and the Linux worker still need deployment verification.

- The narration picker guards the unloaded voice catalog. An Atlas worker that loses its render claim removes its unpublished MP4 from disk or S3. The worker retains the object when it cannot confirm the database commit outcome, so a committed export stays playable.
- TypeScript, the production build, and all 13 tests passed. Focused worker checks used disposable disk files and simulated MongoDB and S3 responses to verify cleanup after a lost claim and retention after a successful commit. Hosted S3 cleanup requires the worker role to have DeleteObject permission and remains unverified.

- Atlas playback and download redirects now sign the specific S3 version whose size and checksum matched the export. An unversioned S3 export returns an artifact error and can be rendered again after enabling bucket versioning. A loopback HTTP check with mocked S3 covered replacement after verification, full and ranged redirects, HEAD, unsatisfiable ranges, checksum failure, and ownership. TypeScript, the production build, and all 13 tests passed. Live S3 delivery remains unverified.

### Atlas Share and Instagram publishing

- Share opens the selected export and stores its post caption and sharing history independently of other versions. Atlas uses revision checks for caption saves and coordinates AI caption requests across server instances.
- The Instagram worker uses Atlas for authorization state, encrypted connections, publish attempts, and status. It dispatches each confirmed Reel once across workers and uses a temporary URL for Meta to fetch the export. S3 exports use a signed S3 URL.
- Two server instances against Atlas verified conflicting caption saves, export isolation, Gemini request deduplication, one-time OAuth state, and deduplicated publication with simulated providers. The build, TypeScript check, and all 13 tests passed. Live Meta authorization, publishing, and production media delivery remain pending.

- The Instagram worker rechecks the confirmed export size and SHA-256 before creating a Reel container, then signs the specific S3 version returned by that check. Exports without a stable S3 version cannot be handed off. Atlas also deletes the specific uploaded S3 version when a render loses its claim.
- Mocked worker checks covered replacement before and after verification, unversioned objects, and disk transfer. The AWS SDK presigner included the verified version ID, and a mocked upload and delete check confirmed version-specific cleanup. TypeScript, the build, and all 13 tests passed. Live S3 and Instagram verification remain pending.

### Vercel project setup

- Created [teachscene-ai-staging](https://vercel.com/dark-specter-knight/teachscene-ai-staging) in the personal Vercel workspace. The project is empty. The GitHub link, hosted application configuration, and first deployment are pending. The signed-in Vercel workspace is on Hobby.

### 7 December manual QA regression

- Chromium used a disposable local MongoDB replica set running the Atlas code path. Verified sign-up, sign-in, rejection of the wrong password, and that a second account could not open the owner’s project. Verified that storyboard generation and a scene-only revision could be reopened, including the previous storyboard version. The SQLite smoke check also passed for sign-up, storyboard creation, and reopening from My Videos. Gemini responses were simulated.
- The Atlas worker encoded a fresh 74.24-second, 1080 × 1920 eclipse MP4 with Windows narration. It played in Chromium, and the browser download matched the stored video’s SHA-256. Edit video opened the source storyboard. Cancelling a first render returned to the saved storyboard, and cancelling an active re-render kept the prior export available through refresh. A subsequent full re-render selected a new export and kept the prior version available with its own caption and sharing history.
- Share applied an AI caption suggestion, saved a caption, and detected a competing save in a second tab. Simulated Meta Unified Login returned to the same export and kept its draft after cancellation and successful connection. A simulated Reel reached Published and received the verified MP4 bytes and AI disclosure. The unconfigured Share screen displayed setup guidance and kept manual sharing available.
- The S3 simulator served the verified object version through signed playback and download redirects and delivered it to the Meta simulator. A ranged request returned 206, a checksum mismatch returned 409 without a redirect, and a signed-out media request returned 401. An OAuth replay was rejected, and publishing with the same request key returned the same job. Video and Share fit at 390 pixels without horizontal overflow.
- The production build, TypeScript check, and all 13 tests passed. No new defects reproduced in the checked flows. The run used local MongoDB and simulated Gemini, S3, and Meta. Live Atlas and AWS infrastructure, real Instagram publishing, and hosted deployment were outside this run.

### Atlas Studio release sign-off

- On 7 December 2026, the project owner confirmed that QA and code review passed for the Atlas Studio changes, including rendering, S3 playback and download, Share, and the Instagram handoff. The live S3 and Instagram checks remain part of production verification.

### Production hosting preparation

- The Node server supports the hosting provider's port and a configured public HTTPS origin. It validates the proxy Host header against an allowlist and uses the public origin for session cookies and write requests. The default local startup stays on loopback.
- TypeScript, the production build, and all 13 tests passed. HTTP checks with disposable SQLite databases verified local and simulated hosted sign-up, sign-in, sign-out, session cookies, project creation, and rejection of foreign origins and hosts. Live proxy behavior and the Vercel rewrite are pending until the backend has a public URL.

- Added a Linux container build for the web server and its existing workers. The image includes Chromium, FFmpeg, FFprobe and a rendering font, runs as a non-root user, and excludes local environment files from the build context. Cloud image build and the public URL remain to be verified.

- Render built and deployed the Linux container for the Node app and its workers. [Render backend](https://teachscene-ai.onrender.com/)
- The GitHub main branch deploys the public Vercel project, which forwards the homepage and application routes to Render. The public HTTPS smoke check passed for homepage and asset delivery, health, the private Studio redirect, rejection of foreign origins, disposable sign-up, Secure cookies, and sign-out. [Public TeachScene AI](https://teach-scene-ai.vercel.app/)
- The hosted service uses temporary SQLite on Render Free. The production Atlas database, private versioned S3 bucket, and live AI and Meta provider configuration are deferred. Production rendering and publishing still require a hosted end-to-end check.

### Production Atlas verified on 8 December 2026

- Render started in Atlas mode using the production database teachscene_prod. A disposable account created a project through the public Vercel URL and reopened it after signing out and back in. A second account received 404 for that project.
- Render recorded a controlled restart and logged Atlas startup from a new instance. The same disposable account signed in again and reopened the identical saved project. Production S3, AI provider configuration, and Instagram remain pending.

### Public Studio dashboard build fix

- Live browser QA reproduced a blank My Videos page after a successful sign-up. The browser bundle threw React is not defined because the Docker context omitted tsconfig.json and esbuild used the classic JSX transform.
- The Docker build now copies the shared TypeScript config before compiling the Studio so the React JSX runtime is bundled.
- Render deployed commit b7f01a7. On the public Vercel URL, browser checks passed for new sign-up, sign-out, rejection of a wrong password, sign-in with an existing Atlas account, My Videos rendering, and opening the new-project editor. Typechecking, the production build, and all 13 tests passed. A bundle comparison reproduced the unbound React reference without tsconfig.json.

### Production S3 bucket

- Created teachscene-ai-prod-media-7f3c9a in us-east-1. The S3 console confirmed Bucket Versioning is enabled, Block Public Access is on, and SSE-S3 encryption is active.
- Created the programmatic IAM user teachscene-render-s3 with one policy scoped to teachscene/video/ in this bucket. It can upload, read, and clean up objects and object versions under that prefix. AWS credential entry in Render and the live upload and download check are pending.

### Render-configurable narration voices

- The Studio loads up to five ElevenLabs voice choices from **TEACHSCENE_VOICE_1** through **TEACHSCENE_VOICE_5**. Each slot holds a display name and voice ID separated by a pipe. The first valid slot is the default. See the [configuration guide](../README.md#configure-studio-narration-voices).
- New approvals snapshot the voice ID, model, and display name. Existing jobs and exports keep their original narration settings. Replacing an ID makes stale selections unavailable. SQLite migration 19 preserves render history and accepts custom presets. Atlas uses its existing render settings snapshot.
- TypeScript, the production build, and all 13 tests passed. Focused checks verified the configured order, skipped invalid and duplicate entries, preview routing with a mocked provider, rejection of a stale selection, and preservation of SQLite version 18 render and export references. Live voice playback is pending.

### Azure Speech narration in Studio

- A configured Azure Speech resource makes Neerja and Prabhat available for new approvals, with Neerja as the default. Previews and rendering share the provider configuration. Azure word boundaries feed the existing caption and motion timeline.
- Studio approvals save the provider and voice with the job. Previous ElevenLabs approvals and re-renders keep their stored voice and provider. The server loads credentials from the environment.
- TypeScript, the production build, and all 13 tests passed. A mocked Azure SDK check verified the two catalog voices, WAV previews, cancellation, timing through a four-scene storyboard, and compatibility with saved ElevenLabs settings.
- Deployment setup and a live water-cycle export remain pending. See the [configuration guide](../README.md#configure-studio-narration-voices).

### Studio header spacing

- Increased the desktop gap between My Videos, Templates, and Settings to 32 px. On narrow screens, the gap scales between 18 px and 24 px. The build passed and the compiled stylesheet contains both spacing rules.

- Added small outline icons to the Templates and Settings header links, matching My Videos. The header links can wrap on narrow screens. TypeScript and the build passed.

### Homepage FAQ

- Updated the answers for topic entry, storyboard revisions, voice selection, templates and MP4 export. The FAQ now uses native accordion cards with one expanded answer at a time. The build passed, and the generated HTML and CSS contained the accordion group, initial expanded item and keyboard focus styling.

### Narration recovery

- Failed narration attempts offer **Change narrator** and **Retry with this voice**. The retry keeps the approved storyboard and uses the newly selected voice. The original **Retry render** action keeps the saved voice.
- Narration failures show quota, credentials, voice availability, rate limit, or access guidance when the provider supplies a recognized error. The error screen uses Studio messages.
- TypeScript, the build, and all 13 tests passed. An isolated local SQLite project returned a simulated quota failure, then accepted a Windows narrator retry for the same job and storyboard. Repeated requests replayed safely and stale attempts were rejected. All four motion cues aligned with their captions in the Windows render timeline. The retry completed a verified 84.5-second MP4, and a byte-range request returned the video.

### Share screen redesign

- Applied the [Stitch Share design](https://stitch.withgoogle.com/projects/2018989880669039532?screen=dede43f9e16a402a9d6acda3cfb17c84) with a larger vertical preview, separate export details, a revised caption composer, and a header action to return to the selected video. The Studio uses its existing navigation and typography.
- TypeScript, the build, and all 13 tests passed. A local Chromium check verified the export preview, caption saving, the unsaved-changes confirmation, and return navigation. The layout stacked without horizontal overflow at 390 and 320 pixels. Live Instagram publishing was outside this check.

### Idea planning chatbot redesign

- Applied the [Stitch planning panel](https://stitch.withgoogle.com/projects/2018989880669039532?screen=a7567d4acb4f4f16b3d5b5041efc5964) with segmented tabs, a rounded composer, and editable quick prompts for a hook, analogy, or pacing.
- TypeScript, the build, and all 13 tests passed. Local Chrome verification covered prompt autofill, keyboard tab navigation, draft retention, and layout at desktop, 390 px, and 320 px. Live AI replies and microphone permissions were outside this check.

- Enlarged the planning message field to use the available vertical space, with a smaller increase on phones. The build passed. Local Chrome measured 260 px and 198 px at desktop sizes and 136 px at 390 px and 320 px widths.

### Simplified Studio navigation

- My Videos is the main Studio navigation link. Template selection is available through **Use a format** on the Idea page. Templates and Settings are hidden from the header and Account menu, and their direct URLs still work.
- TypeScript, the build, and local Chrome checks passed. Chrome verified My Videos, Sign out, the Idea format picker, the 320 px layout, and both bookmarked routes.

### Paper bridge motion graphics

- Added a dedicated paper bridge illustration for matching topics. The original storyboard now renders book supports, the sheet folding into a zigzag, coins loading the bridge, and a side-by-side comparison. The animation uses the saved narration cues. Topics without a dedicated illustration still use the existing storyboard graphics.

- TypeScript, the production build, and all 13 tests passed. Re-rendered the reported Paper Bridge Challenge locally with its original audio, captions, and timeline. The verified 93.909-second MP4 is 1080 x 1920 at 30 fps with H.264 video and AAC audio. Inspected six decoded frames before and after the three motion cues. Production deployment was outside this check.

### Paper-bridge exports and planning prompts

- A paper-bridge animation now requires an explicit visual type and phase in the approved storyboard. Diagram and process scenes keep their labels and planned motion on paper-bridge projects. Existing storyboards can be revised to select the bridge animation, then rendered again.
- Quick prompts fill an empty planning field immediately and ask before replacing an unsent message. Cancelling preserves the draft.
- TypeScript, the production build, and all 14 tests passed. Simulated Gemini and component checks covered bridge generation, phase preservation during revision, renderer selection, and both outcomes of the prompt confirmation. Live Gemini selection and a newly encoded MP4 were outside these checks.

### Paper-bridge loads and format reuse FAQ

- Paper-bridge illustrations now animate load arrows with the saved cue. The storyboard prompt directs scenes with exact coin counts, measured results, or differing loads to labeled diagrams or processes. Existing MP4s need a new render to show the arrows.
- The homepage FAQ now states that format reuse is available in local Studio.
- Static React rendering verified the load indicators before and after the cue, and focused checks verified the storyboard prompt and FAQ copy. TypeScript, the production build, and all 15 tests passed. Live storyboard generation and MP4 re-encoding were outside this check.

### Bridge measurement labels and illustration rotation

- Storyboard generation accepts labeled diagrams and processes for exact paper-bridge counts and measurements. Visual repair keeps scenes that already have usable labels, and the export input retains those labels.
- The export renderer uses a constant scale for each rotating object so its full turn fits inside the illustration frame. Saved illustrations use the same fit when rendered again.
- TypeScript, the production build, and all 16 tests passed. A mocked Gemini check verified exact coin counts through storyboard generation and export input. A regression test checked a wide rectangle and an offset stroked line throughout full rotations. Live Gemini and MP4 encoding were outside these checks.

### Topic-driven animated illustrations

- New storyboards generate topic-specific animated objects by default. Gemini plans the lesson and draws its scenes in separate steps. Remotion starts each movement on a narration cue. The optional explanation can request a daylight, blueprint, or studio look.

- Live Gemini generated distinct elevator and camera illustrations. Remotion preview frames showed changes in the graphics around their cues with simulated narration timing. Some live requests still exceeded the narration limits. Full voiced MP4 encoding and deployment were outside this check.

- TypeScript, the production build, and all 16 tests passed.

### Measurement label repair and connected motion

- New storyboard diagrams and processes with missing or invalid labels get a label-only repair based on the narration. Their visual type, motion, and cue are preserved. If suitable labels are still missing after repair, generation returns a retryable error.
- Generated shapes with matching movement and delay share a frame fit. Their relative positions stay fixed at the start and throughout the move.
- TypeScript, the production build, and all 17 tests passed. Mocked Gemini checks covered repair through export input and rejection of unusable labels. The motion regression test covered a shared move with an out-of-frame destination and one with an out-of-frame starting position. Live Gemini and MP4 encoding were outside these checks.

### Bridge measurement validation and motion preview

- Storyboard generation checks that bridge diagram and process labels preserve the narrated counts and measurement units it recognizes. Spoken numbers and common unit abbreviations match their numeric equivalents. Missing, changed, or added recognized measurements trigger label repair or a retryable generation error.
- Illustrated scenes show a playable, scrubbable motion preview in storyboard review. The preview draws the saved scene with the same SVG and movement functions as the export. Preview timing starts at the motion cue and runs without narration.
- TypeScript, the production build, and all 19 tests passed. Mocked Gemini checks verified that counts and units reach the export input and that missing counts and changed units are rejected. A local headless Chrome check verified playback and scrubbing before approval, including a scene where the graphic moved down while its description said it moved up. Live Gemini and full MP4 encoding were outside these checks.

### Bridge measurement assignments and late-motion cues

- Bridge label validation keeps recognized measurements attached to the bridge named in the narration. It compares both endpoints and their units for supported range forms, including spoken “between” and “from” phrases and dash-separated labels. Swapped bridge loads and ranges reduced to one value fail validation.
- The illustrated-scene preview uses the estimated narration time remaining after the cue. Review flags scenes with less than one second of estimated motion time. The estimate uses the cue’s word position. The export uses actual speech alignment.
- TypeScript, the production build, and all 22 tests passed. Mocked Gemini checks covered correct, swapped, and incomplete measurement labels through storyboard generation and export input. Headless Chrome verified the late-cue warning, playback, and scrubbing on the approval screen. Live Gemini and newly encoded MP4s were outside these checks.

### Revised bridge labels and omitted units

- Revising the narration or labels of a bridge diagram or process now revalidates the measurements and repairs stale labels before export. A revision with labels that still conflict after repair returns a retryable error.
- Within a comparison, a bridge count or range with an omitted unit can borrow the stated unit from another named bridge when the unit is unambiguous. Each value remains attached to the bridge it describes.
- TypeScript, the production build, and all 23 tests passed. Mocked Gemini checks covered inherited label repair, rejection of incorrect label-only revisions, and an unrelated edit that needed no repair. Live Gemini and newly encoded MP4s were outside these checks.

### Numbered bridges and matching measurement clauses

- Bridge labels use the same identity for spoken and written numbers, including compound names such as Bridge Twenty-Three and Bridge 23. A hyphenated spoken number is treated as one value.
- Omitted units are inferred from matching, recognized measurement clauses. A load comparison keeps its coin count when the same narration also describes a bend in centimeters. Figure, diagram, and similar reference numbers are excluded from inference.
- TypeScript, the production build, and all 26 tests passed. Mocked Gemini checks confirmed the correct labels reached the export input and that swapped bridge loads, missing counts, and invented figure loads were rejected. Live Gemini and newly encoded MP4s were outside these checks.

### Ordered bridge comparisons and signed measurements

- Bridge validation pairs recognized bridge names with values in the stated order for “respectively” comparisons. A common unit can be shared across the matched list when the unit is unambiguous.
- A dash after a numbered bridge label separates the identifier from its count. Written and spoken signs are retained in individual measurements and range bounds.
- TypeScript, the production build, and all 29 tests passed. Mocked Gemini checks verified ordered values, dash-separated labels, and signed deflections in the export input and rejected mismatched repairs. Live Gemini and MP4 encoding were outside these checks.

### Structured bridge measurements

- New and revised bridge measurement scenes store bridge IDs, signed values or ranges, and units in `visual.parameters.bridgeMeasurements`. Storyboard review and export derive labels from those records. Generation and revision repair the records directly when recognized narration disagrees or records are missing.
- The narration check recognizes shared numbered names in ordered comparisons, including “Bridges One and Two.” Legacy label validation handles spaced dashes after unnumbered bridge names while retaining attached minus signs.
- Earlier saved storyboards continue to render their saved labels. A revision that changes a recognized measurement can promote the scene to structured data. Qualitative bridge demonstrations keep their existing animation.
- TypeScript, the production build, and all 33 tests passed. Mocked Gemini checks covered generation, measurement repair, a signed range, revision, JSON round-tripping, and legacy export input. Headless Chrome verified that review displays labels from structured facts. Narration is still authored prose, and its automatic consistency check covers recognized wording. Live Gemini and full MP4 encoding were outside these checks.

### Bridge measurement kinds and narration edits

- Bridge scene revisions revalidate recognized measurements against the edited narration. When the narration changes and contains no recognized measurement, the revision clears the old measurement records and their labels.
- New or revised measurement records use a kind such as load, span, or deflection. Review and export generate distinct labels for different kinds. Earlier saved versions without kinds retain their display until revised.
- Exact narrated loads can use the unnamed bridge ID and render with a derived label. Qualitative demonstrations with book supports alone keep the bridge animation.
- TypeScript, the production build, and all 35 tests passed. Mocked Gemini checks verified clearing, repair, kind validation, and unnamed loads through export input. Headless Chrome verified distinct span and deflection labels in review. Live Gemini and MP4 encoding were outside these checks.

### 11 December 2026 release handoff

- This release includes topic-driven animated illustrations, narration-synced motion, storyboard previews, structured bridge measurements, and the Studio improvements documented above.
- TypeScript, the production build, and all 35 tests passed before the GitHub push. The deployed browser flow and a full narrated MP4 for a newly generated topic are pending verification.

### Gemini storyboard schema recovery

- The general storyboard request uses a smaller response schema. A dedicated request extracts bridge measurements from narration when needed. New non-bridge diagram scenes go through illustration generation, and rejected layouts can retry with rectangles and ellipses.
- Reproduced Gemini’s schema rejection with the zipper prompt. After the change, live Gemini returned four validated blueprint scenes. A mocked bridge request preserved both exact coin counts. TypeScript, the production build, and all 35 tests passed. Full video export and deployment were outside this check.

### Local motion scene recovery (2026-12-13)
- Reproduced the hydraulic lift failure with live Gemini. A static drawing remained static on redraw, and a platform near the canvas edge lost its upward motion during fitting.
- When clamping eliminates motion, try shifting the whole illustration to fit both endpoints. Retry static scenes first, then reveal valid layers in sequence if no usable redraw arrives. The storyboard describes the reveal. Invalid artwork still fails validation.
- A live rerun returned four validated illustrated scenes. Typecheck, production build and 37 tests passed, including lift geometry and staged reveals. Narration, MP4 playback and deployment remain unverified for this change.

### Local animation library and synchronized lessons (2026-12-13)
- Added four title-matched lesson families with 16 shots for hydraulic car lifts, the water cycle, DNS and compound interest. Gemini chooses the action or a custom drawing for each scene. Preview and export share SVG graphics, with timing based on the approved speech cue. Preview duration is estimated until narration is recorded.
- Added nine reusable shapes for custom illustrations. Existing approved storyboards and exports remain unchanged. To use new visuals in an existing project choose Edit video, Create new storyboard, review motion, then approve a new export.
- Live Gemini checks covered the four subjects, a scoped lift narration revision, and a general gear example. Checked vertical stills for water, DNS and interest. Rendered an isolated narrated hydraulic lift test with a fixed script and Windows voice at artifacts/lift-final-20261213/video.mp4 (75.115 s, 1080 x 1920, 30 fps, H.264/AAC). Inspected frames at 5, 31, 56 and 72 seconds locally. Typecheck, production build, 41 tests and local health check passed.
- Limits: other titles still use the general illustration path or existing specialist scenes. No full video check for the other topics or listening review. No production deployment.

### Animation review corrections (2026-12-13)
- Reject unsupported revision shot names and changed motion that would silently inherit an old named animation. Limit Gemini's revision choices to the lesson's own shots and custom.
- Reserve fixed compound-interest coin stacks for qualitative scenes. Detected numerical examples request a custom drawing. Saved conflicting presets are blocked on approval with revision guidance. Quantity detection is conservative and cannot verify every custom drawing.
- Changed the input rod and piston travel to preserve the 3:1 displacement ratio and maintain at least nine SVG units of clearance above the opening.
- Passed typecheck, production build, all 41 tests and whitespace checks. Mocked generation and revision checks covered invalid shots, lowering, and spoken and numeric amounts. Inspected Remotion stills at frames 150 and 1733. No new full MP4, live Gemini call, browser session or deployment for these corrections.

### Cross-scene animation review (2026-12-13)
- An incidental bridge reference now allows a valid named shot. Paper bridge visuals and resolved measurement diagrams retain their own rendering paths.
- A quantity in the title or any scene excludes fixed compound-interest stacks across the storyboard. Scoped revisions replace affected preset visuals with custom illustrations while preserving narration. The drawing request includes the whole lesson for balance continuity. Approval rejects stale mixed boards.
- Reproduced both failures with mocked revisions. Verified that lowering onto a bridge exports the lower shot and that a three-coin deposit reaches the redraw of the three later shots. All 41 tests, typecheck, production build and whitespace checks passed. Custom artwork still needs visual review for numerical accuracy. No live Gemini or new MP4 run for this change.

### Repeated balance revisions (2026-12-13)
- Saved compound-interest redraws now carry a balance dependency marker. A change to detected amounts refreshes inherited dependent drawings from that scene onward, including older coin illustrations. Existing exports remain unchanged.
- Detection now checks financial contexts such as currency, coin counts and rates. Ordinary wording like "One important idea is patience" no longer prompts a redraw.
- Mocked revisions reproduced both failures before the fix. Verified 3/4/4/5 to 6/7/7/8 coins after save and reload, older unmarked stacks, non-coin redraws and unchanged artwork for prose edits. All 42 tests, production build, typecheck and whitespace checks passed. English amount detection is heuristic and generated counts still need visual review. No live Gemini call or MP4 render for this correction.

### Local Kokoro narration (13 December 2026)
- Installed kokoro-js 1.2.1 and the quantized Kokoro-82M v1.0 ONNX model in ignored artifacts/kokoro. Set TEACHSCENE_LOCAL_KOKORO=true in the local .env only. Local SQLite Studio offers five female and five male US/UK voices plus Windows narrator. Heart is the default. The picker, Listen samples and render worker use the selected model voice. Hosted and Atlas catalogs are unchanged.
- Reinstall from the repository root with `npm.cmd install --prefix artifacts/kokoro kokoro-js@1.2.1`, then run the following once from artifacts/kokoro to populate the cache. Runtime disables remote model loading.
  ```powershell
  node --input-type=module -e "import {KokoroTTS} from 'kokoro-js'; await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{dtype:'q8',device:'cpu'})"
  ```
- Verified typecheck, build and 44 tests. All ten previews produced nonempty WAV audio. An isolated authenticated Studio returned 11 choices and HTTP 200 audio/wav for Heart. Four water-cycle scenes with Heart passed timeline validation (60.2 seconds, 21 captions). Port 3000 restarted healthy.
- Word times within each sentence or long sentence chunk are estimated from its measured audio length. Manual listening, motion sync review and a full MP4 render remain pending. CPU synthesis can take longer than playback. No production deployment.

### Browser Kokoro narration for Atlas (13 December 2026)
- Implemented locally. In Atlas mode the picker offers ten Kokoro voices. Listen and narration run in a browser worker without a speech API key. The existing SQLite setup continues to use local Node Kokoro.
- Keep the project open during speech generation. The first load downloads the model (about 92 MB) and WebAssembly runtime. Reopening the project can resume at the first missing sentence within the 30-minute inactivity window. After upload the server times captions against measured audio lengths and renders the MP4. Hosted rendering uses one concurrent frame to limit memory use.
- Isolated local checks covered account access, origin checks, malformed uploads, duplicate delivery, cancellation and a stale attempt after retry. The server checks audio size and order but cannot verify the words spoken in browser-supplied audio.
- Browser QA used a disposable MongoDB replica set, a prepared storyboard and disk storage. The direct model download was too slow for the initial test, so the completed run used a local mirror of the same model and voice files. Heart preview decoded successfully. Refresh after two sentences resumed upload and all 15 sentences reached the renderer. The job succeeded and cleared the staged audio. ffprobe confirmed 69.85 seconds of 1080 × 1920 H.264 video at 30 fps with AAC audio. Typechecking, production build and all 45 tests passed.
- Pending before production sign-off — test the Docker build, first download over the public network, Render memory on the 512 MB instance, private S3 playback and download. No production settings were changed.

### Atlas render queue after browser narration (13 December 2026)
- Reproduced repeated queue errors on a disposable MongoDB replica set. Browser narration already sets the project to rendering. A matching update can leave that value unchanged, so the worker now checks matchedCount against both the project ID and active render ID. Logs distinguish a missing claim from database error types.
- Verified a superseded claim rolls back. After restoring the matching claim, the same queued job reached MP4 rendering on attempt one without resubmission. Cancelled the synthetic audio test there and verified cleanup. TypeScript, production build and all 47 tests passed.
- Still pending on Render — confirm the original job advances after deployment and verify the finished MP4. This local queue check did not measure hosted encoding speed.

### Hosted render diagnostics (13 December 2026)
- The Atlas worker logs phases, elapsed seconds, progress, exit code or signal, server RSS and available Linux cgroup counters. Only fixed error categories from the last 8 KiB of tool output are logged. Raw error text stays private.
- TypeScript, production build and all 49 tests passed. An isolated local MongoDB job with an invalid browser executable reported Chromium failure during composition selection, exit 1. Public verification pending.

### Prepare Remotion during deployment (13 December 2026)
- Live attempt 4 on 326214d completed Kokoro narration and timing. The worker reported a memory failure and SIGABRT during bundling at 166 seconds, before rendering any frames. Container peak was 400 MiB of 512 MiB with zero reported OOM kills.
- Docker now bundles shared animation code at build time. Each hosted render stages its own copy and private audio under the job directory. Hosted encoding runs separately from frame generation with a single frame worker. Local development keeps on-demand bundling.
- TypeScript, app and bundle builds and 49 tests passed. A local one-second render from the prebuilt bundle produced 1080 × 1920 H.264 with AAC and left the shared bundle free of test audio. A full public retry is pending.

## What we’ll build next
| Order | Milestone | Completion check |
| --- | --- | --- |
| 1 | Production MongoDB Atlas, verified | A disposable account and project survived a Render restart. A second account received 404 for the owner’s project. |
| 2 | Private S3 and production rendering | Verify the private versioned bucket and browser Kokoro narration on Render. From the public Studio, create and revise a storyboard, pick a voice, render a video, play and download the same verified MP4, and confirm it remains available after a restart. |
| 3 | Live Instagram verification | Register the production HTTPS callback in Meta. Connect the tester account, publish one controlled Reel, and check the selected export, post caption, AI disclosure, sharing history, and reconnect behavior. |
| 4 | Publishing schedules | Add schedule, reschedule, and cancel actions after the live Reel succeeds. Verify time-zone handling and that a worker restart cannot publish the same scheduled post twice. |

## 13 December 2026 — Public render follow-up

On release `0613ae2`, solar eclipse attempt 5 completed browser speech and reached encoding after 22 seconds. The last worker sample showed 70% at 1,801 seconds. Render Events reported memory exhaustion above 512 MB and a restart at 11:46 PM IST. The approved storyboard was still accessible. No successful public MP4 was verified.

## 14 December 2026 — Documentation handover

Reorganized [status](PROJECT-STATUS.md), [agent instructions](../AGENTS.md) and [setup](../README.md). Preserved the old record, added [decisions](ARCHITECTURE-DECISIONS.md) and a [V1 and V2 roadmap](ROADMAP.md), and allowed the three new documents in Git. Verified 72 local references, the full previous status against Git, Git eligibility and whitespace. No runtime changes. Next task is a local browser export experiment after the owner requests implementation.

## 14 December 2026 — Local browser MP4 prototype

- Added [the isolated preview](../scripts/browser-export/server.mjs), lesson fixtures, [Kokoro preparation](../scripts/browser-export/prepare.mjs), [browser export](../scripts/browser-export/client.jsx) and [Chrome checks](../scripts/browser-export/check.mjs). Pinned Remotion web renderer and media 4.0.548 and Playwright Core 1.66.0. The shared custom composition accepts an audio component override. Server rendering keeps the original default.
- Both four-scene fixtures use scene_1 through scene_4 and cached Kokoro Heart. Eclipse has 1,996 frames with motion cues at 0, 480, 957 and 1,489. Lift has 1,968 frames with cues at 109, 480, 1,010 and 1,523. The local references use the same WAVs and timelines. The browser exports were made with external requests blocked, including a usage reporting request. No customer account or live provider was used.
- Windows desktop, headless Chrome 158, 12 logical processors reported. First observed runs after preparing speech were 50.0 s and 49.9 s for eclipse at 1080p and 720p, and 90.0 s and 80.4 s for lift. Other local work including reference renders overlapped some runs. Sampled browser JS heap reached about 57 MiB, excluding native codec, GPU and other process memory. These are observations on one machine, not capacity estimates.
- Chrome decoded and sought through the MP4s. Cancellation preserved the previous preview, simulated missing WebCodecs produced guidance, and refreshing during export warned before discarding tab state. The 390 px viewport fit without horizontal overflow. The browser omitted the original CSS radial gradient, so the preview uses an SVG backdrop. Sampled text, moving shadow, pistons and car appeared in the expected scenes. Panel corners have minor rasterization differences.
- Typecheck, app build, 49 tests and the full Chrome check passed. FFprobe confirmed H.264 at 30 fps and AAC for both 1080 × 1920 and 720 × 1280. Eclipse ran 66.539 s (14.2 and 9.3 MB) and lift ran 65.600 s (28.0 and 13.8 MB). Audio envelope checks found no offset at 5 ms resolution. Compared sampled frames against the local server renders. Cold load and total memory were not benchmarked.
- Pending review before any integration — real mobile and non-Chrome devices, background tab suspension, in-browser speech combined with export, authenticated uploads and production verification. No change to the live rendering architecture.

## 14 December 2026 — Browser rendering in local Studio

- Reviewed both Chrome exports against local server reference frames. The eclipse shadow crosses Earth and clears it. The lift raises and lowers the car with the pistons. The slight difference in panel corners remains.
- Added an opt-in, loopback-only path. [Studio](../app/render-progress.tsx) watches the active attempt. [The browser client](../app/browser-export.ts) uses a tab lock and the [shared encoder](../app/browser-encoder.jsx). [The transfer route](../app/browser-transfer.ts) checks ownership via project routes, attempt, origin, length (128 MiB maximum) and SHA-256 before handing the file to the [worker](../prototype/render-worker.mjs) for verification. SQLite and Atlas have worker hooks. No production activation.
- In an isolated SQLite workspace on Windows, Chrome 158 approved a seeded eclipse storyboard, used fresh local Kokoro Heart narration and uploaded a 14,223,405-byte MP4. Checked 1080 × 1920 H.264/AAC, 30 fps, sampled frames and decoded audio. Four scene envelopes matched source WAVs at zero measured lag in 5 ms windows. Download and stream hashes matched. Share kept the verified ID after reload. A second account could not read the timeline or MP4. Stale attempt, short upload, incorrect checksum and duplicate completion were rejected.
- A second Chrome run confirmed WAV byte ranges, restarting encoding after refresh and cancelling a subsequent re-render without changing the verified download. Signed-out timeline requests returned 401.
- Typecheck, build, 49 tests and standalone quick Chrome checks passed. [Repeat the integrated test](../scripts/browser-export/studio-check.mjs) with the [local instructions](../README.md#browser-rendering-in-local-studio).
- Next, exercise browser speech and encoding together in a separate local Atlas development workspace. Test interrupted uploads, cleanup, multi-tab contention and actual device limits before any hosted rollout. A matching checksum confirms transfer integrity, not visual equivalence. Public hosting still needs an upload strategy for large files, validation of untrusted media, licensing review and durable job coordination across instances.

## 14 December 2026 - Combined Atlas browser check

Run npm.cmd run browser:atlas-check after building with local Kokoro assets and Atlas settings. The test uses random QA collections in the configured database, a seeded eclipse storyboard, local HTTP model files, real browser WASM narration and disk media. Chrome resumed at segment 2 of 15 after reload. The saved 14,282,654-byte H.264/AAC MP4 had 1,996 frames at 1080 x 1920, 30 fps. Independent Chrome playback, seeking and audio energy checks passed. The original terminal result was lost, so final Share, cancellation and checksum assertions are unconfirmed. Confirmed zero remaining collections for this run. Typecheck, build and 49 tests passed. No public deployment, S3 or live CDN test.

## 14 December 2026 - Animation panel corners

Moved the animation outline into a separate SVG in prototype/custom-video.jsx. Inspected the original Atlas eclipse and corrected Chrome export. Local eclipse and lift clip checks, full 1,996-frame eclipse export, typecheck, build and 49 tests passed. Original exports remain unchanged. Next, check the local Studio manually.

## 14 December 2026 - GitHub release preparation

The shared composition uses an SVG outline above the clipped artwork. At 24 seconds the full 1,996-frame local eclipse export showed continuous corners. The browser encoder remains local only. Hosted smoke checks reached Render health and signed-out media protection. Vercel Authentication prevented the public workflow check. Confirm deployment and a private S3 round trip before marking hosted delivery complete.

## 14 December 2026 - Hosted browser encoding

Enabled the hosted Atlas and S3 path in code. Added sequential 2 MiB requests, final SHA-256 validation, MP4 probing and S3 version checks. Local Chrome with prepared speech and simulated worker exported a 13,605,893-byte 66.54-second 1080 x 1920 H.264/AAC eclipse in seven requests. Tested rollback, interrupted transfer restart, invalid offset, bad checksum and duplicate rejection. No live S3, Vercel, Render or deployment verification. Next verify private S3 with the scoped identity.

## 14 December 2026 - Share history and reposts (local)

Updated app/instagram-panel.tsx, post-composer.tsx, instagram-types.ts, instagram-routes.ts, instagram-store.ts, projects.ts and atlas-instagram.ts. Removed automatic heading focus. Reposts use the selected export and editable draft with explicit review. Completed and failed entries can be hidden from history. The underlying records remain for retry protection. No Instagram deletion or scheduling.
Typecheck, build, 50 tests including prototype/instagram-history.test.mjs (isolated SQLite), and whitespace checks passed. Next verify the Share UI and Atlas with test data before deployment. No browser, live Atlas or Instagram publication test in this change.

## 14 December 2026 - Narrator names

Local app/narration-voices.ts and app/render-types.ts now display names without Kokoro, region or gender suffixes. Typecheck, build, 50 tests and saved-label checks passed. Next verify the picker and an existing export in the browser. No deployment.

## 14 December 2026 - Track timing verification

Local prototype/media.mjs checks each stream against the timeline. In prototype/media-verification.test.mjs four truncated or delayed audio/video fixtures passed verification before the fix and were rejected afterward. The complete demo passed. Typecheck, build and 55 tests passed. No deployment. Next verify a fresh hosted export after deployment.

## 14 December 2026 - Browser export queue and revision fixes (local)

- app/atlas-renders.ts, app/browser-transfer.ts and prototype/render-worker.mjs separate preparation and verification. Waiting uploads retain attempt-specific temporary files on one host until completion, cancellation or expiry. A host restart may require retrying.
- app/render-store.ts, app/project-routes.ts, app/idea-editor.tsx, app/narration-picker.tsx, app/render-progress.tsx and app/video-preview.tsx add scene-specific Kokoro checks and narrator selection for older exports and retryable failures.
- app/coin-ledger.ts, app/storyboard-generator.ts, app/storyboard-types.ts and prototype/lesson-motion.mjs track starting balances, operations, amounts and results for supported whole-coin examples.
- Typecheck, build and 58 tests passed. prototype/atlas-browser-queue.test.mjs exercised two projects with mocked MongoDB, real preparation, a demo MP4 upload and verification. prototype/lesson-motion.test.mjs covered mocked revisions changing the operation and amount.
- Next, check two Chrome sessions with live Atlas and private S3, legacy voice selection and audible output. No public deployment.

## 14 December 2026 - Export recovery and storage (local)

- app/atlas-renders.ts checks expired leases independently. app/atlas-media.ts, app/video-routes.ts, app/instagram-routes.ts and app/instagram-worker.ts use the stored S3 version ID. Older records still verify the current object against the original checksum.
- app/browser-export.ts, app/browser-transfer.ts and app/render-progress.tsx resume from acknowledged bytes using a cached MP4 and checksum. Completed uploads and observed terminal jobs clear the cache. Abandoned entries expire after 30 minutes and are pruned on the next export. Storage eviction or loss of the server session limits recovery.
- prototype/media.mjs and app/render-store.ts clean per-attempt composition copies, including forced worker termination.
- Typecheck, build and 62 tests passed, including prototype/atlas-browser-queue.test.mjs and prototype/media-verification.test.mjs. Browser storage, MongoDB and S3 were simulated. Next, interrupt an upload in Chrome and verify playback with a versioned test bucket. No deployment.

## 14 December 2026 - Atlas Idea tools

- app/atlas-planning.ts, app/planning-store.ts and app/server.ts add a leased MongoDB planning queue, per-project history, replay protection and the shared Gemini prompt.
- app/atlas-workspace.ts, app/projects.ts and app/teaching-format.ts enable the existing Idea panel and save the selected teaching beats with the draft. app/project-routes.ts and app/video-routes.ts distinguish storage explicitly. No UI redesign.
- README.md describes the flow. Run node scripts/check-atlas-ideas.mjs --chrome with mongod and Chrome installed. Local replica set and Chrome checks passed for planning, simulated dictation, concurrent retries, revision conflicts, account isolation, formats and deleted sources. Gemini was simulated.
- Next, verify the hosted Idea page with real Gemini and browser microphone permission after an authorized deployment. No live Atlas changes or deployment.

## 14 December 2026 - Pre-push review

- app/coin-ledger.ts and app/storyboard-generator.ts reject invalid coin balances. app/browser-transfer.ts resets a mismatched partial upload. Regression coverage lives in prototype/lesson-motion.test.mjs and prototype/atlas-browser-queue.test.mjs.
- Local typecheck, build and Chrome with isolated MongoDB passed. Speech recognition and Gemini were simulated. Verify the deployed Idea panel and upload recovery next.

## 15 December 2026 - Model handover and release record

- GitHub main matched 909438f after the 14 December push. All 63 tests, typechecking, production build and whitespace checks passed during that release. The separate Chrome panel check used local MongoDB, simulated Gemini and simulated speech recognition.
- Earlier commits a36f988 and a573c1e introduced hosted browser export and Instagram repost/history controls respectively. The owner reported a successful public video and showed a published Reel. Exact deployed revisions for those observations were not confirmed.
- Documentation only. Added AI-HANDOVER.md and revised AGENTS.md, README.md, status, roadmap, decisions and the API, database and system guides. Flagged the historical PRD and circuit pipeline. No runtime changes or new deployment checks.
- Next, confirm the deployed revision and check the hosted Idea panel with real Gemini and microphone permission.

## 15 December 2026 - Narrated coin balances

- Updated app/coin-ledger.ts and prototype/lesson-motion.mjs to calculate transactions from narration in order. Opening deposits can follow an introduction. Unspecified changes hold the last balance, so artwork cannot invent earnings.
- Updated app/storyboard-generator.ts and app/storyboard-render.ts to align repaired stack descriptions and cues and reject mismatched coin counts on approval. In prototype/lesson-motion.test.mjs, examples with growing balances now explicitly narrate the increments.
- Local Windows checks passed for typechecking, Studio and Remotion builds, and all 63 tests with native media tools outside the sandbox. Simulated Gemini generation produced 3, 6, 6, 6 in the final SVGs and a later opening deposit correctly established three coins. A scoped revision carried five coins forward. No live provider, new MP4, audio or caption inspection, push or deployment. Recognition remains limited to supported English phrases and number forms.
- Next, verify the two example scripts with live Gemini in a disposable project.

## 15 December 2026 - Spoken amounts and active planning

- Shared English number recognition and conversion in prototype/spoken-numbers.mjs, app/bridge-measurements.ts and prototype/lesson-motion.mjs. In app/storyboard-generator.ts, zero and balances above 14 use account diagrams. Simulated generation and revision verified 25, 50, 120 and 1120 coins, including spaced and hyphenated forms. Added coverage in prototype/bridge-measurements.test.mjs and prototype/lesson-motion.test.mjs.
- Updated app/projects.ts, app/planning-store.ts, app/atlas-workspace.ts, app/atlas-planning.ts and app/project-routes.ts. Both stores block deletion during queued and running planning, allow it after completion and check project availability before contacting Gemini. Added prototype/planning-deletion.test.mjs and expanded scripts/check-atlas-ideas.mjs.
- Windows local checks passed for typechecking, Studio and Remotion builds, all 64 tests, isolated SQLite and a disposable MongoDB replica set with simulated Gemini. SQLite skipped a queued request for an already deleted project. Inspected the diagram, caption and decoded speech in a three-second 1080p H.264/AAC fixture with Windows narration. No live Gemini, hosted Atlas, Kokoro or deployment check.
- Next, verify a large spoken balance with live Gemini in a disposable Studio project.

## 15 December 2026 - Release preparation

- Updated README.md, AGENTS.md, the AI handover, status, decisions, roadmap, API, database and system guides. Added current references to the historical PRD and circuit pipeline without rewriting their original requirements.
- Local and remote main matched ebdce16 before release preparation. Repeated typecheck, Studio and Remotion builds, the 64-test suite and the isolated Atlas planning and format checks with simulated Gemini. All passed. Checked internal documentation paths and anchors. No production workflow was exercised.
- Next, confirm the deployed revision before testing the hosted Idea panel.

## 19 December 2026 — Review fixes

Updated lesson-motion.mjs, coin-ledger.ts and storyboard types and export checks for doubling, tripling and contradictory totals within a scene. Standalone balances can start a new scene. Updated atlas-renders.ts and browser-transfer.ts for upload acceptance, both Instagram stores, projects.ts, worker and panel for saved media IDs and retries, and home.html and my-videos.tsx for storage-neutral guidance. Extended lesson-motion, atlas-browser-queue and instagram-history tests. Windows Node 22.20 passed typecheck, app and video builds, 66 tests and local MongoDB planning and format checks with simulated Gemini. Instagram was simulated. No live publishing, hosted storage or end-to-end audiovisual review. Next, verify a hosted browser upload near expiry.

## 19 December 2026 — Structured financial scenes and late Reel links

Updated app/coin-ledger.ts, storyboard generation, types and render validation, prototype/lesson-motion.mjs, and the Instagram store, types and panel. Added regression cases in prototype/lesson-motion.test.mjs and prototype/instagram-history.test.mjs for negation, multiplication, contradictory results across scenes, template expansion, scoped revisions, stale labels, saved rows and delayed link recovery. Windows Node 22.20 passed typecheck, both builds, 67 tests and disposable local MongoDB checks. Gemini and Instagram were simulated. No live services or final narrated MP4 inspection. Next, export a structured coin lesson on hosted Studio and compare speech, captions and displayed counts.

## 19 December 2026 — Financial plans across lesson titles and hidden posts

Changed app/coin-ledger.ts, storyboard-generator.ts and storyboard-render.ts to apply the coin plan contract across lesson titles, check narration templates and reject missing steps after a structured opening. Physical bridge measurements stay separate. Updated instagram-store.ts, atlas-instagram.ts and instagram-worker.ts to cancel hidden retries and ignore stale claims. Extended prototype/lesson-motion.test.mjs, prototype/instagram-history.test.mjs and scripts/check-atlas-ideas.mjs.

Windows Node 22.20 passed typecheck, production and video builds, 68 tests and a disposable local MongoDB check including hidden history. Simulated providers only. No hosted export, audiovisual inspection or live publishing. Next, export a Saving coins lesson on hosted Studio and compare its speech, captions and visuals with the transaction plan.

## 19 December 2026 — V1 coin release checks

Updated app/coin-ledger.ts, app/storyboard-generator.ts and prototype/lesson-motion.test.mjs. Scoped edits replay compatible legacy steps in a new board. Generation and revision both use expanded speech for duration. Context checks distinguish ordinary counts from asserted balance outcomes. Currency remains scheduled for v1.1.

Windows Node 22.20 passed typecheck, production and video builds, 68 tests and disposable local MongoDB checks. A local Chrome and SQLite run used simulated Gemini and real Kokoro speech. The 1080 × 1920 MP4 ran 74.84 seconds. Verified refresh recovery, owner checks, matching stream and download, sampled speech and frames, and caption text across four scenes. Settled counts were 3, 6, 26 and 26. The final validation refinements passed the full suite after this export. No deployment or live external services. Free-form language checks cannot prove every possible statement correct. Next verify the hosted coin workflow with real Gemini.

## 19 December 2026 — V1 narration and legacy explanation checks

Updated prototype/lesson-motion.mjs, app/coin-ledger.ts and app/storyboard-generator.ts. Legacy conversions retain explanatory text around transaction ranges. Both template validation and legacy checks reject the reported no-change and empty-account contradictions while allowing instructional language. Extended prototype/lesson-motion.test.mjs for multiple operations, overlapping results, scoped revision and export validation.

Windows Node 22.20 passed typecheck, builds, all 70 tests and isolated MongoDB checks. An isolated SQLite and Chrome run used simulated Gemini and real cached Kokoro speech. Verified refresh recovery, owner restrictions, stream and download consistency, and a 73.24-second 1080 × 1920 MP4 showing 4, 8, 26 and 26 coins. Sampled audio included the learning prompt and employer explanation. Caption text matched all four narration fields. Final legacy-only checks and purpose-clause refinements passed automated checks after the export started. No deployment or live external calls. Natural-language checks remain limited. Next, verify a real Gemini scoped edit and hosted export before release.

## 19 December 2026 — Constrained coin narration

Added app/coin-narration.ts and updated coin-ledger.ts, storyboard-generator.ts and storyboard-render.ts. Numerical scenes use approved prompts and teaching sentences. An opening transaction introduced by a scoped edit initializes later qualitative account scenes as holds. Legacy templates with unsupported commentary require revision. Added prototype/lesson-motion.test.mjs coverage for the reported prompts, unseen assertions, unchanged base versions and three to eight scenes.

Windows Node 22.20 passed 71 tests, typechecking, production and video builds, and disposable MongoDB checks. An isolated Chrome and SQLite run used mock Gemini with real cached Kokoro speech. Verified a 76.31-second 1080 × 1920 MP4, owner access, refresh recovery, download and stream consistency, sampled audio, four caption sequences and frames showing 4, 8, 26 and 26 coins. The export used the catalog sentences inline. The final optional coinPrompt schema was tested with simulated generation. No deployment or live publishing. Next, check a scoped numerical revision and export with real Gemini in hosted Studio.

## 19 December 2026 - Scoped revision and Reel retry fixes

Updated app/coin-ledger.ts, storyboard-generator.ts, storyboard-types.ts and storyboard-render.ts to retain and replay original explanations when migrating untouched scenes. Updated app/instagram-worker.ts to clear scheduled permalink checks for missing sources on the next worker pass. Extended prototype/lesson-motion.test.mjs and prototype/instagram-history.test.mjs for repeat revisions, retained lessons, rejected template changes, deleted projects and missing videos.

Windows typecheck, both builds, all 71 tests and disposable local MongoDB checks passed. Chrome and isolated SQLite exported an 80.64-second 1080 x 1920 MP4 with simulated Gemini and real Kokoro. Four sampled frames showed 4, 8, 26 and 26 coins. Checked speech, all four caption sequences, refresh recovery and stream/download agreement. Rechecked the saved board against final approval code after simplifying replay and excluding old narration metadata from Gemini prompts. Instagram was mocked. No deployment or publishing. Next verify a scoped revision and export with real Gemini on the hosted release candidate.

## 20 December 2026 - Savings guidance and legacy claim validation

Updated app/coin-ledger.ts and app/coin-narration.ts to distinguish teaching prompts from arithmetic and account statements. Extended prototype/lesson-motion.test.mjs with revision, legacy approval, persisted template and structured prompt checks. Updated project status, handover and pipeline notes.

Windows passed typechecking, production and video builds, disposable local Atlas checks and 72 tests with process access. A restricted rerun failed six media and upload tests before the successful unrestricted rerun. Local SQLite and Chrome exported an 83.41-second 1080 x 1920 MP4 using simulated Gemini and real Kokoro. Confirmed the spoken savings tip, matching caption sequences, four frames with 4, 8, 26 and 26 coins, refresh recovery and stream/download agreement. Legacy prose still uses language heuristics. No live services or deployment tested. Next verify a scoped savings revision with real Gemini on the hosted candidate.

## 20 December 2026 - Shared coin narration and required legacy review

Replaced the legacy prose classifier in app/coin-ledger.ts with the shared template validator in app/coin-narration.ts. Updated storyboard-generator.ts and storyboard-render.ts to preserve unknown wording in a blocked draft and recheck approval independently. Extended prototype/lesson-motion.test.mjs for catalog parity, unseen claims, review persistence, missing flags, invalid arithmetic and resolving a flagged scene. Updated the decisions, pipeline, roadmap, project status and handover.

Windows passed all 73 tests, typechecking, production and video builds and local Atlas checks. The first local export repeated a gift instruction. Removed it from automatic guidance and verified it occurs once in the corrected timeline. An isolated SQLite and Chrome run with simulated Gemini and real Kokoro flagged an exhausted-account claim, then exported the corrected storyboard at 1080 x 1920 for 80.94 seconds. Verified four caption sequences, sampled speech, frames showing 4, 8, 26 and 26 coins, refresh recovery and download/stream agreement. No deployment. Next verify correcting a flagged scene with real Gemini on the hosted candidate.

## 20 December 2026 - Hosted storage, readiness and library progress

Added app/storage-config.ts and updated app/server.ts, atlas-media.ts and atlas-workspace.ts. Hosted Studio requires explicit Atlas and S3 configuration. Health and readiness check workspace initialization and ping Atlas. Liveness remains independent. Updated atlas-renders.ts and atlas-render-claim.mjs for an atomic final speech handoff and my-videos.tsx for paginated polling and focus refresh. Added prototype/storage-config.test.mjs and scripts/check-readiness.mjs, extended scripts/check-atlas-ideas.mjs and updated README, handover, status, architecture decisions, roadmap and system design.

Windows passed 76 tests, typechecking, both builds, startup rejection of unsafe hosted settings, HTTP readiness and liveness checks, and node scripts/check-atlas-ideas.mjs --chrome --export. A disposable replica set confirmed rollback, duplicate chunk handling, status filters and library refresh on page two. Local Chrome used simulated Gemini for planning, an eclipse fixture, cached Kokoro and local disk. Reload recovery, media access, download consistency and cancellation passed. Inspected four captioned frames and sampled speech from the 66.54-second 1080 x 1920 MP4. No public deployment, live Atlas or AWS checks. The deferred narration issues remain open. Next verify the authorized hosted release retains a test project and its versioned S3 video across a restart.

## 20 December 2026 - S3 readiness and snapshot library reads

Updated app/atlas-media.ts, atlas-workspace.ts, atlas-renders.ts and server.ts. Startup and readiness require a resolved region and a signed GetBucketVersioning response with status Enabled when S3 is configured. Library pages read project records, counts and job details in one snapshot session. Added prototype/s3-readiness.test.mjs and extended scripts/check-atlas-ideas.mjs. Updated README, decisions, system design, handover, status and roadmap.

Windows passed all 77 tests, typechecking, production and video builds, readiness probes and disposable MongoDB checks. Missing region stopped startup. A loopback S3 test endpoint exercised signed requests, failed credentials, denial, suspended versioning, HTTP 503 readiness and recovery. A forced final-chunk commit during a library read kept the response consistent. Local Chrome with cached Kokoro and disk storage completed a 66.54-second 1080 x 1920 MP4 after refreshes. Sampled four captioned frames and audio. No narration changes or deployment. Next verify AWS region, s3:GetBucketVersioning, object permissions and a real versioned export on the hosted candidate.

## 20 December 2026 - Local hybrid motion graphics

- Extended prototype/lesson-motion.mjs and prototype/lesson-video.jsx with prototype/circuit-scenes.jsx for two four-shot simulations, animated DNS routes and eight new reusable symbols. Added spin, beat, shuttle and directional line flow to prototype/illustrated-motion.mjs and prototype/illustrated-video.jsx. Updated app/storyboard-generator.ts to request visible processes and selectively redraw fade-only drawings. Updated prototype/lesson-motion.test.mjs, status, handover and decisions.
- npm.cmd run typecheck, npm.cmd test (78 passed), npm.cmd run build and git diff --check passed. Simulated Gemini covered selection, approval, redraw and fallback. Inspected eight SVG shots. The first 30-second QA fixture correctly failed the duration check. Extended the narration and rendered four prepared scenes using local Kokoro and the Chrome browser encoder. The local artifacts/hybrid/preview.mp4 contains 2147 frames at 720 x 1280. Encoding took 45.5 seconds. FFprobe reported video 71.567 seconds and audio 71.573 seconds, both starting at zero. Reviewed exported frames and captions for DNS, refrigeration, heart and wind power and sampled heart narration.
- Next run live local Gemini with new topics and review motion accuracy before V2. No deployment or production changes.

## 21 December 2026 - Animation review fixes

- app/storyboard-generator.ts and prototype/illustrated-motion.mjs guard optional motion retries against layout changes. Required repairs take priority in mixed batches. app/storyboard-review.tsx previews continuous actions to the scene end. prototype/lesson-motion.mjs recognizes heart questions and trailing punctuation.
- Local Windows typecheck, app and video builds and all 78 tests passed, including mock generation and timing checks in prototype/lesson-motion.test.mjs. No new MP4, live Gemini request or deployment.
- Next compare a live generated continuous scene in review and export.

## 21 December 2026 - Topic selection and live generation

- Staged prototype/circuit-scenes.jsx. Updated prototype/lesson-motion.mjs to require a full subject match for both circuit lessons, with positive and misleading titles covered in prototype/lesson-motion.test.mjs. Updated app/storyboard-generator.ts after Gemini rejected the bounded scene grammar with HTTP 400. Local checks retain count limits. A scoped edit initially returned multiple scenes, so targeted requests still constrain the response to one scene.
- Windows typecheck, app and video builds, and 79 tests passed. Live Gemini generated four custom magnet scenes and four named heart scenes. A targeted heart revision passed. Local Kokoro and Chrome produced artifacts/topic-qa/preview.mp4 in the ignored QA directory. FFprobe showed 720 x 1280 H.264 at 69.833 seconds and AAC at 69.845 seconds. Sampled four frames with captions and three seconds of audio.
- No deployment. Next verify the hosted generation and export workflow on the release revision.
- During verification prototype/lesson-video.jsx gained a dependency on prototype/mechanism-scenes.jsx. Staged that module and repeated both builds, typechecking and all 79 tests successfully. The live smoke tests predate this addition.

## 21 December 2026 - Local live motion review

- Extended app/storyboard-generator.ts, app/drawing-review.ts, prototype/lesson-motion.mjs, prototype/lesson-video.jsx, prototype/mechanism-scenes.jsx, prototype/illustrated-motion.mjs and prototype/lesson-motion.test.mjs. Updated status and handover. Local validation checks the returned counts. New and changed custom drawings outside the exact coin ledger get a batched review, one targeted redraw when necessary and a second verdict. Remaining issues stop the storyboard with a scene number.
- Live Gemini generated four shots each for a zipper, pinhole camera, pendulum and fixed pulley. Earlier unconstrained plans detached the bob and load, so those subjects now use connected geometry. A separate canyon echo test used the custom drawing path and a live redraw. Checked frames locally in Chrome and exercised all five interactive previews. Chrome encoded the live zipper lesson with local Kokoro in 78.4 seconds. Checked four captioned frames and sampled narration. The 720 x 1280 MP4 has 83.667 seconds of video and 83.669 seconds of audio, both starting at zero. QA files are ignored under artifacts/motion-fix. Typecheck, build, 79 tests and whitespace checks passed locally. Mock tests include unrelated icons, targeted corrections and repeated rejection.
- Review checks sampled geometry and language. It cannot guarantee accuracy for every subject. Next check more unfamiliar mechanisms and measure latency. No hosted verification or deployment.

## 21 December 2026 - Release packaging and heart pump titles

- Included app/drawing-review.ts and the complete prototype/mechanism-scenes.jsx in the staged release. Updated prototype/lesson-motion.mjs and prototype/lesson-motion.test.mjs to distinguish device titles from questions about pumping blood. Mock generation checks that an unrelated named shot cannot override custom selection.
- Verified on Windows with git checkout-index in an isolated artifacts folder. The initial build required a local Tailwind install. After npm ci, typecheck, application build, video bundle and 79 tests passed. Direct checks confirmed both reported titles select custom drawings. No fresh live generation, MP4 or deployment. Next verify the hosted release workflow.
