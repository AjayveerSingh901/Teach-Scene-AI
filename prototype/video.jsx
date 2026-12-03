import React from 'react';
import {CaptionCard, CaptionRevision} from './caption-video.jsx';
import {CustomExplainer} from './custom-video.jsx';
import {AbsoluteFill, Audio, Composition, Sequence, registerRoot, staticFile, useCurrentFrame} from 'remotion';
import {FPS, WIDTH, HEIGHT} from './timeline.mjs';

const ink = '#e9eeff';
const muted = '#a5b4d7';
const wire = '#485879';
const mint = '#67e5cc';
const amber = '#ffc764';

const descriptions = {
  open: ['OPEN CIRCUIT', 'A gap breaks the path.'],
  close: ['CLOSED CIRCUIT', 'The switch completes the loop.'],
  battery: ['VOLTAGE DIFFERENCE', 'The battery drives current.'],
  flow: ['CONVENTIONAL CURRENT', 'Follow the path from + to −.'],
  recap: ['PREDICT THE BULB', 'An open switch breaks the path.'],
};

function Diagram({scene, frame}) {
  const active = frame >= scene.cueFrame;
  const progress = Math.max(0, Math.min(1, (frame - scene.cueFrame + 1) / 10));
  const closed = scene.mode === 'close' ? progress : scene.mode === 'recap' ? 1 - progress : Number(scene.mode !== 'open');
  const powered = scene.mode === 'close' ? active : scene.mode === 'recap' ? !active : scene.mode !== 'open';
  const lit = closed > 0.99;
  const charge = powered ? mint : wire;
  const highlightBattery = scene.mode === 'battery' && active;
  const trace = scene.mode === 'flow' && active;
  const highlightGap = (scene.mode === 'open' || scene.mode === 'recap') && active;

  return (
    <svg width="952" height="830" viewBox="0 0 952 830" aria-label="Diagram of a flashlight circuit">
      <defs>
        <pattern id="grid" width="38" height="38" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1.6" fill="#303d5e" />
        </pattern>
        <radialGradient id="bulbGlow">
          <stop offset="0%" stopColor={amber} stopOpacity="0.55" />
          <stop offset="100%" stopColor={amber} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="952" height="830" rx="46" fill="#161f36" />
      <rect x="1" y="1" width="950" height="828" rx="46" fill="url(#grid)" stroke="#354465" strokeWidth="2" />
      <g fill="none" stroke={charge} strokeWidth="12" strokeLinecap="round" strokeLinejoin="round">
        <path d="M 452 624 H 146 V 250 H 330" />
        <path d="M 430 250 H 600 M 716 250 H 806 V 624 H 526" />
        <path d={`M 330 250 L ${418 + 12 * closed} ${199 + 51 * closed}`} />
      </g>
      {trace && <path d="M 526 624 H 806 V 250 H 146 V 624 H 452" fill="none" stroke="#fff1b9"
        strokeWidth="5" strokeDasharray="17 41" strokeDashoffset={-(frame - scene.cueFrame) * 3} />}
      {[330, 430].map((x) => <circle key={x} cx={x} cy="250" r="13" fill={highlightGap ? amber : charge} />)}
      {highlightGap && <path d="M 350 287 H 409" stroke={amber} strokeWidth="4" strokeDasharray="7 9" strokeLinecap="round" />}
      {lit && <circle cx="658" cy="250" r="128" fill="url(#bulbGlow)" />}
      <circle cx="658" cy="250" r="59" fill={lit ? '#4c3929' : '#212c45'} stroke={lit ? amber : wire} strokeWidth="8" />
      <path d="M 634 225 L 682 275 M 634 275 L 682 225" fill="none" stroke={lit ? amber : wire} strokeWidth="7" strokeLinecap="round" />
      <path d="M 452 604 V 644 M 526 577 V 671" stroke={highlightBattery ? amber : charge} strokeWidth="12" strokeLinecap="round" />
      {highlightBattery && <circle cx="489" cy="624" r="91" fill="none" stroke={amber} strokeWidth="3" strokeDasharray="9 12" />}
      <g textAnchor="middle" fontFamily="Arial" fontSize="34" fontWeight="700" fill={muted}>
        <text x="377" y="153" fill={highlightGap ? amber : ink}>Switch</text>
        <text x="658" y="153" fill={lit ? amber : ink}>Bulb</text>
        <text x="489" y="744" fill={highlightBattery ? amber : ink}>Battery</text>
        <text x="451" y="569">−</text>
        <text x="543" y="558">+</text>
      </g>
      {trace && <text x="476" y="446" textAnchor="middle" fill={mint} fontFamily="Arial" fontSize="35" fontWeight="700">Conventional current</text>}
    </svg>
  );
}

