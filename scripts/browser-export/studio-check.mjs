import {createServer} from 'node:http';
import {createReadStream,statSync} from 'node:fs';
import { MongoClient } from 'mongodb';
import { chromium } from 'playwright-core';
import { fork } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID, createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, mkdtempSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { once } from 'node:events';

mkdirSync("artifacts", {recursive:true});
const root = mkdtempSync(resolve('artifacts/studio-export-'));
const dbPath = resolve(root, 'test.sqlite');
const atlas = process.argv.includes('--atlas');
const name = 'qa_' + randomUUID().replaceAll('-','').slice(0,16);
const client = atlas ? new MongoClient(process.env.MONGODB_URI, {serverSelectionTimeoutMS:10000}) : null;
const prefix = name+'_';
const database = client?.db(process.env.MONGODB_DATABASE);
const db = database && {collection: key => database.collection(prefix+key)};
const isolated = () => database.listCollections({name:{$regex:'^'+prefix}},{nameOnly:true}).toArray();
if (db) {
  assert.equal((await isolated()).length,0);
  console.log('Isolated Atlas check',prefix);
}
const port = atlas ? '32659' : '32657';
const origin = 'http://127.0.0.1:' + port;
// Mirror just the model files on loopback. Stream large files outside Playwright's message channel.
const model = 'artifacts/kokoro/node_modules/@huggingface/transformers/.cache/onnx-community/Kokoro-82M-v1.0-ONNX/';
const assets = new Map([
  ['model_quantized.onnx', model+'onnx/model_quantized.onnx'],
  ['tokenizer.json',model+'tokenizer.json'],['tokenizer_config.json',model+'tokenizer_config.json'],
  ['config.json',model+'config.json'], ['af_heart.bin','node_modules/kokoro-js/voices/af_heart.bin'],
  ...['wasm','mjs'].map(ext=>['ort-wasm-simd-threaded.jsep.'+ext,'node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.'+ext])
]);
const mirror = createServer((req,res)=>{
  const file=req.url.slice(1);
  const path=assets.get(file);
  if (!path || !existsSync(path)) return res.writeHead(404).end();
  const type=file.endsWith('.wasm')?'application/wasm':file.endsWith('.mjs')?'text/javascript':file.endsWith('.json')?'application/json':'application/octet-stream';
  res.writeHead(200,{'Content-Type':type,'Content-Length':statSync(path).size,'Access-Control-Allow-Origin':'*'});
  createReadStream(path).pipe(res);
});
const server = fork(atlas?'scripts/browser-export/atlas-server.mjs':'dist/server.mjs', [], {silent:true, env:{...process.env,
  TEACHSCENE_BROWSER_EXPORT:'true', TEACHSCENE_PORT:port, TEACHSCENE_STORAGE:atlas?'atlas':'sqlite',
  QA_PREFIX:prefix, TEACHSCENE_S3_BUCKET:'',
  TEACHSCENE_LOCAL_KOKORO:atlas?'false':'true', TEACHSCENE_PUBLIC_ORIGIN:'', TEACHSCENE_DB_PATH:dbPath,
  TEACHSCENE_MEDIA_DIR:resolve(root,'media')}});
