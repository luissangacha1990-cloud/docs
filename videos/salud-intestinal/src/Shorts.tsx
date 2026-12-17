// Shorts verticales (1080×1920): uno por hábito.
// Cada Short = gancho propio (public/shorts/hook_<id>.mp3) + el tramo del hábito del vídeo largo
// (public/vo/<id>.mp3, recortado a las frases RANGE) + cierre común (public/shorts/cta.mp3).
import React from 'react';
import {AbsoluteFill, Audio, Loop, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ICONS} from './Icons';
import {SECTIONS, type Section} from './script';
import {CHAPTERS, CREAM, FPS, Float, INK, KIND, Pop, T, fontFamily} from './Video';
import W_h1 from '../scripts/words/shorts/hook_h1.json';
import W_h2 from '../scripts/words/shorts/hook_h2.json';
import W_h3 from '../scripts/words/shorts/hook_h3.json';
import W_h4 from '../scripts/words/shorts/hook_h4.json';
import W_h5 from '../scripts/words/shorts/hook_h5.json';
import W_h6 from '../scripts/words/shorts/hook_h6.json';
import W_h7 from '../scripts/words/shorts/hook_h7.json';
import W_cta from '../scripts/words/shorts/cta.json';

type Word = {text: string; start: number; end: number};
const HOOK_WORDS: Record<string, Word[]> = {h1: W_h1, h2: W_h2, h3: W_h3, h4: W_h4, h5: W_h5, h6: W_h6, h7: W_h7};
const CTA_WORDS: Word[] = W_cta;

/** sentences of the long-video narration used in each Short: [first, last] (skips "Hábito número X" and references to other parts) */
const RANGE: Record<string, [number, number]> = {h1: [1, 7], h2: [1, 8], h3: [1, 8], h4: [2, 8], h5: [1, 8], h6: [1, 7], h7: [1, 8]};
/** on-screen hook headline */
export const HOOK_TITLE: Record<string, string> = {
  h1: '¿Sabías que no digieres solo?',
  h2: '¿Te hinchas después de comer?',
  h3: 'Casi nadie come suficiente fibra',
  h4: 'Cambia esto en tu plato',
  h5: 'Fibra sin agua = problema',
  h6: 'Camina después de comer',
  h7: 'Tu intestino tiene horario',
};

const s = (sec: number) => Math.round(sec * FPS);
const LEAD = 0.15;
const GAP = 0.35;
const TAIL = 1.6;

const dur = (ws: Word[]) => ws[ws.length - 1].end;

type Plan = {
  sec: Section;
  idx: number; // 1..7
  hookEnd: number;
  bodyFrom: number; // time in the Short where the body starts
  trimStart: number; // time in the habit clip where the body starts
  trimEnd: number;
  ctaFrom: number;
  total: number;
};
export const planFor = (id: string): Plan => {
  const sec = SECTIONS.find((x) => x.id === id)!;
  const [a, b] = RANGE[id];
  const tm = T[id].sentences;
  const trimStart = Math.max(0, tm[a].start - 0.12);
  const trimEnd = tm[b].end + 0.2;
  const hookEnd = LEAD + dur(HOOK_WORDS[id]);
  const bodyFrom = hookEnd + GAP;
  const ctaFrom = bodyFrom + (trimEnd - trimStart) + GAP;
  const total = ctaFrom + dur(CTA_WORDS) + TAIL;
  return {sec, idx: Number(id.slice(1)), hookEnd, bodyFrom, trimStart, trimEnd, ctaFrom, total};
};
export const SHORT_IDS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7'];
export const shortFrames = (id: string) => s(planFor(id).total);