function Explainer({timeline}) {
  const frame = useCurrentFrame();
  const scene = timeline.scenes.find((item) => frame >= item.startFrame && frame < item.endFrame);
  if (!scene) return <AbsoluteFill style={{background: '#0e1528'}} />;
  const active = frame >= scene.cueFrame;
  const caption = scene.captions.find((item) => frame >= item.startFrame && frame < item.endFrame);
  const [concept, description] = descriptions[scene.mode];
  const progress = (frame + 1) / timeline.durationInFrames;

  return (
    <AbsoluteFill style={{
      background: 'radial-gradient(ellipse at 83% 4%, #283c59 0%, #131d34 37%, #0e1528 75%)',
      fontFamily: 'Arial, sans-serif', color: ink,
    }}>
      {timeline.scenes.map((part) => (
        <Sequence key={part.id} from={part.startFrame} durationInFrames={part.endFrame - part.startFrame} layout="none">
          <Audio src={staticFile(part.asset)} />
        </Sequence>
      ))}
      <div style={{position: 'absolute', top: 104, left: 64, right: 104}}>
        <div style={{color: mint, fontWeight: 700, fontSize: 30, letterSpacing: 4, textTransform: 'uppercase'}}>{timeline.title}</div>
        <h1 style={{fontSize: 82, lineHeight: 1.04, margin: '39px 0 0', maxWidth: 900, letterSpacing: -3}}>{scene.title}</h1>
      </div>
      <div style={{position: 'absolute', left: 64, top: 470}}><Diagram scene={scene} frame={frame} /></div>
      <div style={{position: 'absolute', left: 64, top: 1343, right: 100, display: 'flex', flexDirection: 'column', gap: 12}}>
        <span style={{color: active ? amber : mint, letterSpacing: 4, fontSize: 24, fontWeight: 700}}>{concept}</span>
        <span style={{color: muted, fontSize: 32, fontWeight: 600}}>{description}</span>
      </div>
      {caption && <CaptionCard kind="circuit" text={caption.text} />}
      <div style={{position: 'absolute', top: 1743, left: 66, right: 145, height: 6, background: '#344364', borderRadius: 4}}>
        <div style={{width: (progress * 100) + '%', height: '100%', borderRadius: 4, background: mint}} />
      </div>
    </AbsoluteFill>
  );
}

function Root() {
  const common = {
    width: WIDTH, height: HEIGHT, fps: FPS, durationInFrames: 1,
    defaultProps: {timeline: {title: '', durationInFrames: 1, scenes: []}},
    calculateMetadata: ({props}) => ({durationInFrames: props.timeline.durationInFrames}),
  };
  return <>
    <Composition id="TeachSceneCircuit" component={Explainer} {...common} />
    <Composition id="TeachSceneCustom" component={CustomExplainer} {...common} />
    <Composition id="TeachSceneCaptionRevision" component={CaptionRevision} width={WIDTH} height={HEIGHT}
      fps={FPS} durationInFrames={1} defaultProps={{sourceName: 'base.mp4', patches: [], kind: 'circuit', durationInFrames: 1}}
      calculateMetadata={({props}) => ({durationInFrames: props.durationInFrames})} />
  </>;
}

registerRoot(Root);
