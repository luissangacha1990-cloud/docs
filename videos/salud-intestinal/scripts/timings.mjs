// Calcula cuándo empieza y termina cada frase de la narración, a partir de las pausas del audio.
// Uso: npm run timings   (lee public/vo/<id>.mp3 y escribe src/timings.json)
// Si existe scripts/words/<id>.json (marcas por palabra de ElevenLabs) se usan esas; si no, las pausas del audio.
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const {SECTIONS} = await import(path.join(root, 'src/script.ts'));

const run = (args) => execFileSync(args[0], args.slice(1), {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
const probe = (f) => parseFloat(run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]));

const silencesOf = (f) => {
  const r = execFileSync('bash', ['-c', `ffmpeg -hide_banner -i "${f}" -af silencedetect=noise=-38dB:d=0.18 -f null - 2>&1`], {encoding: 'utf8'});
  const starts = [...r.matchAll(/silence_start: ([\d.]+)/g)].map((m) => parseFloat(m[1]));
  const ends = [...r.matchAll(/silence_end: ([\d.]+)/g)].map((m) => parseFloat(m[1]));
  return starts.map((s, i) => ({start: s, end: ends[i] ?? s}));
};

const out = {};
for (const sec of SECTIONS) {
  const f = path.join(root, 'public/vo', `${sec.id}.mp3`);
  const dur = probe(f);
  const wf = path.join(root, 'scripts/words', `${sec.id}.json`);
  const words = existsSync(wf) ? JSON.parse(readFileSync(wf, 'utf8')) : [];
  const counts = sec.sentences.map((x) => x.trim().split(/\s+/).length);
  if (words.length && words.length === counts.reduce((a, b) => a + b, 0)) {
    let k = 0;
    const sentences = counts.map((c) => {
      const ws = words.slice(k, k + c);
      k += c;
      return {start: ws[0].start, end: ws[c - 1].end, w: ws.map((x) => x.start)};
    });
    out[sec.id] = {duration: +dur.toFixed(3), sentences};
    console.log(`${sec.id.padEnd(7)} ${dur.toFixed(1)}s  ${counts.length} frases  (marcas por palabra)`);
    continue;
  }
  const sil = silencesOf(f);
  // speech bounds: drop leading/trailing silence
  const lead = sil.length && sil[0].start < 0.05 ? sil.shift().end : 0;
  const tail = sil.length && sil[sil.length - 1].end > dur - 0.05 ? sil.pop().start : dur;
  const n = sec.sentences.length;
  const chars = sec.sentences.map((s) => s.length + 8);
  const total = chars.reduce((a, b) => a + b, 0);
  const expected = [];
  let acc = 0;
  for (let i = 0; i < n - 1; i++) {
    acc += chars[i];
    expected.push(lead + ((tail - lead) * acc) / total);
  }
  // DP: pick n-1 ordered pauses close to the expected boundaries, preferring longer pauses
  const c = sil.filter((s) => s.start > lead && s.end < tail);
  const m = c.length;
  if (m < n - 1) throw new Error(`${sec.id}: ${m} pauses for ${n - 1} sentence breaks`);
  const cost = (i, j) => Math.abs((c[j].start + c[j].end) / 2 - expected[i]) - 1.5 * (c[j].end - c[j].start);
  const INF = 1e9;
  const dp = Array.from({length: n - 1}, () => new Array(m).fill(INF));
  const from = Array.from({length: n - 1}, () => new Array(m).fill(-1));
  for (let j = 0; j < m; j++) dp[0][j] = cost(0, j);
  for (let i = 1; i < n - 1; i++) {
    let best = INF, bestK = -1;
    for (let j = 0; j < m; j++) {
      if (j - 1 >= 0 && dp[i - 1][j - 1] < best) {
        best = dp[i - 1][j - 1];
        bestK = j - 1;
      }
      if (bestK >= 0) {
        dp[i][j] = best + cost(i, j);
        from[i][j] = bestK;
      }
    }
  }
  const pick = [];
  if (n > 1) {
    let j = dp[n - 2].indexOf(Math.min(...dp[n - 2]));
    for (let i = n - 2; i >= 0; i--) {
      pick.unshift(c[j]);
      j = from[i][j];
    }
  }
  const sentences = [];
  for (let i = 0; i < n; i++) {
    const start = i === 0 ? lead : pick[i - 1].end;
    const end = i === n - 1 ? tail : pick[i].start;
    sentences.push({start: +start.toFixed(3), end: +end.toFixed(3)});
  }
  out[sec.id] = {duration: +dur.toFixed(3), sentences};
  const drift = pick.map((p, i) => ((p.start + p.end) / 2 - expected[i]).toFixed(2)).join(' ');
  console.log(`${sec.id.padEnd(7)} ${dur.toFixed(1)}s  ${n} frases  desvío vs. estimación: ${drift}`);
}
writeFileSync(path.join(root, 'src/timings.json'), JSON.stringify(out, null, 1) + '\n');
