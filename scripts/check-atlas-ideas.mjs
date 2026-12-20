// Run with node scripts/check-atlas-ideas.mjs. Requires mongod on PATH.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp, rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {build} from 'esbuild';
import {MongoClient} from 'mongodb';

const {outputFiles}=await build({stdin:{contents:`
  export * from './app/atlas-workspace.ts';
  export * from './app/project-routes.ts';`,resolveDir:process.cwd()},
  bundle:true,platform:'node',format:'cjs',packages:'external',write:false,
  define:{'import.meta.url':JSON.stringify(import.meta.url)}});
const mod={exports:{}};
new Function('module','require',outputFiles[0].text)(mod,createRequire(import.meta.url));
const {openAtlasWorkspace, projectApi}=mod.exports;
const server=createServer();
server.listen(0,'127.0.0.1');
await once(server,'listening');
const port=server.address().port;
await new Promise(resolve=>server.close(resolve));
const root=await mkdtemp(join(tmpdir(),'teachscene-ideas-'));
const mongo=spawn('mongod',['--dbpath',root,'--bind_ip','127.0.0.1','--port',String(port),'--replSet','ideas'],
  {windowsHide:true,stdio:'ignore'});
const closed=once(mongo,'close');
const host='127.0.0.1:'+port;
const uri='mongodb://'+host;
const client=new MongoClient(uri+'/?directConnection=true',{serverSelectionTimeoutMS:10000});
let studio,stop;
try {
  await client.connect();
  const admin=client.db('admin');
  assert.equal((await admin.command({getCmdLineOpts:1})).parsed.storage.dbPath,root);
  await admin.command({replSetInitiate:{_id:'ideas',members:[{_id:0,host}]}});
  for(let i=0;i<100 && !(await admin.command({hello:1})).isWritablePrimary;i++)await delay(100);
  Object.assign(process.env,{MONGODB_URI:uri+'/?replicaSet=ideas',MONGODB_DATABASE:'studio_test',GEMINI_API_KEY:'mock'});
  if(process.argv.includes('--readiness')){
    // Exercise the built server using the local replica set and a signed,
    // loopback-only S3 probe. Do not load any development AWS configuration.
    let enabled=true;
    const bucket=createServer((req,res)=>{
      if(req.method!=='GET'||!req.headers.authorization||!req.url.includes('versioning')){
        res.writeHead(403).end();
        return;
      }
      res.writeHead(200,{'content-type':'application/xml'});
      res.end('<VersioningConfiguration><Status>'+(enabled?'Enabled':'Suspended')+'</Status></VersioningConfiguration>');
    });
    bucket.listen(0,'127.0.0.1');
    await once(bucket,'listening');
    const bind=createServer();
    bind.listen(0,'127.0.0.1');
    await once(bind,'listening');
    const appPort=bind.address().port;
    await new Promise(resolve=>bind.close(resolve));
    const app=spawn(process.execPath,['dist/server.mjs'],{windowsHide:true,env:{
      PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,HOME:root,LOCALAPPDATA:root,
      MONGODB_URI:process.env.MONGODB_URI,MONGODB_DATABASE:'readiness_test',
      TEACHSCENE_STORAGE:'atlas',TEACHSCENE_PORT:String(appPort),TEACHSCENE_S3_BUCKET:'video-test',
      AWS_REGION:'us-east-1',AWS_ACCESS_KEY_ID:'local',AWS_SECRET_ACCESS_KEY:'test-only',
      AWS_ENDPOINT_URL_S3:'http://127.0.0.1:'+bucket.address().port,AWS_EC2_METADATA_DISABLED:'true',
    }});
    const stopped=once(app,'close');
    const status=async path=>(await fetch('http://127.0.0.1:'+appPort+'/api/v1/'+path,
      {signal:AbortSignal.timeout(6000)})).status;
    try {
      await Promise.race([once(app.stdout,'data',{signal:AbortSignal.timeout(15000)}),
        stopped.then(()=>{throw Error('Readiness server exited early');})]);
      assert.equal(await status('ready'),200);
      enabled=false;
      assert.equal(await status('ready'),503);
      assert.equal(await status('health'),503);
      assert.equal(await status('live'),200);
      enabled=true;
      assert.equal(await status('ready'),200);
      console.log('S3 readiness failure and recovery passed with local Atlas.');
    } finally {
      if(app.exitCode===null)app.kill('SIGKILL');
      await stopped;
      bucket.close();
    }
  }
  const db=client.db('studio_test');
  studio=await openAtlasWorkspace();
  const posts=db.collection('instagram_posts');
  await posts.insertOne({_id:'late',id:'late',owner_id:'owner',video_id:'test',status:'published',
    destination_id:'demo',media_id:'789',next_check_ms:0,claim_token:null});
  const pendingLink=await studio.instagram.claimNext();
  assert.equal(pendingLink.id,'late');
  assert.equal(await studio.instagram.removeHistory('late','owner','test'),true);
  await studio.instagram.transition(pendingLink,'published',{next:Date.now()});
  assert.equal((await studio.instagram.getPost('late')).next_check_ms,null);
  await posts.updateOne({_id:'late'},{$set:{next_check_ms:0}});
  assert.equal(await studio.instagram.claimNext(),undefined);
  const api=projectApi(studio);
  server.on('request',(req,res)=>api(req,res,new URL(req.url,origin),req.headers.account));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const request=fetch;
  const prompts=[];
  globalThis.fetch=async(url,options)=>{
    const prompt=JSON.parse(options.body).contents[0].parts[0].text;
    prompts.push(JSON.parse(prompt.split('\n').at(-1)));
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({text:'Try a wave analogy.'})}]}}]});
  };
  async function call(path,code=200,body,key=randomUUID(),account='owner'){
    const response=await request(origin+'/api/v1/'+path,{method:body?'POST':'GET',
      headers:{origin,account,'content-type':'application/json','idempotency-key':key},body:JSON.stringify(body)});
    const result=await response.json();
    assert.equal(response.status,code,JSON.stringify(result));
    return result;
  }
  const draft={title:'Ocean',input:{kind:'topic',text:'Ocean'},notes:'old notes'};
  const source=JSON.parse((await studio.create('owner',draft,'source')).json);
  const id=randomUUID(),video=randomUUID();
  const board={id,projectId:source.id,title:'Water cycle',scenes:['diagram','process','comparison','diagram'].map(type=>({visual:{type}}))};
  await db.collection('storyboard_versions').insertOne({_id:id,projectId:source.id,board});
  await db.collection('video_versions').insertOne({_id:video,video:{projectId:source.id,storyboardVersionId:id}});
  await db.collection('projects').updateOne({_id:source.id},{$set:{latestVideoId:video}});
  const beats=['introduce','demonstrate','compare','recap'];
  const formats=await call('explainer-formats');
  assert.equal(formats.items[0].title,board.title);
  assert.deepEqual(formats.items[0].beats,beats);
  assert.deepEqual((await call('explainer-formats',200,undefined,'k','other')).items,[]);
  await assert.rejects(studio.create('other',{...draft,formatSourceStoryboardVersionId:id},'bad'),{code:'INVALID_FORMAT_SOURCE'});
  await studio.saveTemplateSettings('owner',id);
  const target=JSON.parse((await studio.create('owner',draft,'target',true)).json);
  assert.equal(target.title,'Ocean');
  assert.deepEqual(target.format.beats,beats);
  assert.notEqual(target.ideaToolsAvailable,false);
  const path='projects/'+target.id+'/planning-messages';
  const body={message:'How to begin?',baseDraftRevision:1,idea:{title:'Currents',explanation:''}};
  await call(path,404,body,'foreign','other');
  const [a,b]=await Promise.all([call(path,202,body,'retry'),call(path,202,body,'retry')]);
  assert.equal(a.id,b.id);
  await call(path,409,body,'busy');
  assert.equal(await studio.deleteProject(target.id,'owner'),'busy');
  const respond=globalThis.fetch;
  let duringPlanning;
  globalThis.fetch=async(...args)=>{
    duringPlanning=await studio.deleteProject(target.id,'owner');
    return respond(...args);
  };
  stop=studio.planning.start();
  async function completed(job){
    for(let i=0;i<60;i++){
      const result=await call('jobs/'+job.id);
      if(result.status==='succeeded')return;
      assert.notEqual(result.status,'failed');
      await delay(100);
    }
    assert.fail('Planning timed out');
  }
  await completed(a);
  globalThis.fetch=respond;
  assert.equal(duringPlanning,'busy');
  assert.equal(prompts[0].currentIdea.notes,'');
  assert.equal(prompts[0].currentIdea.title,'Currents');
  assert.deepEqual(prompts[0].teachingBeats,beats);
  await call('jobs/'+a.id,404,undefined,'k','other');
  await studio.saveDraft(target.id,'owner',1,{title:'New title'});
  await call(path,409,body);
  await completed(await call(path,202,{...body,baseDraftRevision:2,message:'More?'}));
  assert.equal(prompts[1].conversation[0].answer,'Try a wave analogy.');
  assert.equal((await call(path)).items.length,4);
  assert.deepEqual((await call('projects/'+target.id)).format.beats,beats);
  const blank=await studio.saveDraft(target.id,'owner',2,{formatSourceStoryboardVersionId:null});
  assert.equal(blank.project.format,null);
  const restored=await studio.saveDraft(target.id,'owner',3,{formatSourceStoryboardVersionId:id});
  assert.deepEqual(restored.project.format.beats,beats);
  await studio.ping();
  const projects=db.collection('projects'), jobs=db.collection('render_jobs');
  const projectId=JSON.parse((await studio.create('owner',{...draft,title:'Queue check'},'queue')).json).id;
  const boardId=randomUUID(), jobId=randomUUID();
  const job={id:jobId,projectId,attempt:1,type:'render',status:'running',stage:'narrating',
    browserVoice:'af_heart',input:{storyboardVersionId:boardId}};
  await db.collection('storyboard_versions').insertOne({_id:boardId,projectId,
    board:{id:boardId,projectId,scenes:[{title:'Test',narration:'Water flows.'}]}});
  await jobs.insertOne({_id:jobId,job,nextChunk:0,audioBytes:0,claimToken:'speech'});
  await projects.updateOne({_id:projectId},{$set:{latestRenderId:jobId,displayStage:'rendering',activeRenderId:'other'}});
  const chunk={index:0,pcm:Buffer.alloc(4800)};
  await assert.rejects(studio.renders.speech(job,1,chunk),/project claim/);
  const rolledBack=await jobs.findOne({_id:jobId});
  assert.equal(rolledBack.nextChunk,0);
  assert.equal(rolledBack.audio,undefined);
  assert.equal(rolledBack.job.status,'running');
  await projects.updateOne({_id:projectId},{$set:{activeRenderId:jobId}});
  assert.equal((await call('projects?status=rendering')).items[0].id,projectId);
  // Commit the final chunk between the project read and the job lookup.
  // The in-flight page must still describe the pre-commit state.
  const listJobs=studio.renders.listJobs;
  studio.renders.listJobs=async (...args)=>{
    studio.renders.listJobs=listJobs;
    assert.deepEqual(await studio.renders.speech(job,1,chunk),{accepted:true});
    return listJobs(...args);
  };
  const during=await call('projects?status=rendering');
  assert.equal(during.total,1);
  assert.equal(during.items[0].stage,'rendering');
  assert.equal(during.items[0].recentJobStatus,'running');
  assert.equal(during.items[0].renderStage,'narrating');
  assert.equal(await studio.renders.speech(job,1,chunk),undefined);
  assert.equal((await jobs.findOne({_id:jobId})).audio.length,1);
  assert.equal((await call('projects?status=rendering')).total,0);
  const queued=(await call('projects?status=queued')).items[0];
  assert.equal(queued.id,projectId);
  assert.equal(queued.renderStage,'queued');
  assert.equal(queued.recentJobStatus,'queued');
  console.log('Atlas final speech handoff, rollback and library filters passed.');
  if(process.argv.includes('--chrome')){
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({channel:'chrome',headless:true});
    try {
      const page=await browser.newPage({extraHTTPHeaders:{account:'owner'}});
      page.setDefaultTimeout(8000);
      const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
        import {createRoot} from 'react-dom/client';
        import {IdeaTools} from './app/idea-tools.tsx';
        window.SpeechRecognition=class {
          start(){ this.onstart();this.onresult({results:[[{transcript:'Explain tides'}]]});this.onend(); }
          abort(){}
        };
        createRoot(document.getElementById('panel')).render(<IdeaTools
          projectUrl="/api/v1/projects/${target.id}" revision={4} idea={{title:'Tides',explanation:''}}
          format={null} onChoose={choice=>document.title=choice.title} />);`},
        bundle:true,jsx:'automatic',write:false});
      await page.route(origin+'/',route=>route.fulfill({contentType:'text/html',body:'<div id="panel"></div>'}));
      await page.goto(origin);
      await page.addScriptTag({content:bundle.outputFiles[0].text});
      await page.getByText('More?',{exact:true}).waitFor();
      await page.getByRole('button',{name:/Dictate/}).click();
      assert.equal(await page.locator('textarea').inputValue(),'Explain tides');
      await page.getByRole('button',{name:'Send'}).click();
      await page.getByText('Explain tides',{exact:true}).waitFor();
      await page.getByText('Try a wave analogy.',{exact:true}).nth(2).waitFor();
      await page.getByRole('tab',{name:'Use a format'}).click();
      await page.getByText('Water cycle',{exact:true}).click();
      assert.equal(await page.title(),'Water cycle');
      console.log('Chrome panel passed with simulated dictation.');
      const library=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
        import {createRoot} from 'react-dom/client';
        import {MyVideos} from './app/my-videos.tsx';
        createRoot(document.getElementById('panel')).render(<MyVideos/>);`},
        bundle:true,jsx:'automatic',write:false});
      // Keep the active job on the second page and exercise real API cursors.
      for(let i=0;i<20;i++) await studio.create('owner',{...draft,title:'Filler '+i},'filler'+i);
      await page.goto(origin);
      await page.addScriptTag({content:library.outputFiles[0].text});
      await page.getByRole('button',{name:'Load more'}).click();
      const card=page.locator('.library-card').filter({hasText:'Queue check'});
      await card.getByText('Render queued',{exact:true}).waitFor();
      await jobs.updateOne({_id:jobId},{$set:{'job.status':'succeeded','job.stage':'ready'}});
      await projects.updateOne({_id:projectId},{$set:{displayStage:'ready'},$unset:{activeRenderId:''}});
      await card.getByText('Video ready',{exact:true}).waitFor({timeout:12000});
      assert.equal(await page.locator('.library-card').count(),23);
      await projects.updateOne({_id:projectId},{$set:{title:'Renamed elsewhere'}});
      await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
      await page.getByText('Renamed elsewhere',{exact:true}).waitFor();
      console.log('Chrome library polling, pagination and focus refresh passed.');
    } finally {await browser.close();}
  }
  await studio.deleteProject(source.id,'owner');
  assert.equal((await call('explainer-formats')).items.length,0);
  assert.equal((await studio.templateSettings('owner')).defaultFormat,null);
  assert.deepEqual((await call('projects/'+target.id)).format.beats,beats);
  assert.equal(await studio.deleteProject(target.id,'owner'),'deleted');
  console.log('Atlas planning and formats passed with local MongoDB and simulated Gemini.');
  if(process.argv.includes('--export')){
    // Reuse this disposable replica set instead of a configured Atlas account.
    const child=spawn(process.execPath,['scripts/browser-export/studio-check.mjs','--atlas'],{
      windowsHide:true,stdio:'inherit',env:{...process.env,MONGODB_URI:uri+'/?replicaSet=ideas',MONGODB_DATABASE:'studio_test'},
    });
    const [code]=await once(child,'close');
    assert.equal(code,0,'Local Atlas browser export failed');
  }
} finally {
  server.close();
  await stop?.();
  await studio?.close();
  await client.close();
  mongo.kill();
  await closed;
  await rm(root,{recursive:true,force:true,maxRetries:3});
}
