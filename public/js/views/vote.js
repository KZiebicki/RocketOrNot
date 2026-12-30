import { h, icon, plural } from '../dom.js';
import { sound } from '../sound.js';
import { fuseTimer } from '../ui/fuse.js';
import { ANSWERS, answersLabel, answerTag, answerTags, photoFrame } from '../ui/parts.js';
import { chatFeed } from './chat.js';

/** Ekran głosowania gracza: fragment, lont i przyciski – ROCKET/NOT albo opcje wpisane przez hosta. */
export function voteView(state, ctx) {
  const { id: roundId, kind, options } = state.round;
  const classic = kind === 'classic';
  const timer = fuseTimer(state.round, { ticking: true });
  const photo = photoFrame({ alt: 'Fragment zdjęcia do odgadnięcia' });
  const counter = h('p.vote-count', { 'aria-live': 'polite' });
  const controls = h('div.vote-controls');
  let phase = null;
  let pending = false;

  const vote = async (choice) => {
    if (pending || phase !== 'open') return;
    pending = true;
    for (const b of controls.querySelectorAll('button')) {
      b.disabled = true;
      b.classList.toggle('picked', b.dataset.choice === choice);
    }
    const ok = await ctx.act('vote:cast', { roundId, choice });
    pending = false;
    if (ok) sound.play('vote');
    else { phase = null; update(ctx.app.state); } // głos nie doszedł – można spróbować ponownie
  };

  const onkey = (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    const choice = classic ? { r: 'rocket', n: 'not' }[e.key.toLowerCase()] : options[Number(e.key) - 1]?.id;
    if (choice) vote(choice);
  };
  document.addEventListener('keydown', onkey);

  function update(s) {
    if (s?.round?.id !== roundId || s.phase !== 'voting') return;
    const { myVote, votedCount, participantCount } = s.round;
    counter.textContent = `Zagłosowało ${votedCount} z ${participantCount}`;
    const next = myVote ? 'voted' : 'open';
    if (next === phase || pending && next === 'open') return;
    phase = next;
    if (myVote) {
      timer.stopTicking();
      controls.replaceChildren(h('div.vote-saved', { role: 'status' },
        h('p', 'Głos zapisany: ', classic ? answerTag(myVote) : h('span.answer-tag.own', options.find((o) => o.id === myVote).text)),
        h('p.muted', participantCount - votedCount > 0
          ? 'Czekamy na pozostałych.' : 'Zaraz wyniki.')));
    } else {
      controls.replaceChildren(...options.map(({ id, text }, i) => (classic
        ? h('button.btn.vote-btn', { type: 'button', 'data-answer': id, 'data-choice': id, onclick: () => vote(id) },
          icon(ANSWERS[id].icon), h('span', text))
        : h('button.btn.option-btn', { type: 'button', 'data-color': i, 'data-choice': id, onclick: () => vote(id) },
          h('span.option-key', { 'aria-hidden': 'true' }, String(i + 1)), h('span', text)))));
    }
  }
  update(state);
  sound.play('start');

  return {
    el: h('div.vote', { className: `vote ${classic ? '' : `options rows-${Math.ceil(options.length / 2)}`}` }, timer.el, photo.el, counter, controls),
    update,
    images: ({ fragment }) => photo.show(fragment),
    destroy() { timer.destroy(); document.removeEventListener('keydown', onkey); },
  };
}

/** Ten sam moment oczami hosta: kto już zagłosował (bez zdradzania, co wybrał). */
export function hostVoteView(state, ctx) {
  const timer = fuseTimer(state.round);
  const photo = photoFrame({ alt: 'Fragment, który widzą gracze' });
  const list = h('ul.voter-list');
  const counter = h('h2');
  const chat = state.round.kind === 'chat' && state.round.isAuthor ? chatFeed(state, ctx) : null;
  const solution = h('p.host-answer');

  const update = (s) => {
    if (s.phase !== 'voting') return;
    const { voters = [], votedCount, participantCount, kind } = s.round;
    counter.textContent = kind === 'chat' ? `Zgadło ${votedCount} z ${participantCount}`
      : `${votedCount} z ${participantCount} ${plural(participantCount, 'głosu', 'głosów', 'głosów')}`;
    if (s.round.answers) solution.replaceChildren(answersLabel(s.round), answerTags(s.round));
    list.replaceChildren(...voters.map(({ id, voted }) => {
      const player = s.players.find((p) => p.id === id);
      return h('li', { className: voted ? 'voted' : '' },
        icon(voted ? 'check' : 'clock'), h('b', player?.nick ?? '?'),
        h('span', voted ? (kind === 'chat' ? 'trafione' : 'głos oddany') : player?.connected ? 'myśli' : 'offline'));
    }));
  };
  update(state);

  return {
    el: h('div.vote.host-vote', timer.el,
      h('div.host-vote-grid',
        h('div', photo.el, solution),
        h('section.panel', counter, list,
          chat && h('div.host-chat', h('h3', 'Czat'), chat.el),
          h('button.btn.plain', { type: 'button', onclick: () => ctx.act('round:finish') }, 'Zakończ głosowanie teraz')))),
    update,
    images: ({ fragment }) => photo.show(fragment),
    chat: (messages) => chat?.show(messages),
    destroy: () => timer.destroy(),
  };
}
