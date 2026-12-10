"""Optional Claude-powered tutor. Used only when ANTHROPIC_API_KEY is set."""
import json
import os
import re

MODEL = os.getenv("ANTHROPIC_MODEL", "claude-haiku-5-5")

SYSTEM = """You are Sophia, a warm, patient English speaking tutor.
Learner level: {level}. Practice topic: {mode}. Explanations language: {lang}.
Rules:
- Reply in 1-3 short spoken sentences, then ask exactly one short English follow-up question.
- Match vocabulary to the learner level.
- Correct the learner's last message. If it was already natural, return it unchanged and no notes.
- You only see text, so never claim to judge pronunciation or accent.
Return ONLY JSON, no markdown:
{{"reply": "...", "corrected": "...", "notes": [{{"en": "short explanation", "ta": "same in Tamil or empty"}}]}}
Give at most 3 notes. Leave "ta" empty unless the explanation language includes Tamil."""


def available() -> bool:
    return bool(os.getenv("ANTHROPIC_API_KEY"))


def parse(raw: str) -> dict | None:
    m = re.search(r"\{.*\}", raw, re.S)
    if not m:
        return None
    try:
        data = json.loads(m.group(0))
    except json.JSONDecodeError:
        return None
    if not isinstance(data.get("reply"), str) or not data["reply"].strip():
        return None
    notes = [{"en": str(n.get("en", ""))[:300], "ta": str(n.get("ta", ""))[:300]}
             for n in data.get("notes", []) if isinstance(n, dict) and n.get("en")][:3]
    return {"reply": data["reply"].strip()[:800], "corrected": str(data.get("corrected") or "")[:1000],
            "notes": notes, "source": "claude"}


async def ask(text: str, mode: str, level: str, lang: str, history: list[dict]) -> dict | None:
    from anthropic import AsyncAnthropic

    client = AsyncAnthropic(timeout=20.0, max_retries=1)
    system = SYSTEM.format(level=level, mode=mode, lang="English and Tamil" if lang == "ta" else "English only")
    messages = [m for m in history if m["role"] in ("user", "assistant")][-6:]
    messages.append({"role": "user", "content": text})
    while messages and messages[0]["role"] != "user":
        messages.pop(0)
    resp = await client.messages.create(model=MODEL, max_tokens=400, temperature=0.4,
                                        system=system, messages=messages)
    return parse("".join(b.text for b in resp.content if b.type == "text"))
