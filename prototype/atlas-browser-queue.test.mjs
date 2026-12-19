import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {mkdtemp, readFile, rm, truncate} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {setTimeout as delay} from 'node:timers/promises';

// Isolate Mongo operations, but run the real preparation and verification processes.
const {outputFiles} = await build({
  stdin: {contents: `export * from './app/atlas-renders.ts';
    export * from './app/browser-transfer.ts';
    export * from './app/browser-export.ts';
    export * from './app/atlas-media.ts';
    export * from './app/narration-voices.ts';`, resolveDir:process.cwd()},
  define:{'import.meta.url':JSON.stringify(new URL('../app/atlas-renders.ts',import.meta.url).href)},
  bundle:true, platform:'node', format:'cjs', packages:'external', write:false,
});
const mod = {exports:{}};
process.env.TEACHSCENE_STORAGE = 'atlas';
process.env.TEACHSCENE_BROWSER_EXPORT = 'true';
delete process.env.TEACHSCENE_PUBLIC_ORIGIN;
delete process.env.TEACHSCENE_S3_BUCKET;
new Function('module','require',outputFiles[0].text)(mod,createRequire(import.meta.url));
const {atlasRenders,awaitingExport,browserTransfer,narrationOptions} = mod.exports;
const voice = narrationOptions().defaultVoice;
const client = {withSession: fn => fn({withTransaction: operation => operation()})};

function fixture() {
  const rows = [];
  const saved = [];
  const board = {id:'board',projectId:'project',title:'Test',sourceDraftRevision:1,
    scenes:[1,2,3].map(i=>({title:'Part '+i, narration:'Watch the water move.', cues:[],reviewFlags:[],
      visual:{type:'diagram',parameters:{description:'Show the water.'}}}))};
  const project = {_id:'project',storyboardId:'board',revision:1,renderSequence:1};
  const projects = {findOneAndUpdate:()=>project,updateOne:()=>({matchedCount:1,modifiedCount:1})};
  const jobs = {
    findOne: filter => filter.leaseUntilMs?.$lte !== undefined
      ? rows.find(r=>r.job.status==='running' && r.leaseUntilMs<=filter.leaseUntilMs.$lte)
      : rows.find(r=>r._id===filter._id),
    insertOne: row=>rows.push(row),
    find: ()=>({toArray:()=>rows.filter(row=>row.job.status==='running')}),
    findOneAndUpdate(filter, update) {
      const row = rows.find(item=>item.job.status===filter['job.status']);
      if (!row) return null;
      this.updateOne({_id:row._id},update);
      return {...row,job:{...row.job},audio:[...row.audio]};
    },
    updateOne(filter, update) {
      const row = this.findOne(filter);
      if (!row || (filter.claimToken && row.claimToken!==filter.claimToken) ||
          (filter['job.status'] && filter['job.status']!==row.job.status)) return {matchedCount:0,modifiedCount:0};
      for (const [k,v] of Object.entries(update.$set??{})) {
        if (k.startsWith('job.')) row.job[k.slice(4)] = v;
        else row[k] = v;
      }
      for (const k of Object.keys(update.$unset??{})) delete row[k];
      return {matchedCount:1,modifiedCount:1};
    },
  };
  const collections = {render_jobs:jobs,video_versions:{insertOne:v=>saved.push(v),findOne:()=>({
    video:{projectId:'project',storyboardVersionId:'board',voicePreset:'sarah',renderJobId:'legacy'},
  })},render_requests:{findOne:()=>null,insertOne:()=>{}}};
  const renders = atlasRenders(client,{collection:name=>collections[name]},projects,{
    getVersion:id=>id==="other-board"?{...board,id,projectId:"other"}:board, hasPendingRevision:()=>false,
  });
  return {renders,rows,saved,board,project,jobs};
}

test('long tokens identify the scene before a render is accepted', async () => {
  const {renders,board,rows}=fixture();
  board.scenes[1].narration='Read https://example.org/'+'x'.repeat(230);
  await assert.rejects(renders.enqueue('project','owner','board','key',voice), /Scene 2 .*long URLs/);
  await assert.rejects(renders.enqueueRerender('project','owner','old','key2',voice), /Scene 2/);
  assert.equal(rows.length,0);
});

