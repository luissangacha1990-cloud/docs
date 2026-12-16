import React from 'react';

export const Ginger: React.FC<{size?: number}> = ({size = 420}) => (
  <svg width={size} height={size} viewBox="0 0 400 400">
    <g fill="#E3B778" stroke="#A9773E" strokeWidth={6}>
      <ellipse cx="200" cy="230" rx="130" ry="70" />
      <ellipse cx="110" cy="160" rx="45" ry="70" transform="rotate(-25 110 160)" />
      <ellipse cx="215" cy="135" rx="40" ry="72" transform="rotate(8 215 135)" />
      <ellipse cx="305" cy="170" rx="42" ry="62" transform="rotate(35 305 170)" />
      <ellipse cx="300" cy="290" rx="55" ry="38" transform="rotate(-15 300 290)" />
    </g>
    <g stroke="#B9874E" strokeWidth={5} strokeLinecap="round" fill="none">
      <path d="M120 225 q15 -8 30 0" /><path d="M190 255 q15 -8 30 0" /><path d="M250 215 q15 -8 30 0" />
      <path d="M200 120 q12 -6 24 0" /><path d="M100 150 q12 -6 24 0" />
    </g>
    <circle cx="160" cy="300" r="34" fill="#F6E2A8" stroke="#A9773E" strokeWidth={6} />
    <circle cx="160" cy="300" r="20" fill="none" stroke="#E3C47A" strokeWidth={4} />
  </svg>
);

export const Turmeric: React.FC<{size?: number}> = ({size = 420}) => (
  <svg width={size} height={size} viewBox="0 0 400 400">
    <path d="M40 330 Q200 120 360 330 Z" fill="#F2A007" stroke="#C97C00" strokeWidth={6} />
    <path d="M110 300 Q200 190 290 300" fill="none" stroke="#FFC23D" strokeWidth={10} strokeLinecap="round" opacity={0.7} />
    <g transform="translate(250 95) rotate(-18)">
      <path d="M-95 0 C-95 -30 95 -34 110 -6 C120 14 100 30 70 28 C20 26 -95 34 -95 0 Z" fill="#E07B00" stroke="#9E5200" strokeWidth={6} />
      <path d="M-40 -22 q-6 22 0 44 M10 -24 q-6 24 0 48 M60 -20 q-6 22 0 42" stroke="#B86200" strokeWidth={5} fill="none" />
      <ellipse cx="-95" cy="2" rx="16" ry="28" fill="#FFB020" stroke="#9E5200" strokeWidth={5} />
    </g>
    <g fill="#2B2420">
      {[[70,350],[95,362],[120,352],[300,356],[325,348],[345,362],[200,365],[170,358]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={9} />
      ))}
    </g>
  </svg>
);

const Flower: React.FC<{cx: number; cy: number; r: number}> = ({cx, cy, r}) => (
  <g>
    {Array.from({length: 16}).map((_, i) => (
      <ellipse key={i} cx={cx} cy={cy - r * 0.95} rx={r * 0.22} ry={r * 0.62} fill="#FFFFFF" stroke="#E4E4DA" strokeWidth={3}
        transform={`rotate(${(360 / 16) * i} ${cx} ${cy})`} />
    ))}
    <circle cx={cx} cy={cy} r={r * 0.42} fill="#FFC928" stroke="#E0A100" strokeWidth={5} />
    <circle cx={cx - r * 0.1} cy={cy - r * 0.1} r={r * 0.15} fill="#FFE27A" />
  </g>
);

export const Chamomile: React.FC<{size?: number}> = ({size = 420}) => (
  <svg width={size} height={size} viewBox="0 0 400 400">
    <path d="M200 390 C200 320 160 300 150 250" stroke="#5E9E4A" strokeWidth={8} fill="none" strokeLinecap="round" />
    <path d="M200 390 C210 320 270 300 280 230" stroke="#5E9E4A" strokeWidth={8} fill="none" strokeLinecap="round" />
    <Flower cx={150} cy={190} r={85} />
    <Flower cx={290} cy={190} r={58} />
  </svg>
);

const Leaf: React.FC<{x: number; y: number; rot: number; s: number; c: string}> = ({x, y, rot, s, c}) => (
  <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
    <path d="M0 0 C40 -40 110 -40 150 0 C110 40 40 40 0 0 Z" fill={c} stroke="#1F6B3A" strokeWidth={5} />
    <path d="M5 0 L140 0" stroke="#1F6B3A" strokeWidth={4} />
    {[30, 60, 90, 115].map((v) => (
      <g key={v}><path d={`M${v} 0 L${v + 18} -18`} stroke="#1F6B3A" strokeWidth={3} /><path d={`M${v} 0 L${v + 18} 18`} stroke="#1F6B3A" strokeWidth={3} /></g>
    ))}
  </g>
);

export const Mint: React.FC<{size?: number}> = ({size = 420}) => (
  <svg width={size} height={size} viewBox="0 0 400 400">
    <path d="M200 395 L200 60" stroke="#2F7D47" strokeWidth={9} strokeLinecap="round" />
    <Leaf x={200} y={300} rot={-20} s={1.15} c="#4CB86B" />
    <Leaf x={200} y={300} rot={200} s={1.15} c="#43A862" />
    <Leaf x={200} y={200} rot={-30} s={0.95} c="#5BC77A" />
    <Leaf x={200} y={200} rot={210} s={0.95} c="#4CB86B" />
    <Leaf x={200} y={110} rot={-50} s={0.7} c="#6FD48C" />
    <Leaf x={200} y={110} rot={230} s={0.7} c="#5BC77A" />
  </svg>
);
