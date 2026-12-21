import {Fridge, Heart} from './circuit-scenes.jsx';
import {Zipper, Pinhole, Pendulum, Pulley} from './mechanism-scenes.jsx';
import React, {useId} from 'react';
import {clamp, ease, liftPose, inputCylinder} from './lesson-motion.mjs';

const ice = '#a1f5ff', gold = '#ffcb73', ink = '#101328';
const repeat = (count, fn) => Array.from({length: count}, (_, i) => fn(i));
function Label({x,y,children,color=ice,backing=false}) {
  return <text x={x} y={y} textAnchor="middle" fill={color} fontWeight="bold" fontSize="28" paintOrder="stroke" stroke={backing ? ink : "none"} strokeWidth="7" strokeLinejoin="round">{children}</text>;
}

function Car({paint,glass}) {
  return <g stroke={ink} strokeWidth="5">
    <ellipse cx="0" cy="-4" rx="201" ry="11" opacity=".5"/>
    <path d="M-201 -43 L-196 -89 Q-193 -102 -140 -106 L-73 -161 Q-48 -179 49 -169 Q72 -166 139 -105 L190 -91 Q212 -86 207 -40 L193 -26 H-190Z" fill={paint}/>
    <path d="M-114 -106 L-60 -150 Q-51 -158 -8 -156 L-6 -106Z M10 -156 L48 -153 Q61 -151 115 -106 H13Z" fill={glass}/>
    <path d="M-188 -92 H156 M-74 -37 H75" stroke="#ffe3a5" strokeWidth="4"/>
    <path d="M4 -91 V-40 M-36 -79 H-13" fill="none" stroke="#8f411e"/>
    <path d="M167 -84 L202 -78 202 -63 179 -67Z" fill="#fff9d4" stroke="none"/>
    <rect x="-195" y="-83" width="24" height="19" rx="6" fill="#ff4854" stroke="none"/>
    {[-128,132].map(x=><g key={x} transform={`translate(${x},-37)`}>
      <circle r="36" fill="#21283e"/><circle r="25" fill="#acbed6"/>
      {repeat(5,i=><path key={i} transform={`rotate(${72*i})`} d="M0 0V20" stroke="#455575"/>)}
      <circle r="7" fill="white"/>
    </g>)}
  </g>;
}

function Lift({step,t,paint}) {
  const {small,large,handle} = liftPose(step,t);
  const reverse = step === 'lower';
  const path = 'M180 573 V635 H642 V573';
  const flow = (reverse ? 1 : -1) * ease(t);
  return <>
    <path d={path} stroke={paint('metal')} strokeWidth="82" fill="none" strokeLinejoin="round"/>
    <path d={path} stroke="#227df2" strokeWidth="57" fill="none" strokeLinejoin="round"/>
    {[{x:180,w:110,y:small,top:inputCylinder.opening,rod:handle+inputCylinder.handleHeight-2},{x:642,w:260,y:large,top:284,rod:large-94}].map(({x,w,y,top,rod})=>
      <g key={x} transform={`translate(${x} 0)`}>
        <path d={`M${-w/2-9} ${top} V596 H${w/2+9} V${top}`} fill="#111e39" stroke={paint('metal')} strokeWidth="18"/>
        <rect x={-w/2} y={y} width={w} height={588-y} fill={paint('fluid')}/>
        <rect x="-28" y="576" width="56" height="45" fill="#227df2"/>
        <rect x={-w*.23} y={rod} width={w*.46} height={y-rod} fill={paint('metal')}/>
        <rect x={-w/2-3} y={y-26} width={w+6} height="27" rx="5" fill={paint('metal')} stroke={ink} strokeWidth="4"/>
        <rect x={-w/2+5} y={y+4} width={w-10} height="5" rx="2" fill={ice}/>
      </g>)}
    <path d={path} stroke={ice} strokeWidth="10" strokeLinecap="round" strokeDasharray="13 42" strokeDashoffset={flow*440} opacity={step==='setup' ? .35 : .95} fill="none" strokeLinejoin="round"/>
    <g transform={`translate(642 ${large-121})`}>
      <rect x="-225" width="450" height="30" rx="9" fill={paint('metal')}/>
      <path d="M-211 9 H211" stroke={gold} strokeWidth="8" strokeDasharray="22 16"/>
      <Car paint={paint('amber')} glass={paint('glass')}/>
    </g>
    <Label x={180} y={80} color={gold}>{reverse?'Return':step==='setup'?'Small piston':'Input force'}</Label>
    <g transform={`translate(180 ${handle})`}>
      <rect x="-76" width="152" height={inputCylinder.handleHeight} rx="6" fill={paint('amber')}/>
      <path transform={`translate(0 -49) scale(.8 ${reverse?-.8:.8})`} d="M-9 -39H9V8H29L0 39 -29 8H-9Z" fill={gold}/>
    </g>
    <g transform={`translate(399 ${large+36}) scale(1 ${reverse?-1:1})`} stroke={ice} strokeWidth="10" strokeLinecap="round" fill="none">
      <path d="M0 60V-60 M-22 -37L0 -62 22 -37"/>
    </g>
    <Label x={642} y={large+77} backing>Large piston</Label>
    <Label x={416} y={742}>Hydraulic fluid</Label>
  </>;
}

