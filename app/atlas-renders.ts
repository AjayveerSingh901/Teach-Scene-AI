import { browserExport, registerUpload } from "./browser-transfer.js";
import { renderMemory, renderReasons } from "../prototype/render-diagnostics.mjs";
import { markProjectRendering, MissingRenderClaim } from "./atlas-render-claim.mjs";
import { browserTrack } from "../prototype/providers.mjs";
import { fork } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ClientSession, Collection, Db, MongoClient } from "mongodb";
import { atlasMedia } from "./atlas-media.js";
import type { AtlasProjectHead } from "./atlas-workspace.js";
import { narrationOptions, narrationSettings, type NarrationSettings } from "./narration-voices.js";
import { kokoroChunks, validateSpeech, failedNarration, renderInput, replacementNarration, type RenderWorkerReport } from "./render-store.js";
import { narrationLabel, type RenderJob, type RenderStage, type VideoPage, type VideoVersion, type VoicePreset } from "./render-types.js";
import { StoryboardError } from "./storyboard-generator.js";
import type { atlasStoryboards } from "./atlas-storyboards.js";

type Job = { _id: string; job: RenderJob; sequence: number; approvedAtMs: number;
  audio?: Buffer[]; nextChunk?: number; audioBytes?: number;
  narration: NarrationSettings | null; waitingForUpload?: boolean; claimToken?: string; leaseUntilMs?: number };
type SavedVideo = { _id: string; video: VideoVersion; sequence: number; fileKey: string; sha256: string; versionId?: string; storage: "disk" | "s3" };
type Action = "approve" | "rerender" | "cancel" | "retry";
type ActionRecord = { scope: string; action: Action; key: string; hash: string; jobId: string; json: string };
type Progress = { stage: RenderStage; progressPercent: number | null };
type Failure = NonNullable<RenderJob["failure"]>;
const interrupted: Failure = { code: "RENDER_INTERRUPTED", message: "Rendering was interrupted. The approved storyboard is still available.", retryable: true };
const cancelled: Failure = { code: "RENDER_CANCELLED", message: "Rendering was cancelled. Your storyboard is still saved.", retryable: true };
const failed: Failure = { code: "RENDER_FAILED", message: "The video did not finish. Your approved storyboard is still available.", retryable: true };
const leaseMs = 30_000;
const speechLeaseMs = 30 * 60 * 1000;

// While the browser owns narration, use the existing lease and cancellation paths.
function prepareBrowser(job: RenderJob, voice: NarrationSettings | null) {
  if (voice?.speechProvider !== "browser") return {};
  job.browserVoice = voice.voiceModel;
  job.status = "running";
  job.stage = "narrating";
  return { claimToken: randomUUID(), leaseUntilMs: Date.now() + speechLeaseMs, nextChunk: 0, audioBytes: 0 };
}

function runRenderer(input: ReturnType<typeof renderInput>, narration: NarrationSettings | null, directory: string,
    signal: AbortSignal, progress: (value: Progress) => void, browserTracks: Awaited<ReturnType<typeof browserTrack>>[] | undefined, mode: "prepare" | "verify" | "render") {
  signal.throwIfAborted();
  return new Promise<RenderWorkerReport & { prepared?: boolean }>((resolve, reject) => {
    const child = fork(new URL("../prototype/render-worker.mjs", import.meta.url), [], {
      execArgv: [], stdio: ["ignore", "ignore", "pipe", "ipc"], windowsHide: true,
    });
    let phase = "startup";
    let percent: number | null = null;
    let stderr = "";
    const start = Date.now();
    const log = (event: string) => console.info("[render]", child.pid, event, phase, percent,
      Math.round((Date.now() - start) / 1000) + "s", JSON.stringify(renderMemory()));
    log("start");
    const sample = setInterval(() => log("progress"), 30000);
    sample.unref();
    child.stderr?.setEncoding("utf8").on("data", (data: string) => {
      stderr = (stderr + data).slice(-8192);
    });
    let terminal: (RenderWorkerReport & { prepared?: boolean }) | undefined;
    let kill: NodeJS.Timeout | undefined;
    function cancel() {
      if (child.connected) child.send({ cancel: true }, () => {});
      kill = setTimeout(() => child.kill(), 5000);
    }
    signal.addEventListener("abort", cancel, { once: true });
    child.on("message", (message: RenderWorkerReport & { phase?: string; prepared?: boolean }) => {
      if (message.stage) {
        percent = message.progressPercent ?? null;
        progress({ stage: message.stage, progressPercent: percent });
      }
      const next = message.phase ?? message.stage;
      if (next && next !== phase && (message.phase || next !== "rendering")) {
        phase = next;
        log("stage");
      }
      if (message.failed || message.ready || message.prepared) terminal = message;
    });
    child.on("error", error => { log(renderReasons(error)); terminal = { failed: true }; });
    child.once("close", (code, exitSignal) => {
      clearInterval(sample);
      const outcome = signal.aborted ? "cancelled" : terminal?.prepared ? "prepared" : terminal?.ready ? "ready" : "failed " + renderReasons(stderr);
      log(outcome + " exit=" + (exitSignal ?? code));
      signal.removeEventListener("abort", cancel);
      clearTimeout(kill);
      if (signal.aborted) reject(signal.reason);
      else resolve(terminal ?? { failed: true });
    });
    child.send({ prepareOnly: mode === "prepare", verifyOnly: mode === "verify", storyboard: input, narration, directory, browserTracks }, error => { if (error) child.kill(); });
  });
}

