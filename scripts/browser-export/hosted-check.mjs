import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {EventEmitter} from 'node:events';
import {cp, mkdtemp, readFile, stat} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {verifyVideo} from '../../prototype/media.mjs';

const root = await mkdtemp('artifacts/browser-export/hosted-');
const bundle = async (name,platform) => (await build({entryPoints:['app/'+name+'.ts'],
  bundle:true,platform,format:'esm',write:false})).outputFiles[0].text;
const source = 'data:text/javascript;base64,'+Buffer.from(await bundle('browser-transfer','node')).toString('base64');
Object.assign(process.env,{TEACHSCENE_PUBLIC_ORIGIN:'https://studio.example',TEACHSCENE_STORAGE:'atlas',
  TEACHSCENE_S3_BUCKET:'test-only',TEACHSCENE_BROWSER_EXPORT:'false'});
assert.equal((await import(source+'#rollback')).browserExport,false);
delete process.env.TEACHSCENE_BROWSER_EXPORT;
const bridge = await import(source);
assert.equal(bridge.browserExport,true);
const job = {id:'test',status:'running',stage:'rendering',attempt:1};
const child = new EventEmitter();
child.connected=true;
let commits=0;
child.send=()=>{commits++};
bridge.attachBrowser(child,root,job.id,1);
child.emit('message',{awaitBrowser:true});
await cp('artifacts/browser-export/eclipse/audio',root+'/audio',{recursive:true});
await cp('artifacts/browser-export/eclipse/timeline.json',root+'/timeline.json');
const client = await bundle('browser-export','browser');
const encoder = await readFile('dist/assets/browser-encoder.js');
const server = createServer(async(req,res)=>{
  const url=new URL(req.url,origin);
  if(url.pathname==='/')return res.writeHead(200,{'Content-Type':'text/html'}).end('<html data-browser-export></html>');
  if(url.pathname==='/client.js'||url.pathname==='/assets/browser-encoder.js')
    return res.writeHead(200,{'Content-Type':'text/javascript'}).end(url.pathname==='/client.js'?client:encoder);
  const asset=url.pathname.split('/').at(-1);
  if(!/^(timeline\.json|scene_\d+\.wav|video\.mp4)$/.test(asset))return res.writeHead(404).end();
  await bridge.browserTransfer(req,res,url,job,1,asset,async()=>true);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try {
  const size=2*1024*1024;
  const send=async(offset,length,total)=> (await fetch(origin+'/video.mp4',{method:'POST',body:Buffer.alloc(length),
    headers:{Origin:origin,'Content-Type':'video/mp4','X-Content-SHA256':'0'.repeat(64),
      'X-Video-Offset':String(offset),'X-Video-Size':String(total)}})).status;
  assert.equal(await send(size,50,size+50),409);
  assert.equal(await send(0,size,size+50),204);
  assert.equal(await send(0,100,100),422);
  assert.equal(commits,0);
  browser=await chromium.launch({channel:'chrome'});
  const page=await browser.newPage();
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.goto(origin);
  const uploads=[];
  page.on('response',r=>{if(r.url().endsWith('video.mp4'))uploads.push(r.status())});
  await page.evaluate(async()=>{
    const {runBrowserExport}=await import('/client.js');
    await runBrowserExport('test',1,new AbortController().signal,()=>{});
  });
  assert.ok(uploads.length>1 && uploads.at(-1)===202 && uploads.slice(0,-1).every(n=>n===204));
  assert.equal(commits,1);
  assert.equal(await send(0,100,100),409);
  const file=root+'/rendering.mp4';
  const timeline=JSON.parse(await readFile(root+'/timeline.json'));
  console.log(file,(await stat(file)).size,uploads,await verifyVideo(file,timeline,root,new AbortController().signal));
} finally {
  await browser?.close();
  server.close();
}
