import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {build} from 'esbuild';

const {outputFiles}=await build({entryPoints:['app/storage-config.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const {storageConfig}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));

test('public Studio requires explicit Atlas and S3 even when a disk path is present',()=>{
  const hosted={TEACHSCENE_PUBLIC_ORIGIN:'https://studio.example',TEACHSCENE_MEDIA_DIR:'local'};
  for(const storage of [undefined,'sqlite','unknown']){
    assert.throws(()=>storageConfig({...hosted,TEACHSCENE_STORAGE:storage,TEACHSCENE_S3_BUCKET:'videos'}),/STORAGE=atlas/);
  }
  const atlas={...hosted,TEACHSCENE_STORAGE:'atlas'};
  for(const bucket of [undefined,'','  ']){
    assert.throws(()=>storageConfig({...atlas,TEACHSCENE_S3_BUCKET:bucket}),/S3_BUCKET/);
  }
  assert.deepEqual(storageConfig({...atlas,TEACHSCENE_S3_BUCKET:' videos '}),{storage:'atlas',bucket:'videos'});
});

test('direct Atlas media initialization cannot fall back to hosted disk',async t=>{
  const {outputFiles}=await build({entryPoints:['app/atlas-media.ts'],bundle:true,packages:'external',
    write:false,platform:'node',format:'cjs'});
  const mod={exports:{}};
  new Function('module','require',outputFiles[0].text)(mod,createRequire(import.meta.url));
  const saved=process.env;
  t.after(()=>{process.env=saved;});
  process.env={...saved,TEACHSCENE_PUBLIC_ORIGIN:'https://studio.example',TEACHSCENE_STORAGE:'atlas',
    TEACHSCENE_S3_BUCKET:''};
  assert.throws(()=>mod.exports.atlasMedia(),/S3_BUCKET/);
});

test('loopback Studio retains SQLite and local Atlas media options',()=>{
  assert.equal(storageConfig({}).storage,'sqlite');
  assert.equal(storageConfig({TEACHSCENE_PUBLIC_ORIGIN:' ',TEACHSCENE_STORAGE:'atlas'}).bucket,undefined);
  assert.throws(()=>storageConfig({TEACHSCENE_STORAGE:'unknown'}),/sqlite or atlas/);
});
