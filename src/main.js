import './style.css';
import { avatar } from './avatar.js';
import { lessons, practiceReply, matchWords, composeReply } from './tutor.js';
import { remoteTutor } from './api.js';
import { listen, stopListening, recognizer, pickVoice } from './speech.js';

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let mode = 'Daily', turn = 0, busy = false, auto = false, asr, engine, tts, speakerEmbedding, face;
let question = lessons[mode][0], dialog = [], audio, ctx;
let history = JSON.parse(localStorage.getItem('speakmate-history') || '[]');

$('app').innerHTML = `
<header><div class="brand"><img class="logo" src="./icon-192.png" alt="">SpeakMate <b>AI</b><small>YOUR PERSONAL ENGLISH COACH</small></div><span class="pill">Voice coach</span></header>
<section class="hero"><div id="avatar"></div><div class="overlay"><span class="pill" id="who">● SOPHIA</span><span id="status">Ready to practise</span></div></section>
<section class="controls"><button id="hear">▶ Listen</button><button id="mic" class="mic">🎙 Start conversation</button><button id="stop">■ Stop</button></section>
<section class="panel"><div class="label">YOUR LEARNING PLAN</div>
<div class="selectors"><select id="level"><option>Beginner</option><option selected>Intermediate</option><option>Advanced</option></select><select id="lang"><option value="ta">English + தமிழ்</option><option value="en">English only</option></select></div>
<div id="modes"></div><h2 id="prompt"></h2>
<p id="hint">Tap <b>Start conversation</b>. Sophia asks a question, then your microphone turns on by itself. Answer out loud and she will correct you, give an example and ask the next question.</p>
<div id="messages" aria-live="polite"></div>
<form id="form"><input id="entry" placeholder="Your answer appears here (or type it)…" autocomplete="off"><button id="send">Send</button></form></section>
<section class="panel"><h2>Voice setup</h2>
<p>Speech recognition uses your phone or browser (Android app, Chrome). The optional models below work fully offline after one download.</p>
<button id="speech">Load Whisper speech model</button><button id="ai">Load local AI (WebGPU)</button><button id="voice">Load local neural voice</button>
<p id="setup" aria-live="polite">Ready. Tap Start conversation.</p>
<label><input type="checkbox" id="deviceVoice" checked> Use the device voice when the neural voice is not loaded</label>
<label>Speaking speed <input id="speed" type="range" min="0.65" max="1.2" step="0.05" value="0.9"></label></section>
<section class="panel"><h2>My progress</h2><p id="stats"></p><button id="clear">Clear history</button></section>
<footer>SpeakMate • Typed or spoken answers go to the tutor server only when it is online; otherwise the built-in tutor is used.</footer>`;

try { face = avatar($('avatar')); if (location.hash === '#debug') window.__sm = face; }
catch { $('avatar').textContent = 'Sophia • 3D requires WebGL'; }

const status = s => { $('status').textContent = s; };
const setup = s => { $('setup').textContent = s; };
const stats = () => { $('stats').textContent = `${history.length} answers practised • ${history.filter(x => x.corrected !== x.text).length} corrections recorded`; };
const setPrompt = q => { question = q; $('prompt').textContent = q; };
function setMic(on) { $('mic').textContent = on ? '■ End conversation' : '🎙 Start conversation'; $('mic').classList.toggle('on', on); }
const listening = on => document.body.classList.toggle('listening', on);

function bubble(who, text) {
  const e = document.createElement('div'); e.className = 'bubble ' + who; e.textContent = text;
  $('messages').append(e); e.scrollIntoView({ block: 'nearest' }); return e;
}
// "You said / Better sentence / Why / Example / Next question" card, built with textContent (AI text is untrusted).
function feedbackCard(r, said) {
  const card = document.createElement('div'); card.className = 'bubble coach card';
  const row = (label, text, cls) => {
    if (!text) return;
    const l = document.createElement('b'); l.textContent = label;
    const p = document.createElement('div'); p.textContent = text; if (cls) p.className = cls;
    card.append(l, p);
  };
  const changed = r.notes.length > 0 || (r.corrected && r.corrected.trim() !== said.trim());
  if (changed) {
    row('You said', said, 'old'); row('Better sentence', r.corrected, 'good');
    row('Why', r.notes.map(n => n.en + ($('lang').value === 'ta' && n.ta ? '\n' + n.ta : '')).join('\n'));
  } else row('✓ Your sentence', said, 'good');
  row('Example', r.example); row('Next question', r.question);
  $('messages').append(card); card.scrollIntoView({ block: 'nearest' });
}

function select(m) {
  stopAll(); mode = m; turn = 0; dialog = []; $('messages').replaceChildren(); setPrompt(lessons[m][0]);
  for (const b of $('modes').children) b.classList.toggle('active', b.textContent === m);
}
for (const m of Object.keys(lessons)) {
  const b = document.createElement('button'); b.textContent = m; b.onclick = () => { if (!busy) select(m); }; $('modes').append(b);
}
select(mode); stats();

