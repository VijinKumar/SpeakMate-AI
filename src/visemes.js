// Text -> timed mouth shapes. Shapes are [jawOpen, mouthWide, mouthPucker], each 0..1.
export const SHAPES = {
  aa: [.85, .1, 0], E: [.45, .7, 0], I: [.3, .8, 0], O: [.6, 0, .7], U: [.35, 0, .95],
  PP: [0, 0, .1], FF: [.12, .2, 0], TH: [.25, .1, 0], DD: [.3, .2, 0], kk: [.3, .1, 0],
  CH: [.3, 0, .5], SS: [.15, .6, 0], nn: [.22, .2, 0], RR: [.3, 0, .4], _: [0, 0, 0],
};

export function wordToVisemes(word) {
  const s = word.toLowerCase().replace(/[^a-z]/g, '');
  const out = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i], d = s.slice(i, i + 2);
    let k;
    if (d === 'th') { k = 'TH'; i++; }
    else if (d === 'ch' || d === 'sh') { k = 'CH'; i++; }
    else if ('bpm'.includes(c)) k = 'PP';
    else if ('fv'.includes(c)) k = 'FF';
    else if ('tdl'.includes(c)) k = 'DD';
    else if ('kgqc'.includes(c)) k = 'kk';
    else if ('szx'.includes(c)) k = 'SS';
    else if (c === 'n') k = 'nn';
    else if (c === 'r') k = 'RR';
    else if (c === 'j') k = 'CH';
    else if (c === 'a') k = 'aa';
    else if (c === 'e') k = 'E';
    else if ('iy'.includes(c)) k = 'I';
    else if (c === 'o') k = 'O';
    else if ('uw'.includes(c)) k = 'U';
    else continue;
    if (out[out.length - 1] !== k) out.push(k);
  }
  return out;
}

// Estimate when each viseme is spoken. rate = speaking speed (1 = normal). Times are seconds from start.
export function schedule(text, rate = 1) {
  const r = Math.max(.5, rate), q = [];
  let t = .05;
  for (const tok of text.match(/[A-Za-z']+|[.,!?;:]/g) || []) {
    if (/^[.,!?;:]$/.test(tok)) { t += (/[.!?]/.test(tok) ? .38 : .18) / r; continue; }
    const v = wordToVisemes(tok);
    const dur = Math.max(.16, tok.length * .065 / r);
    v.forEach((k, i) => q.push({ k, a: t + i * dur / v.length, b: t + (i + 1) * dur / v.length }));
    t += dur + .03 / r;
  }
  return q;
}

export function shapeAt(queue, t) {
  const hit = queue.find(x => t >= x.a && t < x.b);
  return hit ? SHAPES[hit.k] : SHAPES._;
}
