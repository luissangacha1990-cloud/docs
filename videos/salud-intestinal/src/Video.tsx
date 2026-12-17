import React from 'react';
import {AbsoluteFill, Audio, Loop, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {loadFont} from '@remotion/google-fonts/Montserrat';
import {ICONS} from './Icons';
import {SECTIONS, type Card, type Section} from './script';
import TIMINGS from './timings.json';

export const {fontFamily} = loadFont('normal', {weights: ['500', '700', '800', '900'], subsets: ['latin', 'latin-ext']});

export const FPS = 30;
const s = (sec: number) => Math.round(sec * FPS);
export const CREAM = '#FFF8EC';
export const INK = '#1E1A16';

// Narration starts LEAD s into each section and the section ends TAIL s after it.
const LEAD = 0.6;
const TAIL = 0.9;

type Timing = {duration: number; sentences: {start: number; end: number; w?: number[]}[]};
export const T = TIMINGS as Record<string, Timing>;

const TIMELINE = (() => {
  let t0 = 0;
  return SECTIONS.map((sec) => {
    const dur = LEAD + T[sec.id].duration + TAIL;
    const item = {sec, from: t0, dur};
    t0 += dur;
    return item;
  });
})();
export const TOTAL = s(TIMELINE[TIMELINE.length - 1].from + TIMELINE[TIMELINE.length - 1].dur);

/** frame (within the section) at which sentence i starts */
const sentFrame = (sec: Section, i: number) => s(LEAD + T[sec.id].sentences[Math.min(i, sec.sentences.length - 1)].start);
const cardFrame = (sec: Section, c: Card, idx: number) => {
  const same = sec.cards.filter((x, j) => j < idx && x.at === c.at).length;
  return sentFrame(sec, c.at) + s(0.9 * same);
};

/* ---------- helpers ---------- */
const usePop = (delay: number) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return spring({frame: frame - delay, fps, config: {damping: 14, mass: 0.7}});
};
export const Pop: React.FC<{delay: number; children: React.ReactNode; style?: React.CSSProperties; scale?: boolean}> = ({delay, children, style, scale}) => {
  const p = usePop(delay);
  const transform = scale ? `scale(${interpolate(p, [0, 1], [0.5, 1])})` : `translateY(${interpolate(p, [0, 1], [50, 0])}px)`;
  return <div style={{opacity: Math.min(1, p * 1.4), transform, ...style}}>{children}</div>;
};
export const Float: React.FC<{children: React.ReactNode}> = ({children}) => {
  const f = useCurrentFrame();
  return <div style={{transform: `translateY(${Math.sin(f / 45) * 14}px) rotate(${Math.sin(f / 80) * 3}deg)`}}>{children}</div>;
};
const Bubbles: React.FC<{color: string}> = ({color}) => {
  const f = useCurrentFrame();
  const dots = [[160, 220, 220], [1700, 300, 300], [300, 900, 260], [1550, 880, 200], [960, 560, 520], [1250, 140, 140]];
  return (
    <AbsoluteFill>
      {dots.map(([x, y, r], i) => (
        <div key={i} style={{position: 'absolute', left: x - r / 2, top: y - r / 2 + Math.sin((f + i * 40) / 60) * 22, width: r, height: r, borderRadius: '50%', background: color, opacity: 0.12}} />
      ))}
    </AbsoluteFill>
  );
};

export const KIND = {
  ok: {label: '✓', bg: '#1F8A4C'},
  tip: {label: '+', bg: '#2C6BD6'},
  warn: {label: '!', bg: '#D6452C'},
  stat: {label: '★', bg: '#C98A00'},
};