function Water({step,t,paint}) {
  const rain = step==='rain';
  const cloud = step==='evaporate'? .18 : step==='condense'? .18+.82*ease(t) : step==='collect'?1-.6*ease(t):1;
  return <>
    <circle cx="164" cy="151" r="135" fill={paint('halo')}/>
    <circle cx="164" cy="151" r="63" fill={paint('amber')}/>
    <path d="M0 496L200 302 440 552 700 234 900 413V800H0Z" fill="#273967"/>
    <path d="M0 592L244 449 422 563 701 270 900 448V800H0Z" fill={paint('hill')}/>
    <path d="M605 371L701 270 812 369 723 338 694 373 669 338Z" fill="#e1eeff"/>
    <path d="M0 605Q197 554 364 601T900 630V800H0Z" fill={paint('fluid')}/>
    {repeat(10,i=><path key={i} d={`M${(i*173)%800+16*Math.sin(i+t*7)} ${620+i*16}h76`} stroke={ice} strokeWidth="4" opacity=".55"/>)}
    {['evaporate','condense'].includes(step)&&repeat(19,i=>{
      const q=(t*1.7+i/19)%1;
      return <circle key={i} cx={155+i%5*38+344*q*q} cy={575-392*q} r={6+i%4} fill={ice} opacity={Math.sin(q*Math.PI)}/>;
    })}
    <g transform={`translate(610 157) scale(${cloud})`} fill={paint('cloud')}>
      <path d="M-150 63C-240 63 -247 -66 -130 -51C-98 -153 54 -161 87 -57C190 -99 246 61 136 63Z"/>
    </g>
    {rain && repeat(38,i=><path key={i} d={`M${451+(i*73)%317} ${224+((i*.31+t*4)%1)*143}l-8 24`} stroke={ice} strokeWidth="6" strokeLinecap="round"/>)}
    {['collect','rain'].includes(step)&&<path d="M707 383Q542 434 636 464T420 653" stroke={ice} fill="none" strokeWidth="17" strokeLinecap="round" pathLength="1" strokeDasharray="1" strokeDashoffset={step==='collect'?0:1-ease(t)}/>}
    {step==='collect'&&<path d="M707 383Q542 434 636 464T420 653" stroke="#2782ff" fill="none" strokeWidth="9" strokeDasharray="15 22" strokeDashoffset={-t*370}/>}
    <Label x={202} y={702} backing>Lake</Label>
    <Label x={275} y={53} color={gold}>{{evaporate:'Evaporation',condense:'Condensation',rain:'Precipitation',collect:'Runoff'}[step]}</Label>
  </>;
}

