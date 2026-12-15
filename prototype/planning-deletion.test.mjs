import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {build} from 'esbuild';

test('SQLite protects active planning and skips requests for previously deleted projects', async t=>{
  const {outputFiles}=await build({entryPoints:['app/projects.ts'],bundle:true,platform:'node',
    format:'cjs',packages:'external',write:false,define:{'import.meta.url':JSON.stringify(import.meta.url)}});
  const mod={exports:{}};
  new Function('module','require',outputFiles[0].text)(mod,createRequire(import.meta.url));
  const root=await mkdtemp(join(tmpdir(),'teachscene-planning-'));
  const file=join(root,'test.sqlite');
  process.env.TEACHSCENE_DB_PATH=file;
  process.env.GEMINI_API_KEY='mock';
  const studio=mod.exports.openProjects();
  let stop;
  t.after(async()=>{
    stop?.();
    studio.close();
    await rm(root,{recursive:true,force:true,maxRetries:3});
  });
  const owner=await studio.accounts.authenticate(true,'planner@example.test','Example-password-123');
  const draft={title:'Tides',input:{kind:'topic',text:'Tides'},notes:'',explanation:''};
  function queue(key){
    const {id}=JSON.parse(studio.create(owner.accountId,draft,key).json);
    studio.planning.enqueue(id,1,'Explain tides',key);
    return id;
  }
  const project=queue('active');
  assert.equal(studio.deleteProject(project,owner.accountId),'busy');
  const stale=queue('stale');
  const db=new DatabaseSync(file);
  try { db.prepare('UPDATE projects SET deleted_at_ms=? WHERE id=?').run(Date.now(),stale); }
  finally { db.close(); }
  const attempts=[];
  t.mock.method(globalThis,'fetch',async()=>{
    attempts.push(studio.deleteProject(project,owner.accountId));
    return Response.json({candidates:[{content:{parts:[{text:'{"text":"Use a diagram."}'}]}}]});
  });
  stop=studio.planning.start();
  const status=id=>studio.planning.thread(id).latestJob.status;
  for(let i=0;i<60 && (status(project)!=='succeeded'||status(stale)!=='failed');i++) await delay(50);
  assert.equal(status(project),'succeeded');
  assert.equal(status(stale),'failed');
  assert.deepEqual(attempts,['busy']);
  assert.equal(studio.deleteProject(project,owner.accountId),'deleted');
});
