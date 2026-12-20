import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import * as aws from '@aws-sdk/client-s3';

const {outputFiles}=await build({entryPoints:['app/atlas-media.ts'],bundle:true,packages:'external',
  write:false,platform:'node',format:'cjs'});
const require=createRequire(import.meta.url);

// Keep real request signing and XML parsing, but isolate endpoint and credentials.
function mediaFor(options) {
  class LocalClient extends aws.S3Client {
    constructor(config) {
      super({...config,forcePathStyle:true,maxAttempts:1,...options});
    }
  }
  const mod={exports:{}};
  new Function('module','require',outputFiles[0].text)(mod,name=>name==='@aws-sdk/client-s3'
    ? {...aws,S3Client:LocalClient} : require(name));
  return mod.exports.atlasMedia();
}

test('S3 readiness requires a region, usable credentials and enabled versioning',async t=>{
  const original=process.env;
  process.env={TEACHSCENE_PUBLIC_ORIGIN:'https://studio.example',TEACHSCENE_STORAGE:'atlas',
    TEACHSCENE_S3_BUCKET:'video-test',AWS_EC2_METADATA_DISABLED:'true',
    AWS_CONFIG_FILE:'artifacts/unused-aws-config',AWS_SHARED_CREDENTIALS_FILE:'artifacts/unused-aws-credentials'};
  t.after(()=>{process.env=original;});
  let status='Enabled',denied=false;
  const requests=[];
  const server=createServer((req,res)=>{
    requests.push({method:req.method,url:req.url,signed:Boolean(req.headers.authorization)});
    res.writeHead(denied?403:200,{'Content-Type':'application/xml'});
    res.end(denied?'<Error><Code>AccessDenied</Code></Error>':
      '<VersioningConfiguration>'+(status?'<Status>'+status+'</Status>':'')+'</VersioningConfiguration>');
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const endpoint='http://127.0.0.1:'+server.address().port;
  const credentials={accessKeyId:'local',secretAccessKey:'test-only'};
  const missing=mediaFor({endpoint,credentials});
  const region='us-east-1';
  const unavailable=mediaFor({endpoint,region,credentials:async()=>{throw Error('Missing test credentials');}});
  const media=mediaFor({endpoint,region,credentials});
  t.after(()=>{missing.close();unavailable.close();media.close();});
  await assert.rejects(missing.checkReady(),/region/i);
  await assert.rejects(unavailable.checkReady(),/credentials/i);
  assert.equal(requests.length,0);
  await Promise.all([media.checkReady(),media.checkReady()]);
  assert.equal(requests.length,1);
  for(status of ['Suspended','']) await assert.rejects(media.checkReady(),/versioning/);
  status='Enabled';
  denied=true;
  await assert.rejects(media.checkReady(),/s3:GetBucketVersioning/);
  denied=false;
  await media.checkReady();
  assert.equal(requests.length,5);
  for(const request of requests){
    assert.equal(request.method,'GET');
    assert.ok(request.signed);
    const url=new URL(request.url,endpoint);
    assert.equal(url.pathname.replace(/\/$/,''),'/video-test');
    assert.ok(url.searchParams.has('versioning'));
  }
});
