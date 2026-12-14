import {encode} from '../../app/browser-encoder.jsx';
const el = id => document.getElementById(id);
const status = text => el('status').textContent = text;
const controls = [...document.querySelectorAll('select,#start')];
let active;
let download;
async function render() {
  if (active) return;
  const controller = new AbortController();
  active = controller;
  const {signal} = controller;
  controls.forEach(control => control.disabled = true);
  el('cancel').disabled = false;
  el('progress').value = 0;
  const started = performance.now();
  const lesson = el('lesson').value;
  const width = Number(el('width').value);
  const short = el('length').value === 'short';
  const scale = width / 1080;
  try {
    status('Loading the lesson…');
    const response = await fetch('/'+lesson+'/timeline.json',{signal});
    if (!response.ok) throw Error('Prepare the Kokoro fixtures before rendering.');
    const timeline = await response.json();
    for (const scene of timeline.scenes) scene.asset = lesson+'/audio/'+scene.asset;
    const frames = short ? 90 : timeline.durationInFrames;
    status('Preparing the animation…');
    const blob = await encode(timeline, signal, ({progress, encodedFrames}) => {
        el('progress').value = progress;
        status('Rendering · '+Math.floor(100*progress)+'% · '+encodedFrames+' / '+frames+' frames');
    }, scale, short);
    signal.throwIfAborted();
    const url = URL.createObjectURL(blob);
    if (download) URL.revokeObjectURL(download);
    download = url;
    el('player').src = url;
    el('dl').href = url;
    el('dl').download = lesson+'-'+width+(short?'-clip':'')+'.mp4';
    el('result').hidden = false;
    el('placeholder').hidden = true;
    el('details').textContent = timeline.title+' · '+width+' × '+width*16/9+' · '+(blob.size/1e6).toFixed(1)+' MB';
    el('progress').value = 1;
    status('Ready · '+frames+' frames in '+((performance.now()-started)/1000).toFixed(1)+' s');
  } catch (error) {
    status(signal.aborted ? 'Export cancelled.' : 'Export failed. '+error.message);
    if (!signal.aborted) console.error(error);
  } finally {
    active = undefined;
    controls.forEach(control=>control.disabled=false);
    el('cancel').disabled = true;
  }
}
el('start').onclick = render;
el('cancel').onclick = () => active?.abort();
window.addEventListener('beforeunload', event => {
  if (active) {event.preventDefault();event.returnValue = true;}
});
