import {execFile} from 'node:child_process';
import {existsSync} from 'node:fs';
import {copyFile, cp, mkdtemp, rm, unlink} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {renderMedia, selectComposition} from '@remotion/renderer';
import {FPS, WIDTH, HEIGHT} from './timeline.mjs';

const exec = promisify(execFile);
const require = createRequire(import.meta.url);
const entryPoint = fileURLToPath(new URL('./video.jsx', import.meta.url));

async function prepareBundle(assetsDir, staged, onPhase) {
  const source = process.env.TEACHSCENE_VIDEO_BUNDLE;
  if (!source) {
    onPhase?.('bundle');
    const {bundle} = await import('@remotion/bundler');
    return bundle({entryPoint, publicDir: assetsDir});
  }
  onPhase?.('stage-assets');
  const target = await mkdtemp(join(dirname(assetsDir), 'composition-'));
  staged.path = target;
  await cp(source, target, {recursive: true});
  await cp(assetsDir, join(target, 'public'), {recursive: true});
  return target;
}

async function removeBundle(staged) {
  if (staged.path) await rm(staged.path, {recursive: true, force: true, maxRetries: 3});
}

const hostedOptions = process.env.TEACHSCENE_VIDEO_BUNDLE
  ? {concurrency: 1, disallowParallelEncoding: true, x264Preset: 'veryfast', timeoutInMilliseconds: 120000}
  : {};

function mediaTool(name) {
  const override = process.env[name === 'ffprobe' ? 'TEACHSCENE_FFPROBE_PATH' : 'TEACHSCENE_FFMPEG_PATH'];
  if (override) return override;
  return process.platform === 'win32' && process.arch === 'x64'
    ? join(dirname(require.resolve('@remotion/compositor-win32-x64-msvc')), name + '.exe')
    : name;
}

export function browserPath() {
  return [
    process.env.REMOTION_BROWSER_EXECUTABLE,
    process.env.ProgramFiles && join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    process.env['ProgramFiles(x86)'] && join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ].find((path) => path && existsSync(path)) ?? null;
}

export async function verifyVideo(file, timeline, output, signal) {
  const {stdout} = await exec(mediaTool('ffprobe'), [
    '-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov', '-print_format', 'json', '-show_streams', '-show_format', file,
  ], {windowsHide: true, signal});
  const {streams, format} = JSON.parse(stdout);
  const video = streams.find((item) => item.codec_type === 'video');
  const audio = streams.find((item) => item.codec_type === 'audio');
  const durationSeconds = Number(format.duration);
  const expected = timeline.durationInFrames / FPS;
  const tolerance = 2 / FPS;
  // The container can run to the end even when one stream starts late or stops early.
  function coversTimeline(stream) {
    const start = Number.parseFloat(stream.start_time);
    const duration = Number.parseFloat(stream.duration);
    return Number.isFinite(start) && Number.isFinite(duration) &&
      Math.abs(start) <= tolerance && Math.abs(duration - expected) <= tolerance &&
      Math.abs(start + duration - expected) <= tolerance;
  }
  if (streams.length !== 2 || video?.codec_name !== 'h264' || video.width !== WIDTH || video.height !== HEIGHT ||
      video.r_frame_rate !== '30/1' || audio?.codec_name !== 'aac' ||
      !Number.isFinite(durationSeconds) || durationSeconds < 60 || durationSeconds > 120 ||
      Math.abs(durationSeconds - expected) > tolerance || !coversTimeline(video) || !coversTimeline(audio)) {
    throw new Error('Encoded video did not match the expected media profile.');
  }

  if (timeline.kind === 'custom') {
    return {durationSeconds, width: video.width, height: video.height, fps: FPS,
      codecs: {video: video.codec_name, audio: audio.codec_name}, cueSamples: []};
  }

  const close = timeline.scenes.find((scene) => scene.mode === 'close');
  const ffmpeg = mediaTool('ffmpeg');
  const cueSamples = [];
  for (const [label, frame] of [
    ['before-switch', close.cueFrame - 1], ['switch-cue', close.cueFrame], ['switch-closed', close.cueFrame + 12],
  ]) {
    await exec(ffmpeg, [
      '-v', 'error', '-y', '-ss', ((frame - 0.25) / FPS).toFixed(6), '-i', file,
      '-frames:v', '1', '-update', '1', join(output, label + '.png'),
    ], {windowsHide: true, signal});
    const {stdout: rgb} = await exec(ffmpeg, [
      '-v', 'error', '-i', join(output, label + '.png'),
      '-vf', 'crop=2:2:224:720,scale=1:1', '-pix_fmt', 'rgb24', '-c:v', 'rawvideo', '-f', 'image2pipe', '-',
    ], {encoding: 'buffer', windowsHide: true, signal});
    if (rgb.length !== 3) throw new Error('Could not inspect the switch wire color.');
    cueSamples.push({label, frame, rgb: [...rgb], energized: rgb[1] - rgb[0] > 60 && rgb[1] > 180});
  }
  if (cueSamples[0].energized || !cueSamples[1].energized || !cueSamples[2].energized) {
    throw new Error('The decoded video did not energize the circuit on the switch cue frame.');
  }
  return {durationSeconds, width: video.width, height: video.height, fps: FPS,
    codecs: {video: video.codec_name, audio: audio.codec_name}, cueSamples};
}