server.stderr.pipe(process.stderr);
let browser;
try {
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Startup failed')})]);
  console.log(root);
  if (atlas) {
    mirror.listen(0,'127.0.0.1');
    await once(mirror,'listening');
  }
  browser = await chromium.launch({channel:'chrome',headless:true});
  const page = await browser.newPage({baseURL:origin});
  // Use the real WASM worker with pinned local assets. No external browser requests.
  await page.context().route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    const file = url.pathname.split('/').at(-1);
    if (atlas && assets.has(file)) {
      console.log('Streaming',file);
      return route.fulfill({status:302,headers:{'Access-Control-Allow-Origin':'*',
        Location:'http://127.0.0.1:'+mirror.address().port+'/'+file}});
    }
    console.log('Blocked',url.hostname,file);
    return route.abort();
  });
  page.on('response',r=>{if(r.url().includes('/speech/')) console.log('Speech',r.status(),r.url().split('/speech/')[1]);});
  page.on('pageerror',e=>console.log('page error',e.message));
  page.on('response',r=>{if(r.url().includes('/export/') || r.status()>=400)console.log(r.status(),r.url())});
  const signup = async p => {
    const password = randomUUID();
    const response = await p.request.post(origin+'/sign-up',{headers:{Origin:origin},form:{
      email:randomUUID()+'@example.test',password,confirmPassword:password,next:''}});
    assert.equal(new URL(response.url()).pathname,'/studio');
  };
  await signup(page);
  const other = await browser.newPage();
  await signup(other);
  const fixture = JSON.parse(readFileSync('scripts/browser-export/eclipse.json'));
  const create = await page.request.post('/api/v1/projects',{headers:{Origin:origin,'Idempotency-Key':randomUUID()},
    data:{title:fixture.title,input:{kind:'topic',text:fixture.title}}});
  assert.equal(create.status(),201);
  const {id: projectId} = await create.json();
  const id = randomUUID();
  const board = {id,projectId,title:fixture.title,estimatedDurationMs:66540,schemaVersion:1,
    parentVersionId:null,changedSceneIds:[],sourceDraftRevision:1,
    scenes:fixture.scenes.map(s=>({id:s.id,title:s.title,narration:s.narration,estimatedDurationMs:16635,
      visual:{type:s.visualType,parameters:{description:s.motion,eclipsePhase:s.eclipsePhase}},
      cues:[{id:randomUUID(),phrase:s.cue,action:s.cueAction}],reviewFlags:[]}))};
  if (db) {
    await db.collection('storyboard_versions').insertOne({_id:id,projectId,board});
    const saved = await db.collection('projects').updateOne({_id:projectId,revision:1},{$set:{storyboardId:id,hasCurrentStoryboard:true}});
    assert.equal(saved.modifiedCount,1);
  } else {
    const sqlite = new DatabaseSync(dbPath);
    sqlite.prepare('INSERT INTO storyboard_versions VALUES(?,?,1,?,?)').run(id,projectId,JSON.stringify(board),Date.now());
    sqlite.prepare('INSERT INTO storyboard_heads VALUES(?,?)').run(projectId,id);
    sqlite.close();
  }
  await page.goto('/projects/'+projectId);
  const review = page.getByText('Review saved storyboard');
  if (await review.isVisible()) await review.click();
  await page.waitForSelector('#narration-voice',{timeout:6000});
  const heart = await page.locator('#narration-voice option').filter({hasText:'Heart'}).getAttribute('value');
  await page.selectOption('#narration-voice',heart);
  const started = page.waitForResponse(r=>r.url().endsWith('/render-jobs'));
  await page.getByText('Approve & generate video').click({timeout:5000});
  const job = await (await started).json();
  console.log('Approved',job.id);
  if (db) {
    assert.equal(job.browserVoice,'af_heart');
    const speech = origin+'/api/v1/jobs/'+job.id+'/speech/1';
    assert.equal((await other.request.get(speech)).status(),404);
    await page.waitForFunction(()=>document.body.innerText.includes('Narration paused') ||
      document.body.innerText.match(/Generating narration\s*·\s*[2-9]/),null,{timeout:150000});
    assert.ok(!(await page.locator('body').innerText()).includes('Narration paused'));
    const staged = await db.collection('render_jobs').findOne({_id:job.id},{projection:{nextChunk:1,audioBytes:1}});
    assert.ok(staged.nextChunk>0 && staged.audioBytes>0);
    const plan = page.waitForResponse(r=>r.url()===speech);
    await page.reload();
    const resumed = await (await plan).json();
    assert.ok(resumed.next>=staged.nextChunk);
    console.log('Resumed browser narration at',resumed.next,'of',resumed.chunks.length);
  }
  const base = origin+'/api/v1/jobs/'+job.id+'/export/1/';
  await page.waitForResponse(r=>r.url()===base+'timeline.json',{timeout:600000});
  assert.equal((await other.request.get(base+'timeline.json')).status(),404);
  assert.equal((await page.request.get(base.replace('/1/','/2/')+'timeline.json')).status(),409);
  const post = data=>page.request.post(base+'video.mp4',{headers:{Origin:origin,'Content-Type':'video/mp4'},data});
  assert.equal((await post(Buffer.alloc(4))).status(),413);
  assert.equal((await post(Buffer.alloc(100))).status(),422);
  const range = await page.request.get(base+'scene_1.wav',{headers:{Range:'bytes=0-3'}});
  assert.equal(range.status(),206);
  assert.equal((await range.body()).toString(),'RIFF');
  console.log('Owner, attempt, range, length and checksum checks passed');
  await page.waitForFunction(()=>document.querySelector('progress')?.value>0);
  const resumed = page.waitForResponse(r=>r.url()===base+'timeline.json',{timeout:30000});
  page.once('dialog',d=>d.accept());
  await page.reload();
  assert.equal((await resumed).status(),200);
  console.log('Restarted encoding after refresh');
  await page.waitForResponse(r=>r.url()===base+'video.mp4' && r.status()===202,{timeout:600000});
  await page.getByText('Continue to Share',{exact:false}).first().waitFor({timeout:20000});
  const final = await (await page.request.get('/api/v1/jobs/'+job.id)).json();
  const videoId = final.result.videoVersionId;
  const video = origin+'/api/v1/videos/'+videoId;
  assert.equal((await other.request.get(video+'/download')).status(),404);
  assert.equal((await post(Buffer.alloc(100))).status(),409);
  const download = await page.request.get(video+'/download');
  assert.equal(download.status(),200);
  const sum = data=>createHash('sha256').update(data).digest('hex');
  assert.equal(sum(await download.body()),sum(await (await page.request.get(video+'/stream')).body()));
  await page.getByText('Continue to Share',{exact:false}).first().click();
  await page.waitForURL('**/*share='+videoId+'*',{timeout:5000});
  await page.reload();
  await page.waitForSelector('video',{timeout:8000});
  assert.ok((await page.locator('video').first().evaluate(v=>v.src||v.currentSrc)).includes(videoId));
  const headers = () => ({Origin:origin,'Idempotency-Key':randomUUID()});
  const retry = await page.request.post('/api/v1/projects/'+projectId+'/rerender-jobs',{
    headers:headers(),data:{sourceVideoVersionId:videoId}});
  assert.equal(retry.status(),202);
  const next = await retry.json();
  const cancelled = await page.request.post('/api/v1/jobs/'+next.id+'/cancel',{
    headers:headers(),data:{expectedAttempt:1}});
  assert.equal((await cancelled.json()).failure.code,'RENDER_CANCELLED');
  assert.equal(sum(await download.body()),sum(await (await page.request.get(video+'/download')).body()));
  if (db) {
    const record = await db.collection('video_versions').findOne({_id:videoId});
    assert.equal(record.sha256,sum(await download.body()));
    assert.equal(record.storage,'disk');
    assert.equal(record.video.storyboardVersionId,id);
    const completed = await db.collection('render_jobs').findOne({_id:job.id});
    assert.equal(completed.audio,undefined);
    assert.equal(completed.claimToken,undefined);
    console.log('Atlas verified',record.fileKey);
  }
  console.log('PASS',videoId, (await download.body()).length);
} catch(error) {
  const p = browser?.contexts()[0]?.pages()[0];
  if(p && !p.isClosed()) console.log((await p.locator('body').innerText({timeout:2000}).catch(()=>'' )).slice(0,700));
  throw error;
} finally {
  mirror.close();
  await browser?.close();
  if (server.exitCode===null && !server.signalCode) {
    const closed = once(server,'exit');
    server.kill();
    await closed;
  }
  if (db) {
    try {
      assert.match(prefix,/^qa_[0-9a-f]{16}_$/);
      for (const item of await isolated()) {
        assert.ok(item.name.startsWith(prefix));
        await database.collection(item.name).drop();
      }
      assert.equal((await isolated()).length,0);
      console.log('Removed isolated QA collections',prefix);
    } finally {await client.close();}
  }
}
