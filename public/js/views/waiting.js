import { h } from '../dom.js';
import { corners } from '../ui/parts.js';

/** Gracz czeka, aż host przygotuje zdjęcie (albo aż skończy się runda, w której nie bierze udziału). */
export function waitingView(state) {
  const text = h('p.waiting');
  const el = h('div.wait', h('div.wait-frame', { 'aria-hidden': 'true' }, corners(), h('span', '?')), text);
  const update = (s) => {
    const host = s.players.find((p) => p.id === s.hostId)?.nick ?? 'Host';
    text.textContent = s.phase === 'voting'
      ? 'Trwa głosowanie. Zagrasz od następnej rundy.'
      : `${host} wybiera zdjęcie do rundy ${s.roundNumber + 1}.`;
  };
  update(state);
  return { el, update };
}
