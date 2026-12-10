export interface StudentQuote {
  id: number;
  en: string;
  author: string;
}

export const STUDENT_QUOTES: readonly StudentQuote[] = [
  { id: 1, en: 'Small daily improvements over time lead to stunning results.', author: 'Robin Sharma' },
  { id: 2, en: 'Success is the sum of small efforts, repeated day in and day out.', author: 'Robert Collier' },
  { id: 3, en: 'Seek knowledge from the cradle to the grave.', author: 'Classical Proverb' },
  { id: 4, en: 'Every expert was once a beginner who refused to quit.', author: 'Helen Hayes' },
  { id: 5, en: 'Discipline turns goals into habits, and habits into excellence.', author: 'Aristotle (adapted)' },
  { id: 6, en: 'Mistakes are proof that you are trying and learning.', author: 'Jennifer Lim' },
  { id: 7, en: 'The future belongs to those who prepare for it today.', author: 'Malcolm X' },
  { id: 8, en: 'Consistency beats intensity when building real mastery.', author: 'James Clear' },
  { id: 9, en: 'Curiosity is the spark behind every great discovery.', author: 'Albert Einstein' },
  { id: 10, en: 'Knowledge is a treasure that follows its owner everywhere.', author: 'Proverb' },
  { id: 11, en: 'You do not have to be perfect—just better than yesterday.', author: 'DARB Learning Note' },
  { id: 12, en: 'Focus on progress, and confidence will follow naturally.', author: 'Carol Dweck' },
  { id: 13, en: 'A single focused hour beats three distracted ones.', author: 'Cal Newport' },
  { id: 14, en: 'Ask questions boldly—every question opens a new door.', author: 'Ibn al-Haytham (inspired)' },
  { id: 15, en: 'Great journeys begin with showing up on time.', author: 'DARB Learning Note' },
  { id: 16, en: 'Effort is the bridge between potential and achievement.', author: 'Angela Duckworth' },
  { id: 17, en: 'Reading today builds the mind you will rely on tomorrow.', author: 'Taha Hussein (inspired)' },
  { id: 18, en: 'Difficult chapters make the strongest scholars.', author: 'Seneca' },
  { id: 19, en: 'Believe in your capacity to grow through every challenge.', author: 'Carol Dweck' },
  { id: 20, en: 'Patience and persistence conquer the steepest mountains.', author: 'Classical Scholar' },
  { id: 21, en: 'Organize your week, and your week will work for you.', author: 'DARB Learning Note' },
  { id: 22, en: 'Every step forward—no matter how small—counts on your path.', author: 'DARB' },
];

const LAST_QUOTE_KEY = 'darb_last_quote_id';

export function pickRandomQuote(excludeId?: number): StudentQuote {
  const prevId = excludeId ?? Number(sessionStorage.getItem(LAST_QUOTE_KEY) || '0');
  const pool = STUDENT_QUOTES.filter((q) => q.id !== prevId);
  const chosen = pool[Math.floor(Math.random() * pool.length)] ?? STUDENT_QUOTES[0];
  sessionStorage.setItem(LAST_QUOTE_KEY, String(chosen.id));
  return chosen;
}
