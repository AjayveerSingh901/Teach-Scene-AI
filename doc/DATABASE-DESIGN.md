# TeachScene AI V1 Database Design

## Current Atlas data model

Deletion checks for queued and running planning turns in the same transaction that marks the project deleted. Atlas serializes concurrent planning submissions through the project head. SQLite checks the render, storyboard and planning queues using the same project ID for all three queries.

Compound-interest storyboard scenes can store `visual.parameters.transactions`. Each entry has `startingBalance`, `operation`, `amount` and `resultingBalance`. Operations are `set`, `add`, `subtract` and `hold`. These fields live inside the saved storyboard. No separate table or data migration is required.

The [workspace](../app/atlas-workspace.ts) creates collections and indexes through the MongoDB driver. Use a transaction-capable replica set. SQLite remains a separate local backend. Changing the storage setting does not copy data.

| Collections | Relationship and invariant |
| --- | --- |
| `accounts`, `sessions` | Sessions reference the account and expire. Check project ownership before exposing data. |
| `projects`, `project_drafts`, `project_create_requests` | Owner-scoped project heads point to numbered drafts. Save against the expected revision. Replay creation keys without recreating a deleted project. |
| `template_settings`, `planning_jobs` | Account preference references a ready export's storyboard. Drafts keep a snapshot of the selected beats. Planning turns are ordered by project sequence with a unique project and request key. |
| `storyboard_jobs`, `storyboard_requests`, `storyboard_versions` | Generation and revision reference a source draft. Each successful version is retained separately from the current project selection. |
| `render_jobs`, `render_requests`, `video_versions` | Render attempts carry a claim and lease. Jobs can temporarily hold narration chunks. A verified video links its project, approved storyboard, render job and optional parent video to storage metadata. |
| `post_drafts`, `post_caption_claims`, `post_caption_suggestions` | Drafts and repeatable AI suggestions are scoped to the selected video. Claims coordinate overlapping requests. |
| `instagram_connections`, `instagram_oauth_states`, `instagram_posts` | Connections and OAuth state support account authorization. Post records track publishing and history. Removing a record from history does not remove Instagram media. |

Final MP4 bytes live on disk or in private S3. New S3 records persist the object key, SHA-256 and verified version ID. Older records without a version ID must verify the current object before signing it. In-flight browser uploads also need temporary files on the original service instance. See [Atlas rendering](../app/atlas-renders.ts), [storage](../app/atlas-media.ts) and [SQLite projects](../app/projects.ts).

## Historical local design

The following sections preserve the original laptop-first specification. Use the current guide above for hosted behavior.

**Purpose** Define durable state for the laptop-first V1 and the requirements for a later MongoDB migration.\
**Related documents** [V1 PRD](PRD.md) · [System Design](SYSTEM-DESIGN.md) · [API Design](API-DESIGN.md)

## 1. Database Decision and Ownership

Use **SQLite for the local prototype**. The Node server is the sole application writer. Render child processes produce files and report progress to the server. Keep SQLite, private media, and work files on the same laptop. A later hosted version can move its data to MongoDB. The browser continues to use the V1 API contracts.

