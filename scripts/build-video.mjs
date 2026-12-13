import {bundle} from '@remotion/bundler';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';

// Build only shared code. Individual jobs supply their own audio at runtime.
const publicDir = resolve('dist/empty-media');
await mkdir(publicDir, {recursive: true});
await bundle({entryPoint: resolve('prototype/video.jsx'), outDir: resolve('dist/video-bundle'), publicDir});
