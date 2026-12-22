import type { Faq } from './types.js';

const STOP = new Set(
  'a about also an and any are as at be been before but by can could do does for from get got had has have how i if in is it its just know like me much my need of on or our please really so some something still take that the there this to usually want was we what when where which who why will with would you your'.split(' '),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map(stem);
}

/** Tiny suffix stripper so "shipping", "shipped" and "ships" meet at "ship". */
function stem(t: string): string {
  for (const suf of ['ing', 'ed', 'es', 's']) {
    if (t.length > suf.length + 2 && t.endsWith(suf)) {
      const base = t.slice(0, -suf.length);
      return suf === 'ing' || suf === 'ed' ? base.replace(/(.)\1$/, '$1') : base;
    }
  }
  return t;
}

export interface FaqHit {
  id: string;
  question: string;
  answer: string;
  /** Share of the query's IDF weight found in the entry, 0..1 (answer-only matches count half). */
  score: number;
}

/**
 * IDF-weighted term coverage. Small knowledge bases don't need embeddings to be useful,
 * and the score is easy to explain to a client: 0.8 means 80% of the important words matched.
 */
export class FaqIndex {
  private readonly docs: { faq: Faq; terms: Set<string>; strong: Set<string> }[];
  private readonly idf = new Map<string, number>();

  constructor(faqs: Faq[]) {
    this.docs = faqs.map((faq) => ({
      faq,
      terms: new Set(tokenize(`${faq.question} ${faq.tags.join(' ')} ${faq.answer}`)),
      strong: new Set(tokenize(`${faq.question} ${faq.tags.join(' ')}`)),
    }));
    const n = this.docs.length;
    const df = new Map<string, number>();
    for (const d of this.docs) for (const t of d.terms) df.set(t, (df.get(t) ?? 0) + 1);
    for (const [t, f] of df) this.idf.set(t, Math.log(1 + n / f));
  }

  search(query: string, limit = 3): FaqHit[] {
    const q = [...new Set(tokenize(query))];
    const unknownWeight = Math.log(1 + this.docs.length); // words no entry contains still count against coverage
    const total = q.reduce((s, t) => s + (this.idf.get(t) ?? unknownWeight), 0);
    if (!total) return [];
    return this.docs
      .map(({ faq, terms, strong }) => {
        // A word in the question or tags counts fully; a word found only in the answer counts half.
        const matched = q.reduce((s, t) => s + (strong.has(t) ? 1 : terms.has(t) ? 0.5 : 0) * (this.idf.get(t) ?? 0), 0);
        return { id: faq.id, question: faq.question, answer: faq.answer, score: Math.round((matched / total) * 100) / 100 };
      })
      .filter((h) => h.score > 0)
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      .slice(0, limit);
  }
}