The proposed Windows default for the database is **%LOCALAPPDATA%/TeachSceneAI/data/teachscene.sqlite**. Enable foreign keys on every connection. Use short write transactions and set a bounded busy timeout. Use WAL on a local disk and keep the database outside synced folders. Keep backup and recovery operations aware of the database journal and referenced media. Use schema migrations tracked by the app; validate that the chosen SQLite runtime supports the reference schema and passes the acceptance tests. [SQLite foreign keys](https://sqlite.org/foreignkeys.html) · [WAL](https://sqlite.org/wal.html) · [Transactions](https://sqlite.org/lang_transaction.html)

Use opaque text IDs so the same identities can move to MongoDB. Store instants as UTC Unix milliseconds and convert to RFC 3339 at the API boundary. Use integer milliseconds for media time. Store a named IANA time zone with scheduled posts.

## 2. Core Records and Relationships

```mermaid
erDiagram
    PROJECTS ||--o{ PROJECT_DRAFTS : saves
    PROJECT_DRAFTS ||--o{ STORYBOARD_VERSIONS : supplies
    PROJECTS ||--o{ JOBS : owns
    PROJECTS ||--o{ PLANNING_MESSAGES : holds
    JOBS ||--o{ JOB_ATTEMPTS : retries
    JOB_ATTEMPTS ||--o{ JOB_CHECKPOINTS : records
    JOBS ||--o| VIDEO_VERSIONS : produces
    STORYBOARD_VERSIONS ||--o{ VIDEO_VERSIONS : source
    VIDEO_VERSIONS ||--o{ VIDEO_NARRATION_TRACKS : uses
    NARRATION_ASSETS ||--o{ VIDEO_NARRATION_TRACKS : provides
    VIDEO_VERSIONS ||--o{ POSTS : targets
    PUBLISHING_CONNECTIONS ||--o{ POSTS : publishes
    POSTS ||--o{ POST_ATTEMPTS : attempts
```

| Record | Responsibility |
| --- | --- |
| **projects** | Current draft, current reviewable storyboard, latest ready video, and monotonic order for accepted render intents. |
| **project_drafts** | Immutable draft snapshots. An optional format stores source storyboard provenance and a bounded snapshot of generic teaching beats. The current revision increments when editable draft fields change. |
| **planning_messages** | User and assistant messages tied to the input revision and planning job. The ordinal gives a stable conversation order. |
| **storyboard_versions** | Immutable lineage with the source input revision and an optional parent. Scene data and changed scene IDs are stored as validated JSON. |
| **jobs**, **job_attempts**, **job_checkpoints** | Stable job ID and input snapshot, execution attempts with leases, and reusable outputs. A render job includes its approval snapshot. A post-caption draft job references the selected video and stores its suggestion as a result without altering the video or its posts. |
| **narration_assets**, **video_narration_tracks** | Cache entries for matching audio and timing, plus ordered references from each video version. |
| **video_versions** | Verified MP4 metadata and timeline reference. Caption edits produce a new video with a parent reference. Availability tracks whether the referenced artifact can currently be served. |
| **idempotency_records** | Canonical request hash and the original successful API response for an operation key. |
| **publishing_connections**, **posts**, **post_attempts** | Provider-scoped verified account reference, confirmed target and schedule, and durable provider submission and reconciliation state. |

Jobs store an API-safe input snapshot and result or failure. Any JSON field has an application schema; SQLite checks JSON syntax, while the application enforces payload shape, render settings, scene rules, and stage-specific transitions. Freeze version data after creation. A video version can change availability when verification detects that its file is missing or corrupt.

The Project, Storyboard, Job, Video, and Post API objects are projections. Map internal column names, file keys, and credential references at the service boundary. Preserve job result flags such as **becameCurrent** and **becameLatestReady** as the outcome of the original completion.

## 3. Transactions and Concurrency

Use short transactions for state changes involving a read and subsequent write. Reserve a write with **BEGIN IMMEDIATE** when it simplifies a competing claim or approval. Never hold a transaction open across a provider request, rendering, or file IO. [SQLite transaction behavior](https://sqlite.org/lang_transaction.html)

### Project creation and draft saving

- Create the project, its first draft, and the idempotency response together. The deferred current-draft reference permits both rows to be inserted in one transaction.
- On PATCH, compare **baseDraftRevision** to the current revision. Insert the next immutable snapshot and update the pointer in the same transaction. A stale revision gets **409 DRAFT_REVISION_CONFLICT** and leaves the saved draft untouched.
- Planning initiation persists the user message and its job together. Completion appends an assistant message linked to that job. A failed attempt keeps the user message.
- A storyboard job captures the input revision and expected storyboard pointer. The completion transaction inserts the result and moves the project pointer only when both captured values still match. Preserve stale results for review. Progress updates leave the draft revision unchanged.

- A selected format must come from a verified ready video at selection time. Freeze its generic teaching beats in the new immutable draft revision. Only structural beat keys are copied. Opening the draft or generating from it uses the snapshot, so a later source revision cannot change it.
- A post-caption draft job binds the selected ready video and destination connection when accepted. Keep the connection ID in the API-safe input snapshot and verify it at acceptance. Store the suggestion in the job result. No post or video row changes until a separate user action saves or confirms it.

### Render approval and idempotency

1. Look up the operation, scope, and idempotency key. If the canonical request hash matches, replay the saved response. A different hash for the same key returns **409 IDEMPOTENCY_KEY_REUSED**.
2. Validate that the selected storyboard belongs to the project and is eligible to render. Freeze the provider, narrator, profile, and renderer inputs. For a caption render, bind the selected video and verify that it matches the storyboard lineage.
3. Resolve a semantic render key from the immutable source and resolved settings. Include the caption edit payload and base video ID for a caption render. An equivalent active, ready, or failed job resolves to that same logical job; retry the failed job through the retry route. If the selected output is unavailable, surface the artifact issue and require explicit recovery.
4. For a new render, allocate the next project render intent and insert the job containing the approval snapshot. Record the successful **202** response, including its job URL, in the same transaction. Only acknowledge after commit. A second request with a new key and equivalent inputs records its replay against the existing job.

Normalize the request body deterministically when hashing it. The idempotency operation and scope include the action and resource ID; use a workspace scope for project creation. Keep the successful response snapshot for the local workspace lifetime. This preserves replay after a restart and avoids deleting deduplication data while a job is still actionable.

### Dispatch, retry, and completion

Local SQLite migration 13 adds **template_settings**, with one optional default storyboard source per account. The server verifies that the source is owned and exported. Creating with the default snapshots its teaching beats in the new draft. If the source project is deleted, future default-based drafts start blank.

Local SQLite migration 12 adds the Instagram connector tables. **instagram_connections** stores the owner’s verified destination and encrypted token. **instagram_oauth_states** binds the expiring one-time login state to the owner, video version and local origin. **instagram_posts** records the confirmed video, account, caption and idempotency key, plus the Meta container and processing state. A worker claims each step, and a resumed submission uses the existing container for status checks.

Local SQLite migration 11 adds **post_caption_claims**. An atomic claim tracks one active suggestion per account and ties it to a video version, request key, and expiring token. The result is stored in **idempotency_records** in the same transaction that removes its claim. The token prevents a replaced worker from committing a late result.

Local SQLite migration 10 adds **post_drafts** with one row per video version, a foreign key to **video_versions**, a revision counter, and caption text. The server checks project ownership and compares the submitted revision in the save transaction. Gemini suggestions are returned separately and become durable only when the creator explicitly saves the caption.

Local SQLite migration 9 stores a bounded format snapshot in each selected draft revision and records planning turns against their saved draft revision. The planning worker claims jobs with a lease and stores the reply separately from the draft. SQLite migration 14 adds optional topic context to each planning job. Migration 15 adds a snapshot of the title and explanation so planning can use the current editor fields, including a cleared explanation. Both migrations preserve earlier turns. SQLite migration 16 adds a nullable explanation to immutable draft revisions. Earlier source text and notes are retained, and a supplied explanation takes precedence for generated content. Applying a reply updates the on-screen topic. Create storyboard saves any draft changes before submitting the storyboard job.

Local SQLite migration 8 allows caption render jobs alongside the single storyboard approval. Each caption job stores its base video ID, normalized edits, and the hash of the base timing file. The verified result points to the base through `parentVideoVersionId`. Workers use the base MP4 frames and replace the caption card at edited cues only. The revised export copies the base AAC track and records the corrected text with the original frame timings.

The local SQLite workspace uses migration 7 for render recovery. A retry archives the previous failure, increments `render_jobs.attempt`, and requeues the same approved storyboard in a single transaction with its idempotency record. The worker starts from narration using a new claim token and output directory. Previous verified video records and files remain available. Checkpoint reuse is reserved for the hosted design below.

Migration 17 adds `render_jobs.voice_preset` and `voice_settings_json`. Existing jobs use the Windows narrator. An ElevenLabs approval saves the voice ID and model with the job. Retries reuse those settings and read the API key from the environment. Caption-only jobs inherit the source export’s preset and settings while reusing its audio. Migration 19 permits configured voice presets and preserves existing render relationships and order. New configured narrators also snapshot their display label in the saved settings.

- Claim a due queued job in a transaction. Insert the attempt with a unique ID, lease deadline and attempt number, then set that ID on the job. The running-render index enforces one active media job. Storyboard work can run while a media job is active.
- The server accepts progress, renewal, and completion only for the current running attempt and writer identity. A stale event updates zero rows. After expiry, mark that attempt expired and make the job reclaimable together. Use new scratch paths for a new attempt.
- A user retry with a valid new idempotency key requeues the same job after a retryable failure. Clear its failure projection when requeueing and retain attempts and checkpoints. The next claim increments the attempt number. Checkpoint reuse requires a matching input hash and verified files.
- On success, insert the verified video version and its ordered narration references, record the result, finish the attempt, and update the project pointer in one transaction. Accept the pointer update only when the job's render intent is newer than the highest healthy ready intent. A late older job retains its verified output; its result reports that it did not become latest.
- If the latest artifact becomes unavailable, update its availability and select the highest still-available ready version for the project. Preserve the unavailable version metadata so its history and confirmed posts can still explain what happened.

Keep provider calls and file staging outside these transactions. If an HTTP response is lost after commit, idempotency makes the accepted operation discoverable. If a file was promoted before the database committed, recover it using the validated manifest.

## 4. Media Files and Recovery

Keep WAVs, MP4s, alignment sidecars, and temporary files in private local storage. The database holds relative logical keys, byte counts, hashes, and verification metadata. The app resolves keys inside its configured media root. The browser receives URLs for verified assets.

1. Write attempt outputs under a unique work directory. Record each reusable checkpoint with a hash of the stage's exact inputs and a manifest of finished files.
2. Verify the final staged MP4 and write a manifest containing the proposed video ID, output key, checksum, byte count, and attempt ID. Persist the checkpoint before moving the file. Only the parent promotes it to the private media location.
3. Promote the file on the same volume and complete the SQLite transaction described above. A ready video must have a verified artifact. On restart, compare proposed ID, size, checksum, and attempt identity before completing an interrupted promotion.
4. Hold media referenced by a ready video or a pending or unresolved post. Keep narration while referenced by a video or a reusable checkpoint. Remove expired orphaned scratch files only after checking live leases, checkpoint references, and publish state. Report lost media using **ARTIFACT_UNAVAILABLE**.

SQLite migration 18 adds `render_jobs.rerender_source_video_id` and `storyboard_jobs.revision_base_id`. A re-render records the source video and copies the saved voice settings into a new job. The original approval remains unique per storyboard version. An earlier storyboard revision can record its actual parent separately from the expected current storyboard for conflict checks.

Narration reuse hashes the approved text, provider, selected voice, delivery settings and alignment format. Store the timing and the hash of the exact WAV together. Changes to visual style or caption wording can reuse speech. A spoken change regenerates the affected passage and shifts later offsets.

For backup, pause writes and cleanup while taking a consistent SQLite backup and copying its matching referenced media. Verify restore and hashes in an isolated directory. Keep OAuth secrets in protected server-side storage and restore connection references by reconnecting when credentials are unavailable.

## 5. Sharing, Schedules, and Submission Safety

A confirmed post holds the same-project video ID and the verified publishing connection ID. The connection’s immutable provider key and external account ID represent a stable destination even if its display handle changes. If the owner connects a different account, existing posts stay bound to their original destination.

- Save the confirmed post and its idempotency record together. Persist the UTC delivery instant and named time zone. For **Publish now**, the scheduled time and zone are empty, and the dispatcher starts from the preparing state.
- Edits and cancellation compare **baseScheduleRevision** and require that a submission can still be prevented. Update the post and increment its revision atomically. A worker preparing an earlier revision must discard its work before submission.
- Immediately before sending the publish request, recheck authorization, video readiness, expected revision and current state. Record submission commitment and the attempt together, then make the external call. Persist provider IDs as they are learned.
- For a possible submission with no reliable response, keep **checking_provider** and an unresolved attempt. Reconcile it before another send. A unique partial index blocks a new active post for the same account and MP4 while the original is active or awaiting resolution. Reopening a known-unsent job requires verified provider evidence and a guarded update. A missed scheduled time becomes **action_required**.
- A confirmed publisher response records the provider media ID and marks the post **published**. A permalink can be filled separately. Enforce uniqueness for each account and confirmed provider media ID.

The first enabled connector is subject to qualification. At most one connection is current per provider. Leave the publishing tables empty when operating with MP4-only sharing. Resolve supported actions from the server connector configuration and verified account access at the API boundary. Keep access tokens out of SQLite rows, idempotency response snapshots, and logs.

## 6. Reference SQLite Schema

This first schema contains 14 tables. It defines the storage and constraint baseline for implementation. Migrations should run transactionally and be tested against both an empty database and a copy of existing data. The server enforces cross-row transition rules and file verification where a SQL constraint cannot see the relevant state. [SQLite partial indexes](https://sqlite.org/partialindex.html)

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE projects (
  id TEXT PRIMARY KEY NOT NULL,
  current_draft_revision INTEGER NOT NULL DEFAULT 1 CHECK (current_draft_revision >= 1),
  current_storyboard_id TEXT,
  latest_ready_video_id TEXT,
  next_render_intent INTEGER NOT NULL DEFAULT 1 CHECK (next_render_intent >= 1),
  latest_ready_intent INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  CHECK (latest_ready_intent >= 0 AND latest_ready_intent < next_render_intent),
  CHECK ((latest_ready_video_id IS NULL AND latest_ready_intent = 0)
      OR (latest_ready_video_id IS NOT NULL AND latest_ready_intent > 0)),
  FOREIGN KEY (id, current_draft_revision) REFERENCES project_drafts(project_id, revision)
    DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (id, current_storyboard_id) REFERENCES storyboard_versions(project_id, id),
  FOREIGN KEY (id, latest_ready_video_id) REFERENCES video_versions(project_id, id)
) STRICT;

CREATE TABLE project_drafts (
  project_id TEXT NOT NULL REFERENCES projects(id),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  input_kind TEXT NOT NULL CHECK (input_kind IN ('topic','notes','script')),
  input_text TEXT NOT NULL CHECK (length(input_text) <= 20000),
  notes TEXT NOT NULL CHECK (length(notes) <= 20000),
  explanation TEXT CHECK (length(explanation) <= 40002),
  format_source_storyboard_id TEXT REFERENCES storyboard_versions(id),
  format_beats_json TEXT,
  created_at_ms INTEGER NOT NULL,
  CHECK ((format_source_storyboard_id IS NULL) = (format_beats_json IS NULL)),
  CHECK (CASE WHEN format_beats_json IS NULL THEN 1
      WHEN json_valid(format_beats_json) THEN json_type(format_beats_json) = 'array'
        AND json_array_length(format_beats_json) BETWEEN 3 AND 8 ELSE 0 END),
  PRIMARY KEY (project_id, revision)
) STRICT;

CREATE TABLE storyboard_versions (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL,
  parent_version_id TEXT,
  source_draft_revision INTEGER NOT NULL,
  schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
  title TEXT NOT NULL,
  estimated_duration_ms INTEGER NOT NULL CHECK (estimated_duration_ms BETWEEN 60000 AND 120000),
  scenes_json TEXT NOT NULL CHECK (json_valid(scenes_json)),
  changed_scene_ids_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(changed_scene_ids_json)),
  created_at_ms INTEGER NOT NULL,
  UNIQUE (project_id, id),
  CHECK (parent_version_id IS NULL OR parent_version_id <> id),
  FOREIGN KEY (project_id, source_draft_revision) REFERENCES project_drafts(project_id, revision),
  FOREIGN KEY (project_id, parent_version_id) REFERENCES storyboard_versions(project_id, id)
) STRICT;

CREATE TABLE jobs (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id),
  type TEXT NOT NULL CHECK (type IN ('planning','storyboard','storyboard_revision','render','caption_render','post_caption_draft')),
  status TEXT NOT NULL CHECK (status IN ('queued','running','succeeded','failed')),
  stage TEXT NOT NULL,
  source_draft_revision INTEGER,
  storyboard_id TEXT,
  base_video_id TEXT,
  input_json TEXT NOT NULL CHECK (json_valid(input_json)),
  approved_at_ms INTEGER,
  dedupe_key TEXT,
  render_intent INTEGER CHECK (render_intent > 0),
  active_attempt_id TEXT,
  progress_percent INTEGER CHECK (progress_percent BETWEEN 0 AND 100),
  result_json TEXT CHECK (result_json IS NULL OR json_valid(result_json)),
  failure_json TEXT CHECK (failure_json IS NULL OR json_valid(failure_json)),
  available_at_ms INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  UNIQUE (project_id, id),
  UNIQUE (project_id, render_intent),
  UNIQUE (project_id, dedupe_key),
  CHECK ((status = 'running' AND active_attempt_id IS NOT NULL)
      OR (status <> 'running' AND active_attempt_id IS NULL)),
  CHECK ((status = 'succeeded') = (result_json IS NOT NULL)),
  CHECK ((status = 'failed') = (failure_json IS NOT NULL)),
  CHECK (
    (type IN ('render','caption_render') AND approved_at_ms IS NOT NULL
      AND render_intent IS NOT NULL AND dedupe_key IS NOT NULL AND storyboard_id IS NOT NULL)
    OR (type NOT IN ('render','caption_render') AND approved_at_ms IS NULL
      AND render_intent IS NULL AND dedupe_key IS NULL
      AND (type = 'post_caption_draft' OR source_draft_revision IS NOT NULL))
  ),
  CHECK ((type IN ('caption_render','post_caption_draft')) = (base_video_id IS NOT NULL)),
  CHECK (type <> 'storyboard_revision' OR storyboard_id IS NOT NULL),
  FOREIGN KEY (project_id, source_draft_revision) REFERENCES project_drafts(project_id, revision),
  FOREIGN KEY (project_id, storyboard_id) REFERENCES storyboard_versions(project_id, id),
  FOREIGN KEY (project_id, base_video_id) REFERENCES video_versions(project_id, id),
  FOREIGN KEY (id, active_attempt_id) REFERENCES job_attempts(job_id, id)
) STRICT;

CREATE UNIQUE INDEX one_running_render ON jobs((1))
  WHERE status = 'running' AND type IN ('render','caption_render');

CREATE TABLE planning_messages (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL CHECK (ordinal >= 1),
  job_id TEXT NOT NULL,
  source_draft_revision INTEGER NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  text TEXT NOT NULL CHECK (length(text) > 0),
  created_at_ms INTEGER NOT NULL,
  UNIQUE (project_id, ordinal),
  UNIQUE (job_id, role),
  FOREIGN KEY (project_id, source_draft_revision) REFERENCES project_drafts(project_id, revision),
  FOREIGN KEY (project_id, job_id) REFERENCES jobs(project_id, id)
) STRICT;

CREATE TABLE job_attempts (
  job_id TEXT NOT NULL REFERENCES jobs(id),
  id TEXT NOT NULL,
  attempt_no INTEGER NOT NULL CHECK (attempt_no >= 1),
  worker_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('running','succeeded','failed','expired')),
  lease_until_ms INTEGER NOT NULL,
  started_at_ms INTEGER NOT NULL,
  finished_at_ms INTEGER,
  PRIMARY KEY (job_id, id),
  UNIQUE (job_id, attempt_no),
  CHECK ((state = 'running') = (finished_at_ms IS NULL))
) STRICT;
CREATE UNIQUE INDEX one_active_job_attempt ON job_attempts(job_id) WHERE state = 'running';

