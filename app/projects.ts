import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { DraftWrite, ExplainerFormat, FormatPage, Project, ProjectDraft, ProjectInput, ProjectPage, ProjectSummary, TeachingBeat } from "./project-types.js";

import { storyboardMigration, storyboardRevisionMigration, storyboardStore } from "./storyboard-store.js";

import { planningMigration, planningStore } from "./planning-store.js";
import { instagramMigration, instagramStore } from "./instagram-store.js";
import { postCaptionClaimMigration, postDraftMigration, postDraftStore } from "./post-drafts.js";
import type { Storyboard } from "./storyboard-types.js";
import { StoryboardError } from "./storyboard-generator.js";
import { accountMigration, accountStore } from "./accounts.js";
import { captionRenderMigration, renderMigration, renderRecoveryMigration, renderStore } from "./render-store.js";

export type Cursor = { updatedAtMs: number; id: string };

const migration = `
  CREATE TABLE projects (
    id TEXT PRIMARY KEY NOT NULL,
    current_draft_revision INTEGER NOT NULL DEFAULT 1 CHECK (current_draft_revision >= 1),
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL,
    FOREIGN KEY (id, current_draft_revision) REFERENCES project_drafts(project_id, revision)
      DEFERRABLE INITIALLY DEFERRED
  ) STRICT;

  CREATE TABLE project_drafts (
    project_id TEXT NOT NULL REFERENCES projects(id),
    revision INTEGER NOT NULL CHECK (revision >= 1),
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
    input_kind TEXT NOT NULL CHECK (input_kind IN ('topic','notes','script')),
    input_text TEXT NOT NULL CHECK (length(input_text) <= 20000),
    notes TEXT NOT NULL CHECK (length(notes) <= 20000),
    created_at_ms INTEGER NOT NULL,
    PRIMARY KEY (project_id, revision)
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

  CREATE INDEX project_recency ON projects(updated_at_ms DESC, id DESC);
  PRAGMA user_version = 1;
`;