// ---------- speaking (returns a Promise that resolves when Sophia has finished) ----------
function silence() {
  if (audio) { try { audio.stop(); } catch { /* already stopped */ } audio = null; }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  face?.speaking(false);
}
const scaleKey = v => 'lipscale:' + (v?.name || 'default');
const getScale = v => Number(localStorage.getItem(scaleKey(v))) || 1;
function calibrate(v, measured, est) {  // learn how fast this voice really talks so the lips stay in step
  if (!est || measured < .4) return;
  const r = Math.min(2.5, Math.max(.4, measured / est)), old = Number(localStorage.getItem(scaleKey(v)));
  localStorage.setItem(scaleKey(v), String(old ? .6 * old + .4 * r : r));
}

async function speakNeural(text, rate) {
  status('Generating voice…');
  const out = await tts(text, { speaker_embeddings: speakerEmbedding });
  ctx ??= new AudioContext(); await ctx.resume();
  const buf = ctx.createBuffer(1, out.audio.length, out.sampling_rate); buf.copyToChannel(out.audio, 0);
  const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate; audio = src;
  const an = ctx.createAnalyser(), data = new Uint8Array(an.fftSize);
  src.connect(an); an.connect(ctx.destination);
  face?.speaking(true); face?.say(text, { rate, duration: buf.duration / rate }); status('Sophia is speaking');
  return new Promise(resolve => {
    const pulse = () => {
      if (audio !== src) return;
      an.getByteTimeDomainData(data);
      face?.amplitude(Math.min(1, Math.sqrt(data.reduce((s, x) => s + ((x - 128) / 128) ** 2, 0) / data.length) * 5));
      requestAnimationFrame(pulse);
    };
    src.onended = () => { if (audio === src) audio = null; face?.speaking(false); resolve(true); };
    src.start(); pulse();
  });
}

function speakDevice(text, rate) {
  return new Promise(resolve => {
    const voice = pickVoice(), u = new SpeechSynthesisUtterance(text);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-US';
    u.rate = rate;
    let t0 = 0, est = 0, started = false, wd;
    const finish = () => { clearTimeout(wd); face?.speaking(false); resolve(started); };
    u.onstart = () => {
      started = true; t0 = performance.now(); clearTimeout(wd);
      est = face?.say(text, { rate, scale: getScale(voice) }) || 0; face?.speaking(true); status('Sophia is speaking');
    };
    u.onboundary = e => { if (!e.name || e.name === 'word') face?.sync(e.charIndex); };  // exact word timing where supported
    u.onend = () => { if (started) calibrate(voice, (performance.now() - t0) / 1000, est); finish(); };
    u.onerror = finish;
    wd = setTimeout(() => { if (!started) { speechSynthesis.cancel(); finish(); } }, 4000);
    speechSynthesis.speak(u);
  });
}

async function speak(text) {
  silence();
  const rate = Number($('speed').value);
  if (tts) { try { await speakNeural(text, rate); return; } catch (e) { setup('Voice synthesis failed: ' + e.message); } }
  if ($('deviceVoice').checked && 'speechSynthesis' in window && await speakDevice(text, rate)) return;
  // No voice available: still animate the avatar and wait so the conversation keeps its rhythm.
  const est = face?.say(text, { rate }) || 2;
  face?.speaking(true); status('Sophia (no voice available)'); await sleep(est * 1000); face?.speaking(false);
}

