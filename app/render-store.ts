import { speechChunks } from "../prototype/kokoro.mjs";
import { attachBrowser } from "./browser-transfer.js";
import { fork, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { statSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { checkStoryboardRender } from "./storyboard-render.js";
import { StoryboardError } from "./storyboard-generator.js";
import type { Storyboard } from "./storyboard-types.js";
import { studioSpeechConfig } from "../prototype/providers.mjs";
import { narrationSettings, type NarrationSettings } from "./narration-voices.js";
import { narrationLabel } from "./render-types.js";
import type { CaptionEdit, RenderJob, RenderStage, VideoPage, VideoVersion, VoicePreset } from "./render-types.js";

export const renderMigration = `
  CREATE TABLE render_jobs (
    id TEXT PRIMARY KEY NOT NULL,
    project_id TEXT NOT NULL,
    storyboard_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('queued','running','succeeded','failed')),
    stage TEXT NOT NULL,
    progress_percent INTEGER,
    approved_at_ms INTEGER NOT NULL,
    failure_json TEXT,
    claim_token TEXT,
    lease_until_ms INTEGER,
    UNIQUE (project_id, storyboard_id),
    FOREIGN KEY (project_id, storyboard_id) REFERENCES storyboard_versions(project_id, id)
  ) STRICT;
  CREATE UNIQUE INDEX one_running_video_render ON render_jobs(status) WHERE status = 'running';
  CREATE TABLE video_versions (
    id TEXT PRIMARY KEY NOT NULL,
    render_job_id TEXT NOT NULL UNIQUE REFERENCES render_jobs(id),
    file_key TEXT NOT NULL UNIQUE,
    duration_ms INTEGER NOT NULL CHECK (duration_ms BETWEEN 60000 AND 120000),
    byte_count INTEGER NOT NULL CHECK (byte_count > 0),
    sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
    width INTEGER NOT NULL CHECK (width = 1080),
    height INTEGER NOT NULL CHECK (height = 1920),
    fps INTEGER NOT NULL CHECK (fps = 30)
  ) STRICT;
  PRAGMA user_version = 4;
`;

export const renderRecoveryMigration = `
  ALTER TABLE render_jobs ADD COLUMN attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt >= 1);
  CREATE TABLE render_attempt_failures (
    job_id TEXT NOT NULL REFERENCES render_jobs(id),
    attempt INTEGER NOT NULL CHECK (attempt >= 1),
    stage TEXT NOT NULL,
    failure_json TEXT NOT NULL CHECK (json_valid(failure_json)),
    recorded_at_ms INTEGER NOT NULL,
    PRIMARY KEY (job_id, attempt)
  ) STRICT;
  PRAGMA user_version = 7;
`;

export const captionRenderMigration = `
  CREATE TABLE render_jobs_v8 (
    id TEXT PRIMARY KEY NOT NULL,
    project_id TEXT NOT NULL,
    storyboard_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('queued','running','succeeded','failed')),
    stage TEXT NOT NULL,
    progress_percent INTEGER,
    approved_at_ms INTEGER NOT NULL,
    failure_json TEXT,
    claim_token TEXT,
    lease_until_ms INTEGER,
    attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt >= 1),
    base_video_id TEXT REFERENCES video_versions(id),
    caption_input_json TEXT CHECK (json_valid(caption_input_json)),
    CHECK ((base_video_id IS NULL) = (caption_input_json IS NULL)),
    FOREIGN KEY (project_id, storyboard_id) REFERENCES storyboard_versions(project_id, id)
  ) STRICT;
  INSERT INTO render_jobs_v8 (rowid,id,project_id,storyboard_id,status,stage,progress_percent,approved_at_ms,failure_json,claim_token,lease_until_ms,attempt)
    SELECT rowid,id,project_id,storyboard_id,status,stage,progress_percent,approved_at_ms,failure_json,claim_token,lease_until_ms,attempt FROM render_jobs;
  DROP TABLE render_jobs;
  ALTER TABLE render_jobs_v8 RENAME TO render_jobs;
  CREATE UNIQUE INDEX one_running_video_render ON render_jobs(status) WHERE status = 'running';
  CREATE UNIQUE INDEX one_approval_per_storyboard ON render_jobs(project_id,storyboard_id) WHERE base_video_id IS NULL;
  CREATE INDEX render_job_project ON render_jobs(project_id);
  PRAGMA user_version = 8;
`;

export const narrationVoiceMigration = `
  ALTER TABLE render_jobs ADD COLUMN voice_preset TEXT NOT NULL DEFAULT 'windows' CHECK (voice_preset IN ('windows','sarah','george'));
  ALTER TABLE render_jobs ADD COLUMN voice_settings_json TEXT
    CHECK ((voice_settings_json IS NULL AND voice_preset = 'windows') OR
      (voice_settings_json IS NOT NULL AND json_valid(voice_settings_json) AND voice_preset <> 'windows'));
  PRAGMA user_version = 17;
`;

export const rerenderMigration = `
  ALTER TABLE render_jobs ADD COLUMN rerender_source_video_id TEXT REFERENCES video_versions(id)
    CHECK (rerender_source_video_id IS NULL OR base_video_id IS NULL);
  DROP INDEX one_approval_per_storyboard;
  CREATE UNIQUE INDEX one_approval_per_storyboard ON render_jobs(project_id,storyboard_id)
    WHERE base_video_id IS NULL AND rerender_source_video_id IS NULL;
  ALTER TABLE storyboard_jobs ADD COLUMN revision_base_id TEXT REFERENCES storyboard_versions(id);
  PRAGMA user_version = 18;
`;

export const configurableVoiceMigration = `
  CREATE TABLE render_jobs_v19 (
    id TEXT PRIMARY KEY NOT NULL,
    project_id TEXT NOT NULL,
    storyboard_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('queued','running','succeeded','failed')),
    stage TEXT NOT NULL,
    progress_percent INTEGER,
    approved_at_ms INTEGER NOT NULL,
    failure_json TEXT,
    claim_token TEXT,
    lease_until_ms INTEGER,
    attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt >= 1),
    base_video_id TEXT REFERENCES video_versions(id),
    caption_input_json TEXT CHECK (json_valid(caption_input_json)),
    voice_preset TEXT NOT NULL DEFAULT 'windows',
    voice_settings_json TEXT,
    rerender_source_video_id TEXT REFERENCES video_versions(id),
    CHECK ((base_video_id IS NULL) = (caption_input_json IS NULL)),
    CHECK (rerender_source_video_id IS NULL OR base_video_id IS NULL),
    CHECK ((voice_settings_json IS NULL AND voice_preset = 'windows') OR
      (voice_settings_json IS NOT NULL AND json_valid(voice_settings_json) AND voice_preset <> 'windows')),
    FOREIGN KEY (project_id, storyboard_id) REFERENCES storyboard_versions(project_id, id)
  ) STRICT;
  INSERT INTO render_jobs_v19 (rowid,id,project_id,storyboard_id,status,stage,progress_percent,approved_at_ms,
    failure_json,claim_token,lease_until_ms,attempt,base_video_id,caption_input_json,voice_preset,voice_settings_json,rerender_source_video_id)
    SELECT rowid,id,project_id,storyboard_id,status,stage,progress_percent,approved_at_ms,
    failure_json,claim_token,lease_until_ms,attempt,base_video_id,caption_input_json,voice_preset,voice_settings_json,rerender_source_video_id
    FROM render_jobs;
  DROP TABLE render_jobs;
  ALTER TABLE render_jobs_v19 RENAME TO render_jobs;
  CREATE UNIQUE INDEX one_running_video_render ON render_jobs(status) WHERE status = 'running';
  CREATE UNIQUE INDEX one_approval_per_storyboard ON render_jobs(project_id,storyboard_id)
    WHERE base_video_id IS NULL AND rerender_source_video_id IS NULL;
  CREATE INDEX render_job_project ON render_jobs(project_id);
  PRAGMA user_version = 19;
`;

function savedVoiceLabel(settings: unknown): string | undefined {
  return typeof settings === "string" ? JSON.parse(settings).label : undefined;
}

function renderFailure(failure: RenderJob["failure"]): RenderJob["failure"] {
  if (failure?.code === "RENDER_FAILED" || failure?.code === "RENDER_INTERRUPTED") return { ...failure, retryable: true };
  return failure;
}

export function renderInput(board: Storyboard) {
  const result = checkStoryboardRender(board);
  if (result.failure) throw new StoryboardError(result.failure.code, result.failure.message);
  return result.input;
}

export function validateSpeech(board: Storyboard, settings?: NarrationSettings | null) {
  if (settings?.speechProvider !== "browser" && settings?.speechProvider !== "kokoro") return;
  kokoroChunks(board);
}

export function kokoroChunks(board: Storyboard) {
  return board.scenes.flatMap((scene, i) => {
    try {
      const chunks = speechChunks(scene.narration);
      if (chunks.length) return chunks;
    } catch { /* Return a safe, actionable validation error below. */ }
    throw new StoryboardError("INVALID_NARRATION",
      `Scene ${i + 1} (${scene.title}) needs speakable narration. Replace long URLs or split words over 220 characters, then approve the revised storyboard.`);
  });
}

export function replacementNarration(job: RenderJob, voice: VoicePreset) {
  if (job.type !== "render" || !job.failure?.retryable || job.input.voicePreset === voice) {
    throw new StoryboardError("JOB_NOT_RETRYABLE", "Choose another voice for a failed narration attempt.");
  }
  const settings = narrationSettings(voice);
  if (voice === "windows" ? process.platform !== "win32" : !settings) {
    throw new StoryboardError("NARRATION_UNAVAILABLE", "Choose an available narrator and try again.");
  }
  return settings;
}

type NarrationIssue = "credentials" | "quota" | "voice" | "rate" | "access";

export function failedNarration(label: string, issue?: NarrationIssue): NonNullable<RenderJob["failure"]> {
  const advice = {
    credentials: "The provider rejected the speech credentials. Check the key and resource configuration, or choose another narrator.",
    quota: "The speech account has insufficient quota. Check your remaining credits or choose another narrator.",
    voice: "This voice is unavailable to the speech account. Choose another narrator.",
    rate: "The speech provider is limiting requests. Wait a moment and retry, or choose another narrator.",
    access: "The speech account lacks permission for this request. Check your provider plan and permissions, or choose another narrator.",
  };
  return { code: "NARRATION_FAILED", retryable: true,
    message: `Couldn’t generate narration with ${label}. ${issue ? advice[issue] : "Try again or choose another narrator."}` };
}

export type RenderWorkerReport = {stage?: RenderStage; progressPercent?: number | null; failed?: boolean; narrationFailed?: boolean; narrationIssue?: NarrationIssue; durationOutsideRange?: boolean; ready?: {
  durationMs: number; width: number; height: number; fps: number; bytes: number; sha256: string;
}};

export function renderStore(db: DatabaseSync, transaction: <T>(operation: () => T) => T,
    dbPath: string, getBoard: (id: string) => Storyboard | undefined, currentBoard: (id: string) => string | null) {
  const mediaRoot = resolve(process.env.TEACHSCENE_MEDIA_DIR ?? join(dirname(dbPath), "media"));
  const getJobRow = db.prepare("SELECT rowid AS intent, * FROM render_jobs WHERE id = ?");
  const latestJob = db.prepare("SELECT id FROM render_jobs WHERE project_id = ? ORDER BY rowid DESC LIMIT 1");
  const pendingRevision = db.prepare(`SELECT 1 FROM storyboard_jobs
    WHERE project_id = ? AND expected_storyboard_id = ? AND source_draft_revision = ?
      AND instruction IS NOT NULL AND status IN ('queued','running') LIMIT 1`);
  const byVersion = db.prepare("SELECT id, voice_preset FROM render_jobs WHERE project_id = ? AND storyboard_id = ? AND base_video_id IS NULL AND rerender_source_video_id IS NULL");
  const lookup = db.prepare("SELECT id FROM video_versions WHERE render_job_id = ?");
  const latestVideo = db.prepare(`SELECT v.id FROM video_versions v JOIN render_jobs r ON r.id = v.render_job_id
    WHERE r.project_id = ? ORDER BY r.rowid DESC LIMIT 1`);
  const videoQuery = `SELECT v.*, r.project_id, r.storyboard_id, r.approved_at_ms, r.base_video_id, r.voice_preset, r.voice_settings_json
    FROM video_versions v JOIN render_jobs r ON r.id = v.render_job_id`;
  const videoDetail = db.prepare(videoQuery + " WHERE v.id = ?");
  const videoIntent = db.prepare(`SELECT r.rowid AS intent FROM video_versions v
    JOIN render_jobs r ON r.id = v.render_job_id WHERE r.project_id = ? AND v.id = ?`);
  const videosForProject = db.prepare(videoQuery +
    " WHERE r.project_id = ? AND (? IS NULL OR r.rowid < ?) ORDER BY r.rowid DESC LIMIT ?");
  const project = db.prepare("SELECT current_draft_revision FROM projects WHERE id = ? AND deleted_at_ms IS NULL");
  const insert = db.prepare(`INSERT INTO render_jobs (id,project_id,storyboard_id,status,stage,approved_at_ms,voice_preset,voice_settings_json)
    VALUES (?,?,?,'queued','queued',?,?,?)`);
  const insertRerender = db.prepare(`INSERT INTO render_jobs
    (id,project_id,storyboard_id,status,stage,approved_at_ms,voice_preset,voice_settings_json,rerender_source_video_id)
    VALUES (?,?,?,'queued','queued',?,?,?,?)`);
  const insertCaption = db.prepare(`INSERT INTO render_jobs
    (id,project_id,storyboard_id,status,stage,approved_at_ms,base_video_id,caption_input_json,voice_preset,voice_settings_json)
    VALUES (?,?,?,'queued','queued',?,?,?,?,?)`);
  const keyed = db.prepare(`SELECT request_hash,response_json,location FROM idempotency_records
    WHERE operation=? AND scope_id=? AND key=?`);
  const saveKey = db.prepare(`INSERT INTO idempotency_records
    (operation,scope_id,key,request_hash,http_status,response_json,location,created_at_ms)
    VALUES (?,?,?,?,202,?,?,?)`);
  const anotherActive = db.prepare("SELECT 1 FROM render_jobs WHERE project_id=? AND status IN ('queued','running') LIMIT 1");
  const stopJob = db.prepare(`UPDATE render_jobs SET status='failed',failure_json=?,progress_percent=NULL,claim_token=NULL,lease_until_ms=NULL
    WHERE id=? AND status IN ('queued','running')`);
  const archiveFailure = db.prepare(`INSERT INTO render_attempt_failures (job_id,attempt,stage,failure_json,recorded_at_ms)
    SELECT id,attempt,stage,failure_json,? FROM render_jobs WHERE id=?`);
  const requeue = db.prepare(`UPDATE render_jobs SET status='queued',stage='queued',progress_percent=NULL,
    failure_json=NULL,claim_token=NULL,lease_until_ms=NULL,attempt=attempt+1 WHERE id=?`);
  const updateVoice = db.prepare("UPDATE render_jobs SET voice_preset=?,voice_settings_json=? WHERE id=?");
  const candidate = db.prepare("SELECT id FROM render_jobs WHERE status='queued' ORDER BY rowid LIMIT 1");
  const expire = db.prepare(`UPDATE render_jobs SET status='failed',failure_json=?,claim_token=NULL,lease_until_ms=NULL
    WHERE status='running' AND lease_until_ms <= ?`);
  const take = db.prepare(`UPDATE render_jobs SET status='running',stage=CASE WHEN base_video_id IS NULL THEN 'narrating' ELSE 'timing' END,claim_token=?,lease_until_ms=?
    WHERE id=? AND status='queued' AND NOT EXISTS (SELECT 1 FROM render_jobs WHERE status='running')`);
  const heartbeat = db.prepare("UPDATE render_jobs SET lease_until_ms=? WHERE id=? AND claim_token=?");
  const progress = db.prepare(`UPDATE render_jobs SET stage=?,progress_percent=? WHERE id=? AND claim_token=?`);
  const failed = db.prepare(`UPDATE render_jobs SET status='failed',failure_json=?,claim_token=NULL,lease_until_ms=NULL
    WHERE id=? AND claim_token=?`);
  const ready = db.prepare(`UPDATE render_jobs SET status='succeeded',stage='ready',progress_percent=100,claim_token=NULL,lease_until_ms=NULL
    WHERE id=? AND claim_token=?`);
  const insertVideo = db.prepare(`INSERT INTO video_versions
    (id,render_job_id,file_key,duration_ms,byte_count,sha256,width,height,fps) VALUES (?,?,?,?,?,?,?,?,?)`);

  function get(id: string): RenderJob | undefined {
    const row = getJobRow.get(id);
    if (!row) return;
    const video = lookup.get(id);
    return {
      id, projectId: String(row.project_id), type: row.base_video_id ? "caption_render" : "render", attempt: Number(row.attempt), status: row.status as RenderJob["status"],
      stage: row.stage as RenderStage, progressPercent: row.progress_percent as number | null,
      input: { storyboardVersionId: String(row.storyboard_id), voicePreset: row.voice_preset as VoicePreset,
        voiceLabel: savedVoiceLabel(row.voice_settings_json),
        ...(row.base_video_id ? { baseVideoVersionId: String(row.base_video_id) } : {}),
        ...(row.rerender_source_video_id ? { sourceVideoVersionId: String(row.rerender_source_video_id) } : {}),
      },
      result: video ? { videoVersionId: String(video.id), becameLatestReady: true } : null,
      failure: renderFailure(row.failure_json ? JSON.parse(String(row.failure_json)) : null),
    };
  }

  function videoMetadata(row: NonNullable<ReturnType<typeof videoDetail.get>>): VideoVersion {
    const id = String(row.id);
    const url = `/api/v1/videos/${id}`;
    return {
      id, projectId: String(row.project_id), storyboardVersionId: String(row.storyboard_id),
      renderJobId: String(row.render_job_id), parentVideoVersionId: row.base_video_id ? String(row.base_video_id) : null,
      durationMs: Number(row.duration_ms), width: Number(row.width), height: Number(row.height),
      voicePreset: row.voice_preset as VoicePreset, voiceLabel: savedVoiceLabel(row.voice_settings_json), fps: Number(row.fps), bytes: Number(row.byte_count),
      approvedAt: new Date(Number(row.approved_at_ms)).toISOString(),
      mimeType: "video/mp4", streamUrl: `${url}/stream`, downloadUrl: `${url}/download`,
    };
  }

  function getVideo(id: string) {
    const row = videoDetail.get(id);
    if (row) return { video: videoMetadata(row), fileKey: String(row.file_key), sha256: String(row.sha256), narration: row.voice_settings_json as string | null };
  }

  function listVideos(projectId: string, limit: number, cursor: string | null): VideoPage | undefined {
    const anchor = cursor === null ? null : videoIntent.get(projectId, cursor);
    if (anchor === undefined) return;
    const intent = anchor?.intent ?? null;
    const rows = videosForProject.all(projectId, intent, intent, limit + 1);
    const items = rows.slice(0, limit).map(videoMetadata);
    return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
  }

  function enqueue(projectId: string, storyboardId: string, key: string, requestedVoice?: VoicePreset) {
    const hash = createHash("sha256").update(JSON.stringify({ storyboardVersionId: storyboardId, voicePreset: requestedVoice })).digest("hex");
    return transaction(() => {
      const record = keyed.get("approve_render", projectId, key);
      if (record) {
        if (record.request_hash !== hash) throw new StoryboardError("IDEMPOTENCY_KEY_REUSED", "This key was used for a different approval.");
        const savedJson = String(record.response_json);
        const saved = JSON.parse(savedJson) as RenderJob;
        // Approvals saved before render recovery always belong to attempt one.
        const json = saved.attempt === undefined
          ? JSON.stringify({ ...saved, attempt: 1, failure: renderFailure(saved.failure) })
          : savedJson;
        return { json, location: String(record.location) };
      }
      const row = project.get(projectId);
      if (!row) throw new StoryboardError("PROJECT_NOT_FOUND", "This project could not be found.");
      const board = getBoard(storyboardId);
      if (!board || board.projectId !== projectId) throw new StoryboardError("VERSION_NOT_FOUND", "This storyboard could not be found.");
      const existing = byVersion.get(projectId, storyboardId);
      if (existing && requestedVoice !== undefined && existing.voice_preset !== requestedVoice) {
        throw new StoryboardError("RENDER_VOICE_CONFLICT", "This storyboard already has an approved voice. Create a new storyboard revision to use another voice.");
      }
      if (!existing) {
        if (currentBoard(projectId) !== storyboardId || row.current_draft_revision !== board.sourceDraftRevision) {
          throw new StoryboardError("STORYBOARD_VERSION_CONFLICT", "Review the current storyboard before approving it.");
        }
        if (pendingRevision.get(projectId, storyboardId, board.sourceDraftRevision)) {
          throw new StoryboardError("STORYBOARD_REVISION_PENDING_CONFLICT", "Wait for the storyboard revision to finish before generating a video.");
        }
        if (anotherActive.get(projectId)) {
          throw new StoryboardError("RENDER_ACTIVE_CONFLICT", "Wait for the current render to finish before starting another one.");
        }
        renderInput(board);
      }
      const id = existing ? String(existing.id) : randomUUID();
      const now = Date.now();
      if (!existing) {
        const voice = requestedVoice ?? "windows";
        const settings = narrationSettings(voice);
        if (voice !== "windows" && !settings) {
          throw new StoryboardError("NARRATION_UNAVAILABLE", "Choose an available narrator and try again.");
        }
        validateSpeech(board, settings);
        insert.run(id, projectId, storyboardId, now, voice, settings ? JSON.stringify(settings) : null);
      }
      const response = { json: JSON.stringify(get(id)), location: `/api/v1/jobs/${id}` };
      saveKey.run("approve_render", projectId, key, hash, response.json, response.location, now);
      return response;
    });
  }

  function enqueueRerender(projectId: string, sourceVideoId: string, key: string, voicePreset?: VoicePreset) {
    const hash = createHash("sha256").update(JSON.stringify({ sourceVideoVersionId: sourceVideoId, voicePreset })).digest("hex");
    return transaction(() => {
      const prior = keyed.get("rerender", projectId, key);
      if (prior) {
        if (prior.request_hash !== hash) throw new StoryboardError("IDEMPOTENCY_KEY_REUSED", "This key was used for another export.");
        return { json: String(prior.response_json), location: String(prior.location) };
      }
      const source = getVideo(sourceVideoId);
      if (!source || source.video.projectId !== projectId || !project.get(projectId)) {
        throw new StoryboardError("VERSION_NOT_FOUND", "This video version could not be found.");
      }
      if (anotherActive.get(projectId)) {
        throw new StoryboardError("RENDER_ACTIVE_CONFLICT", "Wait for the current render to finish before starting another one.");
      }
      const storyboardId = source.video.storyboardVersionId;
      const board = getBoard(storyboardId);
      if (!board) throw new StoryboardError("VERSION_NOT_FOUND", "This storyboard could not be found.");
      renderInput(board);
      const voice = voicePreset ?? source.video.voicePreset;
      const settings = voicePreset ? narrationSettings(voicePreset) :
        source.narration ? JSON.parse(source.narration) as NarrationSettings : null;
      if (voice === "windows" ? process.platform !== "win32" : !settings || !studioSpeechConfig(settings)) {
        throw new StoryboardError("NARRATION_UNAVAILABLE", "Configure the original narration provider to use this export’s narrator.");
      }
      const id = randomUUID();
      const now = Date.now();
      validateSpeech(board, settings);
      insertRerender.run(id, projectId, storyboardId, now, voice, settings ? JSON.stringify(settings) : null, sourceVideoId);
      const result = { json: JSON.stringify(get(id)), location: "/api/v1/jobs/" + id };
      saveKey.run("rerender", projectId, key, hash, result.json, result.location, now);
      return result;
    });
  }

  function captionReplay(baseVideoId: string, edits: CaptionEdit[], key: string) {
    const record = keyed.get("caption_render", baseVideoId, key);
    if (!record) return;
    const hash = createHash("sha256").update(JSON.stringify(edits)).digest("hex");
    if (record.request_hash !== hash) throw new StoryboardError("IDEMPOTENCY_KEY_REUSED", "This key was used for different caption edits.");
    return { json: String(record.response_json), location: String(record.location) };
  }

  function enqueueCaption(baseVideoId: string, edits: CaptionEdit[], timelineHash: string, key: string) {
    return transaction(() => {
      const replay = captionReplay(baseVideoId, edits, key);
      if (replay) return replay;
      const hash = createHash("sha256").update(JSON.stringify(edits)).digest("hex");
      const base = getVideo(baseVideoId);
      if (!base || !project.get(base.video.projectId)) throw new StoryboardError("VERSION_NOT_FOUND", "This video version could not be found.");
      if (anotherActive.get(base.video.projectId)) {
        throw new StoryboardError("RENDER_ACTIVE_CONFLICT", "Wait for the current render to finish before exporting caption edits.");
      }
      const id = randomUUID();
      const now = Date.now();
      insertCaption.run(id, base.video.projectId, base.video.storyboardVersionId, now, baseVideoId, JSON.stringify({ edits, timelineHash }), base.video.voicePreset, base.narration);
      const response = { json: JSON.stringify(get(id)), location: "/api/v1/jobs/" + id };
      saveKey.run("caption_render", baseVideoId, key, hash, response.json, response.location, now);
      return response;
    });
  }

  function cancel(jobId: string, expectedAttempt: number, key: string) {
    const hash = createHash("sha256").update(JSON.stringify({ expectedAttempt })).digest("hex");
    return transaction(() => {
      const row = getJobRow.get(jobId);
      if (!row || !project.get(row.project_id)) throw new StoryboardError("JOB_NOT_FOUND", "This render could not be found.");
      const prior = keyed.get("cancel_render", jobId, key);
      if (prior) {
        if (prior.request_hash !== hash) throw new StoryboardError("IDEMPOTENCY_KEY_REUSED", "This key was used for a different render attempt.");
        return { json: String(prior.response_json), location: String(prior.location) };
      }
      const job = get(jobId)!;
      if (job.attempt !== expectedAttempt || (job.status !== "queued" && job.status !== "running" && job.failure?.code !== "RENDER_CANCELLED")) {
        throw new StoryboardError("RENDER_CANCEL_CONFLICT", "This attempt is no longer active. Check the latest render status.");
      }
      if (job.status === "queued" || job.status === "running") {
        stopJob.run(JSON.stringify({
          code: "RENDER_CANCELLED", message: "Rendering was cancelled. Your storyboard is still saved.", retryable: true,
        }), jobId);
      }
      const result = { json: JSON.stringify(get(jobId)), location: "/api/v1/jobs/" + jobId };
      saveKey.run("cancel_render", jobId, key, hash, result.json, result.location, Date.now());
      return result;
    });
  }

  function retry(jobId: string, expectedAttempt: number, key: string, voicePreset?: VoicePreset) {
    const hash = createHash("sha256").update(JSON.stringify({ expectedAttempt, voicePreset })).digest("hex");
    return transaction(() => {
      const row = getJobRow.get(jobId);
      if (!row || !project.get(row.project_id)) throw new StoryboardError("JOB_NOT_FOUND", "This render could not be found.");
      const record = keyed.get("retry_render", jobId, key);
      if (record) {
        if (record.request_hash !== hash) throw new StoryboardError("IDEMPOTENCY_KEY_REUSED", "This key was used for a different retry.");
        return { json: String(record.response_json), location: String(record.location) };
      }
      if (row.attempt !== expectedAttempt || row.status !== "failed" || !renderFailure(JSON.parse(String(row.failure_json ?? "null")))?.retryable ||
          latestJob.get(row.project_id)?.id !== jobId || anotherActive.get(row.project_id)) {
        throw new StoryboardError("JOB_NOT_RETRYABLE", "This attempt can’t be retried. Open My videos to see the latest render status.");
      }
      if (voicePreset) {
        const settings = replacementNarration(get(jobId)!, voicePreset);
        updateVoice.run(voicePreset, settings ? JSON.stringify(settings) : null, jobId);
      }
      if (!row.base_video_id) {
        const board = getBoard(String(row.storyboard_id));
        if (!board) throw new StoryboardError("VERSION_NOT_FOUND", "This storyboard could not be found.");
        validateSpeech(board, voicePreset ? narrationSettings(voicePreset) :
          row.voice_settings_json ? JSON.parse(String(row.voice_settings_json)) : null);
      }
      const now = Date.now();
      archiveFailure.run(now, jobId);
      requeue.run(jobId);
      const response = { json: JSON.stringify(get(jobId)), location: "/api/v1/jobs/" + jobId };
      saveKey.run("retry_render", jobId, key, hash, response.json, response.location, now);
      return response;
    });
  }

  function start() {
    let stopped = false;
    let current: { id: string; token: string; child: ChildProcess; stoppingSince?: number } | undefined;
    const interrupted = JSON.stringify({ code: "RENDER_INTERRUPTED", message: "Rendering was interrupted. The approved storyboard is still available.", retryable: true });
    const timer = setInterval(() => {
      try {
        if (current) {
          const now = Date.now();
          if (heartbeat.run(now + 30000, current.id, current.token).changes === 1) return;
          if (current.stoppingSince === undefined) {
            current.stoppingSince = now;
            if (current.child.connected) current.child.send({ cancel: true }, () => {});
          } else if (now - current.stoppingSince >= 5000) current.child.kill();
          return;
        }
        tick();
      } catch {
        console.error("The render worker could not update a job.");
      }
    }, 600);

    function tick() {
      expire.run(interrupted, Date.now());
      const candidateRow = candidate.get();
      if (!candidateRow) return;
      const id = String(candidateRow.id);
      const row = getJobRow.get(id)!;
      const token = randomUUID();
      if (take.run(token, Date.now() + 30000, id).changes !== 1) return;
      const key = `${id}/${token}`;
      const directory = join(mediaRoot, key);

      function fail(durationOutsideRange = false, narrationFailed = false, narrationIssue?: NarrationIssue) {
        if (stopped) return;
        const failure = durationOutsideRange
          ? { code: "NARRATION_DURATION_OUT_OF_RANGE", message: "The spoken narration runs outside 60–120 seconds. Revise the storyboard length before generating again." }
          : narrationFailed ? failedNarration(narrationLabel(row.voice_preset as VoicePreset, savedVoiceLabel(row.voice_settings_json)), narrationIssue)
            : { code: "RENDER_FAILED", message: "The video did not finish. Your approved storyboard is still available." };
        failed.run(JSON.stringify({ ...failure, retryable: !durationOutsideRange }), id, token);
      }

      try {
        const base = row.base_video_id ? getVideo(String(row.base_video_id)) : undefined;
        const board = base ? undefined : getBoard(String(row.storyboard_id));
        if (row.base_video_id ? !base : !board) throw new Error("Missing approved render input.");
        const input = base
          ? { caption: { ...JSON.parse(String(row.caption_input_json)), mediaRoot, fileKey: base.fileKey, sha256: base.sha256 } }
          : { storyboard: renderInput(board!), narration: row.voice_settings_json ? JSON.parse(String(row.voice_settings_json)) : null };
        const child = fork(new URL("../prototype/render-worker.mjs", import.meta.url), [], {
          execArgv: [], stdio: ["ignore", "inherit", "inherit", "ipc"], windowsHide: true,
        });
        current = { id, token, child };
        child.on("error", () => fail());
        child.once("close", () => {
          // Forced cancellation bypasses the child's finally block. This directory
          // belongs to one claim, so cleanup cannot touch a subsequent attempt.
          if (process.env.TEACHSCENE_VIDEO_BUNDLE) {
            void readdir(directory, { withFileTypes: true }).then(entries => Promise.all(entries
              .filter(entry => entry.isDirectory() && /^composition-[a-zA-Z0-9]{6}$/.test(entry.name))
              .map(entry => rm(join(directory, entry.name), { recursive: true, force: true, maxRetries: 3 }))
            )).catch(() => undefined);
          }
          fail();
          if (current?.token === token) current = undefined;
        });
        child.on("message", (message: RenderWorkerReport) => {
          if (stopped) return;
          try {
            if (message.failed) { fail(message.durationOutsideRange, message.narrationFailed, message.narrationIssue); return; }
            if (message.stage) progress.run(message.stage, message.progressPercent ?? null, id, token);
            if (!message.ready) return;
            const info = message.ready;
            if (statSync(join(directory, "video.mp4")).size !== info.bytes) throw new Error("Incomplete render output.");
            transaction(() => {
              if (getJobRow.get(id)?.claim_token !== token) return;
              insertVideo.run(randomUUID(), id, `${key}/video.mp4`, info.durationMs, info.bytes, info.sha256, info.width, info.height, info.fps);
              if (ready.run(id, token).changes !== 1) throw new Error("Render approval changed during verification.");
            });
          } catch {
            fail();
          }
        });
        child.send({ ...input, directory, browserExport: input.storyboard && "kind" in input.storyboard && input.storyboard.kind === "custom" && attachBrowser(child, directory, id, Number(row.attempt)) }, error => { if (error) fail(); });
      } catch {
        fail();
      }
    }

    return () => {
      stopped = true;
      clearInterval(timer);
      if (current) {
        failed.run(interrupted, current.id, current.token);
        current.child.kill();
      }
    };
  }

  return {
    enqueue, enqueueRerender, enqueueCaption, captionReplay, cancel, retry, get, start, mediaRoot, getVideo, listVideos,
    latestJob: (projectId: string) => { const row = latestJob.get(projectId); return row ? get(String(row.id)) : undefined; },
    latestVideo: (projectId: string) => latestVideo.get(projectId)?.id as string | undefined ?? null,
  };
}
