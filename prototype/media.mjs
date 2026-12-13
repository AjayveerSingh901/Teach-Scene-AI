import {execFile} from 'node:child_process';
import {existsSync} from 'node:fs';
import {copyFile, unlink} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {bundle} from '@remotion/bundler';
import {renderMedia, selectComposition} from '@remotion/renderer';
import {FPS, WIDTH, HEIGHT} from './timeline.mjs';

const exec = promisify(execFile);
const require = createRequire(import.meta.url);
const entryPoint = fileURLToPath(new URL('./video.jsx', import.meta.url));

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
    '-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file,
  ], {windowsHide: true, signal});
  const {streams, format} = JSON.parse(stdout);
  const video = streams.find((item) => item.codec_type === 'video');
  const audio = streams.find((item) => item.codec_type === 'audio');
  const durationSeconds = Number(format.duration);
  if (video?.codec_name !== 'h264' || video.width !== WIDTH || video.height !== HEIGHT ||
      video.r_frame_rate !== '30/1' || audio?.codec_name !== 'aac' ||
      durationSeconds < 60 || durationSeconds > 120 ||
      Math.abs(durationSeconds - timeline.durationInFrames / FPS) > 2 / FPS) {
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
  await copyFile(baseVideo, stagedSource);
  try {
    const serveUrl = await bundle({entryPoint, publicDir: assetsDir});
    signal?.throwIfAborted();
    const inputProps = {sourceName, kind: timeline.kind ?? 'circuit', durationInFrames: timeline.durationInFrames, patches};
    const composition = await selectComposition({serveUrl, inputProps, id: 'TeachSceneCaptionRevision', browserExecutable, cancelSignal});
    await renderMedia({
      serveUrl, composition, inputProps, codec: 'h264', muted: true, imageFormat: 'png', crf: 16,
      outputLocation: renderedPath, browserExecutable, concurrency: 4, onProgress, cancelSignal,
    });
    await copyVideoAudio(renderedPath, stagedSource, output, signal);
  } finally {
    await Promise.allSettled([unlink(stagedSource), unlink(renderedPath)]);
  }
}

export async function renderVideo(timeline, file, assetsDir, {serveUrl, browserExecutable, onProgress, cancelSignal, signal, onPhase}) {
  onPhase?.("bundle");
  serveUrl ??= await bundle({entryPoint, publicDir: assetsDir});
  signal?.throwIfAborted();
  onPhase?.("select-composition");
  const inputProps = {timeline};
  const composition = await selectComposition({serveUrl, inputProps, id: timeline.kind === 'custom' ? 'TeachSceneCustom' : 'TeachSceneCircuit', browserExecutable, cancelSignal});
  onPhase?.("encode");
  await renderMedia({
    serveUrl, composition, inputProps, codec: 'h264', audioCodec: 'aac',
    outputLocation: file, browserExecutable, concurrency: process.env.TEACHSCENE_PUBLIC_ORIGIN ? 1 : 4, onProgress, cancelSignal,
  });
  return serveUrl;
}
