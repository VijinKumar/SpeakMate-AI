// Text -> timed mouth shapes. Shapes are [jawOpen, mouthWide, mouthPucker], each 0..1.
export const SHAPES = {
  aa: [.85, .1, 0], E: [.45, .7, 0], I: [.3, .8, 0], O: [.6, 0, .7], U: [.35, 0, .95],
  PP: [0, 0, .1], FF: [.12, .2, 0], TH: [.25, .1, 0], DD: [.3, .2, 0], kk: [.3, .1, 0],
  CH: [.3, 0, .5], SS: [.15, .6, 0], nn: [.22, .2, 0], RR: [.3, 0, .4], _: [0, 0, 0],
};
const VOWEL_KEYS = new Set(['aa', 'E', 'I', 'O', 'U']);
const DIGRAPHS = { th: 'TH', ch: 'CH', sh: 'CH', ph: 'FF', oo: 'U', ee: 'I', ea: 'I', ie: 'I', ou: 'aa', ow: 'O',
  ai: 'E', ay: 'E', oa: 'O', au: 'O', aw: 'O', ew: 'U', ck: 'kk', ng: 'nn' };
const SINGLE = { a: 'aa', e: 'E', i: 'I', o: 'O', u: 'U', y: 'I', w: 'U', j: 'CH', r: 'RR', n: 'nn' };
for (const c of 'bpm') SINGLE[c] = 'PP';
for (const c of 'fv') SINGLE[c] = 'FF';
for (const c of 'tdl') SINGLE[c] = 'DD';
for (const c of 'kgqch') SINGLE[c] = 'kk';
for (const c of 'szx') SINGLE[c] = 'SS';

export function wordToVisemes(word) {
  let s = word.toLowerCase().replace(/[^a-z]/g, '');
  if (s.length > 3 && s.endsWith('e') && !'aeiouy'.includes(s[s.length - 2])) s = s.slice(0, -1); // silent final e
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let k = DIGRAPHS[s.slice(i, i + 2)];
    if (k) i++; else k = SINGLE[s[i]];
    if (k && out[out.length - 1] !== k) out.push(k);
  }
  return out;
}

// Estimate when each viseme is spoken. rate = speaking speed (1 = normal). Times are seconds from the start.
// Returns { queue, words, total }; words carry their character offset so speech-boundary events can re-sync.
export function schedule(text, rate = 1) {
  const r = Math.max(.5, rate), queue = [], words = [];
  let t = .05;
  for (const m of text.matchAll(/[A-Za-z']+|\d+|[.,!?;:]/g)) {
    const tok = m[0];
    if (/^[.,!?;:]$/.test(tok)) { t += (/[.!?]/.test(tok) ? .38 : .18) / r; continue; }
    const v = /^\d/.test(tok) ? ['DD', 'U', 'nn'] : wordToVisemes(tok);
    const dur = Math.max(.14, (/^\d/.test(tok) ? 4 : tok.length) * .062 / r);
    const wts = v.map(k => VOWEL_KEYS.has(k) ? 1.7 : .8), sum = wts.reduce((a, b) => a + b, 0) || 1;
    let a = t;
    v.forEach((k, i) => { const b = a + dur * wts[i] / sum; queue.push({ k, a, b }); a = b; });
    words.push({ a: t, b: t + dur, ci: m.index, len: tok.length });
    t += dur + .03 / r;
  }
  return { queue, words, total: t };
}

export function shapeAt(queue, t) {
  const hit = queue.find(x => t >= x.a && t < x.b);
  return hit ? SHAPES[hit.k] : SHAPES._;
}
