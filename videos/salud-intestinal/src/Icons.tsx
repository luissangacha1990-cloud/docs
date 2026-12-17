import React from 'react';
import type {IconName} from './script';

type P = {size?: number};

const Gut: React.FC<P> = ({size = 400}) => (
  <svg width={size} height={size} viewBox="0 0 400 400">
    <path d="M90 120 C90 70 310 70 310 120 L310 300 C310 340 270 345 255 320" fill="none" stroke="#C2410C" strokeWidth={46} strokeLinecap="round" />
    <path d="M90 120 C90 70 310 70 310 120 L310 300 C310 340 270 345 255 320" fill="none" stroke="#F59E8B" strokeWidth={30} strokeLinecap="round" />
    <path d="M90 120 L90 280 C90 320 140 330 150 300" fill="none" stroke="#C2410C" strokeWidth={46} strokeLinecap="round" />
    <path d="M90 120 L90 280 C90 320 140 330 150 300" fill="none" stroke="#F59E8B" strokeWidth={30} strokeLinecap="round" />
    <path d="M150 160 C180 140 220 140 250 160 C280 180 250 210 220 200 C190 190 150 200 160 230 C170 260 230 250 250 270" fill="none" stroke="#B4533A" strokeWidth={30} strokeLinecap="round" />
    <path d="M150 160 C180 140 220 140 250 160 C280 180 250 210 220 200 C190 190 150 200 160 230 C170 260 230 250 250 270" fill="none" stroke="#FBC3B4" strokeWidth={16} strokeLinecap="round" />
    {[[130, 90], [270, 92], [300, 220], [85, 210], [200, 300]].map(([x, y], i) => (
      <circle key={i} cx={x} cy={y} r={9} fill="#4CB86B" stroke="#1F6B3A" strokeWidth={3} />
    ))}
  </svg>
);

const Plate: React.FC<P> = ({size = 400}) => (
  <svg width={size} height={size} viewBox="0 0 400 400">
    <circle cx="200" cy="210" r="150" fill="#FFFFFF" stroke="#D9D2C3" strokeWidth={8} />
    <path d="M200 210 L200 70 A140 140 0 0 0 60 210 Z" fill="#6CC47F" />
    <path d="M200 210 L60 210 A140 140 0 0 0 200 350 Z" fill="#5BB86F" />
    <path d="M200 210 L200 350 A140 140 0 0 0 340 210 Z" fill="#E9B872" />
    <path d="M200 210 L340 210 A140 140 0 0 0 200 70 Z" fill="#E07B5B" />
    <rect x="18" y="80" width="16" height="250" rx="8" fill="#9AA4AE" />
    <rect x="366" y="80" width="16" height="250" rx="8" fill="#9AA4AE" />
  </svg>
);

const Fiber: React.FC<P> = ({size = 400}) => (
  <svg width={size} height={size} viewBox="0 0 400 400">
    {[-14, 0, 14].map((rot, k) => (
      <g key={k} transform={`rotate(${rot} 200 380)`}>
        <path d="M200 380 L200 90" stroke="#B08A2E" strokeWidth={8} />
        {Array.from({length: 6}).map((_, i) => (
          <g key={i}>
            <ellipse cx={182} cy={110 + i * 34} rx={16} ry={28} transform={`rotate(-28 182 ${110 + i * 34})`} fill="#E8C25A" stroke="#B08A2E" strokeWidth={4} />
            <ellipse cx={218} cy={110 + i * 34} rx={16} ry={28} transform={`rotate(28 218 ${110 + i * 34})`} fill="#E8C25A" stroke="#B08A2E" strokeWidth={4} />
          </g>
        ))}
        <ellipse cx={200} cy={80} rx={14} ry={26} fill="#E8C25A" stroke="#B08A2E" strokeWidth={4} />
      </g>
    ))}
  </svg>
);