/* ---------- cards stack: newest at the bottom, older ones move up and fade after 4 ---------- */
const Cards: React.FC<{sec: Section}> = ({sec}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const starts = sec.cards.map((c, i) => cardFrame(sec, c, i));
  const springs = starts.map((st) => spring({frame: frame - st, fps, config: {damping: 16, mass: 0.8}}));
  const shown = springs.reduce((a, b) => a + b, 0);
  const SLOT = 150;
  const BOTTOM = 700;
  return (
    <div style={{position: 'absolute', left: 940, top: 0, width: 880, height: 1080}}>
      {sec.cards.map((c, k) => {
        if (frame < starts[k]) return null;
        const pos = shown - 1 - k;
        const opacity = Math.min(springs[k] * 1.4, interpolate(pos, [3, 3.8], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}));
        if (opacity <= 0.01) return null;
        return (
          <div key={k} style={{position: 'absolute', left: 0, width: 860, top: BOTTOM - pos * SLOT, opacity,
            display: 'flex', alignItems: 'center', gap: 26, background: 'rgba(255,248,236,0.97)', borderRadius: 28, padding: '24px 30px', boxShadow: '0 14px 34px rgba(0,0,0,0.25)'}}>
            <div style={{flexShrink: 0, width: 72, height: 72, borderRadius: 36, background: KIND[c.kind].bg, color: '#fff', fontSize: 40, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>{KIND[c.kind].label}</div>
            <div style={{fontSize: 42, fontWeight: 800, color: INK, lineHeight: 1.18}}>{c.text}</div>
          </div>
        );
      })}
    </div>
  );
};

/* ---------- subtitles ---------- */
const chunks = (text: string) => {
  const words = text.split(' ');
  const out: string[] = [];
  let cur: string[] = [];
  words.forEach((w, i) => {
    cur.push(w);
    const punct = /[,:;.?!]$/.test(w);
    const weak = w.length <= 3 && !punct && cur.length < 10 && i < words.length - 2;
    if ((cur.length >= 8 && !weak) || (punct && cur.length >= 4) || i === words.length - 1) {
      out.push(cur.join(' '));
      cur = [];
    }
  });
  return out;
};
const Subtitles: React.FC<{sec: Section}> = ({sec}) => {
  const frame = useCurrentFrame();
  const t = frame / FPS - LEAD;
  const tm = T[sec.id].sentences;
  let text = '';
  sec.sentences.forEach((sent, i) => {
    const {start, end} = tm[i];
    if (t < start - 0.05 || t > end + 0.25) return;
    const cs = chunks(sent);
    const w = tm[i].w;
    if (w) {
      // exact word timestamps: each chunk starts at its first word
      let k = 0;
      cs.forEach((c) => {
        if (t >= w[k] - 0.05) text = c;
        k += c.split(' ').length;
      });
    } else {
      const total = cs.reduce((a, c) => a + c.length, 0);
      let acc = start;
      cs.forEach((c) => {
        const d = ((end - start) * c.length) / total;
        if (t >= acc - 0.05 && t < acc + d) text = c;
        acc += d;
      });
    }
    if (!text && t >= end) text = cs[cs.length - 1];
  });
  if (!text) return null;
  return (
    <div style={{position: 'absolute', bottom: 56, width: '100%', display: 'flex', justifyContent: 'center'}}>
      <div style={{maxWidth: 1500, textAlign: 'center', fontSize: 46, fontWeight: 700, color: '#FFFFFF', background: 'rgba(10,8,6,0.72)', padding: '12px 30px', borderRadius: 18, lineHeight: 1.25}}>
        {text}
      </div>
    </div>
  );
};

/* ---------- title card for each habit ---------- */
const TitleCard: React.FC<{sec: Section}> = ({sec}) => {
  const Icon = ICONS[sec.icon];
  return (
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 80}}>
      <Pop delay={2} scale><Float><Icon size={440} /></Float></Pop>
      <div style={{display: 'flex', flexDirection: 'column', alignItems: 'flex-start', maxWidth: 1000}}>
        <Pop delay={0}>
          <div style={{fontSize: 52, fontWeight: 900, color: INK, background: sec.accent, padding: '10px 34px', borderRadius: 999, letterSpacing: 2, textTransform: 'uppercase'}}>{sec.kicker}</div>
        </Pop>
        <Pop delay={6} style={{marginTop: 26}}>
          <div style={{fontSize: 120, fontWeight: 900, color: CREAM, lineHeight: 1.02, letterSpacing: -2}}>{sec.title}</div>
        </Pop>
      </div>
    </AbsoluteFill>
  );
};

/* ---------- main layout: header + icon on the left, cards on the right ---------- */
const MainLayout: React.FC<{sec: Section}> = ({sec}) => {
  const Icon = ICONS[sec.icon];
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', left: 110, top: 170, width: 760}}>
        <Pop delay={0}>
          <div style={{display: 'inline-block', fontSize: 34, fontWeight: 900, color: INK, background: sec.accent, padding: '8px 26px', borderRadius: 999, letterSpacing: 2, textTransform: 'uppercase'}}>{sec.kicker}</div>
        </Pop>
        <Pop delay={4} style={{marginTop: 18}}>
          <div style={{fontSize: 72, fontWeight: 900, color: CREAM, lineHeight: 1.05}}>{sec.title}</div>
        </Pop>
        <Pop delay={8} scale style={{marginTop: 30, display: 'flex', justifyContent: 'center'}}>
          <Float><Icon size={420} /></Float>
        </Pop>
      </div>
      <Cards sec={sec} />
    </AbsoluteFill>
  );
};

