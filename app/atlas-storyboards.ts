import { createHash, randomUUID } from "node:crypto";
import type { ClientSession, Collection, Db, MongoClient } from "mongodb";
import { configuredGenerator, generateStoryboard, preflight, reviseStoryboard, StoryboardError } from "./storyboard-generator.js";
import type { Storyboard, StoryboardContent, StoryboardGeneration, StoryboardJob, StoryboardRevision } from "./storyboard-types.js";
import type { AtlasDraft, AtlasProjectHead } from "./atlas-workspace.js";

type Job = Omit<StoryboardJob, "id" | "stage"> & {
  _id: string;
  model: string;
  createdAtMs: number;
  workKey: string;
  claimToken?: string;
  leaseUntilMs?: number;
};
type Version = { _id: string; projectId: string; board: Storyboard };
type RequestRecord = { projectId: string; operation: Job["type"]; key: string; hash: string; jobId: string };

function expose({ _id, projectId, type, status, input, result, failure }: Job): StoryboardJob {
  const stages = { queued: "queued", running: "generating", succeeded: "ready", failed: "failed" } as const;
  return { id: _id, projectId, type, status, stage: stages[status], input, result, failure };
}

export function atlasStoryboards(client: MongoClient, db: Db, projects: Collection<AtlasProjectHead>, drafts: Collection<AtlasDraft>) {
  const jobs = db.collection<Job>("storyboard_jobs");
  const versions = db.collection<Version>("storyboard_versions");
  const requests = db.collection<RequestRecord>("storyboard_requests");
  const config = configuredGenerator();
  const order = { createdAtMs: -1, _id: -1 } as const;

  async function initialize() {
    await Promise.all([
      jobs.createIndexes([
        { key: { status: 1, createdAtMs: 1, _id: 1 }, name: "storyboard_queue" },
        { key: { projectId: 1, ...order }, name: "storyboard_history" },
        { key: { projectId: 1, workKey: 1, status: 1 }, name: "storyboard_active_work" },
      ]),
      versions.createIndex({ projectId: 1 }, { name: "storyboard_project" }),
      requests.createIndex({ projectId: 1, operation: 1, key: 1 }, { unique: true, name: "storyboard_request_replay" }),
    ]);
  }

  async function getVersion(id: string, session?: ClientSession) {
    return (await versions.findOne({ _id: id }, { session }))?.board;
  }

  async function getJob(id: string, session?: ClientSession) {
    const job = await jobs.findOne({ _id: id }, { session });
    return job && expose(job);
  }

  function accepted(job: StoryboardJob) {
    return { json: JSON.stringify(job), location: "/api/v1/jobs/" + job.id };
  }

  async function enqueue(projectId: string, ownerId: string, input: StoryboardGeneration | StoryboardRevision, key: string) {
    const revision = "instruction" in input;
    const operation = revision ? "storyboard_revision" : "storyboard";
    const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    const requestKey = { projectId, operation, key } as const;
    const expected = revision
      ? input.expectedCurrentStoryboardVersionId === undefined ? input.baseStoryboardVersionId : input.expectedCurrentStoryboardVersionId
      : input.expectedStoryboardVersionId;

    // Updating the project serializes enqueues, deletion, draft saves, and worker commits.
    return client.withSession(session => session.withTransaction(async () => {
      const project = await projects.findOneAndUpdate({ _id: projectId, ownerId, deletedAtMs: null },
        { $inc: { activeStoryboardJobs: 1 } }, { session });
      if (!project) throw new StoryboardError("PROJECT_NOT_FOUND", "This project could not be found.");
      async function undoReservation() {
        await projects.updateOne({ _id: projectId }, { $inc: { activeStoryboardJobs: -1 } }, { session });
      }
      const prior = await requests.findOne(requestKey, { session });
      if (prior) {
        if (prior.hash !== hash) throw new StoryboardError("IDEMPOTENCY_KEY_REUSED", "This key was used with different storyboard inputs.");
        const previousJob = await getJob(prior.jobId, session);
        if (!previousJob) throw new Error("Missing storyboard job for an accepted request.");
        await undoReservation();
        return accepted(previousJob);
      }
      if ((project.storyboardId ?? null) !== expected || (!revision && project.revision !== input.baseDraftRevision)) {
        throw new StoryboardError("STORYBOARD_VERSION_CONFLICT", "The saved idea or storyboard changed. Reopen the project and try again.");
      }
      if (revision) {
        const base = await getVersion(input.baseStoryboardVersionId, session);
        if (!base || base.projectId !== projectId || base.sourceDraftRevision !== project.revision) {
          throw new StoryboardError("STORYBOARD_VERSION_CONFLICT", "Create a storyboard from the latest saved idea before revising it.");
        }
        if (input.targetSceneId && !base.scenes.some(scene => scene.id === input.targetSceneId)) {
          throw new StoryboardError("INVALID_SCENE", "Choose a scene from the selected storyboard.");
        }
      }
      const draft = await drafts.findOne({ projectId, revision: project.revision }, { session });
      if (!draft) throw new Error("Missing saved draft for a storyboard request.");
      preflight(draft);
      const jobInput: StoryboardJob["input"] = {
        sourceDraftRevision: project.revision, expectedStoryboardVersionId: expected, mode: config.mode,
        ...(revision ? { instruction: input.instruction,
          ...(input.targetSceneId ? { targetSceneId: input.targetSceneId } : {}),
          ...(input.baseStoryboardVersionId === expected ? {} : { revisionBaseStoryboardVersionId: input.baseStoryboardVersionId }) } : {}),
      };
      const workKey = createHash("sha256").update(JSON.stringify(jobInput)).digest("hex");
      let job = await jobs.findOne({ projectId, workKey, status: { $in: ["queued", "running"] } }, { session });
      if (job) {
        await undoReservation();
      } else {
        job = { _id: randomUUID(), projectId, type: operation, status: "queued", input: jobInput,
          result: null, failure: null, model: config.model, createdAtMs: Date.now(), workKey };
        await jobs.insertOne(job, { session });
      }
      await requests.insertOne({ ...requestKey, hash, jobId: job._id }, { session });
      return accepted(expose(job));
    }));
  }

  async function finish(job: Job, token: string, output: { content: StoryboardContent; parent?: Storyboard } | { failure: NonNullable<Job["failure"]> }) {
    await client.withSession(session => session.withTransaction(async () => {
      const claim = { _id: job._id, status: "running" as const, claimToken: token };
      // Write the claimed job before updating the project. An expired worker cannot publish a second result.
      const claimed = await jobs.updateOne(claim, { $unset: { claimToken: "", leaseUntilMs: "" } }, { session });
      if (!claimed.modifiedCount) return;
      const project = await projects.findOne({ _id: job.projectId }, { session });
      if (!project) throw new Error("Missing project for claimed storyboard job.");
      const releaseCount = { $inc: { activeStoryboardJobs: -1 } };
      if ("failure" in output) {
        await projects.updateOne({ _id: job.projectId }, releaseCount, { session });
        await jobs.updateOne({ _id: job._id }, { $set: { status: "failed", failure: output.failure } }, { session });
        return;
      }
      const { content, parent } = output;
      const board: Storyboard = { ...content, id: randomUUID(), projectId: job.projectId, schemaVersion: 1,
        sourceDraftRevision: job.input.sourceDraftRevision, parentVersionId: parent?.id ?? null,
        changedSceneIds: parent ? content.scenes.filter((scene, i) =>
          JSON.stringify(scene) !== JSON.stringify(parent.scenes[i])).map(scene => scene.id) : [] };
      const becameCurrent = project.deletedAtMs === null && project.revision === job.input.sourceDraftRevision &&
        (project.storyboardId ?? null) === job.input.expectedStoryboardVersionId;
      await versions.insertOne({ _id: board.id, projectId: job.projectId, board }, { session });
      await projects.updateOne({ _id: job.projectId }, becameCurrent
        ? { ...releaseCount, $set: { storyboardId: board.id, hasCurrentStoryboard: true } } : releaseCount, { session });
      await jobs.updateOne({ _id: job._id }, { $set: { status: "succeeded", result: { storyboardVersionId: board.id, becameCurrent } } }, { session });
    }));
  }

  function start() {
    const stop = new AbortController();
    let active: Promise<void> | undefined;
    const timer = setInterval(() => {
      if (!active) active = tick().catch(() => console.error("Atlas storyboard worker could not complete a queue operation."))
        .finally(() => { active = undefined; });
    }, 800);

    async function tick() {
      const now = Date.now();
      const token = randomUUID();
      const job = await jobs.findOneAndUpdate({
        $or: [{ status: "queued" }, { status: "running", leaseUntilMs: { $lte: now } }],
      }, { $set: { status: "running", claimToken: token, leaseUntilMs: now + 120000 } },
      { sort: { createdAtMs: 1, _id: 1 }, returnDocument: "after" });
      if (!job) return;
      try {
        stop.signal.throwIfAborted();
        const draft = await drafts.findOne({ projectId: job.projectId, revision: job.input.sourceDraftRevision });
        if (!draft) throw new Error("Missing draft for claimed storyboard job.");
        const parentId = job.input.revisionBaseStoryboardVersionId ?? job.input.expectedStoryboardVersionId;
        const parent = job.type === "storyboard_revision" && parentId ? await getVersion(parentId) : undefined;
        if (job.type === "storyboard_revision" && (!parent || !job.input.instruction)) throw new Error("Missing revision input.");
        const content = parent
          ? await reviseStoryboard(parent, draft, job.input.instruction!, job.input.targetSceneId, job.model, stop.signal)
          : await generateStoryboard(draft, job.model, stop.signal);
        if (!stop.signal.aborted) await finish(job, token, { content, parent });
      } catch (error) {
        if (!stop.signal.aborted) await finish(job, token, { failure: error instanceof StoryboardError
          ? { code: error.code, message: error.message, retryable: error.retryable }
          : { code: "STORYBOARD_FAILED", message: "The storyboard could not be saved. Try again.", retryable: true } });
      } finally {
        if (stop.signal.aborted) await jobs.updateOne({ _id: job._id, claimToken: token },
          { $set: { status: "queued" }, $unset: { claimToken: "", leaseUntilMs: "" } });
      }
    }

    return async () => {
      clearInterval(timer);
      stop.abort();
      await active;
    };
  }

  return { initialize, enqueue, start, getJob, getVersion,
    hasPendingRevision: async (projectId: string, storyboardId: string, revision: number, session: ClientSession) => Boolean(await jobs.findOne({
      projectId, type: "storyboard_revision", status: { $in: ["queued", "running"] },
      "input.expectedStoryboardVersionId": storyboardId, "input.sourceDraftRevision": revision,
    }, { session, projection: { _id: 1 } })),
    recent: async (projectId: string, session: ClientSession) => (await jobs.find({ projectId }, { session }).sort(order).limit(6).toArray()).map(expose),
    earlier: async (projectId: string, session: ClientSession) => (await jobs.find({ projectId, status: "succeeded", "result.becameCurrent": false }, { session })
      .sort(order).project<{ result: NonNullable<Job["result"]> }>({ result: 1 }).toArray()).map(job => job.result.storyboardVersionId) };
}