test('legacy export and interrupted legacy attempt accept a current browser voice', async () => {
  const {renders,rows,project}=fixture();
  const result = JSON.parse((await renders.enqueueRerender('project','owner','old','key',voice)).json);
  assert.equal(result.input.sourceVideoVersionId,'old');
  assert.equal(result.browserVoice,'af_heart');
  project.latestRenderId=result.id;
  rows[0].job.status='failed';
  rows[0].job.failure={code:'RENDER_INTERRUPTED',retryable:true};
  rows[0].job.input.voicePreset='sarah';
  rows[0].narration={speechProvider:'elevenlabs'};
  const retry = JSON.parse((await renders.updateAttempt(result.id,'owner','retry',1,'retry',voice)).json);
  assert.equal(retry.input.voicePreset,voice);
  assert.equal(retry.browserVoice,'af_heart');
  assert.equal(retry.attempt,2);
});

async function until(predicate) {
  for (let i=0;i<200;i++) {
    if (predicate()) return;
    await delay(75);
  }
  assert.fail('Timed out waiting for render state: '+predicate);
}

test('an abandoned browser does not block a second upload or MP4 verification', async t=>{
  const root=await mkdtemp(join(tmpdir(),'studio-queue-'));
  process.env.TEACHSCENE_MEDIA_DIR=root;
  const {renders,rows,saved}=fixture();
  renders.media.save=async()=>({storage:'s3',versionId:'verified-version'});
  renders.media.verifyRemote=async(...args)=>args[4];
  for (const id of ['abandoned','second']) {
    rows.push({_id:id,job:{id,attempt:1,projectId:id==='second'?'project':'other',status:'queued',stage:'queued',
      input:{storyboardVersionId:id==='second'?'board':'other-board',voicePreset:voice}},approvedAtMs:Date.now(),
      narration:{speechProvider:'browser',voiceModel:'af_heart'},
      audio:[1,2,3].map(()=>Buffer.alloc(36360*48))});
  }
  const stop=renders.start();
  t.after(async()=>{await stop();await rm(root,{recursive:true,force:true});});
  await until(()=>rows.every(row=>awaitingExport(row.job)));
  const mp4=await readFile(new URL('../app/media/circuit-demo.mp4',import.meta.url));
  const checksum=createHash('sha256').update(mp4).digest('hex');
  const url=new URL('https://example.test/');
  const limit=2*1024*1024;
  for(let offset=0;offset<mp4.length;offset+=limit){
    const data=mp4.subarray(offset,offset+limit);
    const req=Object.assign(Readable.from([data]),{method:'POST',headers:{
      origin:url.origin,'content-type':'video/mp4','content-length':String(data.length),
      'x-video-size':String(mp4.length),'x-video-offset':String(offset),'x-content-sha256':checksum,
    }});
    let status;
    const res={writeHead(code){status=code;return this;},end(){}};
    if(offset===limit){
      const broken=Object.assign(Readable.from([data.subarray(0,64)]),{method:'POST',headers:req.headers});
      await browserTransfer(broken,res,url,rows[1].job,1,'video.mp4',async()=>true);
      assert.equal(status,409);
      let position;
      await browserTransfer({method:'GET'}, {...res,end(body){position=JSON.parse(body);}},
        url,rows[1].job,1,'video.mp4',async()=>true);
      assert.deepEqual(position,{offset,total:mp4.length,checksum});
    }
    if(offset+data.length===mp4.length) rows[1].leaseUntilMs=Date.now()+5000;
    await browserTransfer(req,res,url,rows[1].job,1,'video.mp4',async()=>true);
    assert.equal(status,offset+data.length===mp4.length?202:204);
  }
  assert.equal(rows[1].job.stage,"verifying");
  assert.equal(rows[1].waitingForUpload,undefined);
  assert.ok(rows[1].leaseUntilMs>Date.now()+10000);
  await until(()=>saved.length===1 || rows[1].job.status==='failed');
  assert.equal(saved[0]?.video.renderJobId,'second');
  assert.equal(saved[0].sha256,checksum);
  assert.equal(saved[0].versionId,'verified-version');
  assert.ok(awaitingExport(rows[0].job));
});


