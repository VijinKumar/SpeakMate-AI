export const lessons = {
  Daily: ['How was your day?', 'What do you like to do in your free time?', 'Tell me about your family.'],
  Work: ['Tell me about your job.', 'How do you explain a design change to a colleague?', 'Describe a challenge you solved at work.'],
  Interview: ['Tell me about yourself.', 'What are your strengths?', 'Describe a successful project.'],
  Travel: ['How would you ask for directions?', 'How would you book a hotel room?', 'What would you say at a train station?'],
  Presentation: ['Introduce your presentation topic.', 'Explain the purpose of a design review.', 'Explain how FMEA helps prevent failures.'],
  Pronunciation: ['I would like to improve my English.', 'The engineer reviewed the drawing.', 'We will discuss the project tomorrow.'],
};

// [pattern, replacement, English note, Tamil note, example sentence using the corrected pattern]
const rules = [
  [/\bI am went\b/gi, 'I went', 'Use the past tense without am.', 'கடந்த காலத்தில் am தேவையில்லை.', 'Yesterday I went to the market.'],
  [/\bI am go\b/gi, 'I go', 'Use go for a habit.', 'வழக்கமான செயலுக்கு go பயன்படுத்துங்கள்.', 'I go to work by bus.'],
  [/\b(he|she) go\b/gi, '$1 goes', 'Use goes with he or she.', 'he அல்லது she உடன் goes பயன்படுத்துங்கள்.', 'She goes to school every day.'],
  [/\bI has\b/gi, 'I have', 'Use have with I.', 'I உடன் have பயன்படுத்துங்கள்.', 'I have two brothers.'],
  [/\bdid not went\b/gi, 'did not go', 'Use the base verb after did.', 'did பிறகு அடிப்படை வினைச்சொல் பயன்படுத்துங்கள்.', 'I did not go to the office.'],
  [/\bmore better\b/gi, 'better', 'Better already expresses comparison.', 'better என்பதே ஒப்பீட்டைக் குறிக்கும்.', 'This phone is better than that one.'],
  [/\bI am agree\b/gi, 'I agree', 'Agree is a verb.', 'agree என்பது வினைச்சொல்.', 'I agree with your idea.'],
  [/\byesterday I go\b/gi, 'Yesterday I went', 'Use past tense for yesterday.', 'நேற்றைய செயலுக்கு past tense பயன்படுத்துங்கள்.', 'Yesterday I went to the temple.'],
];

export function correct(text) {
  let corrected = text, notes = [], example = '';
  for (const [pattern, replacement, en, ta, ex] of rules) {
    const next = corrected.replace(pattern, replacement);
    if (next !== corrected) { notes.push({ en, ta }); corrected = next; example ||= ex; }
  }
  return { corrected, notes, example };
}

export function matchWords(expected, actual) {
  const norm = s => s.toLowerCase().match(/[a-z']+/g) || [];
  const a = norm(expected), b = norm(actual);
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return Math.max(0, Math.round(100 * (1 - row[b.length] / Math.max(1, a.length))));
}

// What Sophia says after an answer: feedback, the corrected sentence, an example, then the next question.
export function composeReply({ feedback, corrected, changed, example, question }) {
  return [feedback, changed && `A better way to say it is: ${corrected.replace(/[.!?\s]+$/, '')}.`, example && `For example: ${example}`, question]
    .filter(Boolean).join(' ');
}

export function practiceReply(text, mode, turn, level) {
  const { corrected, notes, example } = correct(text);
  const question = lessons[mode][(turn + 1) % lessons[mode].length];
  const changed = notes.length > 0;
  const feedback = changed ? 'Good try.'
    : (level === 'Advanced' ? 'Nicely said. Next time, add a specific example.'
      : level === 'Beginner' ? 'Well done. Try one more detail next time.' : 'That sounded natural. Try giving a little more detail.');
  return { feedback, corrected, notes, example, question, reply: composeReply({ feedback, corrected, changed, example, question }) };
}
