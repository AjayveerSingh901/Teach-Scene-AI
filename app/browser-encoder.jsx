import React from 'react';
import {Audio} from '@remotion/media';
import {canRenderMediaOnWeb, renderMediaOnWeb} from '@remotion/web-renderer';
import {CustomExplainer} from '../prototype/custom-video.jsx';

// The browser renderer omits CSS radial gradients. Match the Studio backdrop in SVG.
const composition = props => <>
  <svg width="1080" height="1920" style={{position:'absolute'}}>
    <defs><radialGradient id="backdrop" cx="65%" cy="24%" r="1" gradientTransform="translate(.65 .24) scale(.598 .699) translate(-.65 -.24)">
      <stop stopColor="#35204d"/><stop offset="1" stopColor="#140d21"/>
    </radialGradient></defs>
    <rect width="1080" height="1920" fill="url(#backdrop)"/>
  </svg>
  <CustomExplainer {...props} AudioComponent={Audio} />
</>;


export async function checkEncoder(scale = 1) {
  const settings = {container:'mp4',videoCodec:'h264',audioCodec:'aac',scale};
  const dimensions = {width:1080,height:1920};
  if (!window.VideoEncoder || !window.VideoFrame) throw Error('WebCodecs unavailable. Try a recent desktop Chrome browser.');
  const check = await canRenderMediaOnWeb({...settings,...dimensions});
  if (!check.canRender) throw Error(check.issues.map(issue=>issue.message).join(' '));
  return {...settings, ...dimensions};
}

export async function encode(timeline, signal, onProgress, scale = 1, short = false) {
  const {width, height, ...settings} = await checkEncoder(scale);
  const result = await renderMediaOnWeb({
    ...settings, signal, inputProps: {timeline}, isProduction: location.protocol === 'https:', licenseKey: 'free-license',
    composition: {id:'Lesson', component:composition, width, height, fps:30,
      defaultProps:{timeline}, durationInFrames:timeline.durationInFrames},
    frameRange: short ? [timeline.scenes[1].startFrame, timeline.scenes[1].startFrame + 89] : null,
    onProgress,
  });
  return result.getBlob();
}
