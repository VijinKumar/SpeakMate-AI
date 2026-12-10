import json
from fastapi.testclient import TestClient
from app import llm, main, tutor

client = TestClient(main.app)


def test_health_rules_mode(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    assert client.get("/api/health").json() == {"ok": True, "ai": "rules"}


def test_chat_rules_fallback(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    r = client.post("/api/chat", json={"text": "I am went to work", "mode": "Work", "level": "Beginner"})
    body = r.json()
    assert r.status_code == 200 and body["corrected"] == "I went to work" and body["source"] == "rules"
    assert body["notes"] and "design change" in body["reply"]
    assert body["example"] == "Yesterday I went to the market." and "For example" in body["reply"]
    assert body["question"] and body["feedback"]


def test_chat_validation():
    assert client.post("/api/chat", json={"text": ""}).status_code == 422
    assert client.post("/api/chat", json={"text": "hi", "level": "Expert"}).status_code == 422


def test_unknown_mode_is_safe(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    assert client.post("/api/chat", json={"text": "Hello", "mode": "Nope"}).status_code == 200


def test_claude_failure_falls_back(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "x")

    async def boom(*a, **k):
        raise RuntimeError("down")

    monkeypatch.setattr(llm, "ask", boom)
    assert client.post("/api/chat", json={"text": "Hello"}).json()["source"] == "rules"


def test_claude_success_is_returned(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "x")

    async def ok(*a, **k):
        return {"reply": "Nice! Why?", "feedback": "Nice!", "corrected": "Hello", "notes": [],
                "example": "", "question": "Why?", "source": "claude"}

    monkeypatch.setattr(llm, "ask", ok)
    assert client.post("/api/chat", json={"text": "Hello"}).json()["source"] == "claude"


def test_rate_limit(monkeypatch):
    monkeypatch.setattr(main, "RATE_LIMIT", 2)
    main._hits.clear()
    codes = [client.post("/api/chat", json={"text": "hi"}).status_code for _ in range(3)]
    assert codes == [200, 200, 429]
    main._hits.clear()


def test_parse_llm_json():
    raw = 'Sure: ' + json.dumps({"feedback": "Good job.", "corrected": "I went home.", "example": "She went out.",
                                  "notes": [{"en": "past tense", "ta": ""}], "question": "What did you do next?"})
    out = llm.parse(raw, "I go home")
    assert out["source"] == "claude" and out["question"] == "What did you do next?"
    assert out["reply"] == "Good job. A better way to say it is: I went home. For example: She went out. What did you do next?"
    assert llm.parse("no json here") is None
    assert llm.parse('{"question": ""}') is None


def test_rules():
    assert tutor.correct("she go home")[0] == "she goes home"
    assert tutor.correct("All good")[1] == []
    assert tutor.correct("I has a car")[2] == "I have two brothers."
