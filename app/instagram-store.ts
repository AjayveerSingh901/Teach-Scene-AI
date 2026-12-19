import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { InstagramPost } from "./instagram-types.js";

export const instagramMigration = `
  CREATE TABLE instagram_connections (
    owner_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id),
    destination_id TEXT NOT NULL,
    username TEXT NOT NULL,
    token_cipher TEXT NOT NULL,
    expires_at_ms INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE instagram_oauth_states (
    state_hash TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL REFERENCES accounts(id),
    video_id TEXT NOT NULL REFERENCES video_versions(id),
    return_origin TEXT NOT NULL,
    expires_at_ms INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE instagram_posts (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL REFERENCES accounts(id),
    video_id TEXT NOT NULL REFERENCES video_versions(id),
    destination_id TEXT NOT NULL,
    username TEXT NOT NULL,
    caption TEXT NOT NULL,
    request_key TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('queued','preparing','processing','publishing','checking','published','failed')),
    container_id TEXT,
    permalink TEXT,
    message TEXT,
    created_at_ms INTEGER NOT NULL,
    media_until_ms INTEGER NOT NULL,
    status_checks INTEGER NOT NULL DEFAULT 0,
    next_check_ms INTEGER,
    last_check_ms INTEGER,
    claim_token TEXT,
    claim_until_ms INTEGER,
    UNIQUE (owner_id, request_key)
  ) STRICT;
  CREATE UNIQUE INDEX one_instagram_post_per_destination_and_version
    ON instagram_posts(video_id,destination_id) WHERE status != 'failed';
  CREATE INDEX instagram_post_work ON instagram_posts(status,next_check_ms,claim_until_ms);
  PRAGMA user_version = 12;
`;

export const instagramHistoryMigration = `
  ALTER TABLE instagram_posts ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE instagram_posts ADD COLUMN repost_of TEXT;
  DROP INDEX one_instagram_post_per_destination_and_version;
  CREATE UNIQUE INDEX instagram_pending_post ON instagram_posts(video_id,destination_id)
    WHERE status NOT IN ('failed','published');
  PRAGMA user_version = 20;
`;

export const instagramMediaMigration = "ALTER TABLE instagram_posts ADD COLUMN media_id TEXT; PRAGMA user_version = 21;";

export type InstagramPostRow = {
  media_id?: string | null; repost_of?: string | null; hidden?: number;
  id: string; owner_id: string; video_id: string; destination_id: string; username: string; caption: string;
  request_key: string; status: InstagramPost["status"]; container_id: string | null; permalink: string | null;
  message: string | null; created_at_ms: number; media_until_ms: number; status_checks: number;
  next_check_ms: number | null; last_check_ms: number | null; claim_token: string | null;
};
type Row = InstagramPostRow;
export type InstagramConnectionRecord = { destination_id: string; username: string; token_cipher: string; expires_at_ms: number };
type Connection = InstagramConnectionRecord;
export type InstagramTransition = { mediaId?: string; container?: string; url?: string | null; message?: string; checks?: number; next?: number; checkedAt?: number };
type OAuthState = { owner_id: string; video_id: string; return_origin: string };
export const instagramCheckInterval = 60_000;
export const stateHash = (state: string) => createHash("sha256").update(state).digest("hex");

export function publicPost(row: Row): InstagramPost {
  return { id: row.id, destinationId: row.destination_id, destination: row.username, caption: row.caption, status: row.status,
    linkRetryAt: row.status === "published" && row.media_id && !row.permalink ? row.next_check_ms ?? undefined : undefined,
    permalink: row.permalink, message: row.message, createdAt: new Date(row.created_at_ms).toISOString() };
}

