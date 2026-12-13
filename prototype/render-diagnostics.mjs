import {readFileSync} from 'node:fs';

// Never forward raw tool output, which can include URLs, credentials or project content.
export function renderReasons(error) {
  const text = error instanceof Error ? error.message : String(error);
  const tags = [
    [/out of memory|cannot allocate memory|ENOMEM|heap limit|oom.kill/i, 'memory'],
    [/timeout|timed out|time limit/i, 'timeout'],
    [/chrome|chromium|browser|target closed|page crashed|protocol error|puppeteer/i, 'chromium'],
    [/ffmpeg|libx264|avcodec|encoder/i, 'ffmpeg'],
    [/ffprobe/i, 'ffprobe'],
    [/SIGKILL|signal 9/i, 'killed'],
    [/SIGSEGV|segmentation fault/i, 'segfault'],
    [/ENOSPC|no space left/i, 'disk-full'],
    [/ENOENT|not found|cannot find module|couldn't find/i, 'missing-resource'],
    [/EACCES|permission denied|accessdenied/i, 'permission'],
    [/ECONN|fetch failed|socket hang up/i, 'connection'],
    [/webpack|bundle failed/i, 'bundle'],
    [/delayRender/i, 'delay-render'],
    [/sandbox/i, 'sandbox'],
    [/shared librar/i, 'library'],
    [/duration/i, 'duration'],
  ].filter(([pattern]) => pattern.test(text)).map(([, tag]) => tag);
  return tags.length ? tags.join(',') : 'unclassified';
}

export function renderMemory(read = path => readFileSync('/sys/fs/cgroup/' + path, 'utf8')) {
  const result = {serverMiB: Math.round(process.memoryUsage.rss() / 1048576)};
  if (process.platform !== 'linux' && !arguments.length) return result;
  for (const [field, path] of [['usedMiB','memory.current'], ['limitMiB','memory.max'], ['peakMiB','memory.peak']]) {
    try {
      const bytes = Number(read(path));
      if (Number.isFinite(bytes)) result[field] = Math.round(bytes / 1048576);
    } catch { /* Some hosts hide cgroup files. */ }
  }
  try {
    const kills = /^oom_kill (\d+)$/m.exec(read('memory.events'));
    if (kills) result.oomKills = Number(kills[1]);
  } catch { /* Optional cgroup v2 counter. */ }
  return result;
}