CREATE TABLE job_checkpoints (
  job_id TEXT NOT NULL,
  attempt_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  input_hash TEXT NOT NULL CHECK (length(input_hash) = 64),
  manifest_json TEXT NOT NULL CHECK (json_valid(manifest_json)),
  created_at_ms INTEGER NOT NULL,
  PRIMARY KEY (job_id, attempt_id, stage, input_hash),
  FOREIGN KEY (job_id, attempt_id) REFERENCES job_attempts(job_id, id)
) STRICT;

CREATE TABLE narration_assets (
  id TEXT PRIMARY KEY NOT NULL,
  input_hash TEXT NOT NULL UNIQUE CHECK (length(input_hash) = 64),
  audio_key TEXT NOT NULL UNIQUE,
  audio_sha256 TEXT NOT NULL CHECK (length(audio_sha256) = 64),
  duration_ms INTEGER NOT NULL CHECK (duration_ms > 0),
  alignment_json TEXT NOT NULL CHECK (json_valid(alignment_json)),
  created_at_ms INTEGER NOT NULL
) STRICT;

CREATE TABLE video_versions (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL,
  storyboard_id TEXT NOT NULL,
  render_job_id TEXT NOT NULL UNIQUE,
  parent_video_id TEXT,
  media_key TEXT NOT NULL UNIQUE,
  media_sha256 TEXT NOT NULL CHECK (length(media_sha256) = 64),
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  duration_ms INTEGER NOT NULL CHECK (duration_ms BETWEEN 60000 AND 120000),
  width INTEGER NOT NULL CHECK (width = 1080),
  height INTEGER NOT NULL CHECK (height = 1920),
  fps INTEGER NOT NULL CHECK (fps = 30),
  captions_json TEXT NOT NULL CHECK (json_valid(captions_json)),
  timeline_key TEXT NOT NULL,
  availability TEXT NOT NULL DEFAULT 'ready' CHECK (availability IN ('ready','unavailable')),
  created_at_ms INTEGER NOT NULL,
  UNIQUE (project_id, id),
  CHECK (parent_video_id IS NULL OR parent_video_id <> id),
  FOREIGN KEY (project_id, storyboard_id) REFERENCES storyboard_versions(project_id, id),
  FOREIGN KEY (project_id, render_job_id) REFERENCES jobs(project_id, id),
  FOREIGN KEY (project_id, parent_video_id) REFERENCES video_versions(project_id, id)
) STRICT;

