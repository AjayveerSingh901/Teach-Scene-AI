import { randomUUID } from "node:crypto";
import { MongoServerError, type Db, type MongoClient } from "mongodb";
import { suggestionLeaseMs, type SuggestionClaim } from "./post-drafts.js";
import type { PostCaptionSuggestion, PostDraft } from "./post-draft-types.js";

const blank: PostDraft = { revision: 0, caption: "" };
const duplicate = (error: unknown) => error instanceof MongoServerError && error.code === 11000;

export function atlasPostDrafts(client: MongoClient, db: Db) {
  const drafts = db.collection<PostDraft & { _id: string }>("post_drafts");
  const claims = db.collection<{ _id: string; videoId: string; key: string; token: string; expiresAt: Date }>("post_caption_claims");
  const suggestions = db.collection<{ _id: string; suggestion: PostCaptionSuggestion }>("post_caption_suggestions");
  const suggestionId = (videoId: string, key: string) => videoId + ":" + key;

  async function get(id: string): Promise<PostDraft> {
    const saved = await drafts.findOne({ _id: id });
    return saved ? { revision: saved.revision, caption: saved.caption } : blank;
  }

  async function save(id: string, baseRevision: number, caption: string): Promise<PostDraft | null> {
    const current = await get(id);
    if (current.caption === caption) return current;
    if (current.revision !== baseRevision) return null;
    const next = { revision: baseRevision + 1, caption };
    if (baseRevision === 0) {
      try {
        await drafts.insertOne({ _id: id, ...next });
        return next;
      } catch (error) {
        if (!duplicate(error)) throw error;
      }
    } else if ((await drafts.updateOne({ _id: id, revision: baseRevision }, { $set: next })).matchedCount) {
      return next;
    }
    const winner = await get(id);
    return winner.caption === caption ? winner : null;
  }

  async function getSuggestion(id: string, key: string) {
    return (await suggestions.findOne({ _id: suggestionId(id, key) }))?.suggestion;
  }

  async function claimSuggestion(accountId: string, videoId: string, key: string): Promise<SuggestionClaim> {
    const existing = await getSuggestion(videoId, key);
    if (existing) return { kind: "replay", suggestion: existing };
    const token = randomUUID();
    const now = Date.now();
    try {
      await claims.updateOne({ _id: accountId, expiresAt: { $lte: new Date(now) } },
        { $set: { videoId, key, token, expiresAt: new Date(now + suggestionLeaseMs) } }, { upsert: true });
    } catch (error) {
      if (!duplicate(error)) throw error;
      const current = await claims.findOne({ _id: accountId });
      const replay = await getSuggestion(videoId, key);
      if (replay) return { kind: "replay", suggestion: replay };
      return current?.videoId === videoId && current.key === key ? { kind: "waiting", token: current.token } : { kind: "busy" };
    }
    const replay = await getSuggestion(videoId, key);
    if (!replay) return { kind: "claimed", token };
    await releaseSuggestion(accountId, token);
    return { kind: "replay", suggestion: replay };
  }

  async function saveSuggestion(accountId: string, token: string, key: string, suggestion: PostCaptionSuggestion) {
    const { videoVersionId: videoId } = suggestion;
    const id = suggestionId(videoId, key);
    return client.withSession(session => session.withTransaction(async () => {
      const claimed = await claims.deleteOne({ _id: accountId, token, key, videoId, expiresAt: { $gt: new Date() } }, { session });
      if (claimed.deletedCount) {
        await suggestions.updateOne({ _id: id }, { $setOnInsert: { suggestion } }, { upsert: true, session });
      }
      return (await suggestions.findOne({ _id: id }, { session }))?.suggestion;
    }));
  }

  async function releaseSuggestion(accountId: string, token: string) {
    await claims.deleteOne({ _id: accountId, token });
  }

  return { get, save, getSuggestion, claimSuggestion, saveSuggestion, releaseSuggestion,
    suggestionInProgress: async (accountId: string, token: string) =>
      Boolean(await claims.findOne({ _id: accountId, token, expiresAt: { $gt: new Date() } }, { projection: { _id: 1 } })) };
}