/* ---------- captions: chunks of up to 5 words with the current word highlighted ---------- */
type Chunk = {start: number; end: number; words: string[]; starts: number[]};
const chunkWords = (words: string[], starts: number[], end: number): Chunk[] => {
  const out: Chunk[] = [];
  let cur: number[] = [];
  words.forEach((w, i) => {
    cur.push(i);
    const punct = /[,:;.?!]$/.test(w);
    const weak = w.length <= 3 && !punct && i < words.length - 2;
    if ((cur.length >= 5 && !weak) || (punct && cur.length >= 2) || cur.length >= 7 || i === words.length - 1) {
      out.push({start: starts[cur[0]], end: 0, words: cur.map((k) => words[k]), starts: cur.map((k) => starts[k])});
      cur = [];
    }
  });
  out.forEach((c, i) => (c.end = i < out.length - 1 ? out[i + 1].start : end));
  return out;
};
const captionsFor = (p: Plan): Chunk[] => {
  const shift = (ws: Word[], off: number) => chunkWords(ws.map((w) => w.text), ws.map((w) => w.start + off), dur(ws) + off);
  const out = shift(HOOK_WORDS[p.sec.id], LEAD);
  const [a, b] = RANGE[p.sec.id];
  const tm = T[p.sec.id].sentences;
  const off = p.bodyFrom - p.trimStart;
  for (let i = a; i <= b; i++) {
    const words = p.sec.sentences[i].split(' ');
    let starts = tm[i].w;
    if (!starts) {
      // no word timestamps for this clip: spread by length
      const total = words.reduce((x, w) => x + w.length + 1, 0);
      let acc = tm[i].start;
      starts = words.map((w) => {
        const st = acc;
        acc += ((tm[i].end - tm[i].start) * (w.length + 1)) / total;
        return st;
      });
    }
    out.push(...chunkWords(words, starts.map((x) => x + off), tm[i].end + off));
  }
  out.push(...shift(CTA_WORDS, p.ctaFrom));
  return out;
};

const Captions: React.FC<{chunks: Chunk[]; accent: string}> = ({chunks, accent}) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  let c: Chunk | undefined;
  for (const x of chunks) if (t >= x.start - 0.04 && t < x.end + 0.25) c = x;
  if (!c) return null;
  const pop = interpolate(t - c.start, [0, 0.12], [0.9, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <div style={{position: 'absolute', top: 1235, left: 60, right: 60, display: 'flex', justifyContent: 'center'}}>
      <div style={{transform: `scale(${pop})`, textAlign: 'center', fontSize: 74, fontWeight: 900, lineHeight: 1.15, color: '#fff',
        textShadow: '0 5px 0 rgba(0,0,0,0.55), 0 0 24px rgba(0,0,0,0.55)', WebkitTextStroke: '2px rgba(0,0,0,0.6)'}}>
        {c.words.map((w, i) => {
          const on = t >= c!.starts[i] - 0.04 && (i === c!.words.length - 1 || t < c!.starts[i + 1]);
          return (
            <span key={i} style={{color: on ? accent : '#fff'}}>
              {w}{i < c!.words.length - 1 ? ' ' : ''}
            </span>
          );
        })}
      </div>
    </div>
  );
};

/* ---------- background ---------- */
const Background: React.FC<{accent: string}> = ({accent}) => {
  const f = useCurrentFrame();
  const dots = [[150, 300, 260], [940, 420, 320], [200, 1100, 300], [900, 1350, 240], [540, 820, 600], [820, 1750, 200]];
  return (
    <AbsoluteFill style={{background: `linear-gradient(165deg, #15120F 0%, #1E1913 45%, ${accent}77 100%)`}}>
      {dots.map(([x, y, r], i) => (
        <div key={i} style={{position: 'absolute', left: x - r / 2, top: y - r / 2 + Math.sin((f + i * 40) / 60) * 24, width: r, height: r, borderRadius: '50%', background: accent, opacity: 0.12}} />
      ))}
    </AbsoluteFill>
  );
};

/* ---------- hook: big icon + headline ---------- */
const Hook: React.FC<{p: Plan}> = ({p}) => {
  const Icon = ICONS[p.sec.icon];
  return (
    <AbsoluteFill style={{alignItems: 'center'}}>
      <Pop delay={-12} style={{marginTop: 250}}>
        <div style={{fontSize: 44, fontWeight: 900, color: INK, background: p.sec.accent, padding: '10px 34px', borderRadius: 999, letterSpacing: 2}}>HÁBITO {p.idx} DE 7</div>
      </Pop>
      <Pop delay={-10} style={{marginTop: 34, padding: '0 70px'}}>
        <div style={{fontSize: 108, fontWeight: 900, color: CREAM, lineHeight: 1.02, textAlign: 'center', letterSpacing: -2}}>{HOOK_TITLE[p.sec.id]}</div>
      </Pop>
      <Pop delay={-6} scale style={{marginTop: 50}}>
        <Float><Icon size={400} /></Float>
      </Pop>
    </AbsoluteFill>
  );
};

