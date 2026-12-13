import test from 'node:test';
import assert from 'node:assert/strict';
import {renderReasons, renderMemory} from './render-diagnostics.mjs';

test('render diagnostics use fixed labels without leaking input or signed URLs', () => {
  assert.equal(renderReasons(Error('Chrome timed out on https://private/?key=xyz')), 'timeout,chromium');
  assert.equal(renderReasons('FFmpeg exited SIGKILL: secret'), 'ffmpeg,killed');
  assert.equal(renderReasons('private narration'), 'unclassified');
  assert.equal(renderReasons('heap out of memory'), 'memory');
});

test('render memory tolerates missing counters and distinguishes container and server', () => {
  const m = renderMemory(path => ({'memory.current':'104857600', 'memory.max':'max', 'memory.events':'oom 4\noom_kill 2'}[path]));
  assert.equal(m.usedMiB, 100);
  assert.equal(m.oomKills, 2);
  assert.equal(m.limitMiB, undefined);
  assert.ok(renderMemory(() => {throw Error()}).serverMiB > 0);
});
