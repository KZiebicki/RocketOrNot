/**
 * Porównywanie odpowiedzi wpisanych ręcznie.
 * Nie mają znaczenia: wielkość liter, polskie znaki, interpunkcja i dodatkowe spacje.
 */
export function normalizeAnswer(text) {
  return text
    .toLowerCase()
    .replace(/ł/g, 'l') // jako jedyna polska litera nie rozkłada się w NFD
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Odległość Levenshteina: ile liter trzeba dodać, usunąć lub zamienić. */
function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

const allowedTypos = (length) => (length >= 8 ? 2 : length >= 4 ? 1 : 0);

/**
 * Ocena wpisu na tle zaliczanych odpowiedzi (obie strony już znormalizowane):
 *   'correct'  – dokładne trafienie,
 *   'contains' – odpowiedź pada w dłuższym zdaniu (nie zalicza, żeby nie dało się wypisać wszystkiego naraz),
 *   'close'    – literówka,
 *   'wrong'    – coś innego.
 */
export function judgeGuess(guess, answers) {
  if (answers.includes(guess)) return 'correct';
  if (answers.some((answer) => ` ${guess} `.includes(` ${answer} `))) return 'contains';
  if (answers.some((answer) => {
    const typos = allowedTypos(answer.length);
    return Math.abs(answer.length - guess.length) <= typos && editDistance(guess, answer) <= typos;
  })) return 'close';
  return 'wrong';
}
