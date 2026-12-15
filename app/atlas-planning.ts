import { createHash, randomUUID } from "node:crypto";
import type { ClientSession, Collection, Db, MongoClient } from "mongodb";
import type { AtlasDraft, AtlasProjectHead } from "./atlas-workspace.js";
import type { PlanningIdea, PlanningJob, PlanningThread } from "./planning-types.js";
import { plan } from "./planning-store.js";
import { configuredGenerator, geminiFailure, StoryboardError } from "./storyboard-generator.js";

type Turn = {
  _id: string; projectId: string; sequence: number; key: string; hash: string; job: PlanningJob;
  message: string; createdAt: string; model: string; topic?: string; idea?: PlanningIdea;
  token?: string; leaseUntil?: number;
};

export function atlasPlanning(client: MongoClient, db: Db, projects: Collection<AtlasProjectHead>, drafts: Collection<AtlasDraft>) {
  const turns = db.collection<Turn>("planning_jobs");
  const initialize = () => turns.createIndexes([
    { key: { projectId: 1, sequence: -1 }, unique: true, name: "planning_history" },
    { key: { projectId: 1, key: 1 }, unique: true, name: "planning_request" },
    { key: { "job.status": 1, leaseUntil: 1 }, name: "planning_queue" },
  ]);

  async function get(id: string) {
    return (await turns.findOne({ _id: id }))?.job;
  }

  async function activeForProject(projectId: string, session: ClientSession) {
    return Boolean(await turns.findOne({ projectId, "job.status": { $in: ["queued", "running"] } },
      { session, projection: { _id: 1 } }));
  }

  async function thread(projectId: string): Promise<PlanningThread> {
    const rows = await turns.find({ projectId }).sort({ sequence: -1 }).limit(30).toArray();
    const latestJob = rows[0]?.job ?? null;
    const items = rows.reverse().flatMap(({ job, message, createdAt }) => [
      { id: job.id, role: "user" as const, text: message, createdAt, sourceDraftRevision: job.input.sourceDraftRevision },
      ...(job.result ? [job.result.assistantMessage] : []),
    ]);
    return { items, latestJob };
  }

  async function enqueue(projectId: string, revision: number, message: string, key: string, topic?: string, idea?: PlanningIdea) {
    const hash = createHash("sha256").update(JSON.stringify({ revision, message, topic, idea })).digest("hex");
    return client.withSession(session => session.withTransaction(async () => {
      const prior = await turns.findOne({ projectId, key }, { session });
      if (prior && prior.hash !== hash) throw new StoryboardError("IDEMPOTENCY_KEY_REUSED", "This key was used for a different planning message.");
      const id = prior?._id ?? randomUUID();
      const job: PlanningJob = { id, projectId, type: "planning", status: "queued", stage: "queued",
        input: { sourceDraftRevision: revision }, result: null, failure: null };
      const response = { json: JSON.stringify(job), location: "/api/v1/jobs/" + id };
      if (prior) return response;

      // Serialize with draft saves and other enqueues without advancing the draft revision.
      const head = await projects.findOneAndUpdate({ _id: projectId, revision, deletedAtMs: null },
        { $inc: { planningSequence: 1 } }, { session, returnDocument: "after" });
      if (!head) throw new StoryboardError("PLANNING_DRAFT_CONFLICT", "The saved idea changed. Load the latest saved idea before asking for planning help.");
      if (!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY)) {
        throw new StoryboardError("STORYBOARD_UNAVAILABLE", "Configure a Gemini API key to use planning help.");
      }
      const latest = await turns.findOne({ projectId }, { session, sort: { sequence: -1 } });
      if (latest?.job.status === "queued" || latest?.job.status === "running") {
        throw new StoryboardError("PLANNING_ACTIVE_CONFLICT", "Wait for the current planning response.");
      }
      await turns.insertOne({ _id: id, projectId, sequence: head.planningSequence!, key, hash, job,
        message, model: configuredGenerator().model, createdAt: new Date().toISOString(),
        ...(topic !== undefined ? { topic } : {}), ...(idea ? { idea } : {}) }, { session });
      return response;
    }));
  }

  async function tick(signal: AbortSignal) {
    const token = randomUUID();
    const turn = await turns.findOneAndUpdate({ $or: [
      { "job.status": "queued" }, { "job.status": "running", leaseUntil: { $lte: Date.now() } },
    ] }, { $set: { token, leaseUntil: Date.now() + 120000, "job.status": "running", "job.stage": "generating" } },
    { sort: { createdAt: 1 }, returnDocument: "after" });
    if (!turn) return;
    const { projectId, job, idea, topic } = turn;
    const revision = job.input.sourceDraftRevision;
    try {
      const draft = await drafts.findOne({ projectId, revision });
      if (!draft) throw new Error("Missing planning draft.");
      const current = idea ?? (topic !== undefined ? { title: "", explanation: "" } : draft);
      const currentIdea = current.explanation !== undefined
        ? { title: current.title, input_kind: "topic", input_text: topic ?? current.title, notes: current.explanation }
        : { title: draft.title, input_kind: draft.input.kind, input_text: draft.input.text, notes: draft.notes };
      const history = await turns.find({ projectId, sequence: { $lt: turn.sequence }, "job.status": "succeeded" })
        .sort({ sequence: -1 }).limit(6).toArray();
      const conversation = history.reverse().map(({ message, job }) => ({
        question: message, answer: job.result!.assistantMessage.text, sourceDraftRevision: job.input.sourceDraftRevision,
      }));
      if (!await projects.findOne({ _id: projectId, deletedAtMs: null }, { projection: { _id: 1 } })) throw new Error("Missing project.");
      const assistantMessage = await plan(turn.model, revision, turn.message, currentIdea, draft.format?.beats ?? [],
        conversation, AbortSignal.any([signal, AbortSignal.timeout(105000)]));
      job.status = "succeeded";
      job.stage = "ready";
      job.result = { assistantMessage };
    } catch (error) {
      const failure = error instanceof StoryboardError ? error : geminiFailure(error, "planning response");
      job.status = "failed";
      job.stage = "failed";
      job.failure = { code: failure.code, message: failure.message, retryable: failure.retryable };
    }
    const update = signal.aborted ? { "job.status": "queued", "job.stage": "queued" } : { job };
    await turns.updateOne({ _id: turn._id, token }, { $set: update, $unset: { token: "", leaseUntil: "" } });
  }

  function start() {
    const controller = new AbortController();
    let active: Promise<void> | undefined;
    const timer = setInterval(() => {
      if (!active) active = tick(controller.signal).catch(() => console.error("Atlas planning queue unavailable."))
        .finally(() => { active = undefined; });
    }, 1000);
    return async () => {
      clearInterval(timer);
      controller.abort();
      await active;
    };
  }
  return { initialize, get, activeForProject, enqueue, thread, start };
}
