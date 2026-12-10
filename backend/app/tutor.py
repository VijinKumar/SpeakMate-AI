"""Rule-based English tutor. Works with no API key and no internet."""
import re

LESSONS = {
    "Daily": ["How was your day?", "What do you like to do in your free time?", "Tell me about your family."],
    "Work": ["Tell me about your job.", "How do you explain a design change to a colleague?",
             "Describe a challenge you solved at work."],
    "Interview": ["Tell me about yourself.", "What are your strengths?", "Describe a successful project."],
    "Travel": ["How would you ask for directions?", "How would you book a hotel room?",
               "What would you say at a train station?"],
    "Presentation": ["Introduce your presentation topic.", "Explain the purpose of a design review.",
                     "Explain how FMEA helps prevent failures."],
    "Pronunciation": ["I would like to improve my English.", "The engineer reviewed the drawing.",
                      "We will discuss the project tomorrow."],
}

# (pattern, replacement, English note, Tamil note, example sentence using the corrected pattern)
RULES = [
    (r"\bI am went\b", "I went", "Use the past tense without am.", "கடந்த காலத்தில் am தேவையில்லை.",
     "Yesterday I went to the market."),
    (r"\bI am go\b", "I go", "Use go for a habit.", "வழக்கமான செயலுக்கு go பயன்படுத்துங்கள்.",
     "I go to work by bus."),
    (r"\b(he|she) go\b", r"\1 goes", "Use goes with he or she.", "he அல்லது she உடன் goes பயன்படுத்துங்கள்.",
     "She goes to school every day."),
    (r"\bI has\b", "I have", "Use have with I.", "I உடன் have பயன்படுத்துங்கள்.", "I have two brothers."),
    (r"\bdid not went\b", "did not go", "Use the base verb after did.",
     "did பிறகு அடிப்படை வினைச்சொல் பயன்படுத்துங்கள்.", "I did not go to the office."),
    (r"\bmore better\b", "better", "Better already expresses comparison.", "better என்பதே ஒப்பீட்டைக் குறிக்கும்.",
     "This phone is better than that one."),
    (r"\bI am agree\b", "I agree", "Agree is a verb.", "agree என்பது வினைச்சொல்.", "I agree with your idea."),
    (r"\byesterday I go\b", "Yesterday I went", "Use past tense for yesterday.",
     "நேற்றைய செயலுக்கு past tense பயன்படுத்துங்கள்.", "Yesterday I went to the temple."),
]


def correct(text: str) -> tuple[str, list[dict], str]:
    corrected, notes, example = text, [], ""
    for pattern, repl, en, ta, ex in RULES:
        new = re.sub(pattern, repl, corrected, flags=re.IGNORECASE)
        if new != corrected:
            notes.append({"en": en, "ta": ta})
            corrected = new
            example = example or ex
    return corrected, notes, example


def next_prompt(mode: str, turn: int) -> str:
    items = LESSONS.get(mode, LESSONS["Daily"])
    return items[(turn + 1) % len(items)]


def compose(feedback: str, corrected: str, changed: bool, example: str, question: str) -> str:
    """What Sophia says: feedback, the corrected sentence, an example, then the next question."""
    parts = [feedback, f"A better way to say it is: {corrected.rstrip('.!? ')}." if changed else "",
             f"For example: {example}" if example else "", question]
    return " ".join(p.strip() for p in parts if p and p.strip())


def practice_reply(text: str, mode: str = "Daily", turn: int = 0, level: str = "Intermediate") -> dict:
    corrected, notes, example = correct(text)
    question = next_prompt(mode, turn)
    changed = bool(notes)
    feedback = "Good try." if changed else {
        "Beginner": "Well done. Try one more detail next time.",
        "Advanced": "Nicely said. Next time, add a specific example."}.get(
        level, "That sounded natural. Try giving a little more detail.")
    return {"feedback": feedback, "corrected": corrected, "notes": notes, "example": example,
            "question": question, "reply": compose(feedback, corrected, changed, example, question), "source": "rules"}