function Network({step,t,paint,frames}) {
  const browser=[154,379], resolver=[462,174], names=[751,174], web=[751,579];
  const route={query:[browser,resolver],lookup:[resolver,names],reply:[names,resolver,browser],connect:[browser,web]}[step];
  const u=ease(t)*(route.length-1);
  const n=Math.min(route.length-2,Math.floor(u));
  const [x,y]=route[n].map((v,i)=>v+(route[n+1][i]-v)*(u-n));
  return <>
    {[ [browser,resolver,names],[browser,web],route ].map((points,i)=>
      <polyline key={i} points={points.join(' ')} fill="none" stroke={i===2?ice:'#525482'} strokeWidth="5" strokeDasharray="10 10" strokeDashoffset={i===2?-frames:0}/>)}
    {[resolver,names,web].map(([a,b],i)=><g key={a+'-'+b} transform={`translate(${a} ${b})`}>
      {repeat(3,j=><g key={j} transform={`translate(0 ${(j-1)*45})`}>
        <rect x="-85" y="-21" width="170" height="41" rx="10" fill={paint('glass')} stroke={ice} strokeWidth="2"/>
        <circle cx="-60" r="7" fill={gold}/><path d="M-38 0H60" stroke={ice} strokeDasharray="5 7" strokeWidth="14"/>
      </g>)}
      <Label x={0} y={110}>{['Resolver','Name server','Web server'][i]}</Label>
    </g>)}
    <g transform="translate(154 379)">
      <rect x="-115" y="-86" width="230" height="158" rx="14" stroke={ice} strokeWidth="6" fill={paint('glass')}/>
      <path d="M-115 -51H115M0 72V100M-64 100H64" stroke={ice} strokeWidth="7"/>
      <circle cy="10" r="39" stroke={ice} strokeWidth="4" fill="none"/>
      <ellipse cy="10" rx="16" ry="39" stroke={ice} strokeWidth="4" fill="none"/>
      <path d="M-39 10H39" stroke={ice} strokeWidth="4"/><Label x={0} y={149}>Browser</Label>
    </g>
    <circle cx={x} cy={y} r="57" fill={paint('halo')}/><circle cx={x} cy={y} r="18" fill={gold}/>
  </>;
}

function Interest({step,t,paint}) {
  const phase=['principal','earn','reinvest','grow'].indexOf(step);
  const start=[0,6,8,8][phase], count=[6,2,0,3][phase];
  return <>
    <ellipse cx="450" cy="660" rx="252" ry="52" fill="#080c1c"/>
    {repeat(start+count,i=>{
      const amount=i<start?1:ease(t*count-(i-start));
      const y=624-44*i-(1-amount)*110;
      const color=i<6?'metal':i===10?'fluid':'amber';
      return <g key={i} transform={`translate(450 ${y})`} opacity={amount}>
        <path d="M-164 -32V0A164 42 0 0 0 164 0V-32Z" fill={paint(color)} stroke={ink} strokeWidth="3"/>
        <ellipse cy="-32" rx="164" ry="42" fill={paint(color)} stroke={ink} strokeWidth="4"/>
        <ellipse cy="-32" rx="129" ry="29" fill="none" stroke="white" opacity=".55" strokeWidth="4"/>
      </g>;
    })}
    {phase===2&&<rect x="260" width="380" y="217" height="470" rx="46" stroke={gold} strokeWidth="5" fill="none" strokeDasharray="20 14" strokeDashoffset={-t*272}/>}
    <Label x={450} y={745} color={gold}>{['Initial deposit','Interest added','New balance','Interest on interest'][phase]}</Label>
  </>;
}