CREATE TABLE video_narration_tracks (
  video_id TEXT NOT NULL REFERENCES video_versions(id),
  position INTEGER NOT NULL CHECK (position >= 0),
  asset_id TEXT NOT NULL REFERENCES narration_assets(id),
  PRIMARY KEY (video_id, position)
) STRICT;

CREATE TABLE idempotency_records (
  operation TEXT NOT NULL,
  scope_id TEXT NOT NULL,
  key TEXT NOT NULL,
  request_hash TEXT NOT NULL CHECK (length(request_hash) = 64),
  http_status INTEGER NOT NULL CHECK (http_status BETWEEN 200 AND 299),
  response_json TEXT NOT NULL CHECK (json_valid(response_json)),
  location TEXT,
  created_at_ms INTEGER NOT NULL,
  PRIMARY KEY (operation, scope_id, key)
) STRICT;

CREATE TABLE publishing_connections (
  id TEXT PRIMARY KEY NOT NULL,
  provider_key TEXT NOT NULL CHECK (length(provider_key) > 0),
  provider_account_id TEXT NOT NULL CHECK (length(provider_account_id) > 0),
  handle TEXT NOT NULL,
  credential_ref TEXT,
  token_expires_at_ms INTEGER,
  status TEXT NOT NULL CHECK (status IN ('connected','disconnected','reconnect_required')),
  is_current INTEGER NOT NULL CHECK (is_current IN (0,1)),
  updated_at_ms INTEGER NOT NULL,
  UNIQUE (provider_key, provider_account_id),
  CHECK (status <> 'connected' OR credential_ref IS NOT NULL)
) STRICT;
CREATE UNIQUE INDEX one_current_connection_per_provider ON publishing_connections(provider_key)
  WHERE is_current = 1;