function transaction<T>(db: DatabaseSync, operation: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = operation();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function openProjects() {
  const path = resolve(process.env.TEACHSCENE_DB_PATH ??
    join(process.env.LOCALAPPDATA ?? join(homedir(), ".local", "share"), "TeachSceneAI", "data", "teachscene.sqlite"));
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000; PRAGMA journal_mode = WAL;");
  transaction(db, () => {
    const row = db.prepare("PRAGMA user_version").get();
    if (row?.user_version === 0) db.exec(migration);
    if (row?.user_version === 0 || row?.user_version === 1) db.exec(storyboardMigration);
    if (row?.user_version === 0 || row?.user_version === 1 || row?.user_version === 2) db.exec(storyboardRevisionMigration);
    if (row?.user_version === 0 || row?.user_version === 1 || row?.user_version === 2 || row?.user_version === 3) db.exec(renderMigration);
    if (row && [0, 1, 2, 3, 4].includes(Number(row.user_version))) db.exec(accountMigration);
    if (row && [0, 1, 2, 3, 4, 5].includes(Number(row.user_version))) {
      db.exec("ALTER TABLE projects ADD COLUMN deleted_at_ms INTEGER; PRAGMA user_version = 6;");
    }
    if (row && [0, 1, 2, 3, 4, 5, 6].includes(Number(row.user_version))) db.exec(renderRecoveryMigration);
    else if (row?.user_version !== 7 && row?.user_version !== 8 && row?.user_version !== 9 && row?.user_version !== 10 && row?.user_version !== 11 && row?.user_version !== 12) throw new Error("Unsupported TeachScene AI database version.");
  });

  if (db.prepare("PRAGMA user_version").get()?.user_version === 7) {
    db.exec("PRAGMA foreign_keys = OFF;");
    try {
      transaction(db, () => {
        if (db.prepare("PRAGMA user_version").get()?.user_version !== 7) return;
        db.exec(captionRenderMigration);
        if (db.prepare("PRAGMA foreign_key_check").get()) throw new Error("Caption migration left invalid references.");
      });
    } finally {
      db.exec("PRAGMA foreign_keys = ON;");
    }
  }

  transaction(db, () => {
    if (db.prepare("PRAGMA user_version").get()?.user_version === 8) db.exec(planningMigration);
    if (db.prepare("PRAGMA user_version").get()?.user_version === 9) db.exec(postDraftMigration);
    if (db.prepare("PRAGMA user_version").get()?.user_version === 10) db.exec(postCaptionClaimMigration);
    if (db.prepare("PRAGMA user_version").get()?.user_version === 11) db.exec(instagramMigration);
  });
  const instagram = instagramStore(db, operation => transaction(db, operation));
  const postDrafts = postDraftStore(db, operation => transaction(db, operation));
  const planning = planningStore(db, operation => transaction(db, operation));
  const accounts = accountStore(db, operation => transaction(db, operation));
  const ownership = db.prepare("SELECT deleted_at_ms FROM projects WHERE id = ? AND owner_id = ?");
  const activeProjectWork = db.prepare(`
    SELECT 1 FROM render_jobs WHERE project_id = ? AND status IN ('queued','running')
    UNION ALL
    SELECT 1 FROM storyboard_jobs WHERE project_id = ? AND status IN ('queued','running')
    UNION ALL
    SELECT 1 FROM planning_jobs WHERE project_id = ? AND status IN ('queued','running')
    LIMIT 1`);
  const markDeleted = db.prepare("UPDATE projects SET deleted_at_ms = ? WHERE id = ? AND deleted_at_ms IS NULL");
  const localAccount = db.prepare("SELECT id FROM accounts WHERE email = ?");
  const claimUnowned = db.prepare("UPDATE projects SET owner_id = ? WHERE owner_id IS NULL AND deleted_at_ms IS NULL");
  const storyboards = storyboardStore(db, operation => transaction(db, operation));
  const renders = renderStore(db, operation => transaction(db, operation), path, storyboards.getVersion, storyboards.current);
  const selectDraft = `
    SELECT p.id, p.updated_at_ms, d.revision, d.title, d.input_kind, d.input_text, d.notes, d.format_json,
      EXISTS (
        SELECT 1 FROM storyboard_heads head JOIN storyboard_versions board ON board.id = head.storyboard_id
        WHERE head.project_id = p.id AND board.source_draft_revision = d.revision
      ) AS has_current_storyboard
    FROM projects p JOIN project_drafts d ON d.project_id = p.id AND d.revision = p.current_draft_revision
  `;
  const selectProject = db.prepare(selectDraft + " WHERE p.id = ? AND p.deleted_at_ms IS NULL");
  const listFirst = db.prepare(selectDraft + " WHERE p.owner_id = ? AND p.deleted_at_ms IS NULL ORDER BY p.updated_at_ms DESC, p.id DESC LIMIT ?");
  const listAfter = db.prepare(selectDraft +
    " WHERE p.owner_id = ? AND p.deleted_at_ms IS NULL AND (p.updated_at_ms, p.id) < (?, ?) ORDER BY p.updated_at_ms DESC, p.id DESC LIMIT ?");
  const formatCandidates = `SELECT p.id, p.updated_at_ms,
    (SELECT r.storyboard_id FROM render_jobs r JOIN video_versions v ON v.render_job_id=r.id
      WHERE r.project_id=p.id AND r.status='succeeded' ORDER BY r.rowid DESC LIMIT 1) AS storyboard_id
    FROM projects p
    WHERE p.owner_id=? AND p.deleted_at_ms IS NULL
      AND EXISTS (SELECT 1 FROM render_jobs r JOIN video_versions v ON v.render_job_id=r.id
        WHERE r.project_id=p.id AND r.status='succeeded')`;
  const formatsFirst = db.prepare(formatCandidates + " ORDER BY p.updated_at_ms DESC,p.id DESC LIMIT ?");
  const formatsAfter = db.prepare(formatCandidates + " AND (p.updated_at_ms,p.id)<(?,?) ORDER BY p.updated_at_ms DESC,p.id DESC LIMIT ?");
  const formatSource = db.prepare(`SELECT 1 FROM render_jobs r JOIN video_versions v ON v.render_job_id=r.id
    JOIN projects p ON p.id=r.project_id WHERE r.storyboard_id=? AND p.owner_id=? AND p.deleted_at_ms IS NULL
      AND r.status='succeeded' LIMIT 1`);
  const record = db.prepare(`SELECT request_hash, http_status, response_json, location, json_extract(response_json, '$.id') AS project_id
    FROM idempotency_records WHERE operation = 'create_project' AND scope_id = ? AND key = ?`);
  const insertProject = db.prepare("INSERT INTO projects (id, created_at_ms, updated_at_ms, owner_id) VALUES (?, ?, ?, ?)");
  const insertDraft = db.prepare(`INSERT INTO project_drafts
    (project_id, revision, title, input_kind, input_text, notes, created_at_ms, format_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const updateProject = db.prepare(`UPDATE projects SET current_draft_revision = ?, updated_at_ms = ?
    WHERE id = ? AND current_draft_revision = ?`);
  const insertRecord = db.prepare(`INSERT INTO idempotency_records
    (operation, scope_id, key, request_hash, http_status, response_json, location, created_at_ms)
    VALUES ('create_project', ?, ?, ?, 201, ?, ?, ?)`);

  function get(id: string): Project | undefined {
    const row = selectProject.get(id);
    if (!row) return;
    return {
      id: String(row.id),
      title: String(row.title),
      draftRevision: Number(row.revision),
      input: { kind: row.input_kind as ProjectInput["kind"], text: String(row.input_text) },
      notes: String(row.notes),
      format: row.format_json ? JSON.parse(String(row.format_json)) : null,
      currentStoryboardVersionId: storyboards.current(id),
      hasCurrentStoryboard: Boolean(row.has_current_storyboard),
      latestReadyVideoVersionId: renders.latestVideo(id),
      recentRenderJob: renders.latestJob(id) ?? null,
      recentJobs: storyboards.recent(id),
      earlierStoryboardVersionIds: storyboards.earlierVersionIds(id),
      storyboardMode: storyboards.mode,
      updatedAt: new Date(Number(row.updated_at_ms)).toISOString(),
    };
  }

  function list(accountId: string, limit: number, cursor?: Cursor): ProjectPage {
    const rows = cursor ? listAfter.all(accountId, cursor.updatedAtMs, cursor.id, limit + 1) : listFirst.all(accountId, limit + 1);
    const items = rows.slice(0, limit).map((row): ProjectSummary => ({
      id: String(row.id),
      title: String(row.title),
      updatedAt: new Date(Number(row.updated_at_ms)).toISOString(),
      latestReadyVideoVersionId: renders.latestVideo(String(row.id)),
      recentJobStatus: renders.latestJob(String(row.id))?.status ?? null,
      hasCurrentStoryboard: Boolean(row.has_current_storyboard),
    }));
    const last = rows[limit - 1];
    const nextCursor = rows.length > limit
      ? Buffer.from(JSON.stringify([last.updated_at_ms, last.id])).toString("base64url")
      : null;
    return { items, nextCursor };
  }

  function formatFromBoard(board: Storyboard): ExplainerFormat | null {
    if (board.scenes.length < 3 || board.scenes.length > 8) return null;
    const beats = board.scenes.map((scene, i): TeachingBeat => {
      if (i === 0) return "introduce";
      if (i === board.scenes.length - 1) return "recap";
      if (scene.visual.type === "comparison") return "compare";
      return scene.visual.type === "process" || scene.visual.type === "circuit" ? "demonstrate" : "explain";
    });
    return { sourceStoryboardVersionId: board.id, beats };
  }

  function listFormats(accountId: string, limit: number, cursor?: Cursor): FormatPage {
    const rows = cursor ? formatsAfter.all(accountId, cursor.updatedAtMs, cursor.id, limit + 1)
      : formatsFirst.all(accountId, limit + 1);
    const items = rows.slice(0, limit).flatMap(row => {
      const board = storyboards.getVersion(String(row.storyboard_id));
      const format = board && formatFromBoard(board);
      return board && format ? [{ ...format, title: board.title }] : [];
    });
    const last = rows[limit - 1];
    return { items, nextCursor: rows.length > limit
      ? Buffer.from(JSON.stringify([last.updated_at_ms, last.id])).toString("base64url") : null };
  }

  function resolveFormat(accountId: string, sourceId: string | null): ExplainerFormat | null {
    if (sourceId === null) return null;
    const board = formatSource.get(sourceId, accountId) && storyboards.getVersion(sourceId);
    const format = board && formatFromBoard(board);
    if (!format) throw new StoryboardError("INVALID_FORMAT_SOURCE", "Choose a format from one of your ready videos.");
    return format;
  }

  function create(accountId: string, draft: DraftWrite, key: string) {
    const { formatSourceStoryboardVersionId, ...fields } = draft;
    const requestHash = createHash("sha256").update(JSON.stringify({ ...fields,
      ...(formatSourceStoryboardVersionId ? { formatSourceStoryboardVersionId } : {}),
    })).digest("hex");
    return transaction(db, () => {
      const existing = record.get(accountId, key);
      if (existing) {
        if (existing.request_hash !== requestHash) return null;
        if (ownership.get(String(existing.project_id), accountId)?.deleted_at_ms !== null) return { kind: "deleted" } as const;
        return { kind: "created", status: Number(existing.http_status), json: String(existing.response_json), location: String(existing.location) } as const;
      }
      const id = randomUUID();
      const now = Date.now();
      insertProject.run(id, now, now, accountId);
      const format = resolveFormat(accountId, draft.formatSourceStoryboardVersionId ?? null);
      insertDraft.run(id, 1, draft.title, draft.input.kind, draft.input.text, draft.notes, now, format ? JSON.stringify(format) : null);
      const project = get(id);
      if (!project) throw new Error("Project draft could not be read after creation.");
      const result = { kind: "created" as const, status: 201, json: JSON.stringify(project), location: `/api/v1/projects/${id}` };
      insertRecord.run(accountId, key, requestHash, result.json, result.location, now);
      return result;
    });
  }

  function saveDraft(id: string, accountId: string, baseDraftRevision: number, edits: Partial<DraftWrite>) {
    return transaction(db, () => {
      const current = get(id);
      if (!current) return { kind: "not_found" } as const;
      if (current.draftRevision !== baseDraftRevision) {
        return { kind: "conflict", currentDraftRevision: current.draftRevision } as const;
      }

      const { formatSourceStoryboardVersionId, ...fields } = edits;
      const format = formatSourceStoryboardVersionId === undefined ||
        formatSourceStoryboardVersionId === current.format?.sourceStoryboardVersionId ? current.format :
        resolveFormat(accountId, formatSourceStoryboardVersionId);
      const next = { ...current, ...fields, format };
      if (current.title === next.title && current.notes === next.notes &&
          current.input.kind === next.input.kind && current.input.text === next.input.text && current.format === next.format) {
        return { kind: "saved", project: current } as const;
      }

      next.draftRevision += 1;
      next.hasCurrentStoryboard = false;
      const now = Math.max(Date.now(), Date.parse(current.updatedAt) + 1);
      next.updatedAt = new Date(now).toISOString();
      insertDraft.run(id, next.draftRevision, next.title, next.input.kind, next.input.text, next.notes, now, format ? JSON.stringify(format) : null);
      if (updateProject.run(next.draftRevision, now, id, baseDraftRevision).changes !== 1) {
        throw new Error("Could not advance the current draft revision.");
      }
      return { kind: "saved", project: next } as const;
    });
  }

  function deleteProject(id: string, accountId: string) {
    return transaction(db, () => {
      const project = ownership.get(id, accountId);
      if (!project) return "not_found";
      if (project.deleted_at_ms !== null) return "deleted";
      if (activeProjectWork.get(id, id)) return "busy";
      markDeleted.run(Date.now(), id);
      return "deleted";
    });
  }

  function recoverLocalProjects(email: string) {
    return transaction(db, () => {
      const account = localAccount.get(email.trim().toLowerCase());
      if (!account) return null;
      return claimUnowned.run(account.id).changes;
    });
  }

  return { get, list, listFormats, create, saveDraft, deleteProject, planning, storyboards, renders, postDrafts, instagram, accounts, recoverLocalProjects,
    owns: (id: string, accountId: string) => ownership.get(id, accountId)?.deleted_at_ms === null,
    close: () => db.close() };
}