export function atlasRenders(client: MongoClient, db: Db, projects: Collection<AtlasProjectHead>,
    storyboards: ReturnType<typeof atlasStoryboards>) {
  const jobs = db.collection<Job>("render_jobs");
  const videos = db.collection<SavedVideo>("video_versions");
  const requests = db.collection<ActionRecord>("render_requests");
  const media = atlasMedia();

  async function initialize() {
    await Promise.all([
      jobs.createIndexes([
        { key: { "job.status": 1, approvedAtMs: 1, _id: 1 }, name: "render_queue" },
        { key: { "job.projectId": 1, "job.input.storyboardVersionId": 1 }, name: "render_approvals" },
        { key: { "job.status": 1, leaseUntilMs: 1 }, name: "render_expiry" },
      ]),
      videos.createIndexes([
        { key: { "video.projectId": 1, sequence: -1 }, name: "video_history" },
        { key: { "video.renderJobId": 1 }, name: "video_per_render", unique: true },
      ]),
      requests.createIndex({ scope: 1, action: 1, key: 1 }, { name: "render_request_replay", unique: true }),
    ]);
  }

  async function get(id: string, session?: ClientSession) {
    return (await jobs.findOne({ _id: id }, { session, projection: { job: 1 } }))?.job;
  }

  async function getVideo(id: string, session?: ClientSession) {
    return await videos.findOne({ _id: id }, { session }) ?? undefined;
  }

  async function listVideos(projectId: string, limit: number, cursor: string | null): Promise<VideoPage | undefined> {
    const anchor = cursor ? await videos.findOne({ _id: cursor, "video.projectId": projectId }) : null;
    if (cursor && !anchor) return;
    const rows = await videos.find({ "video.projectId": projectId, ...(anchor ? { sequence: { $lt: anchor.sequence } } : {}) })
      .sort({ sequence: -1 }).limit(limit + 1).toArray();
    const items = rows.slice(0, limit).map(row => row.video);
    return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
  }

  function accepted(id: string, json: string) {
    return { json, location: "/api/v1/jobs/" + id };
  }

  async function change(projectId: string, ownerId: string, action: Action, scope: string, key: string, input: object,
      operation: (project: AtlasProjectHead, session: ClientSession) => Promise<RenderJob>) {
    const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    return client.withSession(session => session.withTransaction(async () => {
      const project = await projects.findOneAndUpdate({ _id: projectId, ownerId, deletedAtMs: null },
        { $inc: { renderSequence: 1 } }, { returnDocument: "after", session });
      if (!project) throw new StoryboardError("PROJECT_NOT_FOUND", "This project could not be found.");
      const prior = await requests.findOne({ scope, action, key }, { session });
      if (prior) {
        if (prior.hash !== hash) throw new StoryboardError("IDEMPOTENCY_KEY_REUSED", "This key was used for a different render request.");
        return accepted(prior.jobId, prior.json);
      }
      const job = await operation(project, session);
      const json = JSON.stringify(job);
      await requests.insertOne({ scope, action, key, hash, jobId: job.id, json }, { session });
      return accepted(job.id, json);
    }));
  }

  async function checkSpeech(projectId: string, storyboardId: string, voice: NarrationSettings, session: ClientSession) {
    const board = await storyboards.getVersion(storyboardId, session);
    if (!board || board.projectId !== projectId) throw new StoryboardError("VERSION_NOT_FOUND", "This storyboard could not be found.");
    validateSpeech(board, voice);
  }

  async function queue(project: AtlasProjectHead, storyboardId: string, voicePreset: VoicePreset,
      narration: NarrationSettings | null, session: ClientSession, sourceVideoId?: string) {
    if (project.activeRenderId) throw new StoryboardError("RENDER_ACTIVE_CONFLICT", "Wait for the current render to finish.");
    if (!narration || narration.speechProvider !== "browser") {
      throw new StoryboardError("NARRATION_UNAVAILABLE", "Revise the storyboard and choose a Kokoro narrator to create a new export.");
    }
    await checkSpeech(project._id, storyboardId, narration, session);
    const id = randomUUID();
    const job: RenderJob = { id, projectId: project._id, type: "render", attempt: 1, status: "queued", stage: "queued",
      progressPercent: null, input: { storyboardVersionId: storyboardId, voicePreset,
        ...(narration?.label ? { voiceLabel: narration.label } : {}),
        ...(sourceVideoId ? { sourceVideoVersionId: sourceVideoId } : {}) }, result: null, failure: null };
    await jobs.insertOne({ _id: id, job, sequence: project.renderSequence!, approvedAtMs: Date.now(), narration, ...prepareBrowser(job, narration) }, { session });
    await projects.updateOne({ _id: project._id }, { $set: { activeRenderId: id, latestRenderId: id, displayStage: job.browserVoice ? "rendering" : "queued" } }, { session });
    return job;
  }

  function enqueue(projectId: string, ownerId: string, storyboardId: string, key: string, requestedVoice?: VoicePreset) {
    return change(projectId, ownerId, "approve", projectId, key, { storyboardId, requestedVoice }, async (project, session) => {
      const existing = await jobs.findOne({ "job.projectId": projectId, "job.input.storyboardVersionId": storyboardId,
        "job.input.sourceVideoVersionId": { $exists: false } }, { session });
      if (existing) {
        if (requestedVoice && existing.job.input.voicePreset !== requestedVoice) {
          throw new StoryboardError("RENDER_VOICE_CONFLICT", "This storyboard already has an approved voice. Create a revision to use another voice.");
        }
        return existing.job;
      }
      const board = await storyboards.getVersion(storyboardId, session);
      if (!board || board.projectId !== projectId) throw new StoryboardError("VERSION_NOT_FOUND", "This storyboard could not be found.");
      if (project.storyboardId !== storyboardId || project.revision !== board.sourceDraftRevision) {
        throw new StoryboardError("STORYBOARD_VERSION_CONFLICT", "Review the current storyboard before approving it.");
      }
      if (await storyboards.hasPendingRevision(projectId, storyboardId, project.revision, session)) {
        throw new StoryboardError("STORYBOARD_REVISION_PENDING_CONFLICT", "Wait for the storyboard revision to finish before generating a video.");
      }
      renderInput(board);
      const voice = requestedVoice ?? narrationOptions(false).defaultVoice ?? "windows";
      return queue(project, storyboardId, voice, narrationSettings(voice), session);
    });
  }

  function enqueueRerender(projectId: string, ownerId: string, sourceVideoId: string, key: string, voicePreset?: VoicePreset) {
    return change(projectId, ownerId, "rerender", projectId, key, { sourceVideoId, voicePreset }, async (project, session) => {
      const source = await getVideo(sourceVideoId, session);
      if (!source || source.video.projectId !== projectId) throw new StoryboardError("VERSION_NOT_FOUND", "This video version could not be found.");
      if (voicePreset) return queue(project, source.video.storyboardVersionId, voicePreset, narrationSettings(voicePreset), session, sourceVideoId);
      const original = await jobs.findOne({ _id: source.video.renderJobId }, { session });
      if (!original) throw new Error("Missing approved narration settings.");
      return queue(project, source.video.storyboardVersionId, source.video.voicePreset, original.narration, session, sourceVideoId);
    });
  }

  async function updateAttempt(id: string, ownerId: string, key: string, attempt: number, action: "cancel" | "retry", voicePreset?: VoicePreset) {
    const existing = await get(id);
    if (!existing) throw new StoryboardError("JOB_NOT_FOUND", "This render could not be found.");
    return change(existing.projectId, ownerId, action, id, key, { attempt, voicePreset }, async (project, session) => {
      const stored = await jobs.findOne({ _id: id }, { session, projection: { job: 1, narration: 1 } });
      const job = stored?.job;
      if (!job) throw new StoryboardError("JOB_NOT_FOUND", "This render could not be found.");
      if (action === "cancel") {
        if (job.attempt !== attempt || (project.activeRenderId !== id && job.failure?.code !== cancelled.code)) {
          throw new StoryboardError("RENDER_CANCEL_CONFLICT", "This attempt is no longer active. Check the latest render status.");
        }
        if (job.failure?.code === cancelled.code) return job;
        const result: RenderJob = { ...job, status: "failed", progressPercent: null, failure: cancelled };
        delete result.browserVoice;
        await jobs.updateOne({ _id: id }, { $set: { job: result }, $unset: { waitingForUpload: "", leaseUntilMs: "", claimToken: "", audio: "", nextChunk: "", audioBytes: "" } }, { session });
        await projects.updateOne({ _id: project._id }, project.latestVideoId
          ? { $unset: { activeRenderId: "" }, $set: { displayStage: "ready" } }
          : { $unset: { activeRenderId: "", displayStage: "" } }, { session });
        return result;
      }
      if (job.attempt !== attempt || job.status !== "failed" || !job.failure?.retryable || project.activeRenderId || project.latestRenderId !== id) {
        throw new StoryboardError("JOB_NOT_RETRYABLE", "This attempt can’t be retried. Open My Videos for the latest render.");
      }
      const result: RenderJob = { ...job, attempt: attempt + 1, status: "queued", stage: "queued", progressPercent: null, failure: null };
      const update: { job: RenderJob; narration?: NarrationSettings | null } = { job: result };
      if (voicePreset) {
        update.narration = replacementNarration(job, voicePreset);
        result.input = { ...job.input, voicePreset, voiceLabel: update.narration?.label ?? narrationLabel(voicePreset) };
      }
      delete result.browserVoice;
      const voice = voicePreset ? update.narration : stored.narration;
      if (voice?.speechProvider !== "browser") throw new StoryboardError("NARRATION_UNAVAILABLE", "Change narrator to a Kokoro voice or revise the storyboard to create a new export.");
      await checkSpeech(job.projectId, job.input.storyboardVersionId, voice, session);
      await jobs.updateOne({ _id: id }, { $set: { ...update, ...prepareBrowser(result, voice ?? null) } }, { session });
      await projects.updateOne({ _id: project._id }, { $set: { activeRenderId: id, displayStage: result.browserVoice ? "rendering" : "queued" } }, { session });
      return result;
    });
  }

  async function finish(row: Job, token: string, outcome: { video: SavedVideo } | { failure: Failure }, expiredAt?: number) {
    return client.withSession(session => session.withTransaction(async () => {
      const update = "video" in outcome
        ? { "job.status": "succeeded", "job.stage": "ready", "job.progressPercent": 100,
          "job.result": { videoVersionId: outcome.video._id, becameLatestReady: true } }
        : { "job.status": "failed", "job.progressPercent": null, "job.failure": outcome.failure };
      const changed = await jobs.updateOne({ _id: row._id, "job.status": "running", claimToken: token,
        ...(expiredAt === undefined ? {} : { leaseUntilMs: { $lte: expiredAt } }) },
      { $set: update, $unset: { waitingForUpload: "", leaseUntilMs: "", claimToken: "", audio: "", nextChunk: "", audioBytes: "", "job.browserVoice": "" } }, { session });
      if (!changed.modifiedCount) return false;
      if ("video" in outcome) await videos.insertOne(outcome.video, { session });
      const released = await projects.updateOne({ _id: row.job.projectId, activeRenderId: row._id }, {
        $unset: { activeRenderId: "" }, $set: "video" in outcome
          ? { displayStage: "ready", latestVideoId: outcome.video._id, latestVideoDurationMs: outcome.video.video.durationMs }
          : { displayStage: "attention" },
      }, { session });
      if (!released.modifiedCount) throw new Error("Render claim lost its project.");
      return true;
    }));
  }

  function start() {
    type Session = { row: Job; token: string; directory: string; ready: boolean; unregister: () => void };
    const waiting = new Map<string, Session>();
    let nextSweep = 0;
    async function discard(task: Session) {
      waiting.delete(task.token);
      task.unregister();
      await rm(task.directory, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
    }
    let stopped = false;
    // Browser leases must expire even while a worker is busy or its poll is pending.
    let cleanup: Promise<void> | undefined;
    const expiryTimer = setInterval(() => {
      if (cleanup) return;
      cleanup = expire().catch(() => console.error("Atlas render lease cleanup failed."))
        .finally(() => { cleanup = undefined; });
    }, 1000);
    async function expire() {
      const now = Date.now();
      const expired = await jobs.findOne({ "job.status": "running", leaseUntilMs: { $lte: now } },
        { projection: { job: 1, claimToken: 1 }, sort: { leaseUntilMs: 1 } });
      if (expired?.claimToken) await finish(expired, expired.claimToken, { failure: interrupted }, now);
    }
    let poll: Promise<void> | undefined;
    let current: { row: Job; token: string; controller: AbortController; progress: Progress; done: Promise<void> } | undefined;
    const timer = setInterval(() => {
      if (!poll) poll = tick().catch((error: unknown) => {
        // Keep database messages and connection details out of hosted logs.
        const reason = error instanceof MissingRenderClaim ? error.message
          : error instanceof Error ? error.name : "Unknown error";
        console.error("Atlas render worker could not update its queue.", reason);
      }).finally(() => { poll = undefined; });
    }, 750);

    async function tick() {
      const now = Date.now();
      // Cancelled or superseded attempts cannot retain files or accept another upload.
      if (waiting.size && now >= nextSweep) {
        nextSweep = now + 5000;
        const snapshot = [...waiting.values()];
        const live = await jobs.find({ _id: { $in: snapshot.map(task => task.row._id) }, claimToken: { $in: snapshot.map(task => task.token) },
          "job.status": "running", leaseUntilMs: { $gt: now } }, { projection: { claimToken: 1 } }).toArray();
        const tokens = new Set(live.map(item => item.claimToken));
        for (const task of snapshot) if (!tokens.has(task.token)) await discard(task);
      }
      // Keep accepted uploads alive while another verification occupies the worker.
      for (const task of waiting.values()) {
        if (task.ready) await jobs.updateOne({ _id: task.row._id, claimToken: task.token,
          "job.status": "running", "job.stage": "verifying", leaseUntilMs: { $gt: now } },
          { $max: { leaseUntilMs: now + leaseMs } });
      }
      if (current) {
        const { row, token, controller, progress } = current;
        const claim = await jobs.updateOne({ _id: row._id, claimToken: token, "job.status": "running", waitingForUpload: { $ne: true } }, {
          $set: { "job.stage": progress.stage, "job.progressPercent": progress.progressPercent, leaseUntilMs: now + leaseMs },
        });
        if (!claim.matchedCount) controller.abort();
        return;
      }
      if (stopped) return;
      for (const task of waiting.values()) {
        if (!task.ready) continue;
        const claim = await jobs.updateOne({ _id: task.row._id, claimToken: task.token,
          "job.status": "running", leaseUntilMs: { $gt: now }, "job.stage": "verifying" },
          { $set: { "job.stage": "verifying", "job.progressPercent": null, leaseUntilMs: now + leaseMs },
            $unset: { waitingForUpload: "" } });
        if (!claim.matchedCount) { await discard(task); continue; }
        waiting.delete(task.token);
        task.unregister();
        launch(task.row, task.token, task.directory);
        return;
      }
      const token = randomUUID();
      const row = await client.withSession(session => session.withTransaction(async () => {
        const next = await jobs.findOneAndUpdate({ "job.status": "queued" }, {
          $set: { "job.status": "running", "job.stage": "narrating", claimToken: token, leaseUntilMs: Date.now() + leaseMs },
        }, { sort: { approvedAtMs: 1, _id: 1 }, returnDocument: "after", session });
        if (next) {
          await markProjectRendering(projects, next.job.projectId, next._id, session);
        }
        return next;
      }));
      if (row) launch(row, token);
    }

    function launch(row: Job, token: string, staged?: string) {
      const controller = new AbortController();
      if (stopped) controller.abort();
      const job = { row, token, controller, progress: { stage: staged ? "verifying" : row.job.stage, progressPercent: null } as Progress, done: Promise.resolve() };
      current = job;
      job.done = run(row, token, controller.signal, progress => { job.progress = progress; }, staged)
        .catch(() => console.error("Atlas render worker could not finish a job."))
        .finally(() => { current = undefined; });
    }

    async function run(row: Job, token: string, signal: AbortSignal, progress: (value: Progress) => void, staged?: string) {
      let directory = staged;
      let uncommittedFile: string | undefined;
      let versionId: string | undefined;
      let operation = "prepare";
      try {
        const board = await storyboards.getVersion(row.job.input.storyboardVersionId);
        if (!board || board.projectId !== row.job.projectId) throw new Error("Approved storyboard unavailable.");
        directory ??= await mkdtemp(join(tmpdir(), "teachscene-atlas-render-"));
        const input = renderInput(board);
        const tracks = [];
        if (!staged && row.narration?.speechProvider === "browser") {
          const parts = row.audio ?? [];
          for (const scene of input.scenes) {
            tracks.push(await browserTrack(scene, parts, directory, signal));
          }
          if (parts.length) throw new Error("Unexpected audio.");
          delete row.audio;
        }
        operation = "worker";
        const mode = staged ? "verify" : browserExport && "kind" in input && input.kind === "custom" ? "prepare" : "render";
        const report = await runRenderer(input, row.narration, directory, signal, progress,
          tracks.length ? tracks : undefined, mode);
        if (report.prepared && mode === "prepare") {
          const claim = await jobs.updateOne({ _id: row._id, claimToken: token, "job.status": "running" }, {
            $set: { waitingForUpload: true, "job.stage": "rendering", "job.progressPercent": 0,
              leaseUntilMs: Date.now() + speechLeaseMs }, $unset: { audio: "" },
          });
          if (!claim.matchedCount) return;
          if (stopped) throw new Error("Worker stopping.");
          const task: Session = { row, token, directory, ready: false,
            unregister: registerUpload(directory, row._id, row.job.attempt, async () => {
              const now = Date.now();
              const accepted = await jobs.updateOne({ _id: row._id, claimToken: token, waitingForUpload: true,
                "job.status": "running", leaseUntilMs: { $gt: now } }, {
                $set: { "job.stage": "verifying", "job.progressPercent": null, leaseUntilMs: now + leaseMs },
                $unset: { waitingForUpload: "" },
              });
              task.ready = accepted.matchedCount === 1;
              return task.ready;
            }) };
          waiting.set(token, task);
          directory = undefined; // Session owns the files until verification or cancellation.
          return;
        }
        const info = report.ready;
        if (!info) {
          const failure = report.durationOutsideRange ? { code: "NARRATION_DURATION_OUT_OF_RANGE",
            message: "The spoken narration runs outside 60–120 seconds. Revise the storyboard length before generating again.", retryable: false }
            : report.narrationFailed ? failedNarration(narrationLabel(row.job.input.voicePreset, row.job.input.voiceLabel), report.narrationIssue)
            : failed;
          await finish(row, token, { failure });
          return;
        }
        const fileKey = row._id + "/" + token + "/video.mp4";
        uncommittedFile = fileKey;
        operation = "storage";
        const saved = await media.save(join(directory, "video.mp4"), fileKey, info, signal);
        versionId = saved.versionId;
        if (saved.storage === "s3") {
          if (!versionId || versionId === "null") throw new Error("A versioned bucket is required.");
          const verified = await media.verifyRemote(fileKey, info.bytes, info.sha256,
            AbortSignal.any([signal, AbortSignal.timeout(15000)]), versionId);
          if (verified !== versionId) throw new Error("Stored version changed before publication.");
        }
        signal.throwIfAborted();
        const id = randomUUID();
        const url = "/api/v1/videos/" + id;
        const { sha256, ...specs } = info;
        const video: VideoVersion = { ...specs, id, projectId: row.job.projectId, storyboardVersionId: board.id,
          renderJobId: row._id, parentVideoVersionId: row.job.input.sourceVideoVersionId ?? null,
          voicePreset: row.job.input.voicePreset, ...(row.job.input.voiceLabel ? { voiceLabel: row.job.input.voiceLabel } : {}),
          approvedAt: new Date(row.approvedAtMs).toISOString(),
          mimeType: "video/mp4", streamUrl: url + "/stream", downloadUrl: url + "/download" };
        // An unacknowledged transaction can still have committed. Delete only when the database confirms it did not publish.
        uncommittedFile = undefined;
        operation = "commit";
        const published = await finish(row, token, { video: { _id: id, video, sequence: row.sequence, fileKey, sha256, ...(versionId ? { versionId } : {}), storage: saved.storage } });
        if (!published) uncommittedFile = fileKey;
      } catch (error) {
        if (!signal.aborted) console.error("[render]", operation, renderReasons(error), JSON.stringify(renderMemory()));
        await finish(row, token, { failure: signal.aborted ? interrupted : failed });
      } finally {
        if (uncommittedFile) {
          await media.remove(uncommittedFile, versionId).catch(() => console.error("Atlas render worker could not remove unpublished media."));
        }
        if (directory) await rm(directory, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
      }
    }

    return async () => {
      stopped = true;
      clearInterval(timer);
      clearInterval(expiryTimer);
      await cleanup;
      current?.controller.abort();
      await poll;
      current?.controller.abort();
      await current?.done;
      await Promise.all([...waiting.values()].map(async task => {
        try { await finish(task.row, task.token, { failure: interrupted }); }
        finally { await discard(task); }
      }));
    };
  }

  async function speech(job: RenderJob, attempt: number, upload?: { index: number; pcm: Buffer }) {
    const filter = { _id: job.id, "job.attempt": attempt, "job.status": "running" as const,
      "job.browserVoice": job.browserVoice };
    if (!job.browserVoice || job.attempt !== attempt || job.status !== "running") return;
    const row = await jobs.findOne(filter, { projection: { nextChunk: 1, audioBytes: 1 } });
    if (row?.nextChunk === undefined) return;
    const board = await storyboards.getVersion(job.input.storyboardVersionId);
    if (!board || board.projectId !== job.projectId) return;
    // A job approved by an older deployment may already have incompatible text.
    let chunks: string[];
    try {
      chunks = kokoroChunks(board);
    } catch (error) {
      if (!(error instanceof StoryboardError)) throw error;
      const active = await jobs.findOne(filter, { projection: { job: 1, claimToken: 1 } });
      if (active?.claimToken) await finish(active, active.claimToken, { failure: {
        code: "NARRATION_FAILED", message: error.message, retryable: false,
      } });
      throw error;
    }
    if (!upload) return { voice: job.browserVoice, chunks, next: row.nextChunk };
    const {index, pcm} = upload;
    if (index < row.nextChunk) return { accepted: true };
    if (index !== row.nextChunk || index >= chunks.length) return;
    const total = (row.audioBytes ?? 0) + pcm.length;
    const last = index + 1 === chunks.length;
    if (total > 120 * 48000) {
      const active = await jobs.findOne({...filter, nextChunk: index}, {projection: {job: 1, claimToken: 1}});
      if (active?.claimToken) await finish(active, active.claimToken, {failure: {
        code: "NARRATION_DURATION_OUT_OF_RANGE", message: "Narration exceeded 120 seconds. Shorten your storyboard.", retryable: false,
      }});
      return;
    }
    const expected = { ...filter, nextChunk: index };
    if (last) {
      // The worker and library must see the same handoff, even during cancellation.
      return client.withSession(session => session.withTransaction(async () => {
        const queued = await jobs.updateOne(expected, {
          $push: { audio: pcm },
          $set: { "job.status": "queued", "job.stage": "queued", "job.progressPercent": null },
          $unset: { "job.browserVoice": "", nextChunk: "", audioBytes: "", leaseUntilMs: "", claimToken: "" },
        }, { session });
        if (!queued.matchedCount) return;
        const project = await projects.updateOne({ _id: job.projectId, activeRenderId: job.id },
          { $set: { displayStage: "queued" } }, { session });
        if (!project.matchedCount) throw new MissingRenderClaim("Narration lost its project claim.");
        return { accepted: true };
      }));
    }
    const changed = await jobs.updateOne(expected, {
      $push: { audio: pcm },
      $set: { nextChunk: index + 1, audioBytes: total, leaseUntilMs: Date.now() + speechLeaseMs,
        "job.progressPercent": Math.floor(100 * (index + 1) / chunks.length) },
    });
    return changed.modifiedCount ? { accepted: true } : undefined;
  }

  return { initialize, speech, start, get, getVideo, listVideos, enqueue, enqueueRerender, updateAttempt, media, mediaRoot: media.root,
    listJobs: async (ids: string[], session: ClientSession) => new Map((ids.length ? await jobs.find({ _id: { $in: ids } }, {session, projection: {job: 1}}).toArray() : []).map(row => [row._id, row.job])) };
}
