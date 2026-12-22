import React from 'react';
import {
  AbsoluteFill, Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing,
} from 'remotion';
import {loadFont} from '@remotion/google-fonts/Montserrat';
import {Chamomile, Ginger, Mint, Turmeric} from './Illustrations';

const {fontFamily} = loadFont('normal', {weights: ['500', '700', '800', '900'], subsets: ['latin', 'latin-ext']});

const FPS = 30;
const s = (sec: number) => Math.round(sec * FPS);

// Narration starts VO_LEAD seconds into each scene; each scene lasts as long as its voice clip plus a short tail.
const VO_LEAD = 0.25;
const DUR = {hook: 10.4, turn: 2.3, ginger: 10.5, turmeric: 18.9, chamomile: 10.8, mint: 9.5, close: 10.8};
type Key = keyof typeof DUR;
const ORDER: Key[] = ['hook', 'turn', 'ginger', 'turmeric', 'chamomile', 'mint', 'close'];
const SCENES = {} as Record<Key, readonly [number, number]>;
ORDER.reduce((t0, k) => {
  SCENES[k] = [t0, t0 + DUR[k]];
  return t0 + DUR[k];
}, 0);
export const TOTAL = s(SCENES.close[1]);
// time (s) within a scene at which a word is spoken, from the narration's word timestamps
const v = (sec: number) => s(VO_LEAD + sec);

const CREAM = '#FFF8EC';
const useLand = () => {
  const {width, height} = useVideoConfig();
  return width > height;
};
const INK = '#1E1A16';

const usePop = (delay: number, damping = 14) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return spring({frame: frame - delay, fps, config: {damping, mass: 0.7}});
};

const Pop: React.FC<{delay: number; children: React.ReactNode; style?: React.CSSProperties; from?: 'up' | 'scale'}> = ({
  delay, children, style, from = 'up',
}) => {
  const p = usePop(delay);
  const transform = from === 'scale' ? `scale(${interpolate(p, [0, 1], [0.4, 1])})` : `translateY(${interpolate(p, [0, 1], [60, 0])}px)`;
  return <div style={{opacity: Math.min(1, p * 1.4), transform, ...style}}>{children}</div>;
};

const Float: React.FC<{children: React.ReactNode; amp?: number; speed?: number}> = ({children, amp = 14, speed = 40}) => {
  const frame = useCurrentFrame();
  return (
    <div style={{transform: `translateY(${Math.sin(frame / speed * Math.PI) * amp}px) rotate(${Math.sin(frame / (speed * 1.7) * Math.PI) * 3}deg)`}}>
      {children}
    </div>
  );
};

const Bubbles: React.FC<{color: string}> = ({color}) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const sx = width / 1080, sy = height / 1920;
  const dots = [
    [120, 300, 180], [930, 520, 240], [180, 1500, 260], [900, 1650, 160], [540, 900, 420], [80, 1050, 120],
  ];
  return (
    <AbsoluteFill>
      {dots.map(([x, y, r], i) => (
        <div key={i} style={{
          position: 'absolute', left: x * sx - r / 2, top: y * sy - r / 2 + Math.sin((frame + i * 37) / 50) * 25,
          width: r, height: r, borderRadius: '50%', background: color, opacity: 0.18,
        }} />
      ))}
    </AbsoluteFill>
  );
};

