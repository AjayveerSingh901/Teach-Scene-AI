import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {mkdir} from 'node:fs/promises';

const root = 'artifacts/browser-export';
const url = 'http://127.0.0.1:' + (process.env.BROWSER_EXPORT_PORT || '32652') + '/';
const browser = await chromium.launch({channel:'chrome', headless:true});
try {
  const page = await browser.newPage({acceptDownloads:true});
  await mkdir(root, {recursive:true});
  // Keep QA on loopback, including when testing without network access.
  await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  page.setDefaultTimeout(30000);
  await page.goto(url);
  console.log('Chrome', browser.version());
  const status = page.locator('#status');
  const player = page.locator('#player');
  const start = () => page.click('#start');

  async function exportLesson(lesson, width, length) {
    await page.selectOption('#lesson', lesson);
    await page.selectOption('#width', String(width));
    await page.selectOption('#length', length);
    await start();
    await page.waitForFunction(() => !document.querySelector('#start').disabled, null, {timeout:600000});
    const message = await status.textContent();
    assert.match(message, /^Ready ·/, message);
    const downloaded = page.waitForEvent('download');
    await page.click('#dl');
    const file = await downloaded;
    await file.saveAs(root + '/' + file.suggestedFilename());
    const media = await player.evaluate(async video => {
      video.muted = true;
      await video.play();
      await new Promise((resolve,reject) => {
        video.onseeked = resolve;
        video.onerror = reject;
        video.currentTime = video.duration * 0.8;
      });
      video.pause();
      return [video.videoWidth, video.videoHeight, video.duration];
    });
    assert.deepEqual(media.slice(0,2), [width,width*16/9]);
    const timeline = await page.evaluate(async lesson => (await fetch('/'+lesson+'/timeline.json')).json(), lesson);
    const duration = length === 'short' ? 3 : timeline.durationInFrames/30;
    assert.ok(Math.abs(media[2]-duration)<2/30);
    console.log(file.suggestedFilename(), message, media);
    if (length === 'full') {
      const alignment = await player.evaluate(checkAudio, {lesson, scenes:timeline.scenes});
      console.log('Audio match per scene', alignment);
      for (const {lagMs, correlation} of alignment) {
        assert.ok(correlation > 0.9 && Math.abs(lagMs) < 34);
      }
    }
  }

  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({width:1280,height:880});
  await exportLesson('eclipse',1080,'short');
  await exportLesson('lift',720,'short');
  const previous = await player.getAttribute('src');
  await page.selectOption('#length','full');
  await start();
  await page.waitForFunction(() => document.querySelector('progress').value > 0);
  await page.click('#cancel');
  await page.waitForFunction(() => !document.querySelector('#start').disabled);
  assert.match(await status.textContent(), /cancelled/);
  assert.equal(await player.getAttribute('src'),previous);
  await page.evaluate(() => Object.defineProperty(window,'VideoEncoder',{value:undefined,configurable:true}));
  await start();
  await page.waitForFunction(() => !document.querySelector('#start').disabled);
  assert.match(await status.textContent(), /WebCodecs unavailable/);
  await page.reload();
  await start();
  await page.waitForFunction(() => document.querySelector('progress').value > 0);
  page.once('dialog', dialog => dialog.accept());
  await page.reload();
  assert.match(await status.textContent(), /Ready to render/);
  if (!process.argv.includes('--quick')) {
    for (const name of ['eclipse','lift']) {
      for (const width of [1080,720]) await exportLesson(name,width,'full');
    }
  }
} finally {
  await browser.close();
}

// Compare decoded AAC with each narration WAV in 5 ms windows, allowing ±200 ms lag.
async function checkAudio(video, {lesson, scenes}) {
  const context = new OfflineAudioContext(1,1,24000);
  async function envelope(url) {
    const buffer = await (await fetch(url)).arrayBuffer();
    const pcm = (await context.decodeAudioData(buffer)).getChannelData(0);
    const result = [];
    for (let i=0; i+120<=pcm.length; i+=120) {
      let energy = 0;
      for (let j=i; j<i+120; j++) energy += pcm[j]**2;
      result.push(Math.sqrt(energy/120));
    }
    return result;
  }
  const track = await envelope(video.src);
  const matches = [];
  for (const scene of scenes) {
    const wav = await envelope('/'+lesson+'/audio/'+scene.asset);
    const start = Math.round(scene.startFrame*200/30);
    let best = {lagMs:null,correlation:0};
    for (let shift=-40; shift<=40; shift++) {
      let xx=0, yy=0, xy=0;
      for (let i=40; i<wav.length-41; i++) {
        const x=wav[i], y=track[start+i+shift];
        xx+=x*x; yy+=y*y; xy+=x*y;
      }
      const correlation = xy / Math.sqrt(xx*yy);
      if (correlation>best.correlation) best={lagMs:shift*5,correlation};
    }
    matches.push(best);
  }
  return matches;
}
