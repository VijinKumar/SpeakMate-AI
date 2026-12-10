"""Optional Claude-powered tutor. Used only when ANTHROPIC_API_KEY is set."""
import json
import os
import re

from .tutor import compose

MODEL = os.getenv("ANTHROPIC_MODEL", "claude-haiku-5-5")

SYSTEM = """You are Sophia, a warm, patient English speaking tutor in a spoken conversation.
Learner level: {level}. Practice topic: {mode}. Explanations language: {lang}.
The learner's last message is a speech-to-text transcript, so ignore punctuation and capitalisation mistakes.
Return ONLY JSON, no markdown:
{{"feedback": "one short encouraging sentence about their answer",
 "corrected": "their sentence corrected and natural (unchanged if already fine)",
 "notes": [{{"en": "short explanation of one mistake", "ta": "same in Tamil or empty"}}],
 "example": "one new example sentence using the corrected pattern, or empty if nothing was corrected",
 "question": "one short English follow-up question on the topic, matching their level"}}
Give at most 3 notes. Leave "ta" empty unless the explanation language includes Tamil.
Never claim to judge pronunciation or accent: you only see text."""


def available() -> bool:
    return bool(os.getenv("ANTHROPIC_API_KEY"))


def parse(raw: str, said: str = "") -> dict | None:
    m = re.search(r"\{.*\}", raw, re.S)
    if not m:
        return None
    try:
        data = json.loads(m.group(0))
    except json.JSONDecodeError:
        return None
    question = str(data.get("question") or "").strip()[:300]
    if not question:
        return None
    feedback = str(data.get("feedback") or "Good try.").strip()[:300]
    corrected = str(data.get("corrected") or said).strip()[:1000]
    example = str(data.get("example") or "").strip()[:300]
    notes = [{"en": str(n.get("en", ""))[:300], "ta": str(n.get("ta", ""))[:300]}
             for n in data.get("notes", []) if isinstance(n, dict) and n.get("en")][:3]
    changed = bool(notes) or (bool(said) and corrected.lower().rstrip(".!? ") != said.lower().rstrip(".!? "))
    return {"feedback": feedback, "corrected": corrected, "notes": notes, "example": example,
            "question": question, "reply": compose(feedback, corrected, changed, example, question), "source": "claude"}


async def ask(text: str, mode: str, level: str, lang: str, history: list[dict]) -> dict | None:
    from anthropic import AsyncAnthropic

    client = AsyncAnthropic(timeout=20.0, max_retries=1)
    system = SYSTEM.format(level=level, mode=mode, lang="English and Tamil" if lang == "ta" else "English only")
    messages = [m for m in history if m["role"] in ("user", "assistant")][-6:]
    messages.append({"role": "user", "content": text})
    while messages and messages[0]["role"] != "user":
        messages.pop(0)
    resp = await client.messages.create(model=MODEL, max_tokens=500, temperature=0.4,
                                        system=system, messages=messages)
    return parse("".join(b.text for b in resp.content if b.type == "text"), text)
