import React from 'react';
import {brakingFrame, brakingLanes} from './braking-motion.mjs';
import {FPS} from './timeline.mjs';

const reactionColor = '#b99bff';
const brakingColor = '#ffc475';
const laneCenter = [219, 466];

function Car({front, y, color, brakeLights}) {
  return <g transform={'translate(' + (front - 104) + ' ' + (y - 34) + ')'}>
    <ellipse cx="52" cy="57" rx="51" ry="9" fill="#090d16" opacity=".6"/>
    <path d="M5 47V33q0-5 6-7l14-5L37 7q3-3 9-3h27q9 0 13 7l8 12 7 4q4 3 4 7v13l-6 5H11z"
      fill={color} stroke="#101524" strokeWidth="3" strokeLinejoin="round"/>
    <path d="m33 22 10-13h15v13zm29-13h11q5 0 8 5l6 8H62z" fill="#18334e"/>
    <path d="M40 33h10m19 0h10" stroke="#172940" strokeWidth="2" strokeLinecap="round"/>
    <path d="M5 33h9v10H5z" fill={brakeLights ? '#ff513f' : '#a13255'}
      style={brakeLights ? {filter: 'drop-shadow(0 0 5px #ff4d48)'} : undefined}/>
    <path d="M96 30h7v8h-7z" fill="#fff2d2"/>
    {[25, 82].map(x => <g key={x}>
      <circle cx={x} cy="51" r="11" fill="#141925" stroke="#070b13" strokeWidth="3"/>
      <circle cx={x} cy="51" r="5" fill="#a8b6c9"/>
    </g>)}
  </g>;
}

function Marker({from, to, y, color}) {
  return <g fill="none" stroke={color} strokeWidth="4" strokeLinecap="round">
    <path d={'M' + from + ' ' + (y - 7) + 'v14 M' + from + ' ' + y + 'H' + to + ' M' + to + ' ' + (y - 7) + 'v14'} />
  </g>;
}

function Legend({x, color, children}) {
  return <g transform={'translate(' + x + ' 572)'}>
    <path d="M0 0h27" stroke={color} strokeWidth="5" strokeLinecap="round"/>
    <text x="38" y="7" fill="#f0ebff" fontSize="24" fontWeight="650">{children}</text>
  </g>;
}

export function BrakingGraphic({phase, elapsedFrames, availableFrames}) {
  const lanes = brakingLanes.map(lane => ({
    ...lane, ...brakingFrame(phase, elapsedFrames / FPS, availableFrames / FPS, lane.speed),
  }));
  return <svg viewBox="0 0 914 626" width="100%" height="100%" role="img"
    aria-label="Two cars on the same road, with separate reaction and braking distance markers"
    style={{display: 'block', background: 'linear-gradient(160deg, #1c2239, #131427 64%)', fontFamily: 'Arial, sans-serif'}}>
    <rect x="24" y="135" width="866" height="398" rx="19" fill="#252c40" stroke="#46536b" strokeWidth="2"/>
    <path d="M34 259H875M34 406H875" stroke="#5b6782" strokeWidth="3" strokeDasharray="10 13" opacity=".55"/>
    <path d="M135 139v354" stroke="#a0adc9" strokeWidth="2" strokeDasharray="7 8" opacity=".65"/>
    <path d="M742 149v359" stroke="#b2c5e3" strokeWidth="4" opacity=".75"/>
    {Array.from({length: 10}, (_, index) =>
      <rect key={index} x="763" y={155 + index * 34} width="104" height="14" rx="3" fill="#dce2f3" opacity=".85" />)}
    <text x="135" y="112" fill="#d7e3fa" fontSize="22" textAnchor="middle">Shared start</text>
    <text x="812" y="112" fill="#d7e3fa" fontSize="22" textAnchor="middle">Crossing</text>
    {lanes.map((lane, index) => {
      const y = laneCenter[index];
      return <g key={lane.label}>
        <rect x="33" y={y - 71} width="172" height="33" rx="8" fill="#101524" />
        <circle cx="50" cy={y - 55} r="5" fill={lane.color}/>
        <text x="64" y={y - 47} fontSize="23" fill="#f2f4ff" fontWeight="700">{lane.label}</text>
        {lane.stopped && <path d={'M' + lane.front + ' ' + (y - 28) + 'v75'}
          stroke={lane.color} strokeWidth="2" strokeDasharray="5 5"/>}
        <Car front={lane.front} y={y} color={lane.color} brakeLights={lane.braking}/>
        {lane.showReaction && <Marker from={lane.origin} to={phase === 'reaction' ? lane.front : lane.reactionEnd} y={y + 23} color={reactionColor}/>}
        {lane.showBraking && <Marker from={lane.reactionEnd} to={lane.front} y={y + 23} color={brakingColor}/>}
        {lane.showTotal && <Marker from={lane.origin} to={lane.front} y={y + 48} color="#e6edff"/>}
      </g>;
    })}
    <path d="M32 548H882" stroke="#5c5878" strokeWidth="2"/>
    {lanes[0].showReaction && <Legend x={43} color={reactionColor}>Reaction distance</Legend>}
    {lanes[0].showBraking && <Legend x={348} color={brakingColor}>Braking distance</Legend>}
    {lanes[0].showTotal && <Legend x={656} color="#e6edff">Total distance</Legend>}
  </svg>;
}