CREATE TABLE posts (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL,
  video_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES publishing_connections(id),
  caption TEXT NOT NULL,
  delivery_mode TEXT NOT NULL CHECK (delivery_mode IN ('now','scheduled')),
  scheduled_at_ms INTEGER,
  time_zone TEXT,
  schedule_revision INTEGER NOT NULL DEFAULT 1 CHECK (schedule_revision >= 1),
  status TEXT NOT NULL CHECK (
    status IN ('scheduled','preparing','publishing','checking_provider','published','action_required','canceled')
  ),
  submission_committed_at_ms INTEGER,
  provider_media_id TEXT,
  permalink TEXT,
  action_json TEXT CHECK (action_json IS NULL OR json_valid(action_json)),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  UNIQUE (account_id, provider_media_id),
  CHECK ((delivery_mode = 'scheduled' AND scheduled_at_ms IS NOT NULL AND time_zone IS NOT NULL)
      OR (delivery_mode = 'now' AND scheduled_at_ms IS NULL AND time_zone IS NULL)),
  CHECK (status <> 'published' OR provider_media_id IS NOT NULL),
  CHECK (status NOT IN ('publishing','checking_provider','published') OR submission_committed_at_ms IS NOT NULL),
  CHECK (status NOT IN ('scheduled','preparing','canceled') OR submission_committed_at_ms IS NULL),
  FOREIGN KEY (project_id, video_id) REFERENCES video_versions(project_id, id)
) STRICT;
CREATE UNIQUE INDEX one_open_post_per_target ON posts(account_id, video_id)
  WHERE status IN ('scheduled','preparing','publishing','checking_provider','action_required');

