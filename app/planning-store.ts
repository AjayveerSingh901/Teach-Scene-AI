import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { gemini } from "../prototype/gemini.mjs";
import { configuredGenerator, geminiFailure, StoryboardError } from "./storyboard-generator.js";
import type { PlanningIdea, PlanningJob, PlanningMessage, PlanningThread } from "./planning-types.js";

export const planningMigration = `
  ALTER TABLE project_drafts ADD COLUMN format_json TEXT CHECK (json_valid(format_json));
  CREATE TABLE planning_jobs (
    id TEXT PRIMARY KEY NOT NULL,
    project_id TEXT NOT NULL,
    source_draft_revision INTEGER NOT NULL,
    message TEXT NOT NULL,
    model TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('queued','running','succeeded','failed')),
    created_ms INTEGER NOT NULL,
    answer_json TEXT CHECK (json_valid(answer_json)),
    failure_json TEXT CHECK (json_valid(failure_json)),
    token TEXT,
    lease_until_ms INTEGER,
    FOREIGN KEY(project_id,source_draft_revision) REFERENCES project_drafts(project_id,revision)
  ) STRICT;
  CREATE INDEX planning_project_history ON planning_jobs(project_id,created_ms,id);
  CREATE UNIQUE INDEX one_active_planning_job ON planning_jobs(project_id) WHERE status IN ('queued','running');
  PRAGMA user_version = 9;
`;

export async function plan(model: string, revision: number, message: string, currentIdea: object,
    beats: string[], conversation: object[], signal: AbortSignal): Promise<PlanningMessage> {
  const prompt = [
    "Help plan an English educational explainer. Answer the latest creator message with concise, practical suggestions.",
    "Suggest a learning goal, audience, scope or pacing when appropriate. Ask a focused question if useful. Do not create or save a storyboard.",
    "Use recent conversation turns as background. If earlier details conflict with the current topic or latest request, follow the current information.",
    JSON.stringify({ currentIdea: { ...currentIdea, revision }, teachingBeats: beats, conversation, request: message }),
  ].join("\n");
  const value: unknown = await gemini({
    model, geminiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY,
  }, prompt, { type: "object", properties: { text: { type: "string" } }, required: ["text"] }, signal);
  const text = (value as {text?: unknown} | null)?.text;
  if (typeof text !== "string" || !text.trim() || [...text].length > 4000) {
    throw new StoryboardError("INVALID_PLANNING_RESPONSE", "Gemini returned an unusable planning response. Try again.", true);
  }
  return {
    id: randomUUID(), role: "assistant", text: text.trim(), sourceDraftRevision: revision, createdAt: new Date().toISOString(),
  };
}