const graphics={lift:Lift,water:Water,dns:Network,compound:Interest,fridge:Fridge,heart:Heart,zipper:Zipper,pinhole:Pinhole,pendulum:Pendulum,pulley:Pulley};
export function LessonGraphic({illustration, elapsedFrames, availableFrames}) {
  const id=useId().replace(/:/g,'');
  const paint=name=>'url(#'+id+name+')';
  const t=clamp(elapsedFrames/Math.max(1,availableFrames));
  const Graphic=graphics[illustration.lesson];
  const gradients={
    metal:['#7488ad','#e3f0fd','#7188b2','#d7e4f6'],
    amber:['#ffefae','#ffb448','#ee672f'],
    glass:['#92edff','#376398','#192240'],
    fluid:['#65eaff','#227df2'],hill:['#39968c','#103343'],cloud:['#fbffff','#a0bcdb'],
  };
  return <svg viewBox="0 0 900 800" width="100%" height="100%" aria-hidden="true" fontFamily="Arial, sans-serif"
    style={{display:'block',background:'radial-gradient(ellipse at 55% 36%,#22204b,#090e21 85%)'}}>
    <defs>
      {Object.entries(gradients).map(([name,colors])=>
        <linearGradient key={name} id={id+name} x2={name==='metal'?1:0} y2={name==='metal'?0:1}>
          {colors.map((color,i)=><stop key={i} offset={i/(colors.length-1)} stopColor={color}/>)}
        </linearGradient>)}
      <radialGradient id={id+'halo'}><stop stopColor={gold}/><stop offset="1" stopColor={gold} stopOpacity="0"/></radialGradient>
      <pattern id={id+'grid'} width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M40 0H0V40" fill="none" stroke="#9599da" opacity=".14" strokeWidth="2"/>
      </pattern>
    </defs>
    <rect width="900" height="800" fill={paint('grid')}/>
    <Graphic frames={Math.max(0,Math.min(elapsedFrames,availableFrames))} step={illustration.step} t={t} paint={paint}/>
  </svg>;
}

