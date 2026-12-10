// Optional Python backend. Empty base = same origin (when the backend serves the app).
const BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');

export async function remoteTutor(payload) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  try {
    const r = await fetch(BASE + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(15000),
    });
    if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) return null;
    const d = await r.json();
    return typeof d.reply === 'string' && d.reply ? d : null;
  } catch { return null; }
}
