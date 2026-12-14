import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { transform } from "esbuild";
import { readFile } from "node:fs/promises";

test("Instagram history removal preserves repost and retry protection", async t => {
  const source = await readFile(new URL("../app/instagram-store.ts", import.meta.url), "utf8");
  const { code } = await transform(source, { loader: "ts", format: "esm" });
  const { instagramMigration, instagramHistoryMigration, instagramStore } =
    await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`CREATE TABLE accounts(id TEXT PRIMARY KEY);
    CREATE TABLE projects(id TEXT PRIMARY KEY, owner_id TEXT, deleted_at_ms INTEGER);
    CREATE TABLE render_jobs(id TEXT PRIMARY KEY, project_id TEXT);
    CREATE TABLE video_versions(id TEXT PRIMARY KEY, render_job_id TEXT);
    INSERT INTO accounts VALUES ('owner');
    INSERT INTO video_versions VALUES ('video',NULL);`);
  db.exec(instagramMigration);
  db.exec(instagramHistoryMigration);
  const store = instagramStore(db, fn => fn());
  db.prepare("INSERT INTO instagram_connections VALUES (?,?,?,?,?)").run("owner","123","creator","mock",Date.now()+60000);
  const queue = (key, previous = null, caption = "first") =>
    store.enqueue("owner", "video", "123", caption, key, previous);
  const original = queue("a").post;
  const remove = id => store.removeHistory(id, "owner", "video");
  assert.equal(remove(original.id), false);
  store.transition(store.claimNext(), "published");
  assert.equal(store.removeHistory(original.id, "other", "video"), false);
  assert.equal(store.removeHistory(original.id, "owner", "other"), false);
  assert.equal(remove(original.id), true);
  assert.deepEqual(store.posts("owner","video"), []);
  assert.equal(store.latestPublished("owner","video","123"), original.id);
  assert.equal(queue("a").post.id, original.id);
  assert.equal(queue("b").kind, "exists");
  const repost = queue("c", original.id, "edited").post;
  assert.equal(repost.caption, "edited");
  assert.equal(queue("c", original.id, "edited").post.id, repost.id);
  assert.equal(queue("d", original.id).kind, "exists");
  store.transition(store.claimNext(), "failed");
  assert.equal(remove(repost.id), true);
  const retry = queue("e", original.id).post;
  store.transition(store.claimNext(), "published");
  assert.equal(queue("f", original.id).kind, "exists");
  assert.equal(queue("g", retry.id).kind, "accepted");
});
