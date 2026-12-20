// Run after npm run build. Only use a temporary database and loopback ports.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const root=await mkdtemp(join(tmpdir(),'teachscene-readiness-'));
const listen=async server=>{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return server.address().port;
};
const stalled=createServer(socket=>{
  // Terminating the deliberately stalled client can reset its TCP connection.
  socket.on('error',error=>{if(error.code!=='ECONNRESET')throw error;});
  socket.resume();
});
const mongoPort=await listen(stalled);
async function probe(storage,expected){
  const reservation=createServer();
  const port=await listen(reservation);
  await new Promise(resolve=>reservation.close(resolve));
  const child=spawn(process.execPath,['dist/server.mjs'],{windowsHide:true,env:{
    PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,HOME:root,LOCALAPPDATA:root,
    TEACHSCENE_PORT:String(port),TEACHSCENE_STORAGE:storage,TEACHSCENE_DB_PATH:join(root,'test.sqlite'),
    MONGODB_DATABASE:'readiness_test',MONGODB_URI:'mongodb://127.0.0.1:'+mongoPort,
  }});
  const closed=once(child,'close');
  const get=(name,method='GET')=>fetch('http://127.0.0.1:'+port+'/api/v1/'+name,{
    method,signal:AbortSignal.timeout(1500),
  });
  try {
    let live;
    for(let i=0;i<80 && child.exitCode===null;i++){
      live=await get('live').catch(()=>undefined);
      if(live) break;
      await delay(50);
    }
    assert.equal(live?.status,200);
    for(const path of ['health','ready']){
      const response=await get(path);
      assert.equal(response.status,expected);
      assert.equal((await response.json()).status,expected===200?'ok':'starting');
      const head=await get(path,'HEAD');
      assert.equal(head.status,expected);
      assert.equal(await head.text(),'');
    }
  } finally {
    if(child.exitCode===null) child.kill('SIGKILL');
    await closed;
  }
}
try {
  await probe('atlas',503);
  await probe('sqlite',200);
  console.log('Readiness and liveness passed with stalled Atlas and initialized SQLite.');
} finally {
  stalled.close();
  await rm(root,{recursive:true,force:true,maxRetries:3});
}
