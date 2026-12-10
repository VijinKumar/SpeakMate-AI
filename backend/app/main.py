"""SpeakMate AI backend: FastAPI service + static host for the built web app."""
import logging
import os
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import llm, tutor

log = logging.getLogger("speakmate")
app = FastAPI(title="SpeakMate AI", version="1.0.0")
# The Android app (https://localhost) and GitHub Pages call this API cross-origin.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"], allow_headers=["*"])

RATE_LIMIT = int(os.getenv("RATE_LIMIT_PER_MIN", "30"))
_hits: dict[str, deque] = defaultdict(deque)


def check_rate(ip: str) -> None:
    now, q = time.monotonic(), _hits[ip]
    while q and now - q[0] > 60:
        q.popleft()
    if len(q) >= RATE_LIMIT:
        raise HTTPException(429, "Too many requests. Please wait a minute.")
    q.append(now)


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=1500)


class ChatIn(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    mode: str = "Daily"
    level: Literal["Beginner", "Intermediate", "Advanced"] = "Intermediate"
    lang: Literal["en", "ta"] = "ta"
    turn: int = Field(0, ge=0, le=10000)
    history: list[Turn] = Field(default_factory=list, max_length=12)


@app.get("/api/health")
def health():
    return {"ok": True, "ai": "claude" if llm.available() else "rules"}


@app.get("/api/lessons")
def lessons():
    return tutor.LESSONS


@app.post("/api/chat")
async def chat(body: ChatIn, request: Request):
    check_rate(request.client.host if request.client else "unknown")
    mode = body.mode if body.mode in tutor.LESSONS else "Daily"
    if llm.available():
        try:
            result = await llm.ask(body.text, mode, body.level, body.lang, [t.model_dump() for t in body.history])
            if result:
                return result
        except Exception:  # network, auth, quota... fall back so the lesson never stops
            log.exception("Claude request failed; using rule-based tutor")
    return tutor.practice_reply(body.text, mode, body.turn, body.level)


DIST = Path(os.getenv("DIST_DIR", Path(__file__).resolve().parents[2] / "dist"))
if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="web")