/* ---------- HOOK ---------- */
const Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const words = ['¿Tu', 'médico', 'sabe', 'que', 'tomas'];
  const wordAt = [0, 0.24, 0.64, 0.96, 1.12];
  const shake = frame > v(1.44) + 10 && frame < v(1.44) + 30 ? Math.sin(frame * 2.2) * 6 : 0;
  const land = useLand();
  return (
    <AbsoluteFill style={{background: 'linear-gradient(160deg,#2A1A0B 0%,#5B3209 55%,#C26A00 100%)'}}>
      <Bubbles color="#FFB020" />
      <AbsoluteFill style={land ? {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 60} : {alignItems: 'center', paddingTop: 300}}>
        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', order: land ? 0 : 0}}>
        <div style={{display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0 26px', width: 900}}>
          {words.map((w, i) => (
            <Pop key={w} delay={v(wordAt[i])}><span style={{fontSize: 104, fontWeight: 800, color: CREAM}}>{w}</span></Pop>
          ))}
        </div>
        <Pop delay={v(1.44)} from="scale" style={{marginTop: 10}}>
          <div style={{fontSize: 170, fontWeight: 900, color: '#FFB020', transform: `translateX(${shake}px)`, textShadow: '0 10px 0 #7A3F00'}}>
            CÚRCUMA?
          </div>
        </Pop>
        {!land && (
          <Pop delay={v(2.4)} style={{marginTop: 30}}>
            <Float><Turmeric size={380} /></Float>
          </Pop>
        )}
        <Pop delay={v(3.44)} style={{marginTop: 20}}>
          <div style={{background: CREAM, color: INK, fontSize: 64, fontWeight: 900, padding: '18px 40px', borderRadius: 24}}>
            4 hierbas que <span style={{color: '#1F8A4C'}}>SÍ</span> funcionan
          </div>
        </Pop>
        <Pop delay={v(6.36)} style={{marginTop: 34}}>
          <div style={{fontSize: 54, fontWeight: 700, color: CREAM, textAlign: 'center', width: 860}}>
            …y el riesgo que nadie te cuenta <span style={{color: '#FFB020'}}>antes de comprarlas</span>
          </div>
        </Pop>
        </div>
        {land && (
          <Pop delay={v(2.4)} from="scale">
            <Float><Turmeric size={600} /></Float>
          </Pop>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ---------- TURN ---------- */
const Turn: React.FC = () => {
  const icons = [Ginger, Turmeric, Chamomile, Mint];
  const colors = ['#E3B778', '#F2A007', '#FFFFFF', '#4CB86B'];
  const land = useLand();
  return (
    <AbsoluteFill style={{background: CREAM, alignItems: 'center', justifyContent: 'center'}}>
      <Pop delay={0}><div style={{fontSize: 100, fontWeight: 900, color: INK, textAlign: 'center', lineHeight: 1.05}}>Vamos<br />una por una</div></Pop>
      <div style={{display: 'flex', flexWrap: 'wrap', width: land ? 1600 : 760, justifyContent: 'center', gap: 40, marginTop: land ? 60 : 70}}>
        {icons.map((Icon, i) => (
          <Pop key={i} delay={10 + i * 8} from="scale">
            <div style={{width: 330, height: 330, borderRadius: 60, background: i === 2 ? '#DCEFD3' : `${colors[i]}33`, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
              <Icon size={260} />
              <div style={{position: 'absolute', top: -18, left: -18, width: 86, height: 86, borderRadius: 43, background: INK, color: CREAM, fontSize: 52, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>{i + 1}</div>
            </div>
          </Pop>
        ))}
      </div>
    </AbsoluteFill>
  );
};

/* ---------- HERB SCENE ---------- */
type Item = {kind: 'ok' | 'tip' | 'warn'; text: React.ReactNode; at: number};
const KIND = {
  ok: {label: '✓', bg: '#1F8A4C'},
  tip: {label: '+', bg: '#2C6BD6'},
  warn: {label: '!', bg: '#D6452C'},
};

const Herb: React.FC<{
  num: number; name: string; accent: string; bg: string; dark?: boolean;
  Illustration: React.FC<{size?: number}>; items: Item[]; evidence: string;
}> = ({num, name, accent, bg, dark = true, Illustration, items, evidence}) => {
  const fg = dark ? CREAM : INK;
  const land = useLand();
  return (
    <AbsoluteFill style={{background: bg}}>
      <Bubbles color={accent} />
      <AbsoluteFill style={land ? {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 70, paddingTop: 40} : {alignItems: 'center', paddingTop: 250}}>
        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 28}}>
          <Pop delay={0} from="scale">
            <div style={{width: 120, height: 120, borderRadius: 60, background: accent, color: INK, fontSize: 70, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>{num}</div>
          </Pop>
          <Pop delay={4}><div style={{fontSize: 118, fontWeight: 900, color: fg, letterSpacing: -2}}>{name}</div></Pop>
        </div>
        <Pop delay={8} from="scale" style={{marginTop: 10}}>
          <Float><Illustration size={470} /></Float>
        </Pop>
        <Pop delay={14}>
          <div style={{fontSize: 34, fontWeight: 700, color: fg, opacity: 0.85, border: `3px solid ${accent}`, borderRadius: 40, padding: '8px 26px', marginTop: 6}}>
            Evidencia: {evidence}
          </div>
        </Pop>
        </div>
        <div style={{display: 'flex', flexDirection: 'column', gap: 26, marginTop: land ? 0 : 40, width: land ? 860 : 900}}>
          {items.map((it, i) => (
            <Pop key={i} delay={s(it.at)}>
              <div style={{display: 'flex', alignItems: 'center', gap: 26, background: dark ? 'rgba(255,248,236,0.96)' : '#FFFFFF', borderRadius: 30, padding: '24px 30px', boxShadow: '0 12px 30px rgba(0,0,0,0.18)'}}>
                <div style={{flexShrink: 0, width: 74, height: 74, borderRadius: 37, background: KIND[it.kind].bg, color: '#fff', fontSize: 46, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>{KIND[it.kind].label}</div>
                <div style={{fontSize: 46, fontWeight: 700, color: INK, lineHeight: 1.18}}>{it.text}</div>
              </div>
            </Pop>
          ))}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const B: React.FC<{children: React.ReactNode; c?: string}> = ({children, c = '#C2410C'}) => <span style={{color: c, fontWeight: 900}}>{children}</span>;

/* ---------- CLOSE ---------- */
const Close: React.FC = () => {
  const frame = useCurrentFrame();
  const pulse = 1 + Math.max(0, Math.sin((frame - v(8)) / 6)) * 0.06 * (frame > v(8) ? 1 : 0);
  const land = useLand();
  return (
    <AbsoluteFill style={{background: 'linear-gradient(170deg,#0F3D2A 0%,#1F6B45 100%)'}}>
      <Bubbles color="#9BE3B4" />
      <AbsoluteFill style={land ? {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 60, paddingTop: 40} : {alignItems: 'center', paddingTop: 260}}>
        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
        <Pop delay={0} from="scale">
          <div style={{fontSize: 120, fontWeight: 900, color: CREAM, textAlign: 'center', lineHeight: 1.02}}>
            Natural <span style={{color: '#FFB020'}}>≠</span><br />sin riesgos
          </div>
        </Pop>
        <div style={{display: 'flex', gap: 10, marginTop: 40}}>
          {[Ginger, Turmeric, Chamomile, Mint].map((Icon, i) => (
            <Pop key={i} delay={8 + i * 5} from="scale"><Icon size={200} /></Pop>
          ))}
        </div>
        </div>
        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
        <Pop delay={v(3.2)} style={{marginTop: land ? 0 : 40}}>
          <div style={{fontSize: 56, fontWeight: 700, color: CREAM, textAlign: 'center', width: land ? 760 : 880, lineHeight: 1.2}}>
            ¿Tomas medicamentos o estás embarazada?
          </div>
        </Pop>
        <Pop delay={v(6.08)} style={{marginTop: 24}}>
          <div style={{fontSize: 70, fontWeight: 900, color: INK, background: '#FFB020', padding: '16px 40px', borderRadius: 24}}>
            Pregunta primero
          </div>
        </Pop>
        <Pop delay={v(7.52)} style={{marginTop: 70}}>
          <div style={{transform: `scale(${pulse})`, display: 'flex', alignItems: 'center', gap: 24, background: CREAM, borderRadius: 999, padding: '22px 44px'}}>
            <svg width="56" height="70" viewBox="0 0 56 70"><path d="M4 4 H52 V66 L28 48 L4 66 Z" fill="#1F6B45" /></svg>
            <span style={{fontSize: land ? 44 : 52, fontWeight: 900, color: INK}}>Guárdalo para tenerlo a mano</span>
          </div>
        </Pop>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ---------- OVERLAYS ---------- */
const Progress: React.FC = () => {
  const frame = useCurrentFrame();
  const w = interpolate(frame, [0, TOTAL], [0, 100], {easing: Easing.linear});
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', top: 70, left: 60, right: 60, height: 14, borderRadius: 7, background: 'rgba(255,255,255,0.3)'}}>
        <div style={{width: `${w}%`, height: '100%', borderRadius: 7, background: '#FFB020'}} />
      </div>
      <div style={{position: 'absolute', top: 102, width: '100%', display: 'flex', justifyContent: 'center'}}>
        <div style={{fontSize: 28, fontWeight: 600, color: '#FFF8EC', background: 'rgba(30,26,22,0.55)', padding: '6px 22px', borderRadius: 30}}>
          Informativo · No sustituye el consejo médico
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Fade: React.FC<{dur: number; children: React.ReactNode}> = ({dur, children}) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 8, dur - 8, dur], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return <AbsoluteFill style={{opacity: o}}>{children}</AbsoluteFill>;
};

const Scene: React.FC<{range: readonly [number, number]; children: React.ReactNode}> = ({range, children}) => {
  const from = s(range[0]);
  const dur = s(range[1]) - from;
  return (
    <Sequence from={from} durationInFrames={dur}>
      <Fade dur={dur}>{children}</Fade>
    </Sequence>
  );
};

// Item reveal times (absolute seconds) for the pop sound
const POPS: number[] = [];

const herbItems = {
  ginger: [
    {kind: 'ok', at: VO_LEAD + 2.0, text: <>Alivia las <B>náuseas</B>, incluso en el embarazo</>},
    {kind: 'warn', at: VO_LEAD + 6.48, text: <>¿Tomas <B>anticoagulantes</B>? Consulta antes</>},
  ] as Item[],
  turmeric: [
    {kind: 'ok', at: VO_LEAD + 1.92, text: <>Puede reducir el dolor de la <B>artrosis de rodilla</B></>},
    {kind: 'tip', at: VO_LEAD + 6.48, text: <>Sola se absorbe mal: tómala con <B c="#2C6BD6">pimienta negra</B></>},
    {kind: 'warn', at: VO_LEAD + 10.16, text: <>En suplemento: interactúa con <B>anticoagulantes</B> y, en casos raros, daña el <B>hígado</B></>},
  ] as Item[],
  chamomile: [
    {kind: 'ok', at: VO_LEAD + 2.24, text: <>Puede ayudar con la <B>ansiedad leve</B></>},
    {kind: 'warn', at: VO_LEAD + 6.4, text: <>Evítala si eres alérgico a la <B>ambrosía</B> o las <B>margaritas</B></>},
  ] as Item[],
  mint: [
    {kind: 'ok', at: VO_LEAD + 2.0, text: <>El aceite en <B>cápsulas entéricas</B> alivia el <B>colon irritable</B></>},
    {kind: 'warn', at: VO_LEAD + 6.56, text: <>Puede <B>empeorar el reflujo</B></>},
  ] as Item[],
};
(Object.keys(herbItems) as (keyof typeof herbItems)[]).forEach((k) => {
  herbItems[k].forEach((it) => POPS.push(SCENES[k][0] + it.at));
});

export const HierbasShort: React.FC = () => (
  <AbsoluteFill style={{fontFamily, background: INK}}>
    <Scene range={SCENES.hook}><Hook /></Scene>
    <Scene range={SCENES.turn}><Turn /></Scene>
    <Scene range={SCENES.ginger}>
      <Herb num={1} name="Jengibre" accent="#E3B778" bg="linear-gradient(165deg,#3B2A17 0%,#7A5530 100%)" Illustration={Ginger} evidence="buena" items={herbItems.ginger} />
    </Scene>
    <Scene range={SCENES.turmeric}>
      <Herb num={2} name="Cúrcuma" accent="#F2A007" bg="linear-gradient(165deg,#3A1F00 0%,#A35A00 100%)" Illustration={Turmeric} evidence="moderada" items={herbItems.turmeric} />
    </Scene>
    <Scene range={SCENES.chamomile}>
      <Herb num={3} name="Manzanilla" accent="#FFC928" bg="linear-gradient(165deg,#DDEBCF 0%,#F7F1D9 100%)" dark={false} Illustration={Chamomile} evidence="modesta" items={herbItems.chamomile} />
    </Scene>
    <Scene range={SCENES.mint}>
      <Herb num={4} name="Menta" accent="#4CB86B" bg="linear-gradient(165deg,#0B3320 0%,#1D6B42 100%)" Illustration={Mint} evidence="buena (cápsulas)" items={herbItems.mint} />
    </Scene>
    <Scene range={SCENES.close}><Close /></Scene>
    <Progress />
    <Audio src={staticFile('music.mp3')} volume={(f) => interpolate(f, [0, 20, TOTAL - 45, TOTAL], [0, 0.16, 0.16, 0], {extrapolateRight: 'clamp'})} />
    {ORDER.map((k) => (
      <Sequence key={`vo-${k}`} from={s(SCENES[k][0] + VO_LEAD)} durationInFrames={s(DUR[k])}>
        <Audio src={staticFile(`vo/${k}.mp3`)} />
      </Sequence>
    ))}
    {POPS.map((t, i) => (
      <Sequence key={i} from={s(t)} durationInFrames={s(1)}>
        <Audio src={staticFile('pop.wav')} volume={0.3} />
      </Sequence>
    ))}
    {[SCENES.turn[0], SCENES.ginger[0], SCENES.turmeric[0], SCENES.chamomile[0], SCENES.mint[0], SCENES.close[0]].map((t, i) => (
      <Sequence key={`w${i}`} from={Math.max(0, s(t) - 6)} durationInFrames={s(1)}>
        <Audio src={staticFile('whoosh.wav')} volume={0.25} />
      </Sequence>
    ))}
  </AbsoluteFill>
);
