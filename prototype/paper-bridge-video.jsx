import React from 'react';

const clamp = value => Math.max(0, Math.min(1, value));
const ease = value => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};

function Book({x, color}) {
  return <g transform={`translate(${x} 0)`}>
    <rect width="168" height="97" y="327" rx="9" fill="#101321" opacity=".5" transform="translate(0 8)" />
    <rect width="168" height="97" y="320" rx="8" fill={color} />
    <rect x="9" width="151" height="62" y="336" rx="4" fill="#ddd7df" />
    <path d="M18 352h128m-128 12h128m-128 12h128" stroke="#b5aabd" strokeWidth="3" />
    <rect width="168" height="12" y="320" rx="5" fill={color} stroke="#e2ccfb" strokeOpacity=".4" strokeWidth="2" />
  </g>;
}

function Bridge({label, folded, progress, comparison}) {
  const fold = folded ? ease(progress * 2.4) : 0;
  const load = ease((progress - .35) / .65);
  const sag = load * (folded ? 7 : 96);
  const height = folded ? 40 * fold : 0;
  const y = 319 - 45 * (1 - ease(progress * 3));
  const deck = Array.from({length: 13}, (_, index) => {
    const x = 138 + 48 * index;
    const dip = sag * Math.sin(index * Math.PI / 12);
    const ridge = index % 2 ? height : 0;
    return [x, y + dip - ridge];
  });
  const points = deck.map(point => point.join(',')).join(' ');
  const loadTip = deck[6][1] - 14;
  return <g>
    {!comparison && <ellipse cx="426" cy="435" rx="359" ry="22" fill="#0e1020" opacity=".45" />}
    <Book x={78} color="#7457a4" />
    <Book x={610} color="#594589" />
    <polygon points={points + ' ' + [...deck].reverse().map(([x, py]) => `${x},${py + 12}`).join(' ')}
      fill={folded ? '#ad9ad5' : '#b7accb'} />
    <polyline points={points} fill="none" stroke={folded ? '#f3e8ff' : '#e4dcf3'} strokeWidth="8"
      strokeLinejoin="round" strokeLinecap="round" />
    {load > 0 && <g transform={`translate(426 ${loadTip})`} opacity={load}>
      <text y="-74" textAnchor="middle" fill="#ffe8b4" fontSize={comparison ? 42 : 30} fontWeight="700">Load</text>
      <path d="M0 -59V-5m-16-15L0-4l16-16" fill="none" stroke="#ffcf76" strokeWidth="8"
        strokeLinecap="round" strokeLinejoin="round" />
    </g>}
    <text x="426" y="493" textAnchor="middle" fill="#f3e9ff" fontSize={comparison ? 48 : 32}
      fontWeight="700">{label}</text>
  </g>;
}

export function PaperBridgeGraphic({phase, elapsedFrames, availableFrames}) {
  const progress = clamp(elapsedFrames / Math.max(1, Math.min(100, availableFrames)));
  const split = phase === 'compare';
  return <svg viewBox="0 0 914 626" width="100%" height="100%" role="img"
    aria-label="An illustrative paper bridge spanning two books, with arrows showing the applied load"
    style={{display: 'block', background: 'radial-gradient(ellipse at 50% 34%, #30244b, #17172d 72%)', fontFamily: 'inherit'}}>
    {split ? <>
      <rect x="28" y="105" width="416" height="394" rx="22" fill="#1a1930" stroke="#695383" />
      <rect x="470" y="105" width="416" height="394" rx="22" fill="#1a1930" stroke="#695383" />
      <g transform="translate(32 124) scale(.48)"><Bridge label="Flat paper" folded={false} progress={progress} comparison /></g>
      <g transform="translate(474 124) scale(.48)"><Bridge label="Accordion fold" folded progress={progress} comparison /></g>
    </> : <g transform="translate(31 20)">
      <Bridge label={phase === 'fold' ? 'Accordion fold' : 'Flat paper'} folded={phase === 'fold'} progress={progress} />
    </g>}
  </svg>;
}
