import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export const accountMigration = `
  CREATE TABLE accounts (
    id TEXT PRIMARY KEY NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_salt BLOB NOT NULL,
    password_hash BLOB NOT NULL,
    created_at_ms INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY NOT NULL,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    expires_at_ms INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX session_expiry ON sessions(expires_at_ms);
  ALTER TABLE projects ADD COLUMN owner_id TEXT REFERENCES accounts(id);
  CREATE INDEX owned_project_recency ON projects(owner_id, updated_at_ms DESC, id DESC);
  PRAGMA user_version = 5;
`;

const cookieName = "teachscene_session";
export const sessionSeconds = 7 * 24 * 60 * 60;
const signInWindowMs = 10 * 60 * 1000;
const dummySalt = randomBytes(16);
const dummyHash = randomBytes(64);

export function hashPassword(password: string, salt: Uint8Array) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 2 ** 15, r: 8, p: 3, maxmem: 48 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export function fromCookie(cookie: string | undefined) {
  const value = cookie?.split(";").map(part => part.trim()).find(part => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  if (value && /^[A-Za-z0-9_-]{43}$/.test(value)) return createHash("sha256").update(value).digest("hex");
}

export function sessionCookie(token = "", seconds = token ? sessionSeconds : 0, secure = false) {
  return `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure ? "; Secure" : ""}`;
}

export async function verifyPassword(password: string, salt?: Uint8Array, expected?: Uint8Array) {
  const hash = await hashPassword(password, salt ?? dummySalt);
  return timingSafeEqual(hash, expected ?? dummyHash) && expected !== undefined;
}

export function loginGate() {
  const attempts = new Map<string, number[]>();
  let inFlight = 0;
  return {
    enter(email: string) {
      const now = Date.now();
      for (const [key, timestamps] of attempts) {
        const recent = timestamps.filter(at => now - at < signInWindowMs);
        if (recent.length) attempts.set(key, recent);
        else attempts.delete(key);
      }
      const global = attempts.get("") ?? [];
      const individual = attempts.get(email) ?? [];
      if (global.length >= 100 || individual.length >= 10 || inFlight >= 2) return false;
      attempts.set("", [...global, now]);
      attempts.set(email, [...individual, now]);
      inFlight += 1;
      return true;
    },
    leave() { inFlight -= 1; },
  };
}

export type Accounts = {
  authenticate: ReturnType<typeof accountStore>["authenticate"];
  revoke(cookie: string | undefined): void | Promise<void>;
  userId(cookie: string | undefined): string | undefined | Promise<string | undefined>;
};

export function accountStore(db: DatabaseSync, transaction: <T>(operation: () => T) => T) {
  const account = db.prepare("SELECT id, password_salt, password_hash FROM accounts WHERE email = ?");
  const insert = db.prepare("INSERT INTO accounts VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING");
  const addSession = db.prepare("INSERT INTO sessions VALUES (?, ?, ?)");
  const getSession = db.prepare("SELECT account_id FROM sessions WHERE token_hash = ? AND expires_at_ms > ?");
  const deleteSession = db.prepare("DELETE FROM sessions WHERE token_hash = ?");
  const deleteExpired = db.prepare("DELETE FROM sessions WHERE expires_at_ms <= ?");
  const gate = loginGate();

  function revoke(cookie: string | undefined) {
    const session = fromCookie(cookie);
    if (session) deleteSession.run(session);
  }

  function issue(accountId: string, previousCookie: string | undefined) {
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const now = Date.now();
    deleteExpired.run(now);
    revoke(previousCookie);
    addSession.run(tokenHash, accountId, now + sessionSeconds * 1000);
    return token;
  }

  async function authenticate(create: boolean, email: string, password: string, previousCookie: string | undefined) {
    if (!gate.enter(email)) return { kind: "limited" } as const;
    try {
      if (create) {
        const salt = randomBytes(16);
        const hash = await hashPassword(password, salt);
        return transaction(() => {
          const id = randomUUID();
          if (!insert.run(id, email, salt, hash, Date.now()).changes) return { kind: "duplicate" } as const;
          return { kind: "ok", accountId: id, token: issue(id, previousCookie) } as const;
        });
      }

      const row = account.get(email);
      const salt = row?.password_salt as Uint8Array | undefined;
      const expected = row?.password_hash as Uint8Array | undefined;
      if (!await verifyPassword(password, salt, expected) || !row) return { kind: "invalid" } as const;
      const accountId = String(row.id);
      return { kind: "ok", accountId, token: transaction(() => issue(accountId, previousCookie)) } as const;
    } finally {
      gate.leave();
    }
  }

  return {
    authenticate,
    revoke,
    userId: (cookie: string | undefined) => {
      const token = fromCookie(cookie);
      return token ? getSession.get(token, Date.now())?.account_id as string | undefined : undefined;
    },
  };
}
