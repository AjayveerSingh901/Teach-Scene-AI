import {LessonGraphic, Subject} from './lesson-video.jsx';
import {isSimulation} from './lesson-motion.mjs';
import React from 'react';
import {illustrationFrame, illustrationPose} from './illustrated-motion.mjs';

const palettes = {
  studio: ['#252046', '#17162e', '#6e589e'],
  daylight: ['#e6f6ff', '#a7cee2', '#6b8ba0'],
  blueprint: ['#102a46', '#0b182c', '#396489'],
};
const colors = {
  white: '#f8f5ff', ink: '#182233', violet: '#9b72e5', blue: '#5091ec', cyan: '#5bdce4',
  green: '#72cf9b', amber: '#f8cc75', orange: '#f19557', red: '#f07983', gray: '#99a7b8',
};

function Shape({object, width, height, flowOffset}) {
  const fill = colors[object.color];
  switch (object.shape) {
    case 'ellipse':
      return <ellipse rx={width / 2} ry={height / 2} fill={fill} />;
    case 'rectangle':
      return <rect x={-width / 2} y={-height / 2} width={width} height={height} rx={Math.min(width, height, 22) / 4} fill={fill} />;
    case 'polygon':
    case 'line': {
      const points = object.points.reduce((pairs, point, index) => {
        if (index % 2 === 0) pairs.push([(point / 100 - .5) * width, (object.points[index + 1] / 100 - .5) * height].join(','));
        return pairs;
      }, []).join(' ');
      if (object.action === 'flow') return <g fill="none" stroke={fill} strokeLinecap="round" strokeLinejoin="round">
        <polyline points={points} strokeOpacity=".35" strokeWidth={illustrationFrame.lineStroke}/>
        <polyline points={points} pathLength="100" strokeDasharray="7 13" strokeDashoffset={flowOffset} strokeWidth={illustrationFrame.lineStroke}/>
      </g>;
      return object.shape === 'line'
        ? <polyline points={points} fill="none" stroke={fill} strokeWidth={illustrationFrame.lineStroke} strokeLinecap="round" strokeLinejoin="round" />
        : <polygon points={points} fill={fill} />;
    }
    default: return <Subject shape={object.shape} width={width} height={height} fill={fill} />;
  }
}

export function IllustratedGraphic({illustration, elapsedFrames, availableFrames}) {
  if (isSimulation(illustration)) return <LessonGraphic illustration={illustration} elapsedFrames={elapsedFrames} availableFrames={availableFrames} />;
  const [light, dark, line] = palettes[illustration.style];
  const {width, height} = illustrationFrame;
  return <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="100%" aria-hidden="true"
    style={{display: 'block', background: `radial-gradient(ellipse at 62% 28%, ${light}, ${dark})`}}>
    <rect x="16" y="16" width={width - 32} height={height - 32} rx="26" fill="none" stroke={line} strokeOpacity=".55" />
    {illustration.objects.map((object, index) => {
      const pose = illustrationPose(object, elapsedFrames, availableFrames);
      return <g key={index} transform={`translate(${pose.x * width / 100} ${pose.y * height / 100}) scale(${pose.scale})`} opacity={pose.opacity}>
        <g transform={`rotate(${pose.angle})`}>
          <Shape object={object} flowOffset={pose.flowOffset} width={object.width * width / 100} height={object.height * height / 100} />
        </g>
      </g>;
    })}
  </svg>;
}
