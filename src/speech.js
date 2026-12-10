// Speech input for the hands-free conversation. Order of preference:
//   Android app -> system recogniser plugin, browsers -> Web Speech API, otherwise the local Whisper model.
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition as Native } from '@capacitor-community/speech-recognition';

const WebSR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
let cancel = null;

export async function recognizer(asr) {
  if (Capacitor.isNativePlatform()) {
    try { if ((await Native.available()).available) return 'native'; } catch { /* fall through */ }
  }
  if (WebSR) return 'web';
  return asr ? 'whisper' : '';
}

export function stopListening() { cancel?.(); }

// Resolves with the recognised text ('' when nothing was said). Rejects with a readable Error.
export async function listen({ asr, onPartial, maxMs = 20000, noSpeechMs = 8000 } = {}) {
  const kind = await recognizer(asr);
  if (kind === 'native') return listenNative(onPartial, maxMs);
  if (kind === 'web') return listenWeb(onPartial, maxMs);
  if (kind === 'whisper') return listenWhisper(asr, maxMs, noSpeechMs);
  throw new Error('No speech recognition here. Use Chrome, the Android app, or load the Whisper model below.');
}

async function listenNative(onPartial, maxMs) {
  const perm = await Native.requestPermissions();
  if (perm.speechRecognition !== 'granted') throw new Error('Microphone permission was not granted.');
  let last = '', done = false;
  const subs = [];
  return new Promise(async (resolve, reject) => {
    let timer;
    const finish = async v => {
      if (done) return;
      done = true; clearTimeout(timer); cancel = null;
      for (const s of subs) await s.remove();
      try { await Native.stop(); } catch { /* already stopped */ }
      resolve(v);
    };
    cancel = () => finish(last);
    subs.push(await Native.addListener('partialResults', d => { last = d.matches?.[0] || last; onPartial?.(last); }));
    subs.push(await Native.addListener('listeningState', d => { if (d.status === 'stopped') finish(last); }));
    timer = setTimeout(() => finish(last), maxMs);
    try { await Native.start({ language: 'en-US', maxResults: 1, partialResults: true, popup: false }); }
    catch (e) { if (!done) { done = true; clearTimeout(timer); cancel = null; reject(e); } }
  });
}

function listenWeb(onPartial, maxMs) {
  return new Promise((resolve, reject) => {
    const r = new WebSR();
    r.lang = 'en-US'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    let text = '', failed = null;
    const timer = setTimeout(() => r.stop(), maxMs);
    r.onresult = e => { text = Array.from(e.results).map(x => x[0].transcript).join(' '); onPartial?.(text); };
    r.onerror = e => { if (['not-allowed', 'service-not-allowed', 'network'].includes(e.error)) failed = e.error; };
    r.onend = () => {
      clearTimeout(timer); cancel = null;
      if (failed === 'network') reject(new Error('Speech recognition needs an internet connection.'));
      else if (failed) reject(new Error('Microphone permission was not granted.'));
      else resolve(text);
    };
    cancel = () => r.stop();
    try { r.start(); } catch (e) { clearTimeout(timer); cancel = null; reject(e); }
  });
}

async function listenWhisper(asr, maxMs, noSpeechMs) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const ac = new AudioContext(), an = ac.createAnalyser();
  an.fftSize = 1024; ac.createMediaStreamSource(stream).connect(an);
  const rec = new MediaRecorder(stream), chunks = [], buf = new Uint8Array(an.fftSize);
  rec.ondataavailable = e => chunks.push(e.data);
  let stopped = false, heard = false, lastVoice = 0;
  cancel = () => { stopped = true; };
  const t0 = performance.now();
  rec.start();
  await new Promise(res => {
    const iv = setInterval(() => {
      an.getByteTimeDomainData(buf);
      const rms = Math.sqrt(buf.reduce((s, x) => s + ((x - 128) / 128) ** 2, 0) / buf.length), now = performance.now();
      if (rms > .03) { heard = true; lastVoice = now; }
      const el = now - t0;
      if (stopped || el > maxMs || (!heard && el > noSpeechMs) || (heard && now - lastVoice > 1400)) { clearInterval(iv); res(); }
    }, 80);
  });
  cancel = null;
  const blob = await new Promise(res => { rec.onstop = () => res(new Blob(chunks, { type: rec.mimeType })); rec.stop(); });
  stream.getTracks().forEach(t => t.stop());
  if (!heard) { await ac.close(); return ''; }
  const decoded = await ac.decodeAudioData(await blob.arrayBuffer());
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000), src = off.createBufferSource();
  src.buffer = decoded; src.connect(off.destination); src.start();
  const data = (await off.startRendering()).getChannelData(0);
  await ac.close();
  return ((await asr(data, { language: 'english', task: 'transcribe' })).text || '').trim();
}

export function pickVoice() {
  if (!('speechSynthesis' in globalThis)) return undefined;
  const score = v => (/female|samantha|zira|aria|jenny|natural|uk english female/i.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0);
  return speechSynthesis.getVoices().filter(v => v.lang?.toLowerCase().startsWith('en')).sort((a, b) => score(b) - score(a))[0];
}