export function planningStore(db: DatabaseSync, transaction: <T>(operation: () => T) => T) {
  const byId = db.prepare("SELECT rowid AS sequence, * FROM planning_jobs WHERE id=?");
  const latest = db.prepare("SELECT * FROM planning_jobs WHERE project_id=? ORDER BY rowid DESC LIMIT 1");
  const recent = db.prepare("SELECT * FROM planning_jobs WHERE project_id=? ORDER BY rowid DESC LIMIT 30");
  const context = db.prepare(`SELECT message,answer_json,source_draft_revision FROM planning_jobs WHERE project_id=? AND rowid<?
    AND status='succeeded' ORDER BY rowid DESC LIMIT 6`);
  const draft = db.prepare("SELECT title,input_kind,input_text,notes,explanation,format_json FROM project_drafts WHERE project_id=? AND revision=?");
  const project = db.prepare("SELECT current_draft_revision FROM projects WHERE id=? AND deleted_at_ms IS NULL");
  const insert = db.prepare(`INSERT INTO planning_jobs(id,project_id,source_draft_revision,message,model,status,created_ms,topic,idea_json)
    VALUES(?,?,?,?,?,'queued',?,?,?)`);
  const findKey = db.prepare(`SELECT request_hash,response_json,location FROM idempotency_records
    WHERE operation='planning_message' AND scope_id=? AND key=?`);
  const saveKey = db.prepare(`INSERT INTO idempotency_records(operation,scope_id,key,request_hash,http_status,response_json,location,created_at_ms)
    VALUES('planning_message',?,?,?,202,?,?,?)`);
  const next = db.prepare(`SELECT id FROM planning_jobs WHERE status='queued' OR (status='running' AND lease_until_ms<=?)
    ORDER BY rowid LIMIT 1`);
  const claim = db.prepare(`UPDATE planning_jobs SET status='running',token=?,lease_until_ms=?
    WHERE id=? AND (status='queued' OR (status='running' AND lease_until_ms<=?))`);
  const finish = db.prepare(`UPDATE planning_jobs SET status=?,answer_json=?,failure_json=?,token=NULL,lease_until_ms=NULL
    WHERE id=? AND token=?`);
  const release = db.prepare("UPDATE planning_jobs SET status='queued',token=NULL,lease_until_ms=NULL WHERE id=? AND token=?");

  function job(row: NonNullable<ReturnType<typeof byId.get>>): PlanningJob {
    const status = row.status as PlanningJob["status"];
    return {
      id: String(row.id), projectId: String(row.project_id), type: "planning", status,
      stage: { queued: "queued", running: "generating", succeeded: "ready", failed: "failed" }[status] as PlanningJob["stage"],
      input: { sourceDraftRevision: Number(row.source_draft_revision) },
      result: row.answer_json ? { assistantMessage: JSON.parse(String(row.answer_json)) } : null,
      failure: row.failure_json ? JSON.parse(String(row.failure_json)) : null,
    };
  }

  function get(id: string) {
    const row = byId.get(id);
    return row && job(row);
  }

  function thread(projectId: string): PlanningThread {
    const rows = recent.all(projectId).reverse();
    const items = rows.flatMap((row): PlanningMessage[] => [{
      id: String(row.id), role: "user", text: String(row.message), sourceDraftRevision: Number(row.source_draft_revision),
      createdAt: new Date(Number(row.created_ms)).toISOString(),
    }, ...(row.answer_json ? [JSON.parse(String(row.answer_json)) as PlanningMessage] : [])]);
    return { items, latestJob: rows.length ? job(rows[rows.length - 1]) : null };
  }

  function enqueue(projectId: string, revision: number, message: string, key: string, topic?: string, idea?: PlanningIdea) {
    const hash = createHash("sha256").update(JSON.stringify({ revision, message, topic, idea })).digest("hex");
    return transaction(() => {
      const prior = findKey.get(projectId, key);
      if (prior) {
        if (prior.request_hash !== hash) throw new StoryboardError("IDEMPOTENCY_KEY_REUSED", "This key was used for a different planning message.");
        return { json: String(prior.response_json), location: String(prior.location) };
      }
      if (project.get(projectId)?.current_draft_revision !== revision) {
        throw new StoryboardError("PLANNING_DRAFT_CONFLICT", "The saved idea changed. Load the latest saved idea before asking for planning help.");
      }
      if (!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY)) {
        throw new StoryboardError("STORYBOARD_UNAVAILABLE", "Configure a Gemini API key to use planning help.");
      }
      const current = latest.get(projectId);
      if (current?.status === "queued" || current?.status === "running") {
        throw new StoryboardError("PLANNING_ACTIVE_CONFLICT", "Wait for the current planning response.");
      }
      const id = randomUUID();
      const now = Date.now();
      insert.run(id, projectId, revision, message, configuredGenerator().model, now, topic ?? null, idea ? JSON.stringify(idea) : null);
      const result = { json: JSON.stringify(get(id)), location: "/api/v1/jobs/" + id };
      saveKey.run(projectId, key, hash, result.json, result.location, now);
      return result;
    });
  }

  function start() {
    let stopped = false;
    let active: { id: string; token: string; controller: AbortController } | undefined;
    const timer = setInterval(() => {
      if (stopped || active) return;
      void tick().catch(() => console.error("Planning worker could not update its queue."));
    }, 400);

    async function tick() {
      const now = Date.now();
      const id = next.get(now)?.id;
      if (typeof id !== "string") return;
      const token = randomUUID();
      if (claim.run(token, now + 120000, id, now).changes !== 1) return;
      const controller = new AbortController();
      active = { id, token, controller };
      try {
        const row = byId.get(id)!;
        const saved = draft.get(row.project_id, row.source_draft_revision);
        if (!saved || !project.get(row.project_id)) throw new Error("Missing planning project or draft.");
        const { format_json, explanation, ...savedIdea } = saved;
        const enteredIdea = typeof row.idea_json === "string" ? JSON.parse(row.idea_json) as PlanningIdea : null;
        const currentIdea = enteredIdea
          ? { title: enteredIdea.title, input_kind: "topic", input_text: enteredIdea.title, notes: enteredIdea.explanation }
          : typeof row.topic === "string"
            ? { title: "", input_kind: "topic", input_text: row.topic, notes: "" }
            : typeof explanation === "string"
              ? { title: savedIdea.title, input_kind: "topic", input_text: savedIdea.title, notes: explanation }
              : savedIdea;
        const conversation = context.all(row.project_id, row.sequence).reverse().map(turn => ({
          question: turn.message, answer: JSON.parse(String(turn.answer_json)).text, sourceDraftRevision: turn.source_draft_revision,
        }));
        const answer = await plan(String(row.model), Number(row.source_draft_revision), String(row.message),
          currentIdea, format_json ? JSON.parse(String(format_json)).beats : [], conversation, controller.signal);
        if (!stopped) finish.run("succeeded", JSON.stringify(answer), null, id, token);
      } catch (error) {
        const failure = error instanceof StoryboardError ? error : geminiFailure(error, "planning response");
        if (!stopped) finish.run("failed", null, JSON.stringify({ code: failure.code, message: failure.message, retryable: failure.retryable }), id, token);
      } finally {
        active = undefined;
      }
    }

    return () => {
      stopped = true;
      clearInterval(timer);
      if (active) {
        active.controller.abort();
        release.run(active.id, active.token);
      }
    };
  }

  return { get, thread, enqueue, start };
}
