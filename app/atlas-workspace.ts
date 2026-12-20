import { createHash, randomBytes, randomUUID } from "node:crypto";
import { MongoClient, MongoServerError, type ClientSession, type Filter } from "mongodb";
import { fromCookie, hashPassword, loginGate, sessionSeconds, verifyPassword, type Accounts } from "./accounts.js";
import { atlasPlanning } from "./atlas-planning.js";
import { formatFromBoard } from "./teaching-format.js";
import type { Storyboard } from "./storyboard-types.js";
import type { FormatPage, DraftWrite, Project, ProjectDraft, ProjectListingItem, ProjectPage } from "./project-types.js";
import type { LibraryOptions } from "./projects.js";
import { StoryboardError } from "./storyboard-generator.js";
import { atlasStoryboards } from "./atlas-storyboards.js";
import { atlasRenders } from "./atlas-renders.js";
import { atlasPostDrafts } from "./atlas-post-drafts.js";
import { atlasInstagram } from "./atlas-instagram.js";
import type { RenderJob } from "./render-types.js";

type Account = { _id: string; email: string; salt: Buffer; hash: Buffer; createdAtMs: number };
type Session = { _id: string; accountId: string; expiresAt: Date };
export type AtlasProjectHead = { _id: string; ownerId: string; revision: number; title: string; titleKey: string;
  createdAtMs: number; updatedAtMs: number; deletedAtMs: number | null;
  planningSequence?: number; activeStoryboardJobs?: number; storyboardId?: string; hasCurrentStoryboard?: boolean;
  renderSequence?: number; activeRenderId?: string; latestRenderId?: string; latestVideoId?: string;
  latestVideoDurationMs?: number; displayStage?: "queued" | "rendering" | "ready" | "attention";
  lastInstagramPublicationId?: string };
export type AtlasDraft = ProjectDraft & { projectId: string; revision: number; createdAtMs: number };
type NewProject = { ownerId: string; key: string; requestHash: string; projectId: string; json: string };

function duplicate(error: unknown) {
  return error instanceof MongoServerError && error.code === 11000;
}

function draftView(head: AtlasProjectHead, draft: ProjectDraft): Project {
  return { id: head._id, draftRevision: head.revision, title: draft.title, input: draft.input, notes: draft.notes,
    ...(draft.explanation === undefined ? {} : { explanation: draft.explanation }), format: draft.format ?? null,
    currentStoryboardVersionId: head.storyboardId ?? null, hasCurrentStoryboard: Boolean(head.hasCurrentStoryboard), latestReadyVideoVersionId: head.latestVideoId ?? null,
    recentRenderJob: null, recentJobs: [], earlierStoryboardVersionIds: [], storyboardMode: "live",
    updatedAt: new Date(head.updatedAtMs).toISOString() };
}

