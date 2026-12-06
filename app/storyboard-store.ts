import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Project, ProjectDraft } from "./project-types.js";
import { configuredGenerator, generateStoryboard, preflight, reviseStoryboard, StoryboardError } from "./storyboard-generator.js";
import type { Storyboard, StoryboardJob } from "./storyboard-types.js";

export const storyboardMigration = `
  CREATE TABLE storyboard_versions (
    id TEXT PRIMARY KEY NOT NULL,
    project_id TEXT NOT NULL REFERENCES projects(id),
    source_draft_revision INTEGER NOT NULL,
    content_json TEXT NOT NULL CHECK (json_valid(content_json)),
    created_at_ms INTEGER NOT NULL,
    UNIQUE(project_id, id),
    FOREIGN KEY (project_id, source_draft_revision) REFERENCES project_drafts(project_id, revision)
  ) STRICT;

  CREATE TABLE storyboard_heads (
    project_id TEXT PRIMARY KEY NOT NULL,
    storyboard_id TEXT NOT NULL,
    FOREIGN KEY (project_id, storyboard_id) REFERENCES storyboard_versions(project_id, id)
  ) STRICT;

  CREATE TABLE storyboard_jobs (
    id TEXT PRIMARY KEY NOT NULL,
    project_id TEXT NOT NULL REFERENCES projects(id),
    source_draft_revision INTEGER NOT NULL,
    expected_storyboard_id TEXT,
    mode TEXT NOT NULL CHECK (mode IN ('sample','live')),
    model TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('queued','running','succeeded','failed')),
    claim_token TEXT,
    lease_until_ms INTEGER,
    result_json TEXT CHECK (result_json IS NULL OR json_valid(result_json)),
    failure_json TEXT CHECK (failure_json IS NULL OR json_valid(failure_json)),
    created_at_ms INTEGER NOT NULL,
    CHECK ((status = 'running') = (claim_token IS NOT NULL AND lease_until_ms IS NOT NULL)),
    CHECK ((status = 'succeeded') = (result_json IS NOT NULL)),
    CHECK ((status = 'failed') = (failure_json IS NOT NULL)),
    FOREIGN KEY (project_id, source_draft_revision) REFERENCES project_drafts(project_id, revision),
    FOREIGN KEY (project_id, expected_storyboard_id) REFERENCES storyboard_versions(project_id, id)
  ) STRICT;
  CREATE INDEX storyboard_queue ON storyboard_jobs(status, created_at_ms, id);
  CREATE INDEX storyboard_job_history ON storyboard_jobs(project_id, created_at_ms DESC, id DESC);
  PRAGMA user_version = 2;
`;

export const storyboardRevisionMigration = `
  ALTER TABLE storyboard_jobs ADD COLUMN instruction TEXT CHECK (instruction IS NULL OR length(instruction) BETWEEN 1 AND 4000);
  ALTER TABLE storyboard_jobs ADD COLUMN target_scene_id TEXT CHECK (target_scene_id IS NULL OR instruction IS NOT NULL);
  PRAGMA user_version = 3;
`;

type Generation = { baseDraftRevision: number; expectedStoryboardVersionId: string | null };
type Revision = { baseStoryboardVersionId: string; expectedCurrentStoryboardVersionId?: string | null; instruction: string; targetSceneId: string | null };

type Transaction = <T>(operation: () => T) => T;

