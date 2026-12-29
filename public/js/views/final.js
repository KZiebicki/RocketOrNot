import { countTo, h, plural } from '../dom.js';
import { sound } from '../sound.js';
import { avatar } from '../ui/parts.js';

/** Ekran końcowy: zwycięzca (lub zwycięzcy przy remisie), podium i powrót do lobby. */
export function finalView(state, ctx) {
  const byId = new Map(state.players.map((p) => [p.id, p]));
  const winners = state.winners.map((id) => byId.get(id)).filter(Boolean);
  const iWon = state.winners.includes(state.me.id);
  if (winners.length) sound.play('win');

  const title = !winners.length ? 'Nikt nie zdobył punktów'
    : winners.length > 1 ? 'Remis na szczycie' : iWon ? 'Wygrywasz!' : `Wygrywa ${winners[0].nick}`;
  const podium = state.players.filter((p) => p.rank && p.rank <= 3 && p.score > 0).slice(0, 3);
  const order = [podium[1], podium[0], podium[2]].filter(Boolean); // srebro, złoto, brąz

  const action = h('div.summary-action');
  const update = (s) => {
    action.replaceChildren(s.me.isHost
      ? h('button.btn.primary.big', { type: 'button', onclick: () => ctx.act('game:reset') }, 'Zagraj jeszcze raz')
      : h('p.waiting', 'Host może zacząć nową grę w tym samym pokoju.'));
  };
  update(state);

  return {
    el: h('div.final',
      h('h1', title),
      winners.length > 1 && h('p', winners.map((w) => w.nick).join(', ')),
      h('p.muted', `Za wami ${state.roundNumber} ${plural(state.roundNumber, 'runda', 'rundy', 'rund')}.`),
      podium.length > 0 && h('ol.podium', order.map((p) => {
        const points = h('span.podium-points', '0');
        requestAnimationFrame(() => countTo(points, p.score, { duration: 1400 }));
        return h('li', { 'data-rank': p.rank }, avatar(p), h('b', p.nick), h('div.podium-step', h('span.podium-rank', String(p.rank)), points));
      })),
      action),
    update,
  };
}
