import React from 'react';

const cool = '#55dfff', warm = '#ff865e';

// A dim pipe shows the whole circuit. Tracers follow the active section in path order.
function Stream({d, color, active, frames}) {
  return <g fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} stroke="#0a1126" strokeWidth="32"/>
    <path d={d} stroke={color} strokeWidth="23" opacity={active ? .95 : .34}/>
    {active && <path d={d} pathLength="100" stroke="white" strokeWidth="9"
      strokeDasharray="3 17" strokeDashoffset={-frames * .55}/>}
  </g>;
}

function Focus({x,y,t,children}) {
  const zoom = 1 + .048 * Math.sin(Math.PI*t);
  return <g transform={`translate(${x} ${y}) scale(${zoom}) translate(${-x} ${-y})`}>{children}</g>;
}

export function Fridge({step,t,frames,paint}) {
  const paths = {
    absorb: ['M385 130V190H250Q205 190 205 235T250 280H445Q490 280 490 325T445 370H250Q205 370 205 415T250 460H385V570',cool,330,325],
    compress: ['M385 570V642H672',cool,527,642],
    release: ['M672 642V520H743Q785 520 785 480T743 440H670Q628 440 628 400T670 360H743Q785 360 785 320T743 280H670Q628 280 628 240T670 200H745V130H570',warm,710,360],
    expand: ['M570 130H385',warm,495,130],
  };
  const [,,x,y] = paths[step];
  const compression = (1 - Math.cos(frames * Math.PI / 24))/2;
  return <Focus x={x} y={y} t={t}>
    <rect x="70" y="64" width="500" height="666" rx="44" fill={paint('metal')}/>
    <rect x="95" y="90" width="450" height="612" rx="25" fill="#132945"/>
    <rect x="110" y="105" width="420" height="472" rx="20" fill={paint('glass')} opacity=".45"/>
    {[212,350,486].map((a,i)=><g key={a} transform={`translate(156 ${a})`}>
      <path d="M0 -29Q-8 -55 18 -52Q22 -32 0 -29" fill="#82ed9b"/>
      <path d="M0 -28C-50 -50 -33 46 0 26C33 46 50 -50 0 -28" fill={['#ff6a65','#8ac85b','#ffc060'][i]}/>
      <path d="M-38 36H33" stroke="white" strokeWidth="8"/>
    </g>)}
    {Object.entries(paths).map(([key,[d,color]])=><Stream key={key} d={d} color={color} frames={frames} active={step===key}/>)}
    <path d="M520 105L465 155V105L520 155Z" stroke="white" fill={paint('amber')} strokeWidth="5"/>
    <rect x="430" y="590" width="151" height="105" rx="24" fill={paint('metal')} stroke="#131b36" strokeWidth="6"/>
    <rect x="447" y="608" width="117" height="68" rx="10" fill="#182442"/>
    <path d="M450 641H496M496 616V668" stroke={warm} strokeWidth="13" transform={`translate(${step==='compress'?compression*55:0} 0)`}/>
    {['absorb','release'].includes(step) && [0,1,2].map(i=>{
      const phase=(frames/56+i/3)%1;
      const outside=step==='release';
      return <path key={i} d="M-22 0H18M4 -14L18 0L4 14" stroke={warm} fill="none" strokeWidth="8"
        transform={`translate(${(outside?791:225)+phase*55} ${(outside?221:234)+i*91})`} opacity={Math.sin(phase*Math.PI)}/>;
    })}
  </Focus>;
}

export function Heart({step,t,frames}) {
  const paths = {
    return: ['M430 712H192Q118 712 118 638V414Q118 327 220 327H352V505',cool,300,430],
    lungs: ['M352 505Q247 505 247 420V236Q247 146 333 146',cool,250,220],
    fill: ['M567 146Q669 146 669 236V282Q669 327 567 327H535V505','#ff677c',585,300],
    pump: ['M535 505Q627 505 627 418V395Q627 342 694 342Q782 342 782 433V631Q782 712 698 712H470','#ff677c',655,505],
  };
  const [,,x,y]=paths[step];
  const pulse=Math.sin(frames*Math.PI/27)**4;
  const drawing = (key) => <Stream key={key} d={paths[key][0]} color={paths[key][1]} active={step===key} frames={frames}/>;
  return <Focus x={x} y={y} t={t}>
    {[1,-1].map(side=><g key={side} transform={`translate(450 0) scale(${side} 1)`}>
      <path d="M24 80C30 21 113 54 153 116S231 287 121 227L52 200Q24 190 24 154Z" fill="#954e78" stroke="#ffacc1" strokeWidth="6"/>
      <path d="M0 38V113L90 158L133 196M90 158L106 116" stroke="#ffc6d7" strokeWidth="11" fill="none"/>
    </g>)}
    <g transform={`translate(450 443) scale(${1-.061*pulse})`}>
      <path d="M0 -158C-126 -240 -213 -131 -167 5Q-145 122 32 199Q151 165 165 -18C190 -168 123 -225 0 -158" fill="#702d58" stroke="#ff99a9" strokeWidth="12"/>
      <path d="M-13 -144Q-128 -192 -144 -78Q-96 -32 -13 -70Z M-14 -39Q-100 -10 -132 -43Q-102 97 6 133Z" fill="#276baf"/>
      <path d="M15 -143Q135 -192 140 -81Q111 -39 15 -70Z M15 -40Q74 -9 140 -47Q141 76 40 146Z" fill="#d24762"/>
    </g>
    {Object.keys(paths).filter(key=>key!==step).map(drawing)}
    {drawing(step)}
    <rect x="320" y="677" width="260" height="70" rx="35" fill="#221e41" stroke="#c2b9ff" strokeWidth="4"/>
    <text x="450" y="724" fontSize="32" fontWeight="bold" textAnchor="middle" fill="white">Body</text>
  </Focus>;
}
