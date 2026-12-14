import {isSimulation} from './lesson-motion.mjs';
import {EclipseGraphic} from "./eclipse-video.jsx";
import {BrakingGraphic} from "./braking-video.jsx";
import {PaperBridgeGraphic} from "./paper-bridge-video.jsx";
import {IllustratedGraphic} from './illustrated-video.jsx';
import React from 'react';
import {CaptionCard} from './caption-video.jsx';
import {AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {approvedMotion, highlightTargets} from './approved-motion.mjs';

const violet = '#ceadff';
const aqua = '#83e7e6';
const plateBorder = '#624b83';
const plate = {background: '#201433', border: '2px solid ' + plateBorder, borderRadius: 38};
const clamp = (value) => Math.max(0, Math.min(1, value));

const waterElements = [
  ['sun', 'sunlight', 'sun rays'], ['lake', 'lake surface', 'water surface'],
  ['cloud', 'clouds', 'droplets', 'water droplets'], ['vapor', 'water vapor', 'vapor arrows'],
  ['rain', 'raindrops', 'precipitation'], ['stream', 'river', 'runoff'],
];

function WaterCycle({stage, elapsed, motion}) {
  const held = motion.effect === 'hold';
  const fadesOut = motion.effect === 'fade-out';
  const active = held || fadesOut || elapsed >= 0;
  const phase = held ? 36 : Math.max(0, elapsed) + (fadesOut ? 36 : 0);
  const rise = clamp(phase / 36);
  const visible = [true, true, stage > 0, stage === 0, stage === 2, stage === 3];
  const targets = highlightTargets(motion.targetText, waterElements.map((aliases, i) => visible[i] ? aliases : []));
  const [sun, lake, cloud, vapor, rain, stream] = waterElements.map((_, index) => elapsed >= 0 && targets.has(index));
  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden', background: 'linear-gradient(#28183e, #172a48)'}}>
      <div style={{position: 'absolute', left: 95, top: 80, width: 112, height: 112, borderRadius: '50%',
        background: '#ffd880', boxShadow: sun ? '0 0 76px 22px #ffb957b0' : !targets.size && active && stage === 0 && !held
          ? '0 0 76px 22px #ffb95766' : '0 0 35px #ffd88050'}} />
      <div style={{position: 'absolute', bottom: 0, width: '100%', height: 288, background: '#234650',
        clipPath: 'polygon(0 48%, 18% 36%, 40% 69%, 68% 19%, 82% 42%, 100% 9%, 100% 100%, 0 100%)'}} />
      <div style={{position: 'absolute', left: 32, bottom: 32, width: 505, height: 120, borderRadius: '50%',
        background: '#367ca6', border: '6px solid ' + (lake ? aqua : '#62acc9'),
        boxShadow: lake ? '0 0 32px 8px #83e7e680' : undefined}} />
      {[0, 1, 2].map(i => (
        <div key={i} style={{position: 'absolute', left: 115 + 68 * i, bottom: 70 + i * 15, width: 270 - i * 37,
          height: 20, borderRadius: '50%', borderTop: '4px solid #9be7ef55'}} />
      ))}
      {stage > 0 && <div style={{position: 'absolute', inset: 0, ...(stage === 1 ? motion.style : {})}}>
        <div style={{position: 'absolute', top: 150, right: 100, width: 355, height: 98,
          opacity: stage === 1 ? 0.42 + 0.58 * rise : 1,
          filter: cloud ? 'drop-shadow(0 0 18px #83e7e6)' : undefined}}>
          {[0, 1, 2].map((i) => <div key={i} style={{position: 'absolute', left: i * 87, bottom: i === 1 ? 14 + 16 * rise : 0,
            width: 174, height: i === 1 ? 110 : 75, borderRadius: 100, background: '#b9caf4'}} />)}
        </div>
      </div>}
      <div style={{position: 'absolute', inset: 0, ...motion.style}}>
        {active && stage === 0 && [0, 1, 2, 3].map((i) => {
          const p = ((phase + i * 14) % 64) / 64;
          return <div key={i} style={{position: 'absolute', left: 185 + i * 52, bottom: 139 + p * 290,
            color: vapor ? '#f2ffff' : aqua, textShadow: vapor ? '0 0 18px #83e7e6' : undefined,
            fontSize: 63, fontWeight: 800, opacity: Math.sin(p * Math.PI)}}>↑</div>;
        })}
        {active && stage === 2 && Array.from({length: 11}, (_, i) => {
          const p = ((phase + i * 9) % 46) / 46;
          return <div key={i} style={{position: 'absolute', left: 484 + (i % 6) * 43, top: 249 + p * 250,
            width: rain ? 11 : 7, height: 31, borderRadius: 7, background: rain ? '#f2ffff' : aqua, opacity: 1 - p * .6, transform: 'rotate(13deg)'}} />;
        })}
        {active && stage === 3 && <div style={{position: 'absolute', bottom: 70, right: 40, width: 545 * rise, height: 172,
          background: stream ? aqua : '#62acc9', clipPath: 'polygon(98% 1%, 100% 8%, 69% 44%, 63% 65%, 0 100%, 0 82%, 58% 52%, 64% 32%)'}} />}
      </div>
    </div>
  );
}

const labelInset = {horizontal: 68, vertical: 46};
const diagramInset = {horizontal: 58, vertical: 58};
const slideClearance = 16;

const waterStages = [/^evaporation\b/i, /^condensation\b/i, /^precipitation\b/i, /^collection\b/i];

function TeachingGraphic({timeline, scene, index, elapsed, waterStage, motion, labelTargets}) {
  const emphasis = motion.progress;
  const visibleCue = scene.cue && scene.cue.toLowerCase() !== scene.title.toLowerCase() ? scene.cue : null;
  if (scene.visualType === "braking-distance") return <BrakingGraphic phase={scene.brakingPhase}
    elapsedFrames={elapsed} availableFrames={scene.endFrame - scene.cueFrame - 1} />;
  if (scene.visualType === "solar-eclipse") return <EclipseGraphic phase={scene.eclipsePhase}
    elapsedFrames={elapsed} availableFrames={scene.endFrame - scene.cueFrame - 1} />;
  if (scene.visualType === 'illustrated') return <IllustratedGraphic illustration={scene.illustration}
    elapsedFrames={elapsed} availableFrames={scene.endFrame - scene.cueFrame - 1} />;
  if (scene.visualType === 'paper-bridge') return <PaperBridgeGraphic phase={scene.paperBridgePhase}
    elapsedFrames={elapsed} availableFrames={scene.endFrame - scene.cueFrame - 1} />;
  if (waterStage >= 0) return <WaterCycle stage={waterStage} elapsed={elapsed} motion={motion} />;
  if (scene.labels) return (
    <div style={{position: 'absolute', inset: labelInset.vertical + 'px ' + labelInset.horizontal + 'px', display: 'flex', flexDirection: 'column', justifyContent: 'center', ...motion.style}}>
      {scene.labels.map((label, i) => {
        const highlight = labelTargets.size ? elapsed >= 0 && labelTargets.has(i) :
          motion.effect !== 'hold' && elapsed >= i * 6;
        return <React.Fragment key={i}>
          {i > 0 && <span style={{textAlign: 'center', fontSize: 38, lineHeight: 1, color: !labelTargets.size && highlight ? aqua : violet}}>↓</span>}
          <div style={{...plate, textAlign: 'center', padding: '12px 26px', fontSize: 43, overflowWrap: 'anywhere',
            fontWeight: 750, borderColor: highlight ? aqua : '#624b83', color: highlight ? aqua : '#f3ecfa'}}>{label}</div>
        </React.Fragment>;
      })}
    </div>
  );

  return (
    <div style={{position: 'absolute', inset: diagramInset.horizontal, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 42, ...motion.style}}>
      {scene.visualType === 'process' ? (
        <>
          <div style={{display: 'flex', alignItems: 'center', gap: 13}}>
            {timeline.scenes.map((part, position) => (
              <div key={part.id} style={{flex: 1, height: 14, borderRadius: 20,
                background: position < index ? violet : position === index
                  ? 'linear-gradient(90deg, ' + aqua + ' ' + emphasis * 100 + '%, #664785 ' + emphasis * 100 + '%)' : '#43315e'}} />
            ))}
          </div>
          <div style={{color: violet, fontSize: 32, fontWeight: 700}}>Step {index + 1} of {timeline.scenes.length}</div>
        </>
      ) : (
        <div style={{width: 160, height: 160, marginInline: 'auto', borderRadius: '50%', border: '4px solid ' + violet,
          outline: '22px solid #ae7bed30', boxShadow: '0 0 ' + emphasis * 110 + 'px #ae7bed', display: 'grid',
          placeItems: 'center', color: aqua, fontSize: 68, fontWeight: 700}}>
          {index + 1}
        </div>
      )}
      <div style={{textAlign: 'center', fontSize: 57, lineHeight: 1.08, overflowWrap: 'anywhere', fontWeight: 750,
        color: emphasis > 0 ? aqua : '#f1e9fb'}}>{visibleCue || scene.title}</div>
    </div>
  );
}

export function CustomExplainer({timeline, AudioComponent = Audio}) {
  const frame = useCurrentFrame();
  const index = timeline.scenes.findIndex(scene => frame >= scene.startFrame && frame < scene.endFrame);
  const scene = timeline.scenes[index];
  if (!scene) return null;
  const caption = scene.captions.find(item => frame >= item.startFrame && frame < item.endFrame);
  const elapsed = frame - scene.cueFrame;
  const lesson = scene.visualType === 'illustrated' && isSimulation(scene.illustration);
  const panel = lesson ? {left: 36, top: 408, width: 1008, height: 896} : {left: 68, top: 518, width: 914, height: 665};
  const supportsWaterStage = scene.visualType === "diagram" || scene.visualType === "process";
  const waterStage = supportsWaterStage && /water cycle/i.test(timeline.title)
    ? waterStages.findIndex(stage => stage.test(scene.title)) : -1;
  const inset = scene.labels ? labelInset : diagramInset;
  const motion = approvedMotion(scene, elapsed, waterStage >= 0 ? undefined : {
    horizontal: inset.horizontal - slideClearance, vertical: inset.vertical - slideClearance,
  });
  const labelTargets = highlightTargets(motion.targetText, (scene.labels ?? []).map((label, i) => [
    label, ['first', 'second', 'third', 'fourth'][i] + ' label', 'label ' + (i + 1),
  ]));
  return (
    <AbsoluteFill style={{background: 'radial-gradient(ellipse at 65% 24%, #35204d, #140d21 65%)',
      color: '#f3ecfa', fontFamily: 'Arial, sans-serif'}}>
      {timeline.scenes.map(part => (
        <Sequence key={part.id} from={part.startFrame} durationInFrames={part.endFrame - part.startFrame} layout="none">
          <AudioComponent src={staticFile(part.asset)} />
        </Sequence>
      ))}
      <div style={{position: 'absolute', top: 114, left: 68, width: 914}}>
        <div style={{fontSize: 32, color: violet, fontWeight: 700, lineHeight: 1.15, overflowWrap: 'anywhere'}}>{timeline.title}</div>
        <h1 style={{fontSize: lesson ? (scene.title.length > 56 ? 44 : 62) : scene.title.length > 56 ? 52 : 76, lineHeight: 1.05, letterSpacing: -2, margin: '32px 0', overflowWrap: 'anywhere'}}>{scene.title}</h1>
      </div>
      <div style={{...plate, position: 'absolute', ...panel, boxSizing: 'border-box', borderColor: 'transparent', overflow: 'hidden'}}>
        <TeachingGraphic timeline={timeline} scene={scene} index={index} elapsed={elapsed}
          waterStage={waterStage} motion={motion} labelTargets={labelTargets} />
      </div>
      {/* Draw above the clipped artwork so browser encoding preserves the rounded border. */}
      <svg aria-hidden="true" width={panel.width} height={panel.height}
        style={{position: 'absolute', left: panel.left, top: panel.top, pointerEvents: 'none'}}>
        <rect x={1} y={1} width={panel.width - 2} height={panel.height - 2}
          rx={plate.borderRadius - 1} fill="none" stroke={plateBorder} strokeWidth={2} />
      </svg>
      {waterStage >= 0 && scene.labels && <div style={{position: 'absolute', top: 1200, left: 68, right: 98,
        display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6}}>
        {scene.labels.map((label, i) => {
          const highlighted = elapsed >= 0 && labelTargets.has(i);
          return <div key={i} style={{...plate, borderRadius: 12, padding: '4px 10px', textAlign: 'center',
            fontWeight: 700, fontSize: label.length > 24 ? 22 : 25, lineHeight: 1.1, overflowWrap: 'anywhere', borderColor: highlighted ? aqua : plateBorder,
            color: highlighted ? aqua : '#f3ecfa'}}>{label}</div>;
        })}
      </div>}
      {caption && <CaptionCard kind="custom" text={caption.text} />}
      <div style={{position: 'absolute', bottom: 172, left: 70, right: 102, background: '#483861', height: 7, borderRadius: 10}}>
        <div style={{width: (frame + 1) / timeline.durationInFrames * 100 + '%', height: '100%', background: violet, borderRadius: 10}} />
      </div>
    </AbsoluteFill>
  );
}
