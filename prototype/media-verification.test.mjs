import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir, mkdtemp, readdir, rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {renderVideo, renderCaptionVideo, verifyVideo} from './media.mjs';

const demo = fileURLToPath(new URL('../app/media/circuit-demo.mp4', import.meta.url));
const timeline = {kind: 'custom', durationInFrames: 3286};
const ffmpeg = process.env.TEACHSCENE_FFMPEG_PATH || (process.platform === 'win32' && process.arch === 'x64'
  ? join(dirname(createRequire(import.meta.url).resolve('@remotion/compositor-win32-x64-msvc')), 'ffmpeg.exe')
  : 'ffmpeg');

test('verification accepts the complete demo with normal AAC padding', async () => {
  await verifyVideo(demo, timeline);
});

for (const track of ['audio', 'video']) {
  for (const [issue, flags] of [['truncated', ['-t', '1']], ['delayed', ['-itsoffset', '1', '-t', '108.53']]]) {
    test(`verification rejects a ${issue} ${track} track in a full-length MP4`, async t => {
      const dir = await mkdtemp(join(tmpdir(), 'teachscene-tracks-'));
      t.after(() => rm(dir, {recursive: true, force: true}));
      const file = join(dir, 'fixture.mp4');
      execFileSync(ffmpeg, ['-v', 'error', '-i', demo, ...flags, '-i', demo,
        '-map', track === 'video' ? '1:v' : '0:v', '-map', track === 'audio' ? '1:a' : '0:a',
        '-c', 'copy', file], {windowsHide: true});
      await assert.rejects(verifyVideo(file, timeline), /expected media profile/);
    });
  }
}

test('prebuilt composition staging is cleaned on cancellation and failed copies', async t=>{
  const root=await mkdtemp(join(tmpdir(),'bundle-test-'));
  const assets=join(root,'assets');
  const source=join(root,'source');
  const previous=process.env.TEACHSCENE_VIDEO_BUNDLE;
  t.after(async()=>{
    if(previous===undefined)delete process.env.TEACHSCENE_VIDEO_BUNDLE;
    else process.env.TEACHSCENE_VIDEO_BUNDLE=previous;
    await rm(root,{recursive:true,force:true});
  });
  await mkdir(assets);
  await mkdir(source);
  const options={signal:AbortSignal.abort()};
  const output=join(root,'out.mp4');
  process.env.TEACHSCENE_VIDEO_BUNDLE=source;
  await assert.rejects(renderVideo(timeline,output,assets,options),{name:'AbortError'});
  await assert.rejects(renderCaptionVideo(demo,timeline,[],output,assets,options),{name:'AbortError'});
  process.env.TEACHSCENE_VIDEO_BUNDLE=join(root,'missing');
  await assert.rejects(renderVideo(timeline,output,assets,options),{code:'ENOENT'});
  assert.deepEqual((await readdir(root)).sort(),['assets','source']);
  assert.deepEqual(await readdir(assets),[]);
});