// ---------- optional offline models ----------
async function pipeline(task, model) {
  const { pipeline, env } = await import('@huggingface/transformers');
  env.allowLocalModels = false; env.useBrowserCache = true;
  return pipeline(task, model, { device: 'wasm', dtype: 'q8', progress_callback: p => { if (p.status === 'progress') setup(p.file + ': ' + Math.round(p.progress || 0) + '%'); } });
}
async function load(id, fn) {
  const b = $(id); b.disabled = true;
  try { await fn(); b.textContent += ' ✓'; setup('Model loaded locally. Cache availability depends on device storage.'); }
  catch (e) { setup('Setup failed: ' + e.message); b.disabled = false; }
}
$('speech').onclick = () => load('speech', async () => { asr = await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny'); });
$('voice').onclick = () => load('voice', async () => {
  const url = 'https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/speaker_embeddings.bin';
  const cache = await caches.open('speakmate-speaker'); let r = await cache.match(url);
  if (!r) { r = await fetch(url); if (!r.ok) throw Error('Speaker embedding download failed'); await cache.put(url, r.clone()); }
  speakerEmbedding = new Float32Array(await r.arrayBuffer());
  if (speakerEmbedding.length !== 512) throw Error('Unexpected speaker embedding length');
  tts = await pipeline('text-to-speech', 'Xenova/speecht5_tts');
});
$('ai').onclick = () => load('ai', async () => {
  if (!navigator.gpu) throw Error('WebGPU unavailable; use guided practice mode.');
  const { CreateMLCEngine } = await import('@mlc-ai/web-llm');
  engine = await CreateMLCEngine('Qwen2.5-0.5B-Instruct-q4f16_1-MLC', { initProgressCallback: p => setup(p.text) });
});

// ---------- one answer -> feedback card -> spoken reply with the next question ----------
async function answer(text) {
  if (busy || !text.trim()) return;
  busy = true; $('send').disabled = true; silence(); bubble('user', text);
  const expected = question;
  let r = practiceReply(text, mode, turn, $('level').value);
  status('Thinking…');
  const remote = mode === 'Pronunciation' ? null
    : await remoteTutor({ text, mode, level: $('level').value, lang: $('lang').value, turn, history: dialog.slice(-6) });
  try {
    if (remote) {
      r = { ...r, ...remote, notes: remote.notes || [], example: remote.example || '', question: remote.question || r.question };
      dialog.push({ role: 'user', content: text }, { role: 'assistant', content: r.reply });
    } else if (mode === 'Pronunciation') {
      const pct = matchWords(expected, text), next = lessons[mode][(turn + 1) % lessons[mode].length];
      r.feedback = `Word match: ${pct} percent. This checks recognised words, not your accent.`;
      r.question = next; r.example = ''; r.reply = `${r.feedback} Please repeat: ${next}`;
    } else if (engine) {
      status('Thinking locally…');
      const resp = await engine.chat.completions.create({ messages: [
        { role: 'system', content: `You are Sophia, a friendly English tutor. Level ${$('level').value}, topic ${mode}. Correct grammar briefly, ${$('lang').value === 'ta' ? 'explain errors in Tamil when useful' : 'explain in English'}, give one short example sentence, then ask one short English follow-up question. Do not claim to assess pronunciation from text.` },
        ...dialog.slice(-6), { role: 'user', content: text }], max_tokens: 200, temperature: .4 });
      const out = resp.choices[0].message.content;
      if (out) { r.reply = out; r.question = (out.match(/[^.?!]*\?/g) || []).pop()?.trim() || r.question; }
      dialog.push({ role: 'user', content: text }, { role: 'assistant', content: r.reply });
    }
  } catch (e) { setup('Local AI unavailable; guided mode used. ' + e.message); }
  feedbackCard(r, text);
  history.push({ text, corrected: r.corrected, mode, date: Date.now() });
  try { localStorage.setItem('speakmate-history', JSON.stringify(history.slice(-500))); } catch { /* storage full */ }
  stats(); turn++; setPrompt(mode === 'Pronunciation' ? r.question : (r.question || lessons[mode][turn % lessons[mode].length]));
  await speak(r.reply);
  busy = false; $('send').disabled = false;
}

// ---------- hands-free conversation loop ----------
async function conversation() {
  if (busy) return;
  if (!(await recognizer(asr))) { setup('No speech recognition here. Use Chrome or the Android app, or load the Whisper model below.'); status('Cannot listen'); return; }
  auto = true; setMic(true);
  await speak((turn === 0 ? "Hi, I'm Sophia. Let's practise your English. " : '') + (mode === 'Pronunciation' ? 'Please repeat: ' : '') + question);
  let misses = 0;
  while (auto) {
    status('Listening… speak now'); listening(true);
    let text = '';
    try { text = await listen({ asr, onPartial: t => { $('entry').value = t; } }); }
    catch (e) { setup(e.message); break; }
    finally { listening(false); }
    if (!auto) break;
    text = text.trim(); $('entry').value = '';
    if (!text) {
      if (++misses >= 2) { status('I could not hear you. Tap Start to continue.'); break; }
      await speak("I didn't hear you. Please try again."); continue;
    }
    misses = 0; await answer(text);
  }
  stopAll();
}
function stopAll() {
  auto = false; listening(false); stopListening(); silence(); setMic(false);
  if (!busy) status('Ready to practise');
}

$('mic').onclick = () => { if (auto) { stopAll(); status('Conversation ended'); } else conversation(); };
$('stop').onclick = () => { stopAll(); status('Stopped'); };
$('hear').onclick = () => { if (!auto) speak(question); };
$('form').onsubmit = e => { e.preventDefault(); const t = $('entry').value; $('entry').value = ''; if (!auto) answer(t); };
$('clear').onclick = () => { if (confirm('Clear all practice history?')) { history = []; localStorage.removeItem('speakmate-history'); stats(); } };
if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.Capacitor?.isNativePlatform?.()) navigator.serviceWorker.register('./sw.js').catch(console.warn);
