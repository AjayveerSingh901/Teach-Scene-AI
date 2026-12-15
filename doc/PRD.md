# TeachScene AI V1 Product Requirements

> Original requirements dated 2 December 2026. Later product decisions are in [decisions](ARCHITECTURE-DECISIONS.md) and the [roadmap](ROADMAP.md).
> For current deletion behavior during planning, see the [Studio API](API-DESIGN.md). For supported coin examples, see [numerical examples](SYSTEM-DESIGN.md#numerical-examples).

**Status** Final\
**Date** 2 December 2026\
**Release scope** V1

## 1. Product Summary, Decisions, and Implementation Defaults

TeachScene AI turns an idea, notes, or a draft script into a 60–120 second educational explainer. A creator reviews one storyboard that contains the narration and planned motion, approves it with **Generate video**, then previews a finished video with synchronized motion graphics and editable on-screen captions. They can download the selected MP4 or open **Share video** to publish or schedule through a connected destination once that integration is supported and verified.

| Area | V1 decision or implementation default |
| --- | --- |
| Creator workflow | **Idea → Storyboard → Video & Share**. AI planning and revisions happen in the flow. Generate video approves the storyboard on screen. Publication has its own confirmation. |
| Prototype | One private workspace on the owner’s Windows laptop. The app opens in a browser through localhost and runs the renderer on the laptop. |
| Runtime and format | AI aims for 60–120 seconds. A creator can request a target length in the conversation. Start with a vertical 1080 × 1920 MP4, 30 fps, H.264 video and AAC audio. Verify encoding and framing against actual vertical playback. |
| Language and appearance | English narration and English captions. Try an Indian-English ElevenLabs voice as the default. Add Hindi after the English workflow is reliable. Use built-in visual components and a clean export without a watermark or branding setup. |
| AI and rendering | Start by testing Gemini 4 Hydrogen for the storyboard and ElevenLabs for narration with timing. Keep Azure Speech available for comparison. Use Remotion for the motion graphics and local MP4 rendering. |
| Local storage | SQLite stores projects, versions, timing metadata and jobs. Local folders store narration audio, checkpoints and verified MP4s. Store file references separately from project records. |
| Sharing | Ship MP4 download with the local studio. The sharing board supports provider-neutral destinations. Qualify one direct-publishing connector before enabling it. The laptop and worker must be running and online when a local post is due. |

Implementation proceeds at the owner’s pace. The verification plan covers the selected voice, model configuration, encoding, timing and retry behavior.

## 2. V1 Scope

| Area | V1 scope |
| --- | --- |
| Product | TeachScene AI, an educational motion-graphics studio for creating and distributing 60–120 second explainers. |
| Deployment | One private workspace on the owner’s Windows laptop, with SQLite and local media storage. Hosting and object storage can be evaluated after the local prototype. |
| Creation | AI planning, combined storyboard and script, conversational revisions, manual saving, local rendering, and MP4 preview and export. |
| Voice and synchronization | English narration and captions. Use one shared timing pass for each approved narration artifact. Hindi follows the English workflow. |
| Sharing | Download MP4 first. Add direct publishing one connector at a time. Choose one connected destination per confirmation. Show scheduling where supported, a per-video share history, and an optional AI post-caption draft. |
| Delivery | Proceed by milestone exit criteria at the owner’s pace. |

## 3. Audience, Problems, and Value

| Audience | Problem | Value |
| --- | --- | --- |
| Independent educators and educational creators | Scripts, visuals, narration, captions and posting require separate production passes. Generic stock footage rarely shows how a process works. | Produce an editable explainer from the creator’s own notes. Fix the one part that needs work without discarding the rest. |
| Small brands that teach customers a concept or process | Short customer-education videos compete for production time. The team needs to know what a video will say and show before rendering. | Review a single storyboard, then produce a consistent MP4 for distribution. |
| Viewers learning on a phone | The video can be hard to follow when muted or when a visual changes before it is explained. | Follow the same explanation through readable captions and motion that happens at the relevant spoken phrase. |

A useful demo is a circuit explainer. The switch closes when the voice says “the switch closes,” and the bulb lights just after that cue. The result shows the causal sequence without a manual timing pass.

## 4. Goals, Non-Goals, and Success Measures

### Goals

- Go from a topic to a playable educational explainer through three steps and one storyboard approval.
- Make animation and captions follow the approved narration. Support conversational edits and a usable, verified vertical MP4.
- Preserve saved work through browser reloads and app restarts. Recover safely from provider and rendering failures.
- Provide reliable MP4 export and enable direct publishing or scheduling only after qualifying the relevant connector capability.

### Non-Goals

The approved Sign In and Create an Account screens are design references for public accounts. The private local app opens the studio directly. Future scope covers live public authentication and registration, billing, generation credits, an API cost dashboard, multi-user workspaces, brand kits, a manual animation timeline, voice cloning, avatars, photorealistic clip generation, additional output formats and cross-posting. Hindi narration and captions follow the English prototype.

### Success Measures

| Measure | How to evaluate it |
| --- | --- |
| Time to a usable video | Measure from first saved idea to a video the creator approves for use. Record storyboard iteration and render time separately. Use the prototype to establish a baseline. |
| Completion | Record projects reaching a verified MP4 and projects the creator exports or publishes. Record direct publication separately from MP4 export. |
| Teaching quality | A viewer can explain the main concept after watching muted with captions. Check phrases and diagram actions where synchronization matters. |
| Revision and repeat use | Track whether the creator can fix a scene and still wants to make a second explainer. Note revisions prompted by factual, visual or pronunciation problems. |
| Reliability | Retain acknowledged edits and verified exports in forced-failure tests. Controlled publish tests produce zero duplicate or wrong-account posts. |

## 5. Information Architecture and Screens

| Surface | Required content and actions |
| --- | --- |
| **Homepage and accounts** | The approved Dark Violet Stitch designs guide implementation. **Create an explainer** opens the local studio. Sign In and Create an Account are public-account designs without live authentication in the local milestone. The sign-up design includes password confirmation. |
| **My videos** | New video, saved projects, the latest ready version, job progress, and post status. Reopen at the relevant step. |
| **Idea** | One input for a topic, notes or a script. **Help me plan** expands the optional conversation. **Use a format** optionally reuses the teaching structure of one earlier video. **Create storyboard** starts AI generation. |
| **Storyboard** | Estimated total runtime and ordered cards showing narration and motion. Conversation supports scene-specific and whole-video changes. Highlight changed scenes and show **Generate video**. |
| **Video & Share** | Show automatic generation progress or the playable MP4, actual runtime, muted preview, optional caption correction, **Download MP4** and **Share video**. Keep the last ready version available if a new render fails. |
| **Sharing board and post composer** | Show the selected ready version and MP4 download. Choose one eligible destination. Edit the post caption or request an AI draft. Review the version, account, post text and local date, time and zone before confirming. |
| **Connection and post status** | Show what happened and the action available to the creator, such as reconnect, reschedule, replace a video, cancel, or view the published post. Sharing history is attached to the video project. |

The primary workflow remains three steps. My videos is the entry point, and the sharing board and composer sit within Video & Share. Keyboard controls and job status remain available when the creator navigates between steps.

## 6. End-to-End User Flow

1. The creator starts TeachScene AI on the laptop, opens the local browser dashboard, and chooses **New video**.
2. The creator enters a topic, notes, or script. Optional brainstorming helps pick an angle or audience. **Use a format** can reuse the teaching structure of an earlier video while the new project supplies its own topic, narration and visuals. **Create storyboard** saves the input and requests a combined storyboard with an estimated length.
3. The creator reviews the scene cards. A request such as “simplify the diagram in scene 2” returns an updated draft in the same screen. Review flags identify conflicting notes or statements needing confirmation.
4. **Generate video** approves the visible storyboard and queues its exact version. The creator sees progress for voiceover, timing, rendering and file verification. Closing the browser tab leaves the job running while the local app is running.
5. The creator previews the verified MP4, can check it muted, and can optionally correct caption text. Spoken changes go back through storyboard review and trigger updated audio and timing. A caption-only change creates a new video version using the existing voiceover.
6. **Download MP4** exports the selected render. **Share video** offers one supported destination per post. The creator can type a post caption or request an AI draft and choose whether to apply it. When connection is needed, return to the same composer with the video, draft caption and scheduling inputs preserved.
7. Confirmation binds the exact video, destination, caption and, for scheduled posts, posting time. The worker records the outcome. The creator can return later to see whether the post is scheduled, published, needs action or is still being checked.

The **post caption** is editable text sent with a publication. **On-screen captions** are part of the rendered video and visible in the exported MP4.

## 7. Functional Requirements

| ID | Requirement | Observable behavior |
| --- | --- | --- |
| FR-01 | Accept idea, source notes or draft script. | A short topic is enough to begin. Empty input shows a prompt, ambiguous input can trigger a focused question, and oversized input stays available while requesting a shorter submission. |
| FR-02 | Generate one storyboard with its script embedded. | Each scene shows the words spoken, planned visual action and estimated duration. Auto length stays within the 60–120 second target. |
| FR-03 | Support conversational revision. | Apply an unambiguous scene-specific edit to that scene and any dependent transitions or timing. Highlight affected cards and keep the prior valid draft available on failure. |
| FR-04 | Approve and start generation in one action. | Store the exact displayed version, atomically save the job, and return the same job for a duplicate click. Resolve a pending save or revision before accepting approval. |
| FR-05 | Generate narration, synchronized graphics and captions. | Render a playable MP4 from the approved narration and shared timing. Report actual duration and flag any blocker that needs a storyboard change. |
| FR-06 | Preview, edit caption text, export. | Play, pause, seek, mute and adjust volume. Caption-only edits retain audio timing. Download uses the exact verified video selected in the preview. |
| FR-07 | Save manually and recover. | Show Saving, Saved or a recovery action. Reopen restores acknowledged work and job status. Resolve conflicting saves without discarding a pending edit. |
| FR-08 | Connect a supported destination. | Show the verified account and its supported capabilities. A canceled login, denied permission or disconnection leaves the MP4 and composer draft accessible. |
| FR-09 | Publish or schedule a selected version. | Persist destination, MP4 reference, caption and time before acknowledging confirmation. The worker publishes when eligible and running, then records the result. |
| FR-10 | Manage pending posts. | Edit metadata, replace the video, reschedule or cancel before submission is committed. After that point show the actual provider outcome. |
| FR-11 | Recover generation and publishing failures. | Resume compatible render stages, explain recoverable errors and reconcile an uncertain publication before another attempt can submit the post. |
| FR-12 | Support required disclosure during publishing. | Qualify disclosure handling for each connector. When direct publishing cannot supply a required control, provide the MP4 and instructions to finish on the destination. |
| FR-13 | Draft post captions with AI. | Use the selected ready video’s approved teaching content. Show a suggestion for the creator to apply or edit. Drafting has no effect on on-screen captions, the saved composer text or any confirmed post. |
| FR-14 | Reuse a teaching format. | Offer an optional format from a prior ready video. Copy only the bounded sequence of teaching beats. The new project has its own topic, storyboard, narration, visuals and share history. |
| FR-15 | View project sharing history. | Show each post’s destination, exact video version, schedule and status. A newer render leaves earlier confirmations bound to their selected video. |

## 8. AI and Rendering Architecture

**Pipeline**\
Approved storyboard → voiceover and alignment → animation and caption timing → Remotion render → verified MP4

1. **Plan and validate.** Gemini returns an ordered scene list and narration in a structured format. Each scene has a stable ID, a visual type and parameters, cue references, and an estimated duration. Check that scene data matches a supported component and that each critical cue refers to a specific narration occurrence. Ask for review when a source conflict or missing chart value changes what is taught.
2. **Generate and measure narration.** Send approved English narration to ElevenLabs and store the audio with the matching alignment. Convert character-level alignment to word or phrase intervals and retain the display text separately where spoken numbers or acronyms differ. Use the measured audio and allowable pauses to establish the actual runtime. If it still falls outside 60–120 seconds, propose a storyboard revision for approval.
3. **Time once per approved audio version.** Derive one timeline from the exact synthesized audio. Both captions and motion use it. Store timestamps at sub-frame precision and convert cumulative positions to frames when building the composition so rounding does not accumulate. Require a confirmed timing reference for actions that carry the explanation.
4. **Compose and render locally.** Start with labeled diagrams, process sequences, comparisons, simple charts and text callouts. The model supplies validated scene data. Remotion controls layout and animation. If the selected visual cannot be rendered, use a simpler equivalent or return a material change to the storyboard. Render a vertical MP4 with readable phrase captions, clear diagrams and consistent narration.
5. **Verify before ready.** Check that the file is playable, has the expected audio and video tracks, fits the runtime and encoding profile, and references validated caption and cue data. Promote it from temporary to ready storage. The final preview, download and post use that artifact.

Visual-only revisions and caption text corrections reuse audio and timing. Spoken edits synthesize the changed passage again, refresh its timing, and recalculate later scene offsets. If a short splice hurts pacing or makes the narrator sound inconsistent, regenerate the surrounding passage as one segment. Keep successful intermediate artifacts while a job can be resumed. Show reviewable failures when provider output lacks required alignment.

## 9. State, Versioning, and Data Models

| Record | Main fields and behavior |
| --- | --- |
| **Project** | Project ID, title, idea and notes, conversation, latest draft revision, selected step and latest ready video ID. Use optimistic revision checks for saves. |
| **Storyboard version** | Project and parent IDs, schema version, ordered scene data, runtime guidance and estimate, and review flags. Approval references an immutable version. |
| **Render job** | Job ID, approved storyboard ID, effective provider and renderer settings, deduplication key, stage, attempt count, checkpoints and last failure. Record job and approval in the same transaction. |
| **Video version** | Project and storyboard links, audio and alignment references, caption segments, stable file path, verification result, actual duration and parent video for revisions. Ready artifacts are immutable. |
| **Destination connection** | Provider key, stable provider account ID, handle, authorizations, expiry and a local credential reference. A replacement handle or account never changes a scheduled destination silently. |
| **Publish job** | Approved video ID, account ID, caption, current schedule version, UTC instant and named time zone, state, attempt record, and provider container and media IDs when available. |

**Render states.** Draft → Storyboard ready → Queued → Generating voiceover → Timing → Rendering → Verifying → Ready. A recoverable error enters **Retry available**. A content or duration issue enters **Needs revision**. Keep draft, active render and last ready video as separate references.

**Publish states.** Confirmed → Scheduled or Preparing → Publishing → Published. Branch to **Action needed** when a known error needs reconnection or a new time. Enter **Checking status** when a submission might have reached a publishing destination. A persisted unresolved result requires reconciliation before another submission.

An optional format selection is saved with the project draft. An AI post-caption suggestion is a job result. A confirmed post stores only the caption the creator reviewed and submitted.

**Local data and retention.** Keep the SQLite database and media outside tracked source files in a configurable local app-data directory. Maintain a browsable export location. Retain each ready artifact while it is part of a saved project or referenced by a pending or unresolved post. Clean up unreferenced temporary files after the recovery window. Use stable relative media references within the app-data directory so the workspace can be backed up and restored as a unit.

## 10. Edge Cases and Expected Behaviors

| Scenario | Expected behavior |
| --- | --- |
| An AI request fails or returns invalid scenes | Validate before replacing the current storyboard. Try a bounded repair for malformed output and offer retry with the original input available. |
| Conflicting source notes, missing values or repeated cue phrases | Flag conflicts for review. A cue must identify the exact phrase occurrence. If a chart needs unavailable values, offer a suitable visual that preserves the approved explanation. |
| The creator edits during a revision or render | Retain the in-flight operation’s original version. Save the newer draft separately. Show which revision the ready video came from. |
| The browser closes or saves conflict | Persist server-acknowledged work. Replay compatible pending edits on reconnect where possible. Offer recovery for an edit that would overwrite a newer revision. |
| Voiceover is outside the runtime range or lacks critical alignment | Surface the affected scene, measured duration or timing problem. Retry compatible synthesis or offer a revised storyboard. Preserve the current ready video. |
| Captions or diagram labels overlap | Reflow within the safe area. If the visual is still unreadable, request a shorter caption or a simpler scene for approval. |
| The laptop sleeps, app stops, disk fills or MP4 is corrupt | Resume from the last complete checkpoint when the app restarts. Tell the creator when free space or other action is needed. Keep partial files out of the ready list. |
| Destination consent is canceled, access is revoked or the account is ineligible | Return to the same composer. Keep the MP4 accessible. Reconnect the same eligible account or use manual export. |
| Schedule is past, nonexistent or ambiguous during a clock change | Reject past or nonexistent times. For repeated local times show both UTC offsets and require an explicit selection. |
| Laptop was offline or asleep at posting time | Surface the missed schedule when the worker resumes and ask the creator to publish now or choose a new time. |
| A new render or account connection appears after scheduling | Preserve the approved video and account. Explicitly confirm changes while the post can still be edited. |
| Cancel or reschedule races with sending the post | Update the schedule version in one transaction. If the worker already committed submission, show its current status. |
| The destination cannot fetch the file, or an upload reference expires | Refresh access or create a new container only after verifying that retrying is safe. For permanent rejections, keep the MP4 available. |
| The destination times out after submission or permalink lookup fails | Reconcile the stored submission before retrying. A confirmed post remains Published while its link is retrieved separately. |

## 11. Reliability, Security, Accessibility, and Operations

### Reliability

- Keep jobs in SQLite so a restart can recover acknowledged operations. Use short transactions and one local worker initially. Claim work with a recoverable lease and validate its input version before a provider call.
- Retry transient provider and render errors with bounded backoff. Checkpoint stage outputs and reuse them when narration, voice settings, timing and renderer inputs still match. Show the failing stage and the next action when retrying stops.
- Store complete render output before marking it Ready. Recover a previous ready video if a new render or caption edit fails. Check free disk space and show a clear response when storage is full.
- Store the publish intent before a post may be sent. Record provider references as soon as they are received. A worker recovering an uncertain send checks the destination before another submission.

### Security and data handling

- Bind the prototype server to localhost by default. Keep API keys and OAuth credentials server-side, outside tracked files and ordinary logs. Use protected local credentials for publishing destinations and validate the OAuth callback against the initiated connection attempt.
- Treat user and model text as plain data in the interface and validate scene parameters before rendering. Scope media access to the individual artifact when transferring it to a qualified publishing destination. Keep local storage private.
- Send only the relevant idea and context to Gemini and the approved narration to the speech provider. Use public or synthetic examples until provider terms and data handling are confirmed for unpublished material.

### Accessibility and operations

- Make the three steps, editor and player keyboard operable. Keep visible focus, readable contrast and text status updates. Announce important state changes without stealing focus.
- Check captions on a phone-sized viewport with audio muted. Keep visuals and captions clear of interface overlays, and use labels alongside color-coded graphics. Use applicable WCAG 2.2 AA criteria for the studio interface. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- Keep a short local startup, backup and restore guide. Document how to recover stuck jobs and check uncertain posts. Test restoration with a SQLite-consistent backup and its associated media files.

## 12. Lightweight Diagnostic Events

| Event | Minimum fields or purpose |
| --- | --- |
| **idea_saved** | Project ID, initial input type and timestamp. |
| **storyboard_completed** | Project and version IDs, generation or revision, outcome, duration and error category. |
| **render_requested** | Job and approved storyboard IDs, estimated duration and timestamp. |
| **render_stage_finished** | Job ID, stage, attempt, elapsed time, outcome and checkpoint reuse. |
| **video_ready** | Video ID, render duration, measured runtime and verification result. |
| **download_started** | Selected video ID and time when the app serves the MP4. |
| **post_caption_draft_completed** | Project and job IDs, selected video version, outcome and error category. |
| **publish_status_changed** | Job ID, schedule version, due instant, status and error category. |
| **workspace_save_failed** | Project ID and failure category for an unacknowledged save or revision conflict. |

Use local structured logs or job history. The event set supports recovery and pilot review. Keep raw prompts, narration, captions, token values and signed URLs out of diagnostic events.

## 13. Quality Evolution and Acceptance Plans

Start with one roughly 90-second test video. Include an animation tied to an exact phrase and a caption correction. Expand to a process diagram and a comparison, plus runtimes near both limits. Include spoken numbers, abbreviations, repeated phrases and a long caption. Review teaching accuracy, voice pronunciation, animation timing and readability before adding more visual styles.

| Acceptance scenario | Evidence |
| --- | --- |
| Create the first explainer | A topic or notes produces one storyboard and a playable MP4 through the three steps. Test near 60 seconds, near 120 seconds and around 90 seconds. |
| Teach with motion and captions | The viewer can follow the central explanation when muted. Verify that sampled critical animation starts land within **150 ms** of their intended voice cues, accounting for intentional delays. |
| Revise and export | A spoken edit updates the relevant audio, animation timing and captions. A caption-only correction keeps the original audio. The new MP4 and previous ready version remain distinguishable. |
| Recover saved work | Browser reload, network loss, render interruption and app restart preserve acknowledged work. A corrupt or partial file never appears as Ready. |
| Check format reuse and AI post drafts | A copied format carries only teaching beats. An AI suggestion leaves the video and composer text as they were until the creator opts to apply it. |
| Verify local schedule behavior | Test scheduling while the worker is running, stopping the worker across a due time, rescheduling and canceling. Preserve the approved video and account. |
| Verify direct publishing | With a controlled professional account, exercise publish now and scheduled publish, reconnect and verify the selected video appears once on the expected account. Simulate an uncertain result and confirm duplicate submission is prevented. |
| Check accessibility and operations | Complete the core flow with the keyboard and confirm progress is readable. Use local diagnostic records to recover an interrupted job and perform one backup restore. |

## 14. Delivery Plan and Scheduling

Set dates after the owner has sized the work or when a milestone needs a deadline. Each stage has a clear exit condition.

| Milestone | Work | Exit condition |
| --- | --- | --- |
| **1. Prove generation** | Build a local sample from an approved storyboard, synthesize the selected voice and render a timed diagram with captions. | A roughly 90-second MP4 plays correctly and a spoken-line edit produces a synchronized new render. |
| **2. Build the local studio** | Connect the three screens to SQLite, local media and the render worker. Add planning, revisions, manual saving and progress. | A creator can complete the flow and reopen the same project after an app restart. |
| **3. Validate output and recovery** | Test duration boundaries, caption edits, interrupted jobs and preview/export version integrity. | Local acceptance checks pass and a creator can download the exact preview. |
| **4. Qualify the first direct-publishing connector** | Test an eligible account, consent, media delivery, applicable disclosures and any supported scheduling. | Enable each capability only after its controlled acceptance checks pass, including cancellation and ambiguous responses. MP4 remains usable independently. |
| **5. Review V1** | Review the sample explainer and failed cases. Verify the implementation defaults and record evidence for each release condition. | The owner reviews the studio and export checks, plus the connector checks for any capability being enabled. |

The export milestone can be used while connector access and disclosure are being verified. An always-on scheduler and private cloud media storage are separate hosting decisions when the product needs unattended operation.

## 15. Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| The AI describes an animation that the renderer cannot express accurately. | Limit scenes to validated teaching components. Use simpler equivalent visuals or return material differences for review. |
| A video looks polished but teaches an unsupported claim. | Check narration against source notes and surface contradictions and invented chart values before approval. |
| Motion or captions drift after a spoken edit. | Use the exact voiceover as the timing source, regenerate affected timing, and replay the result in the acceptance samples. |
| Local storage grows or a render writes a partial file. | Track durable references, check disk capacity, verify files before promotion, and clean up unused render intermediates. |
| A new video unexpectedly replaces a scheduled one. | Bind the confirmation to an immutable video and account. Give creators an explicit replacement action. |
| A laptop sleeps, loses internet, or stops running the worker. | Show the requirement at scheduling time. Persist the schedule and mark missed posts for action when service resumes. |
| Destination access, disclosure, or media delivery cannot be verified. | Use a controlled account for qualification and keep MP4 export available for posting manually. |
| A provider accepts the post but the response is lost. | Record the attempted submission and reconcile against the provider before allowing another send. |

## 16. Final Decisions and Implementation Notes

### Creation and approval

One storyboard combines the narration and visual plan. Generate video records approval of that exact version. A later edit creates a new draft and leaves an in-progress job bound to its existing approval. Generation and publication have distinct creator decisions.

### One-time synchronization

Compute timing once for each approved narration artifact. Use that timestamp data for caption segments and critical motion cues. A visual-only or caption-text revision can reuse those times. An edit that changes the spoken content recalculates the affected timing automatically.

### Local workspace and publishing

Start the app from the clone and store runtime data on the laptop. Pick an app-data location for the SQLite database and media and expose the finished export to the creator. A local worker recovers persisted jobs after restart. For an eligible destination, use the verified connector upload path. If the connector fetches media by URL, grant temporary HTTPS access only to the selected artifact. Store the selected file reference in the schedule and create access when needed.

### Implementation verification

- Compare the Indian-English ElevenLabs voice with an Azure Speech sample on numbers, technical terms and pacing. Confirm the speech plan needed for the intended use.
- Verify stable Gemini model availability and schema behavior. Keep the model fixed for a test run and switch by configuration when a newer model is approved.
- Validate the local disk layout, recovery window, default export profile, animation cue tolerance and on-screen caption placement.
- Verify account eligibility, authorization, media delivery, disclosure and supported scheduling on a controlled account for the selected connector. Confirm a comfortable rule for missed schedules before any hosted pilot.

## 17. Providers, References, and Verification Notes

| Provider or tool | Documentation and verification |
| --- | --- |
| **Gemini 4 Hydrogen** | Google lists this as a stable model with structured output support. Check API access, validation of the scene schema and preservation of unrelated scenes during edits. [Gemini 4 Hydrogen](https://aistudio.google.com/docs/models/gemini-4-hydrogen) · [Structured outputs](https://ai.google.dev/gemini-api/docs/structured-output) |
| **ElevenLabs** | The timing endpoint returns audio and character alignment. Verify an Indian-English voice, alignment for numbers and repeated words, and usage rights for the intended release. [Timing API](https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps) · [Voice options](https://elevenlabs.io/text-to-speech) · [Usage rights](https://elevenlabs.io/docs/overview/capabilities/text-to-speech) |
| **Azure Speech** | Compare voice quality and word or bookmark timing if needed. Use the same English sample and timing criteria. [Speech SDK synthesis events](https://learn.microsoft.com/en-ie/azure/ai-services/speech-service/how-to-speech-synthesis) |
| **Remotion** | Verify local render dependencies, reproducible MP4 output and license eligibility. [Renderer](https://www.remotion.dev/docs/renderer/render-media) · [Licensing](https://www.remotion.dev/pricing) |
| **SQLite** | Verify storage and recovery on the Windows laptop, including clean shutdown, backup and restoration with referenced media. [SQLite local-use guidance](https://sqlite.org/whentouse.html) |
| **Publishing connector** | Select and qualify one provider after local export works. Record its account types, permissions, accepted MP4 encoding, disclosure controls, reconciliation rules and any supported scheduling. |

The references describe provider capabilities. Record the tested API or model version, date, test account or environment, and outcome as implementation results become available.

## 18. V1 Definition of Done

- [ ] A creator can run TeachScene AI on the laptop and complete **Idea → Storyboard → Video & Share**, including optional planning, conversational edits and manual saving.
- [ ] A verified vertical English explainer runs for 60–120 seconds and contains approved narration, synchronized motion graphics and editable on-screen captions.
- [ ] A caption correction and a narration revision produce the expected new video version. Preview and download use the exact selected MP4.
- [ ] Restart, incomplete render, provider failure and competing-save tests preserve acknowledged work and recover in the expected state.
- [ ] The owner can locate outputs, diagnose a failure and restore a local project and its media. The keyboard and phone-size checks pass.
- [ ] MP4 download works independently of direct publishing. Format reuse and AI post-caption drafting behave as specified when enabled.
- [ ] Before enabling direct publishing, verify the connector on a controlled account, including reconnect, disclosure, reconciliation and prevention of duplicate or wrong-account posts. Verify scheduling, cancellation and rescheduling before enabling scheduling.
- [ ] The owner has reviewed the results and signed off on the implementation. Record the provider verification evidence and any outstanding release conditions.
