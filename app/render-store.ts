import { fork, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { MODES, validateStoryboard } from "../prototype/timeline.mjs";
import { sampleMotion, StoryboardError } from "./storyboard-generator.js";
import type { Storyboard } from "./storyboard-types.js";
import type { RenderJob, RenderStage, VideoPage, VideoVersion } from "./render-types.js";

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

function renderInput(board: Storyboard) {
  const scenes = board.scenes.map(scene => {
    const { description, mode } = scene.visual.parameters;
    return {
      id: mode, mode, title: scene.title, narration: scene.narration,
      cue: scene.cues[0]?.phrase,
      supported: scene.visual.type === "circuit" && Boolean(mode && description === sampleMotion[mode]) &&
        scene.cues.length === 1 && scene.cues[0].action === description,
    };
  });
  if (board.scenes.some(scene => scene.reviewFlags.some(flag => flag.blocking))) {
    throw new StoryboardError("UNRESOLVED_REVIEW_FLAGS", "Resolve the storyboard review flags before generating a video.");
  }
  if (scenes.length !== MODES.length || scenes.some((scene, i) => !scene.supported || scene.mode !== MODES[i])) {
    throw new StoryboardError("UNSUPPORTED_RENDER_STORYBOARD", "The current renderer supports the circuit example and its narration revisions.");
  }
  const input = { title: board.title, scenes: scenes.map(({ id, mode, title, narration, cue }) => ({ id, mode, title, narration, cue })) };
  try {
    validateStoryboard(input);
  } catch {
    throw new StoryboardError("UNSUPPORTED_RENDER_STORYBOARD", "The storyboard has a motion cue that cannot be rendered.");
  }
  return input;
}

type Report = {stage?: RenderStage; progressPercent?: number | null; failed?: boolean; ready?: {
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
  const byVersion = db.prepare("SELECT id FROM render_jobs WHERE project_id = ? AND storyboard_id = ?");
  const lookup = db.prepare("SELECT id FROM video_versions WHERE render_job_id = ?");
  const latestVideo = db.prepare(`SELECT v.id FROM video_versions v JOIN render_jobs r ON r.id = v.render_job_id
    WHERE r.project_id = ? ORDER BY r.rowid DESC LIMIT 1`);
  const videoQuery = `SELECT v.*, r.project_id, r.storyboard_id, r.approved_at_ms
    FROM video_versions v JOIN render_jobs r ON r.id = v.render_job_id`;
  const videoDetail = db.prepare(videoQuery + " WHERE v.id = ?");
  const videoIntent = db.prepare(`SELECT r.rowid AS intent FROM video_versions v
    JOIN render_jobs r ON r.id = v.render_job_id WHERE r.project_id = ? AND v.id = ?`);
  const videosForProject = db.prepare(videoQuery +
    " WHERE r.project_id = ? AND (? IS NULL OR r.rowid < ?) ORDER BY r.rowid DESC LIMIT ?");
  const project = db.prepare("SELECT current_draft_revision FROM projects WHERE id = ?");
  const insert = db.prepare(`INSERT INTO render_jobs (id,project_id,storyboard_id,status,stage,approved_at_ms)
    VALUES (?,?,?,'queued','queued',?)`);
  const keyed = db.prepare(`SELECT request_hash,response_json,location FROM idempotency_records
    WHERE operation='approve_render' AND scope_id=? AND key=?`);
  const saveKey = db.prepare(`INSERT INTO idempotency_records
    (operation,scope_id,key,request_hash,http_status,response_json,location,created_at_ms)
    VALUES ('approve_render',?,?,?,202,?,?,?)`);
  const candidate = db.prepare("SELECT id FROM render_jobs WHERE status='queued' ORDER BY rowid LIMIT 1");
  const expire = db.prepare(`UPDATE render_jobs SET status='failed',failure_json=?,claim_token=NULL,lease_until_ms=NULL
    WHERE status='running' AND lease_until_ms <= ?`);
  const take = db.prepare(`UPDATE render_jobs SET status='running',stage='narrating',claim_token=?,lease_until_ms=?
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
      id, projectId: String(row.project_id), type: "render", status: row.status as RenderJob["status"],
      stage: row.stage as RenderStage, progressPercent: row.progress_percent as number | null,
      input: { storyboardVersionId: String(row.storyboard_id), voicePreset: "windows" },
      result: video ? { videoVersionId: String(video.id), becameLatestReady: true } : null,
      failure: row.failure_json ? JSON.parse(String(row.failure_json)) : null,
    };
  }

  function videoMetadata(row: NonNullable<ReturnType<typeof videoDetail.get>>): VideoVersion {
    const id = String(row.id);
    const url = `/api/v1/videos/${id}`;
    return {
      id, projectId: String(row.project_id), storyboardVersionId: String(row.storyboard_id),
      renderJobId: String(row.render_job_id), parentVideoVersionId: null,
      durationMs: Number(row.duration_ms), width: Number(row.width), height: Number(row.height),
      fps: Number(row.fps), bytes: Number(row.byte_count),
      approvedAt: new Date(Number(row.approved_at_ms)).toISOString(),
      mimeType: "video/mp4", streamUrl: `${url}/stream`, downloadUrl: `${url}/download`,
    };
  }

  function getVideo(id: string) {
    const row = videoDetail.get(id);
    if (row) return { video: videoMetadata(row), fileKey: String(row.file_key), sha256: String(row.sha256) };
  }

  function listVideos(projectId: string, limit: number, cursor: string | null): VideoPage | undefined {
    const anchor = cursor === null ? null : videoIntent.get(projectId, cursor);
    if (anchor === undefined) return;
    const intent = anchor?.intent ?? null;
    const rows = videosForProject.all(projectId, intent, intent, limit + 1);
    const items = rows.slice(0, limit).map(videoMetadata);
    return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
  }

  function enqueue(projectId: string, storyboardId: string, key: string) {
    const hash = createHash("sha256").update(JSON.stringify({ storyboardVersionId: storyboardId })).digest("hex");
    return transaction(() => {
      const record = keyed.get(projectId, key);
      if (record) {
        if (record.request_hash !== hash) throw new StoryboardError("IDEMPOTENCY_KEY_REUSED", "This key was used for a different approval.");
        return { json: String(record.response_json), location: String(record.location) };
      }
      const row = project.get(projectId);
      if (!row) throw new StoryboardError("PROJECT_NOT_FOUND", "This project could not be found.");
      const board = getBoard(storyboardId);
      if (!board || board.projectId !== projectId) throw new StoryboardError("VERSION_NOT_FOUND", "This storyboard could not be found.");
      const existing = byVersion.get(projectId, storyboardId);
      if (!existing) {
        if (currentBoard(projectId) !== storyboardId || row.current_draft_revision !== board.sourceDraftRevision) {
          throw new StoryboardError("STORYBOARD_VERSION_CONFLICT", "Review the current storyboard before approving it.");
        }
        if (pendingRevision.get(projectId, storyboardId, board.sourceDraftRevision)) {
          throw new StoryboardError("STORYBOARD_REVISION_PENDING_CONFLICT", "Wait for the storyboard revision to finish before generating a video.");
        }
        renderInput(board);
      }
      const id = existing ? String(existing.id) : randomUUID();
      const now = Date.now();
      if (!existing) insert.run(id, projectId, storyboardId, now);
      const response = { json: JSON.stringify(get(id)), location: `/api/v1/jobs/${id}` };
      saveKey.run(projectId, key, hash, response.json, response.location, now);
      return response;
    });
  }

  function start() {
    let stopped = false;
    let current: { id: string; token: string; child: ChildProcess } | undefined;
    const interrupted = JSON.stringify({ code: "RENDER_INTERRUPTED", message: "Rendering was interrupted. The approved storyboard is still available.", retryable: false });
    const timer = setInterval(() => {
      try {
        if (current) {
          if (heartbeat.run(Date.now() + 30000, current.id, current.token).changes !== 1) current.child.kill();
          return;
        }
        tick();
      } catch {
        console.error("The render worker could not update a job.");
      }
    }, 600);

    function tick() {
      expire.run(interrupted, Date.now());
      const row = candidate.get();
      if (!row) return;
      const id = String(row.id);
      const token = randomUUID();
      if (take.run(token, Date.now() + 30000, id).changes !== 1) return;
      const key = `${id}/${token}`;
      const directory = join(mediaRoot, key);

      function fail() {
        if (stopped) return;
        failed.run(JSON.stringify({ code: "RENDER_FAILED", message: "The video did not finish. Your approved storyboard is still available.",
          retryable: false }), id, token);
      }

      try {
        const job = get(id);
        const board = job && getBoard(job.input.storyboardVersionId);
        if (!board) throw new Error("Missing approved storyboard.");
        const storyboard = renderInput(board);
        const child = fork(new URL("../prototype/render-worker.mjs", import.meta.url), [], {
          execArgv: [], stdio: ["ignore", "inherit", "inherit", "ipc"], windowsHide: true,
        });
        current = { id, token, child };
        child.on("error", () => fail());
        child.once("close", () => {
          fail();
          if (current?.token === token) current = undefined;
        });
        child.on("message", (message: Report) => {
          if (stopped) return;
          try {
            if (message.failed) { fail(); return; }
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
        child.send({ storyboard, directory }, error => { if (error) fail(); });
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
    enqueue, get, start, mediaRoot, getVideo, listVideos,
    latestJob: (projectId: string) => { const row = latestJob.get(projectId); return row ? get(String(row.id)) : undefined; },
    latestVideo: (projectId: string) => latestVideo.get(projectId)?.id as string | undefined ?? null,
  };
}