CREATE TABLE post_attempts (
  post_id TEXT NOT NULL REFERENCES posts(id),
  attempt_no INTEGER NOT NULL CHECK (attempt_no >= 1),
  schedule_revision INTEGER NOT NULL CHECK (schedule_revision >= 1),
  state TEXT NOT NULL CHECK (state IN ('prepared','committed','uncertain','confirmed','not_sent')),
  provider_container_id TEXT,
  provider_media_id TEXT,
  started_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (post_id, attempt_no)
) STRICT;
CREATE UNIQUE INDEX one_unresolved_submission ON post_attempts(post_id)
  WHERE state IN ('committed','uncertain');

CREATE INDEX project_recency ON projects(updated_at_ms DESC, id DESC);
CREATE INDEX storyboard_history ON storyboard_versions(project_id, created_at_ms DESC, id DESC);
CREATE INDEX job_dispatch ON jobs(status, available_at_ms, id);
CREATE INDEX job_history ON jobs(project_id, created_at_ms DESC, id DESC);
CREATE INDEX attempt_expiry ON job_attempts(state, lease_until_ms);
CREATE INDEX video_history ON video_versions(project_id, created_at_ms DESC, id DESC);
CREATE INDEX audio_asset_references ON video_narration_tracks(asset_id);
CREATE INDEX posts_due ON posts(status, scheduled_at_ms, id);
CREATE INDEX post_history ON posts(project_id, created_at_ms DESC, id DESC);
```

## 7. MongoDB Production Migration

Treat the move as a planned cutover. Keep the local API contracts and identifiers stable. Keep persistence access behind project, job, video, and publishing operations so callers are independent of SQL or Mongoose.

| SQLite record family | MongoDB mapping and invariant |
| --- | --- |
| Projects, drafts, storyboards | Separate collections for the live project and immutable version history. Embed each storyboard's bounded scenes in its version document. Preserve draft revisions, parent IDs and same-project ownership. |
| Jobs, attempts, checkpoints, idempotency | Use collections with compound unique keys and conditional updates for revision and attempt fences. Keep job history bounded per document by storing attempts separately. Preserve stable job IDs and durable response replay. |
| Video versions and narration references | Preserve media IDs, hashes, ordered speech references and immutable metadata. Move physical media to hosted object storage in a separate verified transfer. |
| Connections, posts, provider attempts | Preserve provider-plus-account identity, the copied teaching structure on draft snapshots, schedule revision, provider IDs and unresolved submission state. Recreate uniqueness and active-submission guards using MongoDB-compatible indexes and transactional checks. |

Use MongoDB in hosted development and production after cutover. Use separate TeachScene AI database names and credentials when reusing the Atlas and Mongoose patterns from Marry Mint. Use a deployment that supports multi-document transactions. Claim jobs with conditional atomic updates. Approvals, queued work and deduplication records still commit together. [MongoDB atomicity](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/) · [MongoDB transaction requirements](https://www.mongodb.com/docs/manual/core/transactions-production-consideration/)

Cutover plan:

1. Put the source in maintenance mode. Stop accepting new jobs and drain or explicitly pause running attempts. Reconcile in-flight publish submissions before enabling the target scheduler. Take a consistent database and media snapshot.
2. Import with stable IDs and version links. Apply MongoDB validation and equivalent uniqueness constraints. Transfer media separately and check each referenced key and hash. Reconnect publishing accounts using fresh credentials where necessary.
3. Validate record counts, all references, latest-ready pointers, idempotency replays and the job/publish acceptance suite. Run that same suite in MongoDB dev as well as SQLite.
4. Point the app to MongoDB and enable only the target worker. Keep the source read-only as a rollback snapshot. If the target has accepted writes or an external publish, reconcile those outcomes before reopening the source.

## 8. Validation and Implementation Handoff

Validate this reference SQL with SQLite before using it for migrations. Run application tests for save conflicts, atomic idempotency replay, same-project references, media lease fencing, and duplicate submission protection. The local account pages are design references, so the schema does not store user accounts, passwords, password confirmations or sessions.

| First implementation check | Expected result |
| --- | --- |
| Two tabs save from the same revision | The first wins. The other receives a conflict and its unsaved input remains recoverable. |
| Duplicate approval and restart before response | One render job exists and the same response is replayed. |
| Worker restart or late result | One active media job. The expired attempt cannot claim or promote output. |
| Crash between file promotion and database completion | Recover from the manifest or clean up only the orphaned file. A missing artifact cannot become ready. |
| Two renders finish out of order | Both verified videos remain accessible. The newest successful intent controls the ready pointer. |
| Retry or edit during a publish race | Schedule revision and submission state determine whether the mutation can succeed. Reconciliation prevents duplicate confirmation. |
| Reuse a format or draft a post caption | An immutable draft stores only the source storyboard reference and teaching beats. A caption draft belongs to a selected video and never changes the video or a confirmed post. |
| Connect or replace a destination | The provider/account pair is unique. Existing posts stay bound to their original account when another one becomes current. |
| Backup restore and later MongoDB cutover | Stable references, job status and verified output checks pass before processing resumes. |

The UI design in Stitch can use these states for loading, conflicts, progress, retry, and media-ready screens. The API design remains the browser contract for the implementation.

## Reel link recovery and upload leases (19 December 2026)

SQLite v21 adds nullable instagram_posts.media_id. Atlas stores the same field. A visible published row with next_check_ms scheduled performs only a permalink lookup. Hiding history clears next_check_ms, claim_token and claim_until_ms. Hidden rows remain in duplicate and repost checks but are excluded from claims and late worker updates. Failures back off from one minute to one day. Rows without a returned media ID cannot use this recovery path. Atlas acknowledges the last browser chunk only after the active attempt enters verifying with a renewed lease. The worker renews waiting verification leases while busy.
