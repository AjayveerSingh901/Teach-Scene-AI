import React, {useLayoutEffect, useRef} from 'react';
import {AbsoluteFill, OffthreadVideo, staticFile, useCurrentFrame} from 'remotion';
import {WIDTH} from './timeline.mjs';

const styles = {
  custom: {
    top: 1330, left: 70, right: 104, minHeight: 120, padding: '28px 42px',
    border: '2px solid #624b83', borderRadius: 38, background: '#110b1e',
    color: '#f3ecfa', fontSize: 49, lineHeight: 1.17,
  },
  circuit: {
    top: 1492, left: 66, right: 144, minHeight: 144, padding: '20px 39px',
    border: '2px solid #364564', borderRadius: 30, background: '#090f1f',
    color: '#f6f8ff', fontSize: 48, lineHeight: 1.13,
  },
};

function FittedCaptionText({text, fontSize, reference}) {
  const box = useRef(null);
  const content = useRef(null);

  useLayoutEffect(() => {
    const bounds = box.current;
    const line = content.current;
    function fits(size) {
      line.style.fontSize = size + 'px';
      return line.scrollHeight <= bounds.clientHeight && line.scrollWidth <= bounds.clientWidth;
    }

    // Measure the wrapped text inside the original card at the actual render resolution.
    if (fits(fontSize)) return;
    let low = 1;
    let high = fontSize - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (fits(mid)) low = mid;
      else high = mid - 1;
    }
    fits(low);
  }, [text, fontSize, reference]);

  return (
    <div ref={box} style={{position: 'absolute', inset: '8px 38px', display: 'flex', alignItems: 'center'}}>
      <span ref={content} style={{display: 'block', width: '100%', minWidth: 0, whiteSpace: 'normal', overflowWrap: 'anywhere'}}>{text}</span>
    </div>
  );
}

export function CaptionCard({kind, text, layoutText}) {
  const {right, ...skin} = styles[kind === 'custom' ? 'custom' : 'circuit'];
  const reference = layoutText ?? text;
  const fontSize = kind !== 'custom' && reference.length > 60 ? 34 : skin.fontSize;
  const frameStyle = {
    ...skin, width: WIDTH - skin.left - right, position: 'absolute', boxSizing: 'border-box', display: 'grid', placeItems: 'center',
    textAlign: 'center', fontFamily: 'Arial, sans-serif', fontWeight: 700, overflowWrap: 'anywhere', fontSize,
  };
  if (layoutText === undefined) return <div style={frameStyle}>{text}</div>;
  return (
    <div style={frameStyle}>
      <div aria-hidden={true} style={{visibility: 'hidden'}}>{reference}</div>
      <FittedCaptionText text={text} fontSize={fontSize} reference={reference} />
    </div>
  );
}

export function CaptionRevision({sourceName, kind, patches}) {
  const frame = useCurrentFrame();
  const patch = patches.find(item => frame >= item.startFrame && frame < item.endFrame);
  return (
    <AbsoluteFill>
      <OffthreadVideo src={staticFile(sourceName)} muted style={{width: '100%', height: '100%'}} />
      {patch && <CaptionCard kind={kind} text={patch.text} layoutText={patch.layoutText} />}
    </AbsoluteFill>
  );
}