export function instagramStore(db: DatabaseSync, transaction: <T>(fn: () => T) => T) {
  const connection = db.prepare("SELECT * FROM instagram_connections WHERE owner_id = ?");
  const saveConnection = db.prepare(`INSERT INTO instagram_connections VALUES (?,?,?,?,?)
    ON CONFLICT (owner_id) DO UPDATE SET destination_id=excluded.destination_id, username=excluded.username,
    token_cipher=excluded.token_cipher, expires_at_ms=excluded.expires_at_ms`);
  const removeConnection = db.prepare("DELETE FROM instagram_connections WHERE owner_id = ?");
  const expireConnection = db.prepare("UPDATE instagram_connections SET expires_at_ms=0 WHERE owner_id=? AND token_cipher=?");
  const addState = db.prepare("INSERT INTO instagram_oauth_states VALUES (?,?,?,?,?)");
  const removeExpired = db.prepare("DELETE FROM instagram_oauth_states WHERE expires_at_ms <= ?");
  const state = db.prepare("SELECT * FROM instagram_oauth_states WHERE state_hash=? AND expires_at_ms>?");
  const consume = db.prepare("DELETE FROM instagram_oauth_states WHERE state_hash=? AND owner_id=? AND return_origin=? AND expires_at_ms>? RETURNING *");
  const invalidateState = db.prepare("DELETE FROM instagram_oauth_states WHERE owner_id=?");
  const byId = db.prepare("SELECT * FROM instagram_posts WHERE id=?");
  const byKey = db.prepare("SELECT * FROM instagram_posts WHERE owner_id=? AND request_key=?");
  const latest = db.prepare(`SELECT id FROM instagram_posts WHERE owner_id=? AND video_id=? AND destination_id=?
    AND status='published' ORDER BY rowid DESC LIMIT 1`);
  function latestPublished(owner: string, video: string, destination: string) {
    return latest.get(owner, video, destination)?.id as string | undefined;
  }
  const remove = db.prepare(`UPDATE instagram_posts SET hidden=1, next_check_ms=NULL, claim_token=NULL, claim_until_ms=NULL WHERE id=? AND owner_id=? AND video_id=?
    AND status IN ('failed','published')`);
  const existing = db.prepare("SELECT id FROM instagram_posts WHERE video_id=? AND destination_id=? AND status NOT IN ('failed','published')");
  const addPost = db.prepare(`INSERT INTO instagram_posts
    (id,owner_id,video_id,destination_id,username,caption,request_key,status,created_at_ms,media_until_ms,next_check_ms,repost_of)
    VALUES (?,?,?,?,?,?,?,'queued',?,?,?,?)`);
  const history = db.prepare("SELECT * FROM instagram_posts WHERE owner_id=? AND video_id=? AND hidden=0 ORDER BY rowid DESC LIMIT 20");
  const next = db.prepare(`SELECT id FROM instagram_posts
    WHERE hidden=0 AND status IN ('queued','preparing','processing','publishing','checking','published') AND next_check_ms<=?
    AND (claim_token IS NULL OR claim_until_ms<=?) ORDER BY next_check_ms,rowid LIMIT 1`);
  const claim = db.prepare(`UPDATE instagram_posts SET claim_token=?, claim_until_ms=?,
    status=CASE status WHEN 'queued' THEN 'preparing' WHEN 'publishing' THEN 'checking' ELSE status END
    WHERE id=? RETURNING *`);
  const commit = db.prepare(`UPDATE instagram_posts SET status='publishing'
    WHERE id=? AND claim_token=? AND claim_until_ms>? AND status='processing'
    AND EXISTS (SELECT 1 FROM instagram_connections c WHERE c.owner_id=instagram_posts.owner_id
      AND c.destination_id=instagram_posts.destination_id AND c.token_cipher=? AND c.expires_at_ms>?)
    AND EXISTS (SELECT 1 FROM video_versions v JOIN render_jobs r ON r.id=v.render_job_id
      JOIN projects p ON p.id=r.project_id WHERE v.id=instagram_posts.video_id
      AND p.owner_id=instagram_posts.owner_id AND p.deleted_at_ms IS NULL)`);
  const update = db.prepare(`UPDATE instagram_posts SET status=?, media_id=?, container_id=?, permalink=?, message=?, status_checks=?,
    next_check_ms=?, last_check_ms=?, claim_token=NULL, claim_until_ms=NULL WHERE hidden=0 AND id=? AND claim_token=?`);
  const requestCheck = db.prepare(`UPDATE instagram_posts SET next_check_ms=?, status_checks=0
    WHERE id=? AND owner_id=? AND video_id=? AND status='checking' AND next_check_ms IS NULL
    AND (last_check_ms IS NULL OR last_check_ms<=?)`);

  const getConnection = (owner: string) => connection.get(owner) as Connection | undefined;

  function replay(owner: string, video: string, destination: string, caption: string, key: string, repostOf: string | null = null) {
    const prior = byKey.get(owner, key) as Row | undefined;
    if (!prior) return;
    return prior.video_id === video && prior.destination_id === destination && prior.caption === caption && (prior.repost_of ?? null) === repostOf
      ? { kind: "accepted" as const, post: publicPost(prior) } : { kind: "key" as const };
  }

  function enqueue(owner: string, video: string, destination: string, caption: string, key: string, repostOf: string | null = null) {
    return transaction(() => {
      const prior = replay(owner, video, destination, caption, key, repostOf);
      if (prior) return prior;
      const target = getConnection(owner);
      const now = Date.now();
      if (!target || target.destination_id !== destination || target.expires_at_ms <= now) return { kind: "connection" as const };
      if (existing.get(video, destination) || (latestPublished(owner, video, destination) ?? null) !== repostOf) return { kind: "exists" as const };
      const id = randomUUID();
      addPost.run(id, owner, video, destination, target.username, caption, key, now, now + 20 * 60_000, now, repostOf);
      return { kind: "accepted" as const, post: publicPost(byId.get(id) as Row) };
    });
  }

  function claimNext() {
    return transaction(() => {
      const now = Date.now();
      const row = next.get(now, now);
      if (!row) return;
      return claim.get(randomUUID(), now + 90_000, row.id) as Row;
    });
  }

  function transition(row: Row, status: Row["status"], opts: InstagramTransition = {}) {
    update.run(status, opts.mediaId ?? row.media_id ?? null, opts.container ?? row.container_id, opts.url ?? row.permalink, opts.message ?? null,
      opts.checks ?? row.status_checks, opts.next ?? null, opts.checkedAt ?? row.last_check_ms, row.id, row.claim_token);
  }

  function beginOAuth(owner: string, video: string, origin: string) {
    return transaction(() => {
      removeExpired.run(Date.now());
      invalidateState.run(owner);
      const token = randomBytes(32).toString("hex");
      addState.run(stateHash(token), owner, video, origin, Date.now() + 10 * 60_000);
      return token;
    });
  }

  return { getConnection, replay, enqueue, claimNext, transition, beginOAuth,
    expireConnection: (owner: string, tokenCipher: string) => expireConnection.run(owner, tokenCipher),
    finishOAuth: (stateToken: string, owner: string, origin: string, account: Connection) => transaction(() => {
      if (!consume.get(stateHash(stateToken), owner, origin, Date.now())) return false;
      saveConnection.run(owner, account.destination_id, account.username, account.token_cipher, account.expires_at_ms);
      return true;
    }),
    disconnect: (owner: string) => transaction(() => { invalidateState.run(owner); removeConnection.run(owner); }),
    oauthReturn: (token: string) => state.get(stateHash(token), Date.now()) as OAuthState | undefined,
    consumeOAuth: (token: string, owner: string, origin: string) => consume.get(stateHash(token), owner, origin, Date.now()) as OAuthState | undefined,
    latestPublished,
    removeHistory: (id: string, owner: string, video: string) => Boolean(remove.run(id, owner, video).changes),
    posts: (owner: string, video: string) => (history.all(owner, video) as Row[]).map(publicPost),
    getPost: (id: string) => byId.get(id) as Row | undefined,
    commitPublication: (row: Row, tokenCipher: string) => {
      const now = Date.now();
      return commit.run(row.id, row.claim_token, now, tokenCipher, now).changes === 1;
    },
    requestCheck: (id: string, owner: string, video: string) =>
      requestCheck.run(Date.now(), id, owner, video, Date.now() - instagramCheckInterval).changes === 1,
  };
}