/* ---------- closing: checklist recap + subscribe ---------- */
const RECAP = ['Cuida tu microbiota', 'Come con calma', 'Más fibra, poco a poco', 'Plato lleno de plantas', 'Bebe agua', 'Muévete cada día', 'Duerme bien'];
const Closing: React.FC<{sec: Section}> = ({sec}) => {
  const frame = useCurrentFrame();
  const tm = T[sec.id].sentences[0];
  const at = (i: number) => s(LEAD + tm.start + ((tm.end - tm.start) * (i + 1)) / (RECAP.length + 1));
  const sub = sentFrame(sec, 2);
  const share = sub + s(3.2);
  const pulse = frame > sub + 20 ? 1 + Math.max(0, Math.sin((frame - sub) / 7)) * 0.05 : 1;
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', left: 140, top: 170}}>
        <Pop delay={0}><div style={{fontSize: 34, fontWeight: 900, color: INK, background: sec.accent, padding: '8px 26px', borderRadius: 999, display: 'inline-block', letterSpacing: 2}}>RESUMEN</div></Pop>
        <div style={{marginTop: 26, display: 'flex', flexDirection: 'column', gap: 16}}>
          {RECAP.map((r, i) => (
            <Pop key={r} delay={at(i)}>
              <div style={{display: 'flex', alignItems: 'center', gap: 20}}>
                <div style={{width: 58, height: 58, borderRadius: 29, background: '#1F8A4C', color: '#fff', fontSize: 32, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>{i + 1}</div>
                <div style={{fontSize: 46, fontWeight: 800, color: CREAM}}>{r}</div>
              </div>
            </Pop>
          ))}
        </div>
      </div>
      <div style={{position: 'absolute', left: 1080, top: 260, width: 720, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 40}}>
        <Pop delay={sentFrame(sec, 1)}>
          <div style={{fontSize: 64, fontWeight: 900, color: CREAM, textAlign: 'center', lineHeight: 1.1}}>Tu intestino merece atención <span style={{color: '#FFB020'}}>todos los días</span></div>
        </Pop>
        <Pop delay={sub} scale>
          <div style={{transform: `scale(${pulse})`, display: 'flex', alignItems: 'center', gap: 22, background: '#E0262B', color: '#fff', fontSize: 52, fontWeight: 900, padding: '22px 50px', borderRadius: 18}}>
            <svg width="54" height="40" viewBox="0 0 54 40"><rect width="54" height="40" rx="10" fill="#fff" /><path d="M21 11 L36 20 L21 29 Z" fill="#E0262B" /></svg>
            Suscríbete a NATURAL
          </div>
        </Pop>
        <Pop delay={share}>
          <div style={{fontSize: 44, fontWeight: 800, color: INK, background: CREAM, padding: '16px 40px', borderRadius: 999}}>Compártelo con quien lo necesite</div>
        </Pop>
      </div>
    </AbsoluteFill>
  );
};

/* ---------- one section ---------- */
const SectionView: React.FC<{sec: Section; dur: number}> = ({sec, dur}) => {
  const frame = useCurrentFrame();
  const isHabit = sec.id.startsWith('h') || sec.id === 'alerta';
  const sw = isHabit ? sentFrame(sec, 1) - 4 : 0; // title card while the first sentence is spoken
  const titleOpacity = isHabit ? interpolate(frame, [sw - 10, sw], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}) : 0;
  const fade = interpolate(frame, [0, 8, s(dur) - 8, s(dur)], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{opacity: fade, background: `linear-gradient(140deg, #15120F 0%, #1E1913 50%, ${sec.accent}66 100%)`}}>
      <Bubbles color={sec.accent} />
      {titleOpacity > 0 && <AbsoluteFill style={{opacity: titleOpacity}}><TitleCard sec={sec} /></AbsoluteFill>}
      {frame >= sw && (
        <Sequence from={sw} layout="none">
          {sec.id === 'cierre' ? <Closing sec={sec} /> : <MainLayout sec={sec} />}
        </Sequence>
      )}
      <Subtitles sec={sec} />
    </AbsoluteFill>
  );
};

