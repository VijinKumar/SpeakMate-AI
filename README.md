# SpeakMate AI

English speaking coach with a talking 3D tutor (Sophia).

- **Frontend** (Vite + three.js, `src/`): 3D avatar with morph-target lip-sync, six practice modes, offline Whisper/voice/LLM options, installable PWA.
- **Backend** (Python / FastAPI, `backend/`): `/api/chat` tutor (Claude when `ANTHROPIC_API_KEY` is set, rule-based grammar tutor otherwise), `/api/health`, also serves the built web app.
- **Android APK**: Capacitor wrapper, built by GitHub Actions on every push.
- **Avatar**: `public/models/sophia.glb`, generated from a rigless CC0 scan by `scripts/make_avatar.py` (adds `jawOpen`, `mouthWide`, `mouthPucker` morph targets).

## How a lesson works
Tap **Start conversation**: Sophia asks a question and, as soon as she finishes, the microphone turns on by itself. Answer out loud; she shows *You said / Better sentence / Why / Example / Next question*, speaks the same feedback, asks the next question, and listens again until you tap **End conversation**. Speech input: system recogniser in the Android app, Web Speech API in Chrome/Edge/Safari, or the optional local Whisper model elsewhere.

## Run locally
```bash
pip install -r backend/requirements-dev.txt
npm install && npm run build            # builds dist/
export ANTHROPIC_API_KEY=sk-ant-...     # optional
uvicorn app.main:app --app-dir backend --reload   # http://localhost:8000
```
Frontend dev server only: `npm run dev` (set `VITE_API_BASE=http://localhost:8000`).
Tests: `cd backend && pytest` and `npm test`.

## Deploy (automatic after one-time setup)
1. **Backend + web app**: Render dashboard -> New -> Blueprint -> select this repo (`render.yaml`). Add `ANTHROPIC_API_KEY` there. Every push to `main` redeploys.
2. In GitHub: Settings -> Secrets and variables -> Actions -> **Variables** -> add `API_BASE_URL` = your Render URL (no trailing slash).
3. **APK**: the *Test, build APK and release* workflow runs on every push; on `main` it publishes `SpeakMate-AI.apk` under Releases (also an Actions artifact). It is a debug build (not Play Store signed).
4. **PWA**: Settings -> Pages -> Source: GitHub Actions; *Deploy SpeakMate PWA* publishes it.

## App icon
`assets/icon-source.png` is the master artwork. `python scripts/icons.py` (needs Pillow) regenerates the PWA icons in `public/` and the Android launcher icons in `assets/android-icons/`; both are committed, and `scripts/android.py` installs them during the APK build.

## Regenerate the avatar
`python scripts/make_avatar.py path/to/woman.glb public/models/sophia.glb` (needs numpy, Pillow). Source model: grab3d.com, CC0-1.0.

## Limits
Lip-sync follows the words being spoken: mouth shapes come from the spelling, timing is re-synced on every word the voice reports and calibrated per voice, and fitted exactly for the neural voice. It is not phoneme-accurate, and some Android voices do not report word timing. The scanned head has no mouth interior, so a dark opening and teeth are drawn when the lips part. Pronunciation mode compares recognised words only; it does not score accent. Without the backend, the app falls back to the built-in guided tutor and optional offline models.
