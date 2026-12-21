import React from 'react';
import {ease} from './lesson-motion.mjs';

// The fabric is open above the slider. Alternate half-pitch teeth as the
// slider travels upward so a joined pair occupies different rows.
export function Zipper({step,t,paint}) {
  const [start,end] = {separate:[704,629],guide:[629,423],lock:[423,116],unzip:[116,704]}[step];
  const slider=start+(end-start)*ease(t);
  const gap=y=>Math.min(172,Math.max(0,slider+33-y)*.5);
  return <>
    {[-1,1].map(side=>{
      const edge=y=>450+side*(55+gap(y));
      const boundary=Array.from({length:71},(_,i)=>edge(50+i*10)+','+(50+i*10)).join(' ');
      const outer=450+side*382;
      return <g key={side}>
        <polygon points={outer+',50 '+boundary+' '+outer+',750'} fill={side<0?'#23537f':'#216d7e'}/>
        <polyline points={boundary} fill="none" stroke="#091429" strokeWidth="18"/>
        <polyline points={boundary} transform={'translate('+side*40+' 0)'} fill="none" stroke="#95dce8" strokeDasharray="12 9" strokeWidth="4"/>
        {Array.from({length:14},(_,i)=>{
          const y=73+i*48+(side>0?24:0);
          return <g key={i} transform={`translate(${edge(y)} ${y}) scale(${-side} 1)`}>
            <path d="M-16 -10H21L28 -6H45L50 -10H65Q73 -10 73 0T65 10H50L45 6H28L21 10H-16Z"
              fill={paint(side<0?'amber':'metal')} stroke="#15172c" strokeWidth="2"/>
          </g>;
        })}
      </g>;
    })}
    <g transform={`translate(450 ${slider})`}>
      <path d="M-122 -57Q-96 -18 -73 49H73Q96 -18 122 -57Z" fill="#101325" fillOpacity=".6" stroke={paint('metal')} strokeWidth="14" strokeLinejoin="round"/>
      <path d="M-42 -65H42L0 11Z" fill={paint('metal')}/>
      <rect x="-26" y="-56" width="52" height="30" rx="12" fill="#242a47"/>
      <path d="M-13 -42L-31 -89Q0 -112 31 -89L13 -42Z" stroke="#e7ecff" strokeWidth="7" fill="#455477"/>
    </g>
  </>;
}

// Equal distances either side of the aperture give a 1:1 inverted image.
export function Pinhole({step,t,paint}) {
  const phase=['box','top','bottom','image'].indexOf(step);
  const ray=(y,color,progress)=> <g stroke={color} fill="none">
    <path d={`M140 ${y}L740 ${800-y}`} pathLength="1" strokeWidth="7" strokeDasharray="1 1" strokeDashoffset={1-progress}/>
    <circle cx={140+600*progress} cy={y+(800-2*y)*progress} r="10" fill={color}/>
  </g>;
  const subject=<g>
    <path d="M-12 158V-44H12V158" fill={paint('metal')}/>
    <path d="M-72 -40L0 -160L72 -40Z" fill="#ffb54c"/>
    <rect x="-56" y="130" width="112" height="30" rx="8" fill="#53e7ff"/>
  </g>;
  const u=ease(t);
  return <>
    <rect x="440" y="134" width="320" height="532" fill="#050819"/>
    <path d="M440 390V134H760V666H440V410" stroke={paint('metal')} strokeWidth="16" fill="none"/>
    <rect x="735" y="155" width="10" height="490" fill="#d2dbfb"/>
    <g transform="translate(140 400)">{subject}</g>
    <g transform="translate(740 400) rotate(180)" opacity={phase===3?.15+.85*u:0}>{subject}</g>
    {ray(240,'#ffb54c',phase===0?.48*u:phase===1?.48+.52*u:1)}
    {ray(560,'#53e7ff',phase===0?.48*u:phase===1?.48:phase===2?.48+.52*u:1)}
    <circle cx="440" cy="400" r="28" fill="none" stroke="#fff" strokeWidth="3" strokeDasharray="6 6" opacity={1-.55*u}/>
  </>;
}

