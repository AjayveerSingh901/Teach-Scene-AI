import { randomBytes, randomUUID } from "node:crypto";
import { MongoServerError, type Collection, type Db, type MongoClient } from "mongodb";
import { instagramCheckInterval, publicPost, stateHash, type InstagramConnectionRecord,
  type InstagramPostRow, type InstagramTransition } from "./instagram-store.js";
import type { AtlasProjectHead } from "./atlas-workspace.js";
import type { atlasRenders } from "./atlas-renders.js";

type Post = InstagramPostRow & { publishSlot?: string; _id: string; active: boolean; claim_until_ms: number | null };
type Connection = InstagramConnectionRecord & { _id: string; lastPublishingPostId?: string };
type State = { _id: string; owner_id: string; video_id: string; return_origin: string; hash: string; expiresAt: Date };

export function atlasInstagram(client: MongoClient, db: Db, projects: Collection<AtlasProjectHead>, renders: ReturnType<typeof atlasRenders>) {
  const connections = db.collection<Connection>("instagram_connections");
  const states = db.collection<State>("instagram_oauth_states");
  const posts = db.collection<Post>("instagram_posts");

  async function initialize() {
    await Promise.all([
      states.createIndexes([
        { key: { expiresAt: 1 }, expireAfterSeconds: 0, name: "instagram_oauth_expiry" },
        { key: { hash: 1 }, unique: true, name: "instagram_oauth_token" },
      ]),
      posts.createIndexes([
        { key: { owner_id: 1, request_key: 1 }, unique: true, name: "instagram_request" },
        { key: { video_id: 1, destination_id: 1 }, unique: true, partialFilterExpression: { active: true }, name: "instagram_active_post" },
        // Only one successful or pending submission may follow each reviewed publication.
        { key: { video_id: 1, destination_id: 1, publishSlot: 1 }, unique: true,
          partialFilterExpression: { publishSlot: { $exists: true } }, name: "instagram_publish_slot" },
        { key: { status: 1, next_check_ms: 1, claim_until_ms: 1 }, name: "instagram_queue" },
        { key: { owner_id: 1, video_id: 1, created_at_ms: -1 }, name: "instagram_history" },
      ]),
    ]);
    // Legacy published posts held the pending-post slot indefinitely.
    await posts.updateMany({ status: "published", active: true }, { $set: { active: false } });
  }

  async function latestPublished(owner: string, video: string, destination: string) {
    const last = await posts.findOne({ owner_id: owner, video_id: video, destination_id: destination, status: "published" },
      { sort: { created_at_ms: -1, _id: -1 }, projection: { id: 1 } });
    return last?.id;
  }

  const getConnection = async (owner: string) => await connections.findOne({ _id: owner }) ?? undefined;
  const getPost = async (id: string) => await posts.findOne({ _id: id }) ?? undefined;

  async function replay(owner: string, video: string, destination: string, caption: string, key: string, repostOf: string | null = null) {
    const prior = await posts.findOne({ owner_id: owner, request_key: key });
    if (!prior) return;
    return prior.video_id === video && prior.destination_id === destination && prior.caption === caption && (prior.repost_of ?? null) === repostOf
      ? { kind: "accepted" as const, post: publicPost(prior) } : { kind: "key" as const };
  }

  async function enqueue(owner: string, video: string, destination: string, caption: string, key: string, repostOf: string | null = null) {
    const prior = await replay(owner, video, destination, caption, key, repostOf);
    if (prior) return prior;
    const target = await getConnection(owner);
    const now = Date.now();
    if (!target || target.destination_id !== destination || target.expires_at_ms <= now) return { kind: "connection" as const };
    if ((await latestPublished(owner, video, destination) ?? null) !== repostOf) return { kind: "exists" as const };
    const id = randomUUID();
    const post: Post = { _id: id, id, owner_id: owner, video_id: video, destination_id: destination, username: target.username,
      caption, repost_of: repostOf, publishSlot: repostOf ?? "first", request_key: key, status: "queued", active: true, created_at_ms: now, media_until_ms: now + 20 * 60_000,
      container_id: null, permalink: null, message: null, status_checks: 0, next_check_ms: now, last_check_ms: null,
      claim_token: null, claim_until_ms: null };
    try {
      await posts.insertOne(post);
    } catch (error) {
      if (!(error instanceof MongoServerError && error.code === 11000)) throw error;
      return await replay(owner, video, destination, caption, key, repostOf) ?? { kind: "exists" as const };
    }
    return { kind: "accepted" as const, post: publicPost(post) };
  }

  async function claimNext() {
    const now = Date.now();
    return await posts.findOneAndUpdate({
      status: { $in: ["queued", "preparing", "processing", "publishing", "checking", "published"] },
      hidden: { $ne: 1 }, next_check_ms: { $ne: null, $lte: now },
      $or: [{ claim_token: null }, { claim_until_ms: { $lte: now } }],
    }, [{ $set: { claim_token: randomUUID(), claim_until_ms: now + 90_000, status: { $switch: {
      branches: [{ case: { $eq: ["$status", "queued"] }, then: "preparing" },
        { case: { $eq: ["$status", "publishing"] }, then: "checking" }], default: "$status",
    } } } }], { sort: { next_check_ms: 1, created_at_ms: 1, _id: 1 }, returnDocument: "after" }) ?? undefined;
  }

  async function transition(row: InstagramPostRow, status: InstagramPostRow["status"], opts: InstagramTransition = {}) {
    await posts.updateOne({ _id: row.id, claim_token: row.claim_token, hidden: { $ne: 1 } }, {
      ...(status === "failed" ? { $unset: { publishSlot: "" } } : {}), $set: {
      status, media_id: opts.mediaId ?? row.media_id ?? null, active: status !== "failed" && status !== "published", container_id: opts.container ?? row.container_id, permalink: opts.url ?? row.permalink,
      message: opts.message ?? null, status_checks: opts.checks ?? row.status_checks, next_check_ms: opts.next ?? null,
      last_check_ms: opts.checkedAt ?? row.last_check_ms, claim_token: null, claim_until_ms: null,
    } });
  }

  async function commitPublication(row: InstagramPostRow, tokenCipher: string) {
    return client.withSession(session => session.withTransaction(async () => {
      const now = Date.now();
      const claim = { _id: row.id, claim_token: row.claim_token, claim_until_ms: { $gt: now }, status: "processing" as const };
      if (!await posts.findOne(claim, { session, projection: { _id: 1 } })) return false;
      const video = await renders.getVideo(row.video_id, session);
      if (!video) return false;
      const connection = await connections.updateOne({ _id: row.owner_id, destination_id: row.destination_id,
        token_cipher: tokenCipher, expires_at_ms: { $gt: now } }, { $set: { lastPublishingPostId: row.id } }, { session });
      if (!connection.matchedCount) return false;
      const project = await projects.updateOne({ _id: video.video.projectId, ownerId: row.owner_id, deletedAtMs: null },
        { $set: { lastInstagramPublicationId: row.id } }, { session });
      if (!project.matchedCount) return false;
      return (await posts.updateOne(claim, { $set: { status: "publishing" } }, { session })).modifiedCount === 1;
    }));
  }

  async function beginOAuth(owner: string, video: string, origin: string) {
    const token = randomBytes(32).toString("hex");
    await states.updateOne({ _id: owner }, { $set: { owner_id: owner, video_id: video, return_origin: origin,
      hash: stateHash(token), expiresAt: new Date(Date.now() + 10 * 60_000) } }, { upsert: true });
    return token;
  }
  const activeState = (token: string) => ({ hash: stateHash(token), expiresAt: { $gt: new Date() } });
  const ownedState = (token: string, owner: string, origin: string) => ({ ...activeState(token), _id: owner, return_origin: origin });

  async function finishOAuth(token: string, owner: string, origin: string, account: InstagramConnectionRecord) {
    return client.withSession(session => session.withTransaction(async () => {
      if (!(await states.deleteOne(ownedState(token, owner, origin), { session })).deletedCount) return false;
      await connections.updateOne({ _id: owner }, { $set: account, $unset: { lastPublishingPostId: "" } }, { upsert: true, session });
      return true;
    }));
  }

  async function disconnect(owner: string) {
    await client.withSession(session => session.withTransaction(async () => {
      await states.deleteOne({ _id: owner }, { session });
      await connections.deleteOne({ _id: owner }, { session });
    }));
  }

  return { initialize, getConnection, getPost, replay, enqueue, claimNext, transition, commitPublication, beginOAuth, finishOAuth, disconnect,
    expireConnection: (owner: string, tokenCipher: string) => connections.updateOne({ _id: owner, token_cipher: tokenCipher }, { $set: { expires_at_ms: 0 } }),
    oauthReturn: async (token: string) => await states.findOne(activeState(token)) ?? undefined,
    consumeOAuth: async (token: string, owner: string, origin: string) => await states.findOneAndDelete(ownedState(token, owner, origin)) ?? undefined,
    latestPublished,
    removeHistory: async (id: string, owner: string, video: string) => (await posts.updateOne({
      _id: id, owner_id: owner, video_id: video, status: { $in: ["published", "failed"] },
    }, { $set: { hidden: 1, next_check_ms: null, claim_token: null, claim_until_ms: null } })).matchedCount === 1,
    posts: async (owner: string, video: string) => (await posts.find({ owner_id: owner, video_id: video, hidden: { $ne: 1 } }).sort({ created_at_ms: -1, _id: -1 }).limit(20).toArray()).map(publicPost),
    requestCheck: async (id: string, owner: string, video: string) => (await posts.updateOne({
      _id: id, owner_id: owner, video_id: video, status: "checking", next_check_ms: null,
      $or: [{ last_check_ms: null }, { last_check_ms: { $lte: Date.now() - instagramCheckInterval } }],
    }, { $set: { next_check_ms: Date.now(), status_checks: 0 } })).modifiedCount === 1,
  };
}
