import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { transform } from "esbuild";
import { readFile } from "node:fs/promises";

test("Instagram history removal preserves repost and retry protection", async t => {
  const source = await readFile(new URL("../app/instagram-store.ts", import.meta.url), "utf8");
  const { code } = await transform(source, { loader: "ts", format: "esm" });
  const { instagramMigration, instagramHistoryMigration, instagramMediaMigration, instagramStore } =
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
  db.exec(instagramMediaMigration);
  const store = instagramStore(db, fn => fn());
  db.prepare("INSERT INTO instagram_connections VALUES (?,?,?,?,?)").run("owner","123","creator","mock",Date.now()+60000);
  const queue = (key, previous = null, caption = "first") =>
    store.enqueue("owner", "video", "123", caption, key, previous);
  const original = queue("a").post;
  const remove = id => store.removeHistory(id, "owner", "video");
  assert.equal(remove(original.id), false);
  store.transition(store.claimNext(), "published", {mediaId:"789",next:Date.now()});
  const due=Date.now();
  store.transition(store.claimNext(),"published",{checks:4,next:due});
  assert.equal(store.posts("owner","video")[0].linkRetryAt,due);
  const lookup=store.claimNext();
  assert.equal(lookup.media_id,"789");
  assert.equal(lookup.status,"published");
  store.transition(lookup,"published",{url:"https://www.instagram.com/reel/example/"});
  assert.equal(store.claimNext(),undefined);
  assert.equal(store.posts("owner","video")[0].linkRetryAt,undefined);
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
  store.transition(store.claimNext(), "published",{mediaId:"late",next:Date.now()});
  const pending=store.claimNext();
  assert.equal(remove(retry.id),true);
  store.transition(pending,"published",{next:Date.now()});
  assert.equal(store.getPost(retry.id).next_check_ms,null);
  db.prepare("UPDATE instagram_posts SET next_check_ms=0 WHERE id=?").run(retry.id);
  assert.equal(store.claimNext(),undefined);
  assert.equal(queue("f", original.id).kind, "exists");
  assert.equal(queue("g", retry.id).kind, "accepted");
});

test("permalink checks retire deleted projects and missing videos but retry transient failures without republishing", async t => {
  const {build}=await import("esbuild");
  const {createRequire}=await import("node:module");
  const {outputFiles}=await build({entryPoints:["app/instagram-worker.ts"],bundle:true,
    platform:"node",format:"cjs",packages:"external",write:false});
  const mod={exports:{}};
  new Function("module","require",outputFiles[0].text)(mod,createRequire(import.meta.url));
  let posts=0;
  const ids=[];
  const row={status:"processing",container_id:"container",destination_id:"123",status_checks:0};
  const hidden={...row,id:"removed",status:"published",media_id:"hidden",claim_token:"old"};
  const retired=['deleted','missing'].map(id=>({...hidden,id,video_id:id,media_id:id}));
  const queue=[...retired,hidden];
  const stopped=[];
  let rechecked=false;
  const instagram={
    getPost:id=>{
      if(id!==hidden.id)return row;
      rechecked=true;
      return {...hidden,hidden:1,claim_token:null};
    },
    claimNext:()=>{
      if(queue.length)return queue.shift();
      return row.permalink ? undefined : row;
    },
    getConnection:()=>({destination_id:"123",expires_at_ms:Date.now()+60000,token_cipher:"mock"}),
    commitPublication:()=>true,
    transition:(claimed,status,opts)=>retired.includes(claimed) ? stopped.push([claimed.id,status,opts.next,opts.mediaId]) : Object.assign(row,{status,media_id:opts.mediaId??row.media_id,
      status_checks:opts.checks,permalink:opts.url,next:opts.next}),
  };
  const stop=mod.exports.startInstagramWorker({instagram,owns:id=>id!=="deleted",
    renders:{getVideo:id=>id==="missing"?undefined:({video:{projectId:id}})}},{},{
    decrypt:()=>"",containerStatus:()=>"FINISHED",publish:()=>{posts++;return "789";},
    permalink:id=>{ids.push(id);if(ids.length===1)throw Error("offline");return "https://www.instagram.com/reel/example/";},
  });
  t.after(stop);
  for(let i=0;i<90&&!row.permalink;i++)await new Promise(resolve=>setTimeout(resolve,100));
  assert.deepEqual(stopped,retired.map(r=>[r.id,"published",undefined,undefined]));
  assert.ok(rechecked);
  assert.deepEqual(ids,["789","789"]);
  assert.equal(posts,1);
  assert.equal(row.status,"published");
  assert.ok(row.permalink);
  assert.equal(row.next,undefined);
});

test("Studio copy describes format reuse and storage across both modes", async ()=>{
  const read=name=>readFile(new URL("../app/"+name,import.meta.url),"utf8");
  const faq=await read("home.html");
  assert.match(faq,/Use a format/);
  assert.doesNotMatch(faq,/unavailable in hosted Studio/);
  assert.match(await read("my-videos.tsx"),/stored video files will be kept/);
});

test("the open sharing panel keeps polling late link retries and stops on success",async()=>{
  const {build}=await import("esbuild");
  const {createRequire}=await import("node:module");
  const {outputFiles}=await build({entryPoints:["app/instagram-panel.tsx"],bundle:true,
    platform:"node",format:"cjs",packages:"external",write:false});
  const mod={exports:{}};
  new Function("module","require",outputFiles[0].text)(mod,createRequire(import.meta.url));
  const {linkPollDelay}=mod.exports;
  const post={status:"published",linkRetryAt:800000};
  assert.equal(linkPollDelay([post],0),300000);
  assert.equal(linkPollDelay([post],780000),22000);
  assert.equal(linkPollDelay([post,{status:"processing"}],0),5000);
  assert.equal(linkPollDelay([{status:"published",permalink:"https://www.instagram.com/reel/example/"}]),undefined);
});