export function storyboardStore(db: DatabaseSync, transaction: Transaction) {
  const config = configuredGenerator();
  const head = db.prepare("SELECT storyboard_id FROM storyboard_heads WHERE project_id = ?");
  const job = db.prepare("SELECT * FROM storyboard_jobs WHERE id = ?");
  const version = db.prepare("SELECT content_json FROM storyboard_versions WHERE id = ?");
  const history = db.prepare("SELECT * FROM storyboard_jobs WHERE project_id = ? ORDER BY created_at_ms DESC, id DESC LIMIT 6");
  const earlierResults = db.prepare(`SELECT json_extract(result_json, '$.storyboardVersionId') AS version_id
    FROM storyboard_jobs WHERE project_id = ? AND status = 'succeeded'
      AND json_extract(result_json, '$.becameCurrent') = 0
    ORDER BY created_at_ms DESC, id DESC`);
  const activeForRevision = db.prepare(`SELECT * FROM storyboard_jobs WHERE project_id = ? AND source_draft_revision = ?
    AND expected_storyboard_id IS ? AND revision_base_id IS ? AND instruction IS ? AND target_scene_id IS ? AND mode = 'live' AND status IN ('queued','running') LIMIT 1`);
  const claimable = db.prepare(`SELECT id FROM storyboard_jobs WHERE status = 'queued'
    OR (status = 'running' AND lease_until_ms <= ?) ORDER BY created_at_ms, id LIMIT 1`);
  const claim = db.prepare(`UPDATE storyboard_jobs SET status = 'running', claim_token = ?, lease_until_ms = ?
    WHERE id = ? AND (status = 'queued' OR (status = 'running' AND lease_until_ms <= ?))`);
  const release = db.prepare(`UPDATE storyboard_jobs SET status = 'queued', claim_token = NULL, lease_until_ms = NULL
    WHERE id = ? AND claim_token = ?`);
  const finish = db.prepare(`UPDATE storyboard_jobs SET status = ?, result_json = ?, failure_json = ?,
    claim_token = NULL, lease_until_ms = NULL WHERE id = ? AND claim_token = ?`);
  const insertVersion = db.prepare(`INSERT INTO storyboard_versions
    (id,project_id,source_draft_revision,content_json,created_at_ms) VALUES (?,?,?,?,?)`);
  const setHead = db.prepare(`INSERT INTO storyboard_heads VALUES (?,?) ON CONFLICT(project_id)
    DO UPDATE SET storyboard_id = excluded.storyboard_id`);
  const selectDraft = db.prepare(`SELECT title,input_kind,input_text,notes,explanation,format_json FROM project_drafts
    WHERE project_id = ? AND revision = ?`);
  const draftRevision = db.prepare("SELECT current_draft_revision FROM projects WHERE id = ?");
  const insertJob = db.prepare(`INSERT INTO storyboard_jobs
    (id, project_id, source_draft_revision, expected_storyboard_id, mode, model, status, created_at_ms, instruction, target_scene_id, revision_base_id)
    VALUES (?,?,?,?,?,?,'queued',?,?,?,?)`);
  const selectKey = db.prepare(`SELECT request_hash,response_json,location FROM idempotency_records
    WHERE operation = ? AND scope_id = ? AND key = ?`);
  const saveKey = db.prepare(`INSERT INTO idempotency_records
    (operation,scope_id,key,request_hash,http_status,response_json,location,created_at_ms)
    VALUES (?,?,?,?,202,?,?,?)`);

  function asJob(row: NonNullable<ReturnType<typeof job.get>>): StoryboardJob {
    const status = row.status as StoryboardJob["status"];
    const stage = { queued: "queued", running: "generating", succeeded: "ready", failed: "failed" } as const;
    return {
      id: String(row.id), projectId: String(row.project_id), type: row.instruction === null ? "storyboard" : "storyboard_revision", status, stage: stage[status],
      input: { sourceDraftRevision: Number(row.source_draft_revision), expectedStoryboardVersionId: row.expected_storyboard_id as string | null,
        ...(row.revision_base_id ? { revisionBaseStoryboardVersionId: String(row.revision_base_id) } : {}),
        mode: row.mode as StoryboardJob["input"]["mode"], ...(row.target_scene_id ? { targetSceneId: String(row.target_scene_id) } : {}),
        ...(typeof row.instruction === "string" ? { instruction: row.instruction } : {}) },
      result: row.result_json ? JSON.parse(String(row.result_json)) : null,
      failure: row.failure_json ? JSON.parse(String(row.failure_json)) : null,
    };
  }

  function current(projectId: string) {
    return head.get(projectId)?.storyboard_id as string | undefined ?? null;
  }

  function enqueue(projectId: string, input: Generation | Revision,
      key: string, getProject: (id: string) => Project | undefined) {
    const operation = "instruction" in input ? "revise_storyboard" : "create_storyboard";
    const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    return transaction(() => {
      const prior = selectKey.get(operation, projectId, key);
      if (prior) {
        if (prior.request_hash !== hash) throw new StoryboardError("IDEMPOTENCY_KEY_REUSED", "This key was used with different storyboard inputs.");
        return { json: String(prior.response_json), location: String(prior.location) };
      }
      const project = getProject(projectId);
      if (!project) throw new StoryboardError("PROJECT_NOT_FOUND", "This project could not be found.");
      const revisionBase = "instruction" in input ? input.baseStoryboardVersionId : null;
      const expected = "instruction" in input
        ? input.expectedCurrentStoryboardVersionId === undefined ? input.baseStoryboardVersionId : input.expectedCurrentStoryboardVersionId
        : input.expectedStoryboardVersionId;
      const storedBase = revisionBase === expected ? null : revisionBase;
      if (project.currentStoryboardVersionId !== expected ||
          ("baseDraftRevision" in input && project.draftRevision !== input.baseDraftRevision)) {
        throw new StoryboardError("STORYBOARD_VERSION_CONFLICT", "The saved idea or storyboard changed. Reopen the project and try again.");
      }
      if ("instruction" in input) {
        const base = getVersion(input.baseStoryboardVersionId);
        if (!base || base.projectId !== projectId || base.sourceDraftRevision !== project.draftRevision) {
          throw new StoryboardError("STORYBOARD_VERSION_CONFLICT", "Create a storyboard from the latest saved idea before revising it.");
        }
        if (input.targetSceneId && !base.scenes.some(scene => scene.id === input.targetSceneId)) {
          throw new StoryboardError("INVALID_SCENE", "Choose a scene from the selected storyboard.");
        }
      }
      preflight(project);
      const instruction = "instruction" in input ? input.instruction : null;
      const sceneId = "instruction" in input ? input.targetSceneId : null;
      const now = Date.now();
      let row = activeForRevision.get(projectId, project.draftRevision, expected, storedBase, instruction, sceneId);
      if (!row) {
        const id = randomUUID();
        insertJob.run(id, projectId, project.draftRevision, expected, config.mode, config.model, now, instruction, sceneId, storedBase);
        row = job.get(id);
      }
      if (!row) throw new Error("The storyboard job was not recorded.");
      const result = { json: JSON.stringify(asJob(row)), location: `/api/v1/jobs/${row.id}` };
      saveKey.run(operation, projectId, key, hash, result.json, result.location, now);
      return result;
    });
  }

  function start() {
    let stopped = false;
    let running: { id: string; token: string; signal: AbortController } | undefined;
    const timer = setInterval(() => {
      if (stopped || running) return;
      void tick().catch(() => console.error("Storyboard worker could not complete a queue operation."));
    }, 400);

    async function tick() {
      const now = Date.now();
      const candidate = claimable.get(now);
      if (!candidate) return;
      const id = String(candidate.id);
      const token = randomUUID();
      if (claim.run(token, now + 120000, id, now).changes !== 1) return;
      const signal = new AbortController();
      running = { id, token, signal };
      try {
        const row = job.get(id);
        if (!row) throw new Error("Missing storyboard job.");
        const input = asJob(row);
        if (input.input.mode !== "live") {
          throw new StoryboardError("LEGACY_STORYBOARD_JOB", "This earlier job was retired. Create a storyboard from your saved idea.", true);
        }
        const draft = selectDraft.get(input.projectId, input.input.sourceDraftRevision);
        if (!draft) throw new Error("Missing saved idea.");
        const source: ProjectDraft = { title: String(draft.title), notes: String(draft.notes),
          input: { kind: draft.input_kind as ProjectDraft["input"]["kind"], text: String(draft.input_text) },
          ...(typeof draft.explanation === "string" ? { explanation: draft.explanation } : {}),
          ...(draft.format_json ? { format: JSON.parse(String(draft.format_json)) } : {}) };
        const parentId = input.input.revisionBaseStoryboardVersionId ?? input.input.expectedStoryboardVersionId;
        const parent = input.type === "storyboard_revision" && parentId ? getVersion(parentId) : undefined;
        if (input.type === "storyboard_revision" && !parent) throw new Error("Missing storyboard revision base.");
        const content = parent
          ? await reviseStoryboard(parent, source, String(row.instruction), input.input.targetSceneId, String(row.model), signal.signal)
          : await generateStoryboard(source, String(row.model), signal.signal);
        if (stopped) return;
        transaction(() => {
          if (job.get(id)?.claim_token !== token) return;
          const storyboard: Storyboard = {
            ...content, id: randomUUID(), projectId: input.projectId, schemaVersion: 1, parentVersionId: parent?.id ?? null,
            sourceDraftRevision: input.input.sourceDraftRevision, changedSceneIds: parent ?
              content.scenes.filter((scene, i) => JSON.stringify(scene) !== JSON.stringify(parent.scenes[i])).map(scene => scene.id) : [],
          };
          insertVersion.run(storyboard.id, storyboard.projectId, storyboard.sourceDraftRevision, JSON.stringify(storyboard), Date.now());
          const becameCurrent = draftRevision.get(input.projectId)?.current_draft_revision === input.input.sourceDraftRevision &&
            current(input.projectId) === input.input.expectedStoryboardVersionId;
          if (becameCurrent) setHead.run(input.projectId, storyboard.id);
          finish.run("succeeded", JSON.stringify({ storyboardVersionId: storyboard.id, becameCurrent }), null, id, token);
        });
      } catch (error) {
        if (stopped) return;
        const failure = error instanceof StoryboardError
          ? { code: error.code, message: error.message, retryable: error.retryable }
          : { code: "STORYBOARD_FAILED", message: "The storyboard could not be saved. Try again.", retryable: true };
        finish.run("failed", null, JSON.stringify(failure), id, token);
      } finally {
        running = undefined;
      }
    }

    return () => {
      stopped = true;
      clearInterval(timer);
      if (running) {
        running.signal.abort();
        release.run(running.id, running.token);
      }
    };
  }

  function getVersion(id: string): Storyboard | undefined {
    const row = version.get(id);
    return row ? JSON.parse(String(row.content_json)) : undefined;
  }

  return {
    mode: config.mode, current, enqueue, start,
    recent: (projectId: string) => history.all(projectId).map(asJob),
    earlierVersionIds: (projectId: string) => earlierResults.all(projectId).map(row => String(row.version_id)),
    getJob: (id: string) => { const row = job.get(id); return row ? asJob(row) : undefined; },
    getVersion,
  };
}