export async function openAtlasWorkspace() {
  const { MONGODB_URI: uri, MONGODB_DATABASE: database } = process.env;
  if (!uri || !database || !/^[a-z][a-z0-9_]{0,62}$/.test(database)) {
    throw new Error("Configure MONGODB_URI and MONGODB_DATABASE for Atlas mode.");
  }
  const client = new MongoClient(uri, { promoteBuffers: true, serverSelectionTimeoutMS: 8000 });
  const db = client.db(database);
  const people = db.collection<Account>("accounts");
  const sessions = db.collection<Session>("sessions");
  const projects = db.collection<AtlasProjectHead>("projects");
  const drafts = db.collection<AtlasDraft>("project_drafts");
  const creates = db.collection<NewProject>("project_create_requests");
  const planning = atlasPlanning(client, db, projects, drafts);
  const preferences = db.collection<{ _id: string; sourceId: string | null }>("template_settings");
  const videoVersions = db.collection<{ _id: string; video: { projectId: string; storyboardVersionId: string } }>("video_versions");
  const versions = db.collection<{ _id: string; board: Storyboard }>("storyboard_versions");
  const storyboards = atlasStoryboards(client, db, projects, drafts);
  const renders = atlasRenders(client, db, projects, storyboards);
  const postDrafts = atlasPostDrafts(client, db);
  const instagram = atlasInstagram(client, db, projects, renders);
  try {
    await renders.media.checkReady();
    await client.connect();
    await Promise.all([
      people.createIndex({ email: 1 }, { unique: true, name: "account_email" }),
      sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "session_expiry" }),
      projects.createIndexes([
        { key: { ownerId: 1, deletedAtMs: 1, updatedAtMs: -1, _id: -1 }, name: "project_recency" },
        { key: { ownerId: 1, deletedAtMs: 1, titleKey: 1, _id: 1 }, name: "project_title" },
      ]),
      drafts.createIndex({ projectId: 1, revision: 1 }, { unique: true, name: "draft_revision" }),
      creates.createIndex({ ownerId: 1, key: 1 }, { unique: true, name: "project_create_replay" }),
      planning.initialize(),
      storyboards.initialize(),
      renders.initialize(),
      instagram.initialize(),
    ]);
  } catch (error) {
    renders.media.close();
    await client.close();
    throw error;
  }

  const gate = loginGate();
  const accounts: Accounts = {
    async authenticate(create, email, password, cookie) {
      if (!gate.enter(email)) return { kind: "limited" };
      try {
        let account: Account;
        if (create) {
          const salt = randomBytes(16);
          account = { _id: randomUUID(), email, salt, hash: await hashPassword(password, salt), createdAtMs: Date.now() };
        } else {
          const existing = await people.findOne({ email });
          if (!await verifyPassword(password, existing?.salt, existing?.hash) || !existing) return { kind: "invalid" };
          account = existing;
        }
        const token = randomBytes(32).toString("base64url");
        const tokenHash = createHash("sha256").update(token).digest("hex");
        const previous = fromCookie(cookie);
        try {
          await client.withSession(session => session.withTransaction(async () => {
            if (create) await people.insertOne(account, { session });
            if (previous) await sessions.deleteOne({ _id: previous }, { session });
            await sessions.insertOne({ _id: tokenHash, accountId: account._id,
              expiresAt: new Date(Date.now() + sessionSeconds * 1000) }, { session });
          }));
        } catch (error) {
          if (create && duplicate(error) && await people.findOne({ email }, { projection: { _id: 1 } })) {
            return { kind: "duplicate" };
          }
          throw error;
        }
        return { kind: "ok", accountId: account._id, token };
      } finally {
        gate.leave();
      }
    },
    async revoke(cookie) {
      const id = fromCookie(cookie);
      if (id) await sessions.deleteOne({ _id: id });
    },
    async userId(cookie) {
      const id = fromCookie(cookie);
      if (!id) return;
      const session = await sessions.findOne({ _id: id, expiresAt: { $gt: new Date() } });
      return session?.accountId;
    },
  };

  const owned = (id: string, ownerId: string) => ({ _id: id, ownerId, deletedAtMs: null });
  async function view(head: AtlasProjectHead, draft: ProjectDraft, session: ClientSession) {
    const recentJobs = await storyboards.recent(head._id, session);
    const earlierStoryboardVersionIds = await storyboards.earlier(head._id, session);
    const recentRenderJob = head.latestRenderId ? await renders.get(head.latestRenderId, session) ?? null : null;
    return { ...draftView(head, draft), recentJobs, earlierStoryboardVersionIds, recentRenderJob };
  }

  async function get(id: string, ownerId: string) {
    return client.withSession(session => session.withTransaction(async () => {
      const head = await projects.findOne(owned(id, ownerId), { session });
      if (!head) return;
      const draft = await drafts.findOne({ projectId: id, revision: head.revision }, { session });
      if (!draft) throw new Error("Atlas project draft is missing.");
      return view(head, draft, session);
    }, { readConcern: { level: "snapshot" } }));
  }

  async function list(ownerId: string, limit: number, { search, status, sort, cursor }: LibraryOptions): Promise<ProjectPage> {
    const filter: Filter<AtlasProjectHead> = { ownerId, deletedAtMs: null };
    if (status) {
      const stages: Record<ProjectListingItem["stage"], object> = {
        draft: { displayStage: { $exists: false }, hasCurrentStoryboard: { $ne: true } },
        storyboard: { displayStage: { $exists: false }, hasCurrentStoryboard: true },
        queued: { displayStage: "queued" }, rendering: { displayStage: "rendering" },
        ready: { displayStage: "ready" }, attention: { displayStage: "attention" },
      };
      Object.assign(filter, stages[status]);
    }
    if (search) filter.title = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    const pageFilter: Filter<AtlasProjectHead> = { ...filter };
    if (cursor) pageFilter.$and = [{ $or: sort === "title" && typeof cursor.value === "string" ? [
      { titleKey: { $gt: cursor.value } }, { titleKey: cursor.value, _id: { $gt: cursor.id } },
    ] : [
      { updatedAtMs: { $lt: Number(cursor.value) } }, { updatedAtMs: Number(cursor.value), _id: { $lt: cursor.id } },
    ] }];
    // Pin the page, filtered count and job details to one point in time.
    // Keep reads sequential so the first read establishes the snapshot.
    const { rows, total, jobs } = await client.withSession({ snapshot: true }, async session => {
      const rows = await projects.find(pageFilter, { session })
        .sort(sort === "title" ? { titleKey: 1, _id: 1 } : { updatedAtMs: -1, _id: -1 })
        .limit(limit + 1).toArray();
      const total = await projects.countDocuments(filter, { session });
      const ids = rows.slice(0, limit).flatMap(row => row.latestRenderId ? [row.latestRenderId] : []);
      return { rows, total, jobs: await renders.listJobs(ids, session) };
    });
    const current = rows.slice(0, limit);
    const items: ProjectListingItem[] = current.map(row => {
      const job: RenderJob | undefined = row.latestRenderId ? jobs.get(row.latestRenderId) : undefined;
      const stage = row.displayStage ?? (row.hasCurrentStoryboard ? "storyboard" : "draft");
      return { id: row._id, title: row.title, updatedAt: new Date(row.updatedAtMs).toISOString(), stage,
        latestReadyVideoVersionId: row.latestVideoId ?? null, recentJobStatus: job?.status ?? null,
        hasCurrentStoryboard: Boolean(row.hasCurrentStoryboard), renderStage: job?.stage ?? null,
        progressPercent: job?.progressPercent ?? null, renderFailure: job?.failure?.message ?? null, durationMs: row.latestVideoDurationMs ?? null };
    });
    const last = rows[limit - 1];
    const nextCursor = rows.length > limit
      ? Buffer.from(JSON.stringify([sort === "title" ? last.titleKey : last.updatedAtMs, last._id])).toString("base64url") : null;
    return { items, nextCursor, total };
  }

  function created(projectId: string, json: string) {
    return { kind: "created" as const, status: 201, json, location: `/api/v1/projects/${projectId}` };
  }

  async function replay(ownerId: string, key: string, requestHash: string, session?: ClientSession) {
    const existing = await creates.findOne({ ownerId, key }, { session });
    if (!existing) return;
    if (existing.requestHash !== requestHash) return null;
    if (!await projects.findOne(owned(existing.projectId, ownerId), { session, projection: { _id: 1 } })) {
      return { kind: "deleted" } as const;
    }
    const { studioStageLimit: _legacyLimit, ideaToolsAvailable: _legacyTools, ...snapshot } = JSON.parse(existing.json) as Project & { studioStageLimit?: string };
    return created(existing.projectId, JSON.stringify({ ...snapshot, storyboardMode: "live" }));
  }

  async function lookupFormat(ownerId: string, sourceId?: string | null, session?: ClientSession) {
    if (!sourceId) return null;
    const board = await storyboards.getVersion(sourceId, session);
    if (!board || !await projects.findOne(owned(board.projectId, ownerId), { session })) return null;
    if (!await videoVersions.findOne({ "video.projectId": board.projectId, "video.storyboardVersionId": sourceId }, { session })) return null;
    const format = formatFromBoard(board);
    return format && { ...format, title: board.title };
  }

  async function resolveFormat(ownerId: string, sourceId: string | null, session: ClientSession) {
    if (!sourceId) return null;
    const format = await lookupFormat(ownerId, sourceId, session);
    if (!format) throw new StoryboardError("INVALID_FORMAT_SOURCE", "Choose a format from one of your ready videos.");
    return format;
  }

  async function templateSettings(ownerId: string, session?: ClientSession) {
    const setting = await preferences.findOne({ _id: ownerId }, { session });
    return { defaultFormat: await lookupFormat(ownerId, setting?.sourceId, session) };
  }

  function saveTemplateSettings(ownerId: string, sourceId: string | null) {
    return client.withSession(session => session.withTransaction(async () => {
      const defaultFormat = await resolveFormat(ownerId, sourceId, session);
      await preferences.updateOne({ _id: ownerId }, { $set: { sourceId } }, { upsert: true, session });
      return { defaultFormat };
    }));
  }

  async function listFormats(ownerId: string, limit: number, cursor?: { updatedAtMs: number; id: string }): Promise<FormatPage> {
    const heads = await projects.find({ ownerId, deletedAtMs: null, latestVideoId: { $type: "string" },
      ...(cursor ? { $or: [{ updatedAtMs: { $lt: cursor.updatedAtMs } },
        { updatedAtMs: cursor.updatedAtMs, _id: { $lt: cursor.id } }] } : {}) })
      .sort({ updatedAtMs: -1, _id: -1 }).limit(limit + 1).toArray();
    const page = heads.slice(0, limit);
    const videos = await videoVersions.find({ _id: { $in: page.map(head => head.latestVideoId!) } }).toArray();
    const boards = await versions.find({ _id: { $in: videos.map(row => row.video.storyboardVersionId) } }).toArray();
    const items = page.flatMap(head => {
      const video = videos.find(row => row._id === head.latestVideoId && row.video.projectId === head._id);
      const board = boards.find(row => row._id === video?.video.storyboardVersionId && row.board.projectId === head._id)?.board;
      const format = board && formatFromBoard(board);
      return board && format ? [{ ...format, title: board.title }] : [];
    });
    const last = page.at(-1);
    return { items, nextCursor: heads.length > limit && last
      ? Buffer.from(JSON.stringify([last.updatedAtMs, last._id])).toString("base64url") : null };
  }

  async function create(ownerId: string, draft: DraftWrite, key: string, useDefaultFormat = false) {
    const { formatSourceStoryboardVersionId, ...fields } = draft;
    const requestHash = createHash("sha256").update(JSON.stringify({ ...fields, ...(formatSourceStoryboardVersionId ? { formatSourceStoryboardVersionId } : {}), ...(useDefaultFormat ? { useDefaultFormat } : {}) })).digest("hex");
    try {
      return await client.withSession(session => session.withTransaction(async () => {
        const result = await replay(ownerId, key, requestHash, session);
        if (result !== undefined) return result;
        const id = randomUUID();
        const now = Date.now();
        const head: AtlasProjectHead = { _id: id, ownerId, revision: 1, title: fields.title, titleKey: fields.title.toLowerCase(),
          createdAtMs: now, updatedAtMs: now, deletedAtMs: null };
        const format = useDefaultFormat ? (await templateSettings(ownerId, session)).defaultFormat
          : await resolveFormat(ownerId, formatSourceStoryboardVersionId ?? null, session);
        const json = JSON.stringify(draftView(head, { ...fields, format }));
        await creates.insertOne({ ownerId, key, requestHash, projectId: id, json }, { session });
        await projects.insertOne(head, { session });
        await drafts.insertOne({ ...fields, format, projectId: id, revision: 1, createdAtMs: now }, { session });
        return created(id, json);
      }));
    } catch (error) {
      if (!duplicate(error)) throw error;
      const result = await replay(ownerId, key, requestHash);
      if (result !== undefined) return result;
      throw error;
    }
  }

  async function saveDraft(id: string, ownerId: string, revision: number, edits: Partial<DraftWrite>) {
    const { formatSourceStoryboardVersionId, ...fields } = edits;
    return client.withSession(session => session.withTransaction(async () => {
      const head = await projects.findOne(owned(id, ownerId), { session });
      if (!head) return { kind: "not_found" } as const;
      if (head.revision !== revision) return { kind: "conflict", currentDraftRevision: head.revision } as const;
      const current = await drafts.findOne({ projectId: id, revision }, { session });
      if (!current) throw new Error("Atlas project draft is missing.");
      const format = formatSourceStoryboardVersionId === undefined ||
        formatSourceStoryboardVersionId === current.format?.sourceStoryboardVersionId ? current.format :
        await resolveFormat(ownerId, formatSourceStoryboardVersionId, session);
      const { title, input, notes, explanation } = { ...current, ...fields };
      const nextDraft = { title, input, notes, format: format ?? null, ...(explanation === undefined ? {} : { explanation }) };
      if (title === current.title && input.kind === current.input.kind && input.text === current.input.text &&
          notes === current.notes && explanation === current.explanation && format === (current.format ?? null)) {
        return { kind: "saved", project: await view(head, current, session) } as const;
      }
      const now = Math.max(Date.now(), head.updatedAtMs + 1);
      const nextHead = { ...head, revision: revision + 1, title, titleKey: title.toLowerCase(), updatedAtMs: now, hasCurrentStoryboard: false };
      const advance = await projects.updateOne({ ...owned(id, ownerId), revision }, {
        $set: { revision: nextHead.revision, title, titleKey: nextHead.titleKey, updatedAtMs: now, hasCurrentStoryboard: false },
      }, { session });
      if (advance.modifiedCount !== 1) throw new Error("Could not advance the Atlas draft revision.");
      await drafts.insertOne({ ...nextDraft, projectId: id, revision: nextHead.revision, createdAtMs: now }, { session });
      return { kind: "saved", project: await view(nextHead, nextDraft, session) } as const;
    }));
  }

  async function deleteProject(id: string, ownerId: string) {
    return client.withSession(session => session.withTransaction(async () => {
      const project = await projects.findOne({ _id: id, ownerId }, { session });
      if (!project) return "not_found" as const;
      if (project.deletedAtMs !== null) return "deleted" as const;
      if (project.activeStoryboardJobs || project.activeRenderId || await planning.activeForProject(id, session)) return "busy" as const;
      await projects.updateOne(owned(id, ownerId), { $set: { deletedAtMs: Date.now() } }, { session });
      return "deleted" as const;
    }));
  }

  async function ping() {
    await Promise.all([db.command({ ping: 1 }, { timeoutMS: 2000 }), renders.media.checkReady()]);
  }

  return { storage: "atlas" as const, ping, accounts, get, list, planning, listFormats, templateSettings, saveTemplateSettings, create, saveDraft, deleteProject, storyboards, renders, postDrafts, instagram,
    owns: async (id: string, ownerId: string) => Boolean(await projects.findOne(owned(id, ownerId), { projection: { _id: 1 } })),
    close: () => { renders.media.close(); return client.close(); } };
}
