import React from 'react';
import {useVideoConfig} from 'remotion';
import {eclipseBodies, eclipseFrame} from './eclipse-motion.mjs';

export function EclipseGraphic({phase, elapsedFrames, availableFrames}) {
  const {fps} = useVideoConfig();
  const {sun, earth} = eclipseBodies;
  const {moon, shadowPoints, reachesEarth, showFootprint} = eclipseFrame(phase, elapsedFrames / fps, availableFrames / fps);
  const points = shadowPoints.map(point => point.join(',')).join(' ');

  return (
    <svg viewBox="0 0 914 665" width="100%" height="100%" style={{display: 'block'}}>
      <defs>
        <radialGradient id="solar-sun" cx="36%" cy="30%">
          <stop stopColor="#fff6bf" />
          <stop offset="1" stopColor="#f4a949" />
        </radialGradient>
        <radialGradient id="solar-earth" cx="27%" cy="30%">
          <stop stopColor="#59a7d4" />
          <stop offset="1" stopColor="#223d6d" />
        </radialGradient>
        <clipPath id="solar-earth-disk">
          <circle cx={earth.x} cy={earth.y} r={earth.radius} />
        </clipPath>
      </defs>
      <rect x="0" y="0" width="914" height="665" fill="#171229" />
      <path d="M36 282H878 M403 61V503" stroke="#756696" strokeWidth="2" strokeDasharray="7 12" opacity=".55" />
      <polygon points={points} fill="#8668bd" fillOpacity=".26" stroke="#b49de3" strokeWidth="2" />
      <circle cx={sun.x} cy={sun.y} r={sun.radius + 15} fill="none" stroke="#e8a761" strokeWidth="3" opacity=".45" />
      <circle cx={sun.x} cy={sun.y} r={sun.radius} fill="url(#solar-sun)" />
      <circle cx={earth.x} cy={earth.y} r={earth.radius} fill="url(#solar-earth)" />
      <g clipPath="url(#solar-earth-disk)">
        <path d="M665 225l28-18 39 4 8 21-18 19-18 17-1 23-13 11-19-23-11-22z M779 267l33-12 25 19-8 45-27 19-11-19 8-16-29-22z"
          fill="#76c8b4" opacity=".75" />
        <polygon points={points} fill="#181221" fillOpacity=".9" stroke={showFootprint ? '#eddaff' : '#a28bc7'}
          strokeWidth={showFootprint ? 4 : 2} />
      </g>
      <circle cx={earth.x} cy={earth.y} r={earth.radius} fill="none" stroke="#92cade" strokeWidth="3" />
      <circle cx={moon.x} cy={moon.y} r={moon.radius} fill="#b8aac7" stroke="#e5d9ee" strokeWidth="3" />
      <circle cx={moon.x - 8} cy={moon.y - 5} r="6" fill="#91829f" />
      <circle cx={moon.x + 9} cy={moon.y + 8} r="4" fill="#91829f" />
      <g fill="#f3ecfa" textAnchor="middle" fontSize="33" fontWeight="700">
        <text x={sun.x} y={sun.y + 139}>Sun</text>
        <text x={moon.x} y={moon.y - 46}>Moon</text>
        <text x={earth.x} y={earth.y + 139}>Earth</text>
      </g>
      <rect y="520" width="914" height="145" fill="#171229" />
      <line x1="44" y1="520" x2="870" y2="520" stroke="#4c3c68" strokeWidth="2" />
      <circle cx="74" cy="565" r="7" fill={reachesEarth ? '#92e4de' : '#be9be9'} />
      <text x="97" y="576" fill="#f3ecfa" fontSize="32" fontWeight="700">
        {showFootprint && reachesEarth ? 'Shadow on a small part of Earth' : reachesEarth ? 'Shadow reaches Earth' : 'Shadow misses Earth'}
      </text>
      <text x="97" y="616" fill="#c6b8d8" fontSize="24">Diagram not to scale</text>
    </svg>
  );
}
