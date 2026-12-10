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

# (pattern, replacement, English note, Tamil note)
RULES = [
    (r"\bI am went\b", "I went", "Use the past tense without am.", "கடந்த காலத்தில் am தேவையில்லை."),
    (r"\bI am go\b", "I go", "Use go for a habit.", "வழக்கமான செயலுக்கு go பயன்படுத்துங்கள்."),
    (r"\b(he|she) go\b", r"\1 goes", "Use goes with he or she.", "he அல்லது she உடன் goes பயன்படுத்துங்கள்."),
    (r"\bI has\b", "I have", "Use have with I.", "I உடன் have பயன்படுத்துங்கள்."),
    (r"\bdid not went\b", "did not go", "Use the base verb after did.",
     "did பிறகு அடிப்படை வினைச்சொல் பயன்படுத்துங்கள்."),
    (r"\bmore better\b", "better", "Better already expresses comparison.", "better என்பதே ஒப்பீட்டைக் குறிக்கும்."),
    (r"\bI am agree\b", "I agree", "Agree is a verb.", "agree என்பது வினைச்சொல்."),
    (r"\byesterday I go\b", "Yesterday I went", "Use past tense for yesterday.",
     "நேற்றைய செயலுக்கு past tense பயன்படுத்துங்கள்."),
]


def correct(text: str) -> tuple[str, list[dict]]:
    corrected, notes = text, []
    for pattern, repl, en, ta in RULES:
        new = re.sub(pattern, repl, corrected, flags=re.IGNORECASE)
        if new != corrected:
            notes.append({"en": en, "ta": ta})
            corrected = new
    return corrected, notes


def next_prompt(mode: str, turn: int) -> str:
    items = LESSONS.get(mode, LESSONS["Daily"])
    return items[(turn + 1) % len(items)]


def practice_reply(text: str, mode: str = "Daily", turn: int = 0, level: str = "Intermediate") -> dict:
    corrected, notes = correct(text)
    tip = {"Beginner": "Now try a short sentence. ", "Advanced": "Try adding a specific example. "}.get(
        level, "Try giving a little more detail. ")
    lead = f"Try saying: {corrected}. " if notes else "Thank you for sharing. "
    return {"reply": lead + tip + next_prompt(mode, turn), "corrected": corrected, "notes": notes, "source": "rules"}