/* ---------- body: header + stacked cards ---------- */
/** cards shown in the Short and the frame (relative to body start) each appears; cards before the range show at the start */
const cardPlan = (p: Plan) => {
  const [a, b] = RANGE[p.sec.id];
  const tm = T[p.sec.id].sentences;
  const cards = p.sec.cards.filter((c) => c.at <= b);
  const starts = cards.map((c, i) => {
    const same = cards.filter((x, j) => j < i && Math.max(x.at, a) === Math.max(c.at, a)).length;
    return s(Math.max(0, tm[Math.max(c.at, a)].start - p.trimStart) + 0.9 * same) + 6;
  });
  return {cards, starts};
};
const Body: React.FC<{p: Plan}> = ({p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const Icon = ICONS[p.sec.icon];
  const {cards, starts} = cardPlan(p);
  const springs = starts.map((st) => spring({frame: frame - st, fps, config: {damping: 16, mass: 0.8}}));
  const shown = springs.reduce((x, y) => x + y, 0);
  const SLOT = 178;
  const BOTTOM = 980;
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', left: 70, top: 230, right: 330}}>
        <Pop delay={0}>
          <div style={{display: 'inline-block', fontSize: 40, fontWeight: 900, color: INK, background: p.sec.accent, padding: '8px 28px', borderRadius: 999, letterSpacing: 2, textTransform: 'uppercase'}}>{p.sec.kicker} de 7</div>
        </Pop>
        <Pop delay={4} style={{marginTop: 20}}>
          <div style={{fontSize: 84, fontWeight: 900, color: CREAM, lineHeight: 1.03}}>{p.sec.title}</div>
        </Pop>
      </div>
      <Pop delay={8} scale style={{position: 'absolute', right: 60, top: 220}}>
        <Float><Icon size={260} /></Float>
      </Pop>
      {cards.map((c, k) => {
        if (frame < starts[k]) return null;
        const pos = shown - 1 - k;
        const opacity = Math.min(springs[k] * 1.4, interpolate(pos, [2, 2.8], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}));
        if (opacity <= 0.01) return null;
        return (
          <div key={k} style={{position: 'absolute', left: 60, right: 60, top: BOTTOM - pos * SLOT, opacity, transform: `scale(${interpolate(springs[k], [0, 1], [0.85, 1])})`,
            display: 'flex', alignItems: 'center', gap: 28, background: 'rgba(255,248,236,0.97)', borderRadius: 30, padding: '26px 32px', boxShadow: '0 14px 34px rgba(0,0,0,0.28)'}}>
            <div style={{flexShrink: 0, width: 80, height: 80, borderRadius: 40, background: KIND[c.kind].bg, color: '#fff', fontSize: 44, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>{KIND[c.kind].label}</div>
            <div style={{fontSize: 46, fontWeight: 800, color: INK, lineHeight: 1.16}}>{c.text}</div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

/* ---------- call to action: the 7 habits with this one highlighted ---------- */
const Cta: React.FC<{p: Plan}> = ({p}) => {
  return (
    <AbsoluteFill style={{alignItems: 'center'}}>
      <Pop delay={0} style={{marginTop: 220}}>
        <div style={{fontSize: 70, fontWeight: 900, color: CREAM, textAlign: 'center', lineHeight: 1.08}}>
          <span style={{color: '#FFB020'}}>7 hábitos</span> para<br />cuidar tu intestino
        </div>
      </Pop>
      <div style={{marginTop: 40, display: 'flex', flexDirection: 'column', gap: 14, width: 760}}>
        {CHAPTERS.map((c, i) => {
          const me = i + 1 === p.idx;
          return (
            <Pop key={c} delay={4 + i * 3}>
              <div style={{display: 'flex', alignItems: 'center', gap: 22, padding: '12px 24px', borderRadius: 20, background: me ? p.sec.accent : 'rgba(255,248,236,0.08)'}}>
                <div style={{width: 62, height: 62, borderRadius: 31, background: me ? INK : 'rgba(255,248,236,0.18)', color: me ? p.sec.accent : CREAM, fontSize: 34, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>{i + 1}</div>
                <div style={{fontSize: 46, fontWeight: 800, color: me ? INK : 'rgba(255,248,236,0.75)'}}>{c}</div>
                {me && <div style={{marginLeft: 'auto', fontSize: 30, fontWeight: 900, color: INK}}>HOY</div>}
              </div>
            </Pop>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
const FollowButton: React.FC = () => {
  const frame = useCurrentFrame();
  const pulse = frame > 20 ? 1 + Math.max(0, Math.sin((frame - 20) / 7)) * 0.05 : 1;
  return (
    <div style={{position: 'absolute', top: 1440, width: '100%', display: 'flex', justifyContent: 'center'}}>
      <Pop delay={0} scale>
        <div style={{transform: `scale(${pulse})`, display: 'flex', alignItems: 'center', gap: 22, background: '#E0262B', color: '#fff', fontSize: 56, fontWeight: 900, padding: '24px 52px', borderRadius: 20}}>
          <svg width="58" height="42" viewBox="0 0 54 40"><rect width="54" height="40" rx="10" fill="#fff" /><path d="M21 11 L36 20 L21 29 Z" fill="#E0262B" /></svg>
          Sígueme en NATURAL
        </div>
      </Pop>
    </div>
  );
};

/* ---------- top bar: brand + progress ---------- */
const TopBar: React.FC<{p: Plan}> = ({p}) => {
  const frame = useCurrentFrame();
  const prog = frame / s(p.total);
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', left: 0, top: 0, height: 12, width: `${prog * 100}%`, background: p.sec.accent}} />
      <div style={{position: 'absolute', left: 70, top: 110, fontSize: 38, fontWeight: 900, letterSpacing: 7, color: CREAM}}>
        NATURAL<span style={{color: '#4CB86B'}}>.</span>
      </div>
      <div style={{position: 'absolute', right: 70, top: 118, display: 'flex', gap: 10}}>
        {CHAPTERS.map((c, i) => (
          <div key={c} style={{width: 34, height: 12, borderRadius: 6, background: i + 1 === p.idx ? p.sec.accent : i + 1 < p.idx ? 'rgba(255,248,236,0.5)' : 'rgba(255,248,236,0.2)'}} />
        ))}
      </div>
    </AbsoluteFill>
  );
};

const Fade: React.FC<{len: number; children: React.ReactNode; fadeIn?: boolean}> = ({len, children, fadeIn = true}) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, fadeIn ? 8 : 0.01, len - 8, len], [fadeIn ? 0 : 1, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return <AbsoluteFill style={{opacity: o}}>{children}</AbsoluteFill>;
};

export const HabitShort: React.FC<{id: string}> = ({id}) => {
  const p = planFor(id);
  const chunks = captionsFor(p);
  const bodyF = s(p.bodyFrom);
  const ctaF = s(p.ctaFrom);
  return (
    <AbsoluteFill style={{fontFamily, background: '#15120F'}}>
      <Background accent={p.sec.accent} />
      <Sequence durationInFrames={bodyF}>
        <Fade len={bodyF} fadeIn={false}><Hook p={p} /></Fade>
      </Sequence>
      <Sequence from={bodyF} durationInFrames={ctaF - bodyF}>
        <Fade len={ctaF - bodyF}><Body p={p} /></Fade>
      </Sequence>
      <Sequence from={ctaF}>
        <Cta p={p} />
      </Sequence>
      <Sequence from={ctaF + s(2.4)}>
        <FollowButton />
      </Sequence>
      <TopBar p={p} />
      <Captions chunks={chunks} accent="#FFC83D" />

      <Sequence from={s(LEAD)}><Audio src={staticFile(`shorts/hook_${id}.mp3`)} /></Sequence>
      <Sequence from={bodyF}>
        <Audio src={staticFile(`vo/${id}.mp3`)} startFrom={s(p.trimStart)} endAt={s(p.trimEnd)} />
      </Sequence>
      <Sequence from={ctaF}><Audio src={staticFile('shorts/cta.mp3')} /></Sequence>
      {cardPlan(p).starts.map((st, i) => (
        <Sequence key={i} from={bodyF + st} durationInFrames={s(1)}><Audio src={staticFile('pop.wav')} volume={0.22} /></Sequence>
      ))}
      <Sequence from={bodyF - 6} durationInFrames={s(1)}><Audio src={staticFile('whoosh.wav')} volume={0.35} /></Sequence>
      <Sequence from={ctaF - 6} durationInFrames={s(1)}><Audio src={staticFile('whoosh.wav')} volume={0.35} /></Sequence>
      <Loop durationInFrames={s(80)}>
        <Audio src={staticFile('music.mp3')} volume={0.1} />
      </Loop>
    </AbsoluteFill>
  );
};
