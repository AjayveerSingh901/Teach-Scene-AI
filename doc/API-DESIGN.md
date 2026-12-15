# TeachScene AI V1 API Design

## Current Studio route guide

Use the [server](../app/server.ts) and linked handlers for exact payloads. Account forms use GET and POST on `/sign-up` and `/sign-in`, plus POST on `/sign-out`. The table uses paths relative to `/api/v1`. Studio data requires a session and ownership. Browser writes must follow the handler's origin, revision and idempotency requirements.

| Area | Routes |
| --- | --- |
| [Projects](../app/project-routes.ts) | GET or POST `/projects`, GET or DELETE `/projects/{id}`, PATCH `/projects/{id}/draft` |
| Idea tools | GET or POST `/projects/{id}/planning-messages`, GET `/explainer-formats`, GET or PUT `/template-settings` |
| Storyboard | POST `/projects/{id}/storyboard-jobs` or `/projects/{id}/storyboard-revisions`, GET `/storyboards/{version}` |
| Narration and rendering | GET `/narration-voices`, POST `/projects/{id}/render-jobs` or `/projects/{id}/rerender-jobs`, GET `/jobs/{id}`, POST `/jobs/{id}/cancel` or `/jobs/{id}/retry` |
| Atlas speech | GET `/jobs/{id}/speech/{attempt}`, POST PCM to the same path with `/{index}` appended |
| [Browser encoding](../app/browser-transfer.ts) | Under `/jobs/{id}/export/{attempt}/`, GET `timeline.json` and scene WAVs. GET `video.mp4` for acknowledged upload position, POST chunks to that path. |
| [Video and drafts](../app/video-routes.ts) | GET `/projects/{id}/videos`, GET `/videos/{id}` or its `/stream` and `/download` paths. GET or PUT `/videos/{id}/post-draft`, POST `/videos/{id}/post-caption-suggestion`. Manual caption revision is unavailable in Atlas. |
| [Instagram](../app/instagram-routes.ts) | GET `/videos/{id}/instagram`. Append `/connect`, `/disconnect`, `/publish`, `/check` or `/remove-history` for POST actions. See [OAuth setup](../README.md#test-instagram-reels-publishing). |

Planning POST takes an idempotency key, `baseDraftRevision`, `message` and optionally the current `idea` with title and explanation. Preserve an explicitly empty explanation. A 202 response accepts the job. Poll its ID and reload the thread. Resolve stale drafts before resubmitting.

MP4 chunks are at most 2 MiB with a 128 MiB total limit. Send `X-Video-Size`, `X-Video-Offset` and `X-Content-SHA256`. A 204 acknowledges an intermediate chunk. A final 202 still requires verification. Only resume when the session, file size and checksum match.

## Historical local design

The following sections preserve the original laptop-first specification. Use the current guide above for hosted behavior.

**Purpose** Define the browser contracts for the local TeachScene AI studio.\
**Dependencies** [V1 PRD](PRD.md) · [System Design](SYSTEM-DESIGN.md)

The first implementation covers **Idea → Storyboard → Video & Share** through verified MP4 export. Section 8 defines the provider-neutral sharing contract. Enable direct publishing only after the first connector is qualified. The approved Sign In and Create an Account screens are design references; the local workspace has no public authentication endpoints. See the [Database Design](DATABASE-DESIGN.md) for storage and migrations.

## 1. Protocol and Conventions

- Use relative URLs under **/api/v1** on the app's localhost origin. The server validates Host and requires the expected Origin on browser mutations. Each enabled connector’s OAuth callback validates its server-issued state as a separate flow. The browser never receives provider secrets, local file paths, or provider upload URLs.
- Requests and responses use UTF-8 JSON except for video streaming, downloads, and the OAuth redirect. Send **Content-Type: application/json** for JSON requests. Return an **X-Request-Id** header for diagnostics and **Cache-Control: no-store** for JSON responses.
- IDs are opaque. Field names use camelCase. Timestamps use RFC 3339 with UTC for stored instants. Durations and timeline offsets use milliseconds. Use a separate IANA time zone for a scheduled post.
- A successful create returns **201 Created** and a **Location** header for the created resource. A durable asynchronous operation returns **202 Accepted** and a **Location** header for the resource to poll. A job ID confirms that the requested operation was recorded. Its status indicates when the result is ready.
- All endpoints that spend provider quota or create, replace, retry, or cancel queued work require an **Idempotency-Key** header. Create a key once per user action and reuse it after network retries. The server binds a key to the operation, resource, and normalized body. Replaying the same request returns the original status, body, and Location. Reusing a key with different inputs returns **409 IDEMPOTENCY_KEY_REUSED**. Persist the mapping with the underlying mutation.
- Patch requests reject unknown fields and require an explicit base revision where specified. A successful response is the authoritative state. Initial validation limits are 120 characters for a title, 20,000 for idea or notes text, and 4,000 for a conversational instruction. The API reports the applicable limit when it rejects input.

## 2. End-to-End Flow

1. Create the project and save the idea, with an optional teaching format derived from a prior ready video. The server returns the saved draft revision.
2. Optionally ask for planning help. Then queue a storyboard job using the revision and current storyboard ID shown in the browser.
3. Poll the job and load the resulting storyboard. A revision creates another storyboard version. Select the version to approve.
4. Submit **Generate video** with the exact storyboard version ID. Wait for the render job, then use the returned video ID to preview or download the MP4.
5. Reopening the project returns saved draft fields, storyboard and video pointers, and the recent jobs needed to resume. The browser can resume by ID without resending approval.
6. Video & Share lets the creator preview muted, correct on-screen captions, download the exact MP4, or select a supported destination and confirm a post. AI post-caption suggestions are optional.

## 3. Projects and Manual Saving

| Method and route | Request | Response |
| --- | --- | --- |
| `POST /projects` | JSON with optional title, input, notes and formatSourceStoryboardVersionId. To apply the account default, send useDefaultFormat set to true and omit the explicit format. Requires an idempotency key. | **201** with the project. A replay returns the format already saved with that creation. |
| `GET /projects?limit=20&cursor=…` | Optional limit from 1 to 50, opaque cursor, title search, status, and sort (updated or title). | **200** with items, total matching projects and nextCursor. Summaries include the current draft and render status, actual progress and failure when available, and the latest ready video ID and duration. The cursor uses the active sort order. |
| `GET /template-settings` | Signed-in account. | **200** with defaultFormat including its source title and teaching beats, or null for blank. |
| `PUT /template-settings` | sourceStoryboardVersionId from the account’s verified export, or null to reset. | **200** with the saved settings. The preference affects future creations that request it. |
| `GET /projects/{projectId}` | No body. | **200** with the full project. Include recent project jobs and each job's status, including failed jobs that need attention. |
| `DELETE /projects/{projectId}` | Same-origin request from the project owner. No body. | **204** on deletion or repeat by the owner. **404** for missing or foreign projects. **409 PROJECT_BUSY** while planning, storyboard generation, revision or rendering is queued or running. Wait for completion before retrying. Deletion hides the project and related resources and retains the local files. |
| `PATCH /projects/{projectId}/draft` | baseDraftRevision and at least one of title, input, notes or formatSourceStoryboardVersionId. | **200** with the updated project, or **409 DRAFT_REVISION_CONFLICT** with the latest draft revision and project URL. |

**Create a circuit project**

```json
{
  "title": "How a simple circuit works",
  "input": {"kind": "topic", "text": "Explain a battery, bulb, and switch."},
  "notes": ""
}
```

**Project response**

```json
{
  "id": "prj_circuit",
  "draftRevision": 1,
  "title": "How a simple circuit works",
  "input": {"kind": "topic", "text": "Explain a battery, bulb, and switch."},
  "notes": "",
  "format": null,
  "currentStoryboardVersionId": null,
  "hasCurrentStoryboard": false,
  "latestReadyVideoVersionId": null,
  "earlierStoryboardVersionIds": [],
  "recentJobs": [],
  "updatedAt": "2026-12-01T08:00:00Z"
}
```

Input kinds are topic, notes, and script. A blank input can be saved. Requesting generation from a blank input returns **422 INPUT_REQUIRED**. PATCH preserves omitted fields. An empty notes string clears notes. The optional explanation accepts up to 40,002 characters. When present it supplies the storyboard explanation, including when explicitly empty. Older drafts continue to use input and notes until the explanation is edited. Only a successful draft update increments draftRevision. `formatSourceStoryboardVersionId` is optional on create or patch. Omission preserves the current selection on patch. Explicit `null` clears it. The project response exposes `format` as null or an object with `sourceStoryboardVersionId` and `beats`. Job progress and video completion use independent state and do not change the editable draft revision. The UI can restore its selected tab locally and fall back to the saved project pointers.

For example, send `{"baseDraftRevision":1,"notes":"Use a flashlight as the example."}` to save notes. If the response is lost, fetch the project and compare the saved fields before resubmitting. After a conflict, preserve the unsaved input and let the creator apply it against the new revision.

## 4. Planning and Storyboards

| Method and route | Request | Response |
| --- | --- | --- |
| `GET /explainer-formats?limit=20&cursor=…` | Optional limit and cursor using the project list conventions. | **200** with items containing sourceStoryboardVersionId, title, and a bounded list of generic teaching beats, plus nextCursor. List one candidate per project with a currently verified ready video. |
| `POST /projects/{projectId}/planning-messages` | baseDraftRevision, message, and optional idea with title and explanation. An empty explanation is explicit. The snapshot replaces the saved title, input, and notes for this planning job, leaving the project draft untouched. Older clients can still send topic. | **202** with a planning job. Its result contains the assistant message. The operation retains the user's message with its draft context. The assistantMessage result uses the same message shape as GET. |
| `GET /projects/{projectId}/planning-messages` | No body. | **200** with `items` from the most recent 30 turns and `latestJob` for restoring progress. Each message has id, role, text, sourceDraftRevision and createdAt. |
| `POST /projects/{projectId}/storyboard-jobs` | baseDraftRevision and expectedStoryboardVersionId, which may be null. | **202** with a storyboard job. |
| `POST /projects/{projectId}/storyboard-revisions` | baseStoryboardVersionId, instruction, and optional targetSceneId from that storyboard. | **202** with a storyboard revision job. The request requires an idempotency key. |
| `GET /projects/{projectId}/storyboards` | Optional limit and cursor using the project list conventions. | **200** with version summaries and nextCursor. Each summary has id, parentVersionId, sourceDraftRevision, title, and estimatedDurationMs. Includes preserved results based on stale inputs. |
| `GET /storyboards/{storyboardVersionId}` | No body. | **200** with the immutable storyboard version. |

**Generate a storyboard from the saved input**

```json
{"baseDraftRevision": 2, "expectedStoryboardVersionId": null}
```

**Revise an existing storyboard**

```json
{
  "baseStoryboardVersionId": "sb_circuit_01",
  "instruction": "Make the opening sentence easier for a beginner."
}
```

**Storyboard response excerpt showing one scene**

```json
{
  "id": "sb_circuit_02",
  "projectId": "prj_circuit",
  "parentVersionId": "sb_circuit_01",
  "sourceDraftRevision": 2,
  "schemaVersion": 1,
  "title": "How a simple circuit works",
  "estimatedDurationMs": 102000,
  "changedSceneIds": ["scene_open"],
  "scenes": [
    {
      "id": "scene_close",
      "title": "Close the switch",
      "narration": "When you close the switch, the bulb lights up.",
      "visual": {"type": "circuit", "parameters": {"initialState": "open"}},
      "cues": [{"id": "cue_close", "phrase": "close the switch", "action": "close_switch"}],
      "estimatedDurationMs": 4100,
      "reviewFlags": []
    }
  ]
}
```

The server validates the source storyboard against a ready video in the local workspace when a format is selected. Snapshot three to eight teaching beats using the keys `introduce`, `explain`, `demonstrate`, `compare`, and `recap`, with optional repetition for separate teaching beats. Do not copy the source topic, narration, visuals, captions or posts. A storyboard job reads the snapshot from its saved draft revision. Return **422 INVALID_FORMAT_SOURCE** if a new selection is no longer available.

Store the exact input revision and the storyboard pointer when accepting a new generation. If either changes before it finishes, retain its result as a reviewable version and set **becameCurrent** to false on the job. For a revision, only promote the result automatically when its base storyboard is still selected and the captured draft revision still matches. If generation fails, preserve the previous valid storyboard. Revisions preserve unchanged scene IDs and return the IDs of changed or removed scenes where relevant.

The server validates the visual type and parameters, verifies that each critical cue resolves to one occurrence in the approved narration, and exposes review flags. Review flags have code, message and blocking fields. Address blocking flags before render approval. Exact frame positions come from the measured narration during rendering. A braking-distance scene uses visual.type braking-distance and visual.parameters.brakingPhase of approach, reaction, braking, or compare. The renderer times the corresponding car motion and distance markers to the scene cue. A solar-eclipse scene uses visual.type solar-eclipse and visual.parameters.eclipsePhase of approach, alignment, footprint, or departure. Its Moon and shadow animate from the scene cue.

Bridge measurement diagrams and processes may include `visual.parameters.bridgeMeasurements`. New entries have a `bridgeId`, a measurement `kind` such as load, span, or deflection, a canonical `unit`, and either a numeric `value` or `range` with numeric `min` and `max`. Use `single` as the bridge ID when the narration gives no bridge name. An optional `range.maxUnit` records a different unit on the upper bound. The review screen and export derive their labels from these entries. Earlier storyboard versions keep their display, including legacy records without a measurement kind and versions with only `visual.parameters.labels`.

## 5. Render Approval and Job Status

| Method and route | Request | Response |
| --- | --- | --- |
| `GET /narration-voices` | No body. | **200** with defaultVoice and voice choices. When ElevenLabs is configured, Sarah is the default and George is also available. The Windows narrator is always available in the local studio. |
| `GET /narration-voices/{preset}/preview` | No body. | **200** with a short WAV sample for an ElevenLabs preset. Successful samples are cached in the server process. |
| `POST /projects/{projectId}/render-jobs` | storyboardVersionId and optional voicePreset. Use an option ID returned by `GET /narration-voices`. SQLite keeps the Windows default for omitted presets. Hosted approvals use the first available cloud voice. | **202** with the queued render job. |
| `POST /projects/{projectId}/rerender-jobs` | sourceVideoVersionId and an idempotency key. | **202** with a new render job using that export’s approved storyboard and narrator. The source MP4 remains available. **409 RENDER_ACTIVE_CONFLICT** if the project already has an active render. |
| `GET /jobs/{jobId}` | No body. | **200** with the current job. A failed job is returned as job data with a structured failure. |
| `POST /jobs/{jobId}/cancel` | `{"expectedAttempt":1}` and an idempotency key. | **202** with a terminal render job whose failure code is `RENDER_CANCELLED`. Earlier exports are preserved, and the cancelled job can be started again through retry. A stale or completed attempt returns **409 RENDER_CANCEL_CONFLICT**. |
| `POST /jobs/{jobId}/retry` | `{"expectedAttempt":1}` plus a new idempotency key. Send the failed job’s current `attempt`. For `NARRATION_FAILED`, include an optional `voicePreset` from `GET /narration-voices` to select a different voice. | **202** with the same job and approved storyboard, the next attempt number, and cleared progress and failure. A stale, superseded, active, nonretryable, or successful attempt returns **409 JOB_NOT_RETRYABLE**. Repeat the same key and body after an uncertain response to replay the acknowledgment. |

**Approve the exact version displayed**

```http
POST /api/v1/projects/prj_circuit/render-jobs
Content-Type: application/json
Idempotency-Key: 4a698606-b353-4ea2-98bf-8e01064e6806

{"storyboardVersionId":"sb_circuit_02","voicePreset":"sarah"}
```

```http
HTTP/1.1 202 Accepted
Location: /api/v1/jobs/job_render_01
Content-Type: application/json

{
  "id": "job_render_01",
  "projectId": "prj_circuit",
  "type": "render",
  "status": "queued",
  "stage": "queued",
  "progressPercent": null,
  "attempt": 1,
  "input": {"storyboardVersionId":"sb_circuit_02","voicePreset":"sarah"},
  "result": null,
  "failure": null
}
```

A revision from an earlier storyboard can send `expectedCurrentStoryboardVersionId` together with `baseStoryboardVersionId` if both storyboards use the same saved idea revision. The server uses the selected storyboard as the parent and checks the expected current version before promoting the result.

Storyboard revision jobs expose the submitted instruction and, when selected, the target scene ID in the job input. This lets the signed-in project owner resume the revision view after a reload.

Job types are planning, storyboard, storyboard_revision, render, caption_render, and post_caption_draft. Common statuses are queued, running, succeeded, and failed. A render uses stages queued, narrating, timing, rendering, verifying, and ready. Render progress is null outside the render stage until ready, when it is 100. For an interrupted attempt, persisted status can return to queued while the server recovers valid checkpoints.

A successful planning job has a result with assistantMessage. Successful storyboard jobs return storyboardVersionId and becameCurrent. A successful render or caption render returns videoVersionId and becameLatestReady.

For a completed render, GET returns the same job with status succeeded, stage ready, progressPercent 100, and `"result":{"videoVersionId":"vid_circuit_01","becameLatestReady":true}`. A job failure includes code, message, retryable, and optional details, such as the affected scene. The render job and video metadata expose the voice preset. The UI polls roughly once per second while a job is active and can resume polling from the saved project. Back off when repeated polls fail. Repeating a GET never queues work.

Approve the storyboard and create the job in the same database transaction. The local studio rejects a new approval with `409 STORYBOARD_REVISION_PENDING_CONFLICT` when a queued or running revision is based on that storyboard and its saved idea. Existing approvals remain replayable. Freeze resolved voice and rendering settings with the input. The local studio uses one approval per storyboard version. A request for a different voice on an already approved version returns `409 RENDER_VOICE_CONFLICT`. Create a storyboard revision before generating with another voice. Use a single immutable narrator throughout the video. Return the existing active or verified render for the same source and resolved settings, even if a second equivalent approval arrives with a different key. Route retries for a failed equivalent render through its existing job. Jobs may bind an earlier storyboard when the creator explicitly selects it. Only a verified output for the most recent successful generation intent becomes the latest-ready pointer. Keep earlier outputs accessible by ID.

## 6. Video Preview, Download, and Caption Revisions

| Method and route | Request | Response |
| --- | --- | --- |
| `GET /projects/{projectId}/videos` | Optional limit and cursor using the project list conventions. | **200** with video summaries and nextCursor. |
| `GET /videos/{videoVersionId}` | No body. | **200** with verified media metadata and relative media paths. |
| `GET /videos/{videoVersionId}/captions` | No body. | **200** with `segments`. Each segment has id, text, sceneTitle, startMs and endMs. **409 CAPTION_SOURCE_UNAVAILABLE** when the verified MP4 or its saved timing is unavailable. |
| `POST /videos/{videoVersionId}/caption-revisions` | One or more unique segment IDs and replacement text of up to 96 characters each. Requires an idempotency key. | **202** with a caption_render job tied to the base video. **409 RENDER_ACTIVE_CONFLICT** when the project has work queued or running. |
| `GET /videos/{videoVersionId}/stream` | Optional single byte Range for browser seeking. | **200** or **206** with MP4 data and inline disposition. |
| `GET /videos/{videoVersionId}/download` | Optional single byte Range. | **200** or **206** with the same bytes and attachment disposition. |

**Verified video response**

```json
{
  "id": "vid_circuit_01",
  "projectId": "prj_circuit",
  "storyboardVersionId": "sb_circuit_02",
  "renderJobId": "job_render_01",
  "parentVideoVersionId": null,
  "durationMs": 105451,
  "width": 1080,
  "height": 1920,
  "fps": 30,
  "mimeType": "video/mp4",
  "streamUrl": "/api/v1/videos/vid_circuit_01/stream",
  "downloadUrl": "/api/v1/videos/vid_circuit_01/download"
}
```

For a caption correction, send `{"edits":[{"segmentId":"cap_07","text":"The bulb lights up."}]}` to the chosen version's caption-revisions route. Preserve the selected video’s graphics, audio, and timing. Overlay corrected text in the caption area during the edited segments. The new MP4 gets a new videoVersionId and retains the parent reference. The previous video and its confirmed posts keep their original artifact.

Muted preview is a player control. Muting has no effect on the MP4, its audio track, project revisions or share history.

Media responses advertise **Accept-Ranges: bytes**. A satisfiable range returns **206** with Content-Range, and an unsatisfiable range returns **416** with the complete representation length. Both media routes stream the verified version. If storage cannot supply it, return **409 ARTIFACT_UNAVAILABLE** before sending video headers. [HTTP range requests](https://www.rfc-editor.org/rfc/rfc9110.html#name-range-requests)

## 7. Errors and Client Recovery

Use the same error envelope for rejected requests. Job failures use the same code, message, retryable and details fields within the job resource.

```json
{
  "error": {
    "code": "DRAFT_REVISION_CONFLICT",
    "message": "A newer draft is already saved.",
    "retryable": false,
    "requestId": "req_042",
    "details": {"currentDraftRevision": 3, "projectUrl": "/api/v1/projects/prj_circuit"}
  }
}
```

| Status or job outcome | Code examples | Client behavior |
| --- | --- | --- |
| **400 Bad Request** | INVALID_JSON, IDEMPOTENCY_KEY_REQUIRED | Correct the request before resending. |
| **403 Forbidden** | LOCAL_ORIGIN_REQUIRED | Report a local app origin problem. |
| **404 Not Found** | PROJECT_NOT_FOUND, VERSION_NOT_FOUND, JOB_NOT_FOUND | Refresh the project or return to My videos. |
| **409 Conflict** | DRAFT_REVISION_CONFLICT, STORYBOARD_VERSION_CONFLICT, STORYBOARD_REVISION_PENDING_CONFLICT, IDEMPOTENCY_KEY_REUSED, JOB_NOT_RETRYABLE, ARTIFACT_UNAVAILABLE | Refresh and resolve the state conflict. Preserve unsaved input. |
| **413 Content Too Large** | REQUEST_TOO_LARGE | Preserve the draft and prompt for shorter input. |
| **422 Unprocessable Content** | INPUT_REQUIRED, INPUT_TOO_LONG, INVALID_CAPTION_EDIT, INVALID_FORMAT_SOURCE, UNRESOLVED_REVIEW_FLAGS, INVALID_SCHEDULE, DESTINATION_CAPABILITY_UNSUPPORTED | Show the actionable message and field or scene details. |
| **503 Service Unavailable** | PUBLISHING_UNAVAILABLE, POST_CAPTION_DRAFT_UNAVAILABLE | Keep the export workflow usable and explain which integration needs attention. |
| **200 with failed job** | UPSTREAM_UNAVAILABLE, INVALID_STORYBOARD, ALIGNMENT_UNRESOLVED, RUNTIME_OUT_OF_RANGE, RENDER_FAILED, STORAGE_FULL | Offer retry only when allowed. For content errors, return the creator to the affected input. |

Set retryable only when trying the same operation again can help. For timed-out mutations, reuse the same idempotency key or retrieve the affected resource before making a new request. Never expose provider keys, raw provider responses, or stack traces to the browser.

## 8. Sharing Contracts

### Local manual sharing

The current studio uses the selected video’s verified download route and saves one private post draft per video version.

| Method and route | Request | Response |
| --- | --- | --- |
| `GET /videos/{videoVersionId}/post-draft` | No body. | **200** with revision and caption. A new draft starts at revision 0 with an empty caption. |
| `PUT /videos/{videoVersionId}/post-draft` | baseRevision and caption, up to 2,200 characters. An empty caption clears the draft. | **200** with revision and caption. Identical text returns the saved draft. **409 POST_DRAFT_CONFLICT** when different text was saved at a newer revision. |
| `POST /videos/{videoVersionId}/post-caption-suggestion` | No body. Requires an Idempotency-Key scoped to the video version. | **200** with videoVersionId and suggestedCaption from the approved storyboard. Retries with the same key share in-progress work or replay the completed suggestion across studio instances using the same database. A different request for the account returns **409 POST_CAPTION_IN_PROGRESS** while a claim is active. If the original attempt ends without a result, retry with the same key. The creator must apply and save it explicitly. |

These routes require an owned video. Mutations require a same-origin request. AI suggestions leave the MP4 and saved draft untouched.

### Instagram Publish now

The current Instagram implementation adds these routes under `/api/v1`. The video-scoped routes require ownership. Writes use same-origin requests.

| Route | Behavior |
| --- | --- |
| `GET /videos/{videoId}/instagram` | Returns connector availability, connection summary and publication history for this video. |
| `POST /videos/{videoId}/instagram/connect` | Returns Meta’s authorization URL with one-time state tied to the signed-in owner, origin, and selected version. |
| `POST /instagram/finish` | Exchanges the authorization code and returns the local composer URL. Requires the initiating account and origin. |
| `POST /videos/{videoId}/instagram/disconnect` | Removes the local connection and invalidates outstanding authorization state. |
| `POST /videos/{videoId}/instagram/publish` | Accepts destinationId and caption with an Idempotency-Key. Queues the confirmed Reel and returns its current state. |
| `POST /videos/{videoId}/instagram/check` | Accepts postId and requests a throttled read-only check where appropriate. |

The public bridge forwards the OAuth callback to the local browser and serves expiring signed MP4 transfers. A publish request that may have reached Meta stays in **Checking status** until the original container confirms its outcome.

### Planned connector contracts

MP4 download uses the verified media route in Section 6. It remains available with zero configured connectors. The sharing board exposes connector capabilities and enables each only after validation. The first rollout qualifies one provider. Each confirmed post targets one verified video and one connected destination.

| Method and route | Request | Response |
| --- | --- | --- |
| `GET /sharing/destinations` | No body. | **200** with `items`. An empty list means MP4-only sharing. Each item includes providerKey, displayName, capabilities, and connection. Capabilities include connect, publishNow, schedule and draftCaption booleans plus an optional captionMaxLength. Connection is null or includes accountId, accountHandle and status. |
| `POST /sharing/destinations/{providerKey}/connect` | projectId, videoVersionId and optional accountId for reconnect. Requires an idempotency key. | **200** with authorizationUrl. Bind the local return context and intended account, when provided, to short-lived one-time OAuth state. |
| `GET /sharing/destinations/{providerKey}/callback` | Provider callback parameters. | **303** to a server-selected local route after checking provider, state and expected account. On cancellation or error, return to the same composer. The browser restores draft text and schedule fields from same-tab session storage. Reconnecting the wrong account cannot change a saved post. |
| `POST /projects/{projectId}/post-caption-drafts` | videoVersionId and accountId. Requires an idempotency key. | **202** with a post_caption_draft job. Successful result contains videoVersionId, accountId and suggestedCaption. A new suggestion uses a new key. |
| `GET /projects/{projectId}/posts` | Optional videoVersionId, limit and cursor. | **200** with post summaries and nextCursor. With no version filter, show the project history across video versions. |
| `POST /projects/{projectId}/posts` | videoVersionId, accountId, caption and delivery. Requires an idempotency key. | **202** with the durably confirmed post and its status URL. |
| `GET /posts/{postId}` | No body. | **200** with status, video version, destination and any action required. Polling never publishes or resubmits. |
| `PATCH /posts/{postId}` | baseScheduleRevision and at least one explicit caption, videoVersionId or delivery change. Requires an idempotency key. | **200** with the new revision. The caller submits explicitly reviewed changes. A destination change requires a separate confirmation. |
| `POST /posts/{postId}/cancel` | baseScheduleRevision. Requires an idempotency key. | **200** with canceled status when submission can still be prevented. |

The AI post-caption job uses only the approved educational content for the selected verified version and the connector’s caption constraints. Applying its suggestion is a browser action. It does not edit the saved composer text, the video or a confirmed post. Ignore stale suggestions if the creator has since selected a different version or account.

**Confirm a scheduled post**

```json
{
  "videoVersionId": "vid_circuit_01",
  "accountId": "dst_creator_01",
  "caption": "A quick guide to how a switch completes a circuit.",
  "delivery": {
    "mode": "scheduled",
    "scheduledAt": "2026-12-10T13:00:00Z",
    "timeZone": "Asia/Kolkata"
  }
}
```

Send `"delivery":{"mode":"now"}` for immediate publishing. For scheduled delivery, require a supported scheduling capability, a future UTC instant and a valid named zone. Reject nonexistent local times and require an explicit offset for a repeated local hour. The UI shows that the local worker must be online at the due time.

**Accepted post response**

```json
{
  "id": "post_circuit_01",
  "projectId": "prj_circuit",
  "videoVersionId": "vid_circuit_01",
  "providerKey": "example_destination",
  "accountId": "dst_creator_01",
  "accountHandle": "teachscene_demo",
  "caption": "A quick guide to how a switch completes a circuit.",
  "delivery": {
    "mode": "scheduled",
    "scheduledAt": "2026-12-10T13:00:00Z",
    "timeZone": "Asia/Kolkata"
  },
  "scheduleRevision": 1,
  "status": "scheduled",
  "permalink": null,
  "action": null
}
```

Statuses are scheduled, preparing, publishing, checking_provider, published, action_required, and canceled. The UI labels checking_provider as **Checking status**. Check connector capabilities, account authorization, artifact readiness and schedule revision before committing a submission. Use **422 DESTINATION_CAPABILITY_UNSUPPORTED** when the requested action is unavailable and **503 PUBLISHING_UNAVAILABLE** when the connector is disabled. If the connector cannot meet a required disclosure, return **422 DISCLOSURE_REQUIRES_MANUAL_POST** with the verified MP4 download URL.

Only allow edits and cancellation while submission can still be stopped atomically. Use **409 POST_SUBMISSION_COMMITTED** for a submission that crossed that boundary and **409 SCHEDULE_REVISION_CONFLICT** for stale edits. A new render leaves existing posts bound to their confirmed versions. Hold uncertain submissions in checking_provider while reconciling the original attempt. Prevent duplicate submissions for the same account and version while the outcome is unresolved. For a missed local schedule, return action_required and SCHEDULE_MISSED with the supported reschedule or publish_now actions. A confirmed post stays published while its permalink is resolved.

## 9. Acceptance and Database Handoff

- Create a project, save an edit manually, refresh the browser, and recover exactly the acknowledged draft. Simulate simultaneous saves and confirm the older write returns a conflict.
- Generate and revise the storyboard, including a provider failure and a result that completes after a newer draft was saved. Ensure the prior draft remains accessible.
- Approve twice, interrupt a worker, and resume by the same job ID. Confirm the render remains bound to the selected storyboard and settings.
- Verify preview seeking and download of the same MP4. Correct one caption and confirm the original remains accessible by ID.
- Verify a reused format creates a fresh storyboard, a muted preview leaves the MP4 unchanged, and an AI post caption only becomes the creator’s post text when explicitly applied and confirmed.
- Before enabling a connector, test a controlled account, stale schedule edits where supported, reconnect to the same account, restart after a missed time, and a lost provider response. Verify no duplicate or wrong-account posts.
- In the database design, map durable project revisions, version lineage, job attempts, idempotency records, media readiness, account references, and post submission locks to constraints and transactions.