const Veg: React.FC<P> = ({size = 400}) => (
  <svg width={size} height={size} viewBox="0 0 400 400">
    <path d="M110 130 L250 330 L150 120 Z" fill="#F28C38" stroke="#B85E17" strokeWidth={6} strokeLinejoin="round" />
    <path d="M130 120 C100 70 120 50 140 90 C150 50 175 55 160 115" fill="#4CB86B" stroke="#1F6B3A" strokeWidth={5} />
    <circle cx="285" cy="170" r="75" fill="#E0463A" stroke="#9E2A20" strokeWidth={6} />
    <path d="M285 95 C290 75 310 70 320 80" stroke="#1F6B3A" strokeWidth={8} fill="none" strokeLinecap="round" />
    <ellipse cx="300" cy="80" rx="22" ry="11" fill="#4CB86B" transform="rotate(-20 300 80)" />
    {[[80, 300], [110, 320], [140, 305], [95, 345], [130, 350]].map(([x, y], i) => (
      <ellipse key={i} cx={x} cy={y} rx={22} ry={17} fill="#C98B4A" stroke="#8A5A2B" strokeWidth={4} />
    ))}
  </svg>
);

const Water: React.FC<P> = ({size = 400}) => (
  <svg width={size} height={size} viewBox="0 0 400 400">
    <path d="M200 40 C200 40 80 190 80 260 C80 330 135 370 200 370 C265 370 320 330 320 260 C320 190 200 40 200 40 Z" fill="#5BC0F0" stroke="#1F7FB8" strokeWidth={8} />
    <path d="M140 260 C140 300 165 325 195 330" stroke="#D9F2FF" strokeWidth={16} fill="none" strokeLinecap="round" />
  </svg>
);

const Walk: React.FC<P> = ({size = 400}) => (
  <svg width={size} height={size} viewBox="0 0 400 400">
    <circle cx="215" cy="70" r="34" fill="#8E7CF0" />
    <g stroke="#8E7CF0" strokeWidth={30} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <path d="M205 120 L185 220" />
      <path d="M195 150 L250 190 L285 170" />
      <path d="M195 150 L140 185 L120 230" />
      <path d="M185 220 L235 280 L230 350" />
      <path d="M185 220 L150 290 L100 320" />
    </g>
    <path d="M40 370 L360 370" stroke="#CFC8FF" strokeWidth={8} strokeLinecap="round" strokeDasharray="30 18" />
  </svg>
);

const Moon: React.FC<P> = ({size = 400}) => (
  <svg width={size} height={size} viewBox="0 0 400 400">
    <path d="M250 60 A150 150 0 1 0 340 270 A120 120 0 1 1 250 60 Z" fill="#F7D774" stroke="#C9A227" strokeWidth={8} />
    {[[90, 90, 10], [330, 110, 8], [70, 250, 7], [300, 340, 9]].map(([x, y, r], i) => (
      <circle key={i} cx={x} cy={y} r={r} fill="#FFF4C2" />
    ))}
    <text x="250" y="200" fontSize="60" fontWeight={900} fill="#5B7BD5" fontFamily="sans-serif">z</text>
    <text x="290" y="150" fontSize="44" fontWeight={900} fill="#5B7BD5" fontFamily="sans-serif">z</text>
  </svg>
);

const Alert: React.FC<P> = ({size = 400}) => (
  <svg width={size} height={size} viewBox="0 0 400 400">
    <path d="M200 50 L370 350 L30 350 Z" fill="#FFB020" stroke="#B45309" strokeWidth={10} strokeLinejoin="round" />
    <rect x="186" y="140" width="28" height="120" rx="14" fill="#1E1A16" />
    <circle cx="200" cy="300" r="18" fill="#1E1A16" />
  </svg>
);

const Heart: React.FC<P> = ({size = 400}) => (
  <svg width={size} height={size} viewBox="0 0 400 400">
    <path d="M200 350 C80 260 40 200 40 140 C40 90 80 55 125 55 C160 55 185 75 200 100 C215 75 240 55 275 55 C320 55 360 90 360 140 C360 200 320 260 200 350 Z" fill="#4CB86B" stroke="#1F6B3A" strokeWidth={8} />
    <path d="M130 190 L180 240 L275 140" stroke="#FFFFFF" strokeWidth={26} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ICONS: Record<IconName, React.FC<P>> = {
  gut: Gut, plate: Plate, fiber: Fiber, veg: Veg, water: Water, walk: Walk, moon: Moon, alert: Alert, heart: Heart,
};