test('expired narration releases the project even during a blocked queue poll', async t=>{
  const {renders,rows,jobs}=fixture();
  await renders.enqueue('project','owner','board','key',voice);
  rows[0].leaseUntilMs=Date.now()-1;
  let unblock;
  jobs.findOneAndUpdate=()=>new Promise(resolve=>{unblock=resolve;});
  const stop=renders.start();
  t.after(async()=>{unblock?.(null);await stop();});
  await until(()=>rows[0].job.status==='failed');
  assert.ok(unblock);
  assert.equal(rows[0].claimToken,undefined);
});

test('reloaded browser resumes a cached MP4 without loading the encoder', async t=>{
  const limit=2*1024*1024;
  const data=Buffer.alloc(limit+100);
  const checksum=createHash('sha256').update(data).digest('hex');
  const key='/api/v1/jobs/id/export/1/video.mp4';
  const cache=new Map([[key,new Response(data,{headers:{'X-Expires':String(Date.now()+60000)}})]]);
  globalThis.caches={open:async()=>({keys:async()=>[...cache.keys()],match:async k=>cache.get(k)?.clone(),delete:async k=>cache.delete(k)})};
  t.after(()=>{delete globalThis.caches;});
  const offsets=[];
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    assert.equal(path,key);
    if(!options.method)return Response.json({offset:limit,total:data.length,checksum});
    offsets.push(options.headers['X-Video-Offset']);
    assert.equal(options.body.size,100);
    if(offsets.length===1)throw Error('offline');
    return new Response(null,{status:202});
  });
  const run=()=>mod.exports.runBrowserExport('id',1,new AbortController().signal,()=>{});
  await assert.rejects(run(),/offline/);
  assert.ok(cache.has(key));
  await run();
  assert.deepEqual(offsets,[String(limit),String(limit)]);
  assert.equal(cache.size,0);
});

test('S3 verification requests the saved version even when the current key is deleted', async t=>{
  const {S3Client}=createRequire(import.meta.url)('@aws-sdk/client-s3');
  process.env.TEACHSCENE_S3_BUCKET='test-bucket';
  const media=mod.exports.atlasMedia();
  t.after(()=>{media.close();delete process.env.TEACHSCENE_S3_BUCKET;});
  const sha='aa'.repeat(32);
  let returned='original';
  t.mock.method(S3Client.prototype,'send',async command=>{
    assert.equal(command.input.VersionId,'original');
    return {VersionId:returned,ContentLength:123,ChecksumSHA256:Buffer.from(sha,'hex').toString('base64')};
  });
  const verify=()=>media.verifyRemote('key',123,sha,new AbortController().signal,'original');
  assert.equal(await verify(),'original');
  returned='replacement';
  await assert.rejects(verify(),/Unexpected MP4 version/);
});

test('an inconsistent partial file resets the upload offset for a cached retry', async t=>{
  const root=await mkdtemp(join(tmpdir(),'studio-partial-'));
  const job={id:'partial',attempt:1,status:'running'};
  const unregister=mod.exports.registerUpload(root,job.id,1,()=>{});
  t.after(async()=>{unregister();await rm(root,{recursive:true,force:true});});
  const url=new URL('https://example.test/');
  const limit=2*1024*1024;
  const data=Buffer.alloc(limit+64);
  const checksum=createHash('sha256').update(data).digest('hex');
  let status,position;
  const res={writeHead(code){status=code;return this;},end(body){if(body)position=JSON.parse(body);}};
  const transfer=req=>mod.exports.browserTransfer(req,res,url,job,1,'video.mp4',async()=>true);
  async function send(offset,expected){
    const chunk=data.subarray(offset,offset+limit);
    await transfer(Object.assign(Readable.from([chunk]),{method:'POST',headers:{
      origin:url.origin,'content-type':'video/mp4','content-length':String(chunk.length),
      'x-video-size':String(data.length),'x-video-offset':String(offset),'x-content-sha256':checksum,
    }}));
    assert.equal(status,expected);
  }
  await send(0,204);
  await truncate(join(root,'browser.partial'),100);
  await send(limit,409);
  await transfer({method:'GET'});
  assert.equal(position.offset,0);
  await send(0,204);
  await send(limit,202);
});