// Keep each moving endpoint and its attachment in the same coordinate system.
export function Pendulum({step,t,paint}) {
  const phase={raise:0,fall:1,climb:2,swing:3}[step];
  const angle=[-40*ease(t),-40*Math.cos(t*Math.PI/2),40*Math.sin(t*Math.PI/2),40*Math.cos(t*4*Math.PI)][phase];
  const height=132+430*Math.cos(angle*Math.PI/180);
  const potential=(562-height)/(430*(1-Math.cos(40*Math.PI/180)));
  return <>
    <path d="M174 461A430 430 0 0 0 726 461" stroke="#99b6d3" strokeDasharray="10 12" strokeWidth="4" fill="none"/>
    <rect x="286" y="74" width="328" height="45" rx="12" fill={paint('metal')}/>
    <g transform={`translate(450 132) rotate(${-angle})`}>
      <path d="M0 0V430" stroke="#deefff" strokeWidth="8"/>
      <circle r="24" fill={paint('metal')}/>
      <circle cy="430" r="57" fill={paint('amber')}/>
      <circle cx="-17" cy="410" r="16" fill="white" opacity=".45"/>
    </g>
    {[potential,phase===0?0:1-potential].map((value,i)=><g key={i} transform={`translate(${92+380*i} 695)`}>
      <text x="166" y="-17" textAnchor="middle" fill="white" fontSize="29">{i?'Kinetic':'Potential'}</text>
      <rect width="332" height="22" fill="#393658" rx="11"/>
      <rect width={332*Math.max(0,value)} height="22" fill={i?'#68e4ff':'#ffb74f'} rx="11"/>
    </g>)}
  </>;
}

export function Pulley({step,t,paint}) {
  const [start,end]={setup:[0,32],pull:[32,170],lift:[170,217],lower:[217,0]}[step];
  const travel=start+(end-start)*ease(t);
  return <>
    <rect x="272" y="35" width="356" height="42" rx="8" fill={paint('metal')}/>
    <circle cx="450" cy="244" r="136" fill="#152945" stroke="#a9dbff" strokeWidth="12"/>
    <g transform={`translate(450 244) rotate(${travel*180/(144*Math.PI)})`}>
      {Array.from({length:8},(_,i)=><path key={i} transform={'rotate('+45*i+')'} d="M0 0V-123" stroke="#91b4ce" strokeWidth="17"/>)}
      <circle cy="-110" r="11" fill="#fff"/>
    </g>
    <path d={`M306 ${586-travel}V244A144 144 0 0 1 594 244V${354+travel}`} stroke="#ffc976" fill="none" strokeWidth="12"/>
    <path d="M450 60V244" stroke="#8ba4c3" strokeWidth="28"/>
    <circle cx="450" cy="244" r="31" fill={paint('metal')}/>
    <g transform={`translate(306 ${586-travel})`}>
      <path d="M-85 50L0 0L85 50" stroke="#ffc976" strokeWidth="9" fill="none"/>
      <rect x="-110" y="45" width="220" height="120" rx="10" fill={paint('glass')} stroke="#7edbff" strokeWidth="5"/>
      <path d="M-68 45V165M68 45V165" stroke="#86e9ff" strokeWidth="14"/>
    </g>
    <rect x="542" y={350+travel} width="104" height="33" rx="15" fill={paint('amber')}/>
    {[1,-1].map(side=><path key={side} transform={`translate(${450+side*321} 474) scale(1 ${side*(step==='lower'?-1:1)})`}
      d="M0 -68V68M-27 41L0 68L27 41" fill="none" stroke="#79e4fc" strokeWidth="11" strokeLinecap="round"/>)}
  </>;
}
