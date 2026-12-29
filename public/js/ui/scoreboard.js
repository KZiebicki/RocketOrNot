import { countTo, h, icon, plural, reducedMotion } from '../dom.js';
import { avatar } from './parts.js';
import { choose, confirmAction } from './feedback.js';

export async function managePlayer(player, ctx) {
  const action = await choose({
    title: player.nick,
    text: 'Co chcesz zrobić?',
    actions: [
      ...(player.connected && ctx.app.state?.phase !== 'voting' ? [{ label: 'Przekaż rolę hosta', value: 'transfer', kind: 'plain' }] : []),
      { label: 'Usuń z pokoju', value: 'kick', kind: 'danger' },
    ],
  });
  if (action === 'transfer') ctx.act('host:transfer', { playerId: player.id });
  if (action === 'kick' && await confirmAction({
    title: `Usunąć gracza ${player.nick}?`, text: 'Straci swoje punkty z tej gry.', label: 'Usuń z pokoju',
  })) ctx.act('host:kick', { playerId: player.id });
}

/** Ranking na żywo. Wiersze zachowują tożsamość, dzięki czemu zmiana miejsca jest widoczna jako ruch. */
export function scoreboard(state, ctx, { title = 'Ranking' } = {}) {
  const list = h('ol.score-list');
  const el = h('section.panel.scoreboard', { 'aria-label': title }, h('h2', title), list);
  const rows = new Map();

  const createRow = (player) => {
    const row = {
      rank: h('span.rank'),
      nick: h('span.score-nick', player.nick),
      meta: h('span.score-meta'),
      points: h('span.score-points', { 'data-value': player.score }, String(player.score)),
      manage: h('button.btn-icon.small', { type: 'button', 'aria-label': `Zarządzaj: ${player.nick}`, onclick: () => managePlayer(row.player, ctx) }, icon('more')),
    };
    row.el = h('li.score-row', row.rank, avatar(player), h('div.score-who', row.nick, row.meta), row.points, row.manage);
    return row;
  };

  const update = (next) => {
    const before = new Map([...rows].map(([id, row]) => [id, row.el.offsetTop]));
    const ids = new Set(next.players.map((p) => p.id));
    for (const [id, row] of rows) if (!ids.has(id)) { row.el.remove(); rows.delete(id); }

    next.players.forEach((player, index) => {
      let row = rows.get(player.id);
      if (!row) rows.set(player.id, row = createRow(player));
      row.player = player;
      const isHost = player.id === next.hostId;
      row.el.dataset.rank = player.score > 0 && player.rank ? player.rank : '';
      row.el.classList.toggle('me', player.id === next.me.id);
      row.el.classList.toggle('offline', !player.connected);
      row.rank.textContent = player.rank ?? '–';
      row.meta.textContent = [
        isHost ? 'host' : null,
        player.connected ? null : 'offline',
        player.rank ? `${player.correct} ${plural(player.correct, 'trafienie', 'trafienia', 'trafień')}` : null,
      ].filter(Boolean).join(', ');
      countTo(row.points, player.score);
      row.points.hidden = !player.rank;
      row.manage.hidden = !next.me.isHost || isHost;
      if (list.children[index] !== row.el) list.insertBefore(row.el, list.children[index] ?? null);
    });

    if (reducedMotion()) return;
    for (const [id, top] of before) {
      const row = rows.get(id);
      const delta = row ? top - row.el.offsetTop : 0;
      if (delta) row.el.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  };
  update(state);
  return { el, update };
}