// Symbols stay inside the validated bounding box and move as one object.
export function Subject({shape,width,height,fill}) {
  const symbols = {
    car: () => <g transform="translate(50 70) scale(.23)"><Car paint={fill} glass="#85dafa"/></g>,
    gear: () => <g transform="translate(50 50)" fill={fill}>
      {repeat(10,i=><rect key={i} transform={`rotate(${i*36})`} x="-7" y="-48" rx="2" width="14" height="17"/>)}
      <circle r="37"/><circle r="26" stroke="white" strokeOpacity=".55" strokeWidth="4" fill="none"/>
      <circle r="12" fill={ink}/>
    </g>,
    cloud: () => <path d="M20 79C-5 79 -5 40 19 40C22 10 64 9 72 36C98 30 112 79 79 79Z" fill={fill}/>,
    droplet: () => <g><path d="M50 3C47 14 16 43 16 62A34 34 0 0 0 84 62C84 43 53 14 50 3" fill={fill}/>
      <path d="M28 60Q26 77 44 82" stroke="white" fill="none" strokeWidth="5"/></g>,
    sun: () => <g fill={fill}>{repeat(12,i=><rect key={i} transform={`rotate(${i*30} 50 50)`} x="47" y="1" width="6" height="12" rx="3"/>)}
      <circle cx="50" cy="50" r="31"/><circle cx="42" cy="40" r="16" fill="white" opacity=".24"/></g>,
    coin: () => <g><circle cx="50" cy="50" r="48" fill={fill}/><circle cx="50" cy="50" r="39" fill="none" stroke={ink} opacity=".45" strokeWidth="4"/>
      <path d="M50 22V78M65 32H43C25 32 27 50 43 50H57C73 50 73 68 57 68H34" stroke={ink} strokeWidth="6" fill="none"/></g>,
    server: () => <g>{repeat(3,i=><g key={i} transform={`translate(3 ${6+i*30})`}>
      <rect width="94" height="27" rx="5" fill={fill}/><circle cx="15" cy="13" r="5" fill={ink}/>
      <path d="M36 13H82" stroke={ink} strokeDasharray="4 4" strokeWidth="10"/></g>)}</g>,
    laptop: () => <g fill={fill}><rect x="9" y="14" width="82" height="63" rx="5"/>
      <rect x="14" y="19" width="72" height="53" rx="2" fill={ink}/><path d="M0 79H100L91 88H9Z"/>
      <path d="M25 33L39 45 25 57 M43 57H65" stroke={ice} strokeWidth="5" fill="none"/></g>,
    fan: () => <g fill={fill}>
      {repeat(3,i=><path key={i} transform={`rotate(${120*i} 50 50)`} d="M46 50Q23 12 52 2Q69 0 63 14L54 50Z"/>)}
      <circle cx="50" cy="50" r="10" stroke={ink} strokeWidth="3"/>
    </g>,
    bulb: () => <g fill={fill}>
      <circle cx="50" cy="40" r="40" opacity=".2"/>
      <path d="M36 73C36 55 19 56 19 37A31 31 0 0 1 81 37C81 56 64 55 64 73Z"/>
      <path d="M50 72V48L38 35M50 48L62 35" stroke={ink} strokeWidth="4" fill="none"/>
      <path d="M35 80H65M38 90H62" stroke="white" strokeWidth="6"/>
    </g>,
    battery: () => <g fill={fill}><rect x="5" y="24" width="82" height="52" rx="8" stroke="white" strokeWidth="4"/>
      <path d="M90 40H98V60H90Z"/><path d="M15 50H35M55 50H75M65 40V60" stroke={ink} strokeWidth="6"/></g>,
    chip: () => <g fill={fill}>{repeat(4,i=><path key={i} transform={`rotate(${90*i} 50 50)`}
      d="M27 3V21M42 3V21M57 3V21M72 3V21" stroke={fill} strokeWidth="7"/>)}
      <rect x="15" y="15" width="70" height="70" rx="8"/><rect x="29" y="29" width="42" height="42" rx="4" fill={ink}/></g>,
    phone: () => <g fill={fill}><rect x="22" y="3" width="56" height="94" rx="9"/>
      <rect x="27" y="12" width="46" height="71" rx="3" fill={ink}/><circle cx="50" cy="90" r="4" fill={ink}/></g>,
    parcel: () => <g fill={fill}><path d="M6 24L50 4L94 24V75L50 96L6 75Z"/>
      <path d="M6 24L50 45L94 24V75L50 96V45" fill={ink} fillOpacity=".25" stroke={ink} strokeWidth="3"/>
      <path d="M28 14L72 35V54" fill="none" stroke="white" strokeWidth="8"/></g>,
    leaf: () => <g><path d="M16 81Q0 15 94 6Q87 99 16 81" fill={fill}/>
      <path d="M5 94L77 23M34 65L31 40M50 51L73 54" fill="none" stroke={ink} strokeWidth="4"/></g>,
    magnet: () => <g fill="none" strokeWidth="24"><path d="M20 29V56A30 30 0 0 0 80 56V29" stroke={fill}/>
      <path d="M20 29V6M80 29V6" stroke="white"/></g>,
    person: () => <g fill={fill}>
      <circle cx="50" cy="15" r="13"/>
      <path d="M38 33Q50 27 62 33L75 56M38 33L25 56M40 52L35 93M60 52L65 93" stroke={fill} fill="none" strokeWidth="10" strokeLinecap="round"/>
      <rect x="36" y="31" width="28" height="34" rx="8"/>
    </g>,
    ring: () => <circle cx="50" cy="50" r="46" fill="none" stroke={fill} strokeWidth="6"/>,
    wavefront: () => <g stroke={fill} strokeWidth="4" fill="none">
      {[20,33,46].map(r=><circle key={r} cx="50" cy="50" r={r}/>)}
    </g>,
    wall: () => <g fill={fill}>
      {repeat(5,i=><g key={i} transform={'translate(0 '+(i*20)+')'}>
        {(i%2?[0,25,75]:[0,50]).map(x=><rect key={x} x={x+1} y="1" width={i%2&&x!==25?23:48} height="18" rx="2"/>)}
      </g>)}
    </g>,
    arrow: () => <path d="M3 41H58V20L98 50 58 80V59H3Z" fill={fill}/>,
  };
  return <svg x={-width/2} y={-height/2} width={width} height={height} viewBox="0 0 100 100">
    {symbols[shape]()}
  </svg>;
}