/* ---------- chapter bar + brand ---------- */
export const CHAPTERS = ['Microbiota', 'Comer con calma', 'Fibra', 'Plantas', 'Agua', 'Movimiento', 'Sueño'];
const HABITS = SECTIONS.map((x, i) => ({x, i})).filter(({x}) => /^h\d$/.test(x.id));
const ChapterBar: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', left: 60, top: 44, fontSize: 34, fontWeight: 900, letterSpacing: 6, color: CREAM}}>
        NATURAL<span style={{color: '#4CB86B'}}>.</span>
      </div>
      <div style={{position: 'absolute', left: 330, right: 60, top: 54, display: 'flex', gap: 10}}>
        {HABITS.map(({x, i}) => {
          const tl = TIMELINE[i];
          const p = interpolate(t, [tl.from, tl.from + tl.dur], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
          const active = t >= tl.from && t < tl.from + tl.dur;
          return (
            <div key={x.id} style={{flex: 1, minWidth: 0}}>
              <div style={{height: 10, borderRadius: 5, background: 'rgba(255,255,255,0.22)', overflow: 'hidden'}}>
                <div style={{width: `${p * 100}%`, height: '100%', background: x.accent}} />
              </div>
              <div style={{marginTop: 8, fontSize: 20, fontWeight: active ? 900 : 600, color: active ? CREAM : 'rgba(255,248,236,0.55)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>
                {i}. {CHAPTERS[i - 1]}
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export const SaludIntestinal: React.FC = () => (
  <AbsoluteFill style={{fontFamily, background: '#15120F'}}>
    {TIMELINE.map(({sec, from, dur}) => (
      <Sequence key={sec.id} from={s(from)} durationInFrames={s(dur)}>
        <SectionView sec={sec} dur={dur} />
        <Sequence from={s(LEAD)}>
          <Audio src={staticFile(`vo/${sec.id}.mp3`)} />
        </Sequence>
        {sec.cards.map((c, i) => (
          <Sequence key={i} from={cardFrame(sec, c, i)} durationInFrames={s(1)}>
            <Audio src={staticFile('pop.wav')} volume={0.22} />
          </Sequence>
        ))}
        <Sequence durationInFrames={s(1)}>
          <Audio src={staticFile('whoosh.wav')} volume={0.2} />
        </Sequence>
      </Sequence>
    ))}
    <ChapterBar />
    <Loop durationInFrames={s(80)}>
      <Audio src={staticFile('music.mp3')} volume={0.1} />
    </Loop>
  </AbsoluteFill>
);

/* ---------- thumbnail 1280×720 ---------- */
export const Miniatura: React.FC = () => {
  const Gut = ICONS.gut;
  return (
    <AbsoluteFill style={{fontFamily, background: 'linear-gradient(135deg,#0F3D2A 0%,#1F6B45 60%,#F2A007 140%)'}}>
      <div style={{position: 'absolute', right: -90, top: 160}}><Gut size={540} /></div>
      <div style={{position: 'absolute', left: 60, top: 70, display: 'flex', flexDirection: 'column', gap: 4}}>
        <div style={{fontSize: 150, fontWeight: 900, color: '#FFFFFF', lineHeight: 0.92, letterSpacing: -4, textShadow: '0 8px 0 rgba(0,0,0,0.35)'}}>CUIDA</div>
        <div style={{fontSize: 150, fontWeight: 900, color: '#FFFFFF', lineHeight: 0.92, letterSpacing: -4, textShadow: '0 8px 0 rgba(0,0,0,0.35)'}}>TU</div>
        <div style={{fontSize: 138, fontWeight: 900, color: '#FFB020', lineHeight: 0.92, letterSpacing: -4, textShadow: '0 8px 0 rgba(0,0,0,0.35)'}}>INTESTINO</div>
      </div>
      <div style={{position: 'absolute', left: 64, bottom: 56, fontSize: 52, fontWeight: 900, color: INK, background: CREAM, padding: '10px 30px', borderRadius: 16}}>7 HÁBITOS</div>
      <div style={{position: 'absolute', right: 40, bottom: 36, fontSize: 30, fontWeight: 900, letterSpacing: 6, color: CREAM}}>NATURAL<span style={{color: '#FFB020'}}>.</span></div>
    </AbsoluteFill>
  );
};
