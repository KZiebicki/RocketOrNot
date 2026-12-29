import { config } from '../config.js';

/**
 * Punkty za jeden głos.
 * Bonus za szybkość jest proporcjonalny do czasu, który został na zegarze serwera.
 */
export function scoreVote({ choice, answer, votedAt, startedAt, endsAt, speedBonus }) {
  if (choice !== answer) return { base: 0, bonus: 0, total: 0 };
  const share = Math.min(1, Math.max(0, (endsAt - votedAt) / (endsAt - startedAt)));
  const bonus = speedBonus ? Math.round(config.pointsSpeedMax * share) : 0;
  return { base: config.pointsCorrect, bonus, total: config.pointsCorrect + bonus };
}

/**
 * Ranking: punkty, potem liczba trafień. Pełny remis daje to samo miejsce (1, 1, 3…).
 * Osoba, która tylko prowadziła i nigdy nie głosowała, nie dostaje miejsca (rank = null).
 */
export function rankPlayers(players, hostId) {
  const competes = (p) => p.id !== hostId || p.played > 0;
  const sorted = [...players].sort((a, b) =>
    Number(competes(b)) - Number(competes(a)) ||
    b.score - a.score || b.correct - a.correct || a.nick.localeCompare(b.nick, 'pl'));

  let rank = 0;
  return sorted.map((player, index) => {
    if (!competes(player)) return { player, rank: null };
    const previous = sorted[index - 1];
    if (!previous || previous.score !== player.score || previous.correct !== player.correct) rank = index + 1;
    return { player, rank };
  });
}