export async function copyVideoAudio(silentVideo, baseVideo, output, signal) {
  await exec(mediaTool('ffmpeg'), [
    '-v', 'error', '-y', '-i', silentVideo, '-i', baseVideo,
    '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-movflags', '+faststart', output,
  ], {windowsHide: true, signal});
}

export async function renderCaptionVideo(baseVideo, timeline, patches, output, assetsDir, {browserExecutable, onProgress, cancelSignal, signal}) {
  const sourceName = 'base.mp4';
  const stagedSource = join(assetsDir, sourceName);
  const renderedPath = join(dirname(output), 'video-only.mp4');
  const staged = {};
  await copyFile(baseVideo, stagedSource);
  try {
    const serveUrl = await prepareBundle(assetsDir, staged);
    signal?.throwIfAborted();
    const inputProps = {sourceName, kind: timeline.kind ?? 'circuit', durationInFrames: timeline.durationInFrames, patches};
    const composition = await selectComposition({serveUrl, inputProps, id: 'TeachSceneCaptionRevision', browserExecutable, cancelSignal, timeoutInMilliseconds: hostedOptions.timeoutInMilliseconds});
    await renderMedia({
      serveUrl, composition, inputProps, codec: 'h264', muted: true, imageFormat: 'png', crf: 16,
      outputLocation: renderedPath, browserExecutable, concurrency: 4, ...hostedOptions, onProgress, cancelSignal,
    });
    await copyVideoAudio(renderedPath, stagedSource, output, signal);
  } finally {
    await Promise.allSettled([unlink(stagedSource), unlink(renderedPath)]);
    await removeBundle(staged);
  }
}

export async function renderVideo(timeline, file, assetsDir, {serveUrl, browserExecutable, onProgress, cancelSignal, signal, onPhase}) {
  const staged = {};
  try {
    serveUrl ??= await prepareBundle(assetsDir, staged, onPhase);
    signal?.throwIfAborted();
    onPhase?.("select-composition");
    const inputProps = {timeline};
    const composition = await selectComposition({serveUrl, inputProps, id: timeline.kind === 'custom' ? 'TeachSceneCustom' : 'TeachSceneCircuit', browserExecutable, cancelSignal, timeoutInMilliseconds: hostedOptions.timeoutInMilliseconds});
    onPhase?.("encode");
    await renderMedia({
      serveUrl, composition, inputProps, codec: 'h264', audioCodec: 'aac',
      outputLocation: file, browserExecutable, concurrency: process.env.TEACHSCENE_PUBLIC_ORIGIN ? 1 : 4, ...hostedOptions, onProgress, cancelSignal,
    });
    return staged.path ? undefined : serveUrl;
  } finally {
    await removeBundle(staged);
  }
}
