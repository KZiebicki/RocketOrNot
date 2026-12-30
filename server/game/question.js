import { shuffle } from '../util/ids.js';
import { normalizeAnswer } from './matching.js';

/**
 * Pytanie rundy w jednej wspólnej postaci dla wszystkich trybów:
 *   kind     – 'classic' | 'choice' | 'chat'
 *   options  – opcje do wyboru [{ id, text }] (dla czatu puste)
 *   correct  – identyfikatory poprawnych opcji
 *   answers  – poprawne odpowiedzi jako teksty do pokazania po rundzie
 *   accepted – czat: znormalizowane odpowiedzi, które zaliczamy
 */
export function createQuestion(input) {
  if (input.kind === 'classic') {
    const options = [{ id: 'rocket', text: 'ROCKET' }, { id: 'not', text: 'NOT' }];
    return { kind: 'classic', options, correct: new Set([input.answer]), answers: [input.answer], accepted: [] };
  }
  if (input.kind === 'choice') {
    // Kolejność losuje serwer, a identyfikatory nadaje PO losowaniu – nie zdradzają, co host wpisał pierwsze.
    const shuffled = shuffle(input.options).map((option, i) => ({ id: `o${i + 1}`, ...option }));
    const right = shuffled.filter((o) => o.correct);
    return {
      kind: 'choice',
      options: shuffled.map(({ id, text }) => ({ id, text })),
      correct: new Set(right.map((o) => o.id)),
      answers: right.map((o) => o.text),
      accepted: [],
    };
  }
  return { kind: 'chat', options: [], correct: new Set(), answers: [...input.answers], accepted: input.answers.map(normalizeAnswer) };
}
