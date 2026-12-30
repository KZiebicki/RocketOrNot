import { h, icon } from '../dom.js';
import { answersLabel, answerTags, avatar } from '../ui/parts.js';

const OUTCOMES = {
  correct: { icon: 'check', label: 'Trafili' },
  wrong: { icon: 'cross', label: 'Pomylili się' },
  missed: { icon: 'clock', label: 'Nie zdążyli' },
};

/** Podsumowanie rundy: kto trafił, kto nie i za ile. Ranking stoi obok. */
export function summaryView(state, ctx) {
  const { round } = state;
  const classic = round.kind === 'classic';
  const mine = round.results.find((r) => r.id === state.me.id);
  const action = h('div.summary-action');

  const groups = Object.entries(OUTCOMES).map(([outcome, { icon: name, label }]) => {
    const people = round.results.filter((r) => r.outcome === outcome);
    return people.length > 0 && h('section.outcome', { 'data-outcome': outcome },
      h('h2', icon(name), `${label}: ${people.length}`),
      h('ul', people.map((r) => h('li', avatar(r), h('b', r.nick),
        r.choice && outcome === 'wrong' && h('span.muted.their-answer', `${round.kind === 'chat' ? 'ostatni wpis' : 'głos'}: ${r.choice}`),
        h('span.gain', r.total ? `+${r.total}` : '0')))));
  });

  const update = (s) => {
    if (s.phase !== 'results') return;
    if (s.me.isHost) {
      action.replaceChildren(h('button.btn.primary.big', { type: 'button', onclick: () => ctx.act('round:next') },
        s.round.isLast ? 'Pokaż zwycięzcę' : 'NEXT ROUND'));
    } else {
      const host = s.players.find((p) => p.id === s.hostId)?.nick ?? 'host';
      action.replaceChildren(h('p.waiting', s.round.isLast
        ? `To była ostatnia runda. ${host} zaraz pokaże zwycięzcę.` : `Czekamy, aż ${host} zacznie następną rundę.`));
    }
  };
  update(state);

  return {
    el: h('div.summary',
      h('header.stage-head',
        h('h1', `Runda ${state.roundNumber}${classic ? ': ' : ''}`, classic && answerTags(round)),
        mine && mine.outcome !== 'correct' && h('button.btn.ghost', { type: 'button', onclick: () => ctx.showResult() }, icon('image'), 'Wróć do zdjęcia')),
      !classic && h('p.own-answers', answersLabel(round), answerTags(round)),
      round.results.length ? h('div.outcomes', groups) : h('p.muted', 'Nikt nie brał udziału w tej rundzie.'),
      action),
    update,
  };
}
