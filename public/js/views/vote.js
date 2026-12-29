import { h, icon, plural } from '../dom.js';
import { sound } from '../sound.js';
import { fuseTimer } from '../ui/fuse.js';
import { ANSWERS, answerTag, photoFrame } from '../ui/parts.js';

/** Ekran głosowania gracza: fragment, lont, dwa przyciski. */
export function voteView(state, ctx) {
  const roundId = state.round.id;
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
      b.classList.toggle('picked', b.dataset.answer === choice);
    }
    const ok = await ctx.act('vote:cast', { roundId, choice });
    pending = false;
    if (ok) sound.play('vote');
    else { phase = null; update(ctx.app.state); } // głos nie doszedł – można spróbować ponownie
  };

  const onkey = (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    const choice = { r: 'rocket', n: 'not' }[e.key.toLowerCase()];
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
        h('p', 'Głos zapisany: ', answerTag(myVote)),
        h('p.muted', participantCount - votedCount > 0
          ? 'Czekamy na pozostałych.' : 'Zaraz wyniki.')));
    } else {
      controls.replaceChildren(...['rocket', 'not'].map((a) => h('button.btn.vote-btn', {
        type: 'button', 'data-answer': a, onclick: () => vote(a),
      }, icon(ANSWERS[a].icon), h('span', ANSWERS[a].label))));
    }
  }
  update(state);
  sound.play('start');

  return {
    el: h('div.vote', timer.el, photo.el, counter, controls),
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

  const update = (s) => {
    if (s.phase !== 'voting') return;
    const { voters = [], votedCount, participantCount } = s.round;
    counter.textContent = `${votedCount} z ${participantCount} ${plural(participantCount, 'głosu', 'głosów', 'głosów')}`;
    list.replaceChildren(...voters.map(({ id, voted }) => {
      const player = s.players.find((p) => p.id === id);
      return h('li', { className: voted ? 'voted' : '' },
        icon(voted ? 'check' : 'clock'), h('b', player?.nick ?? '?'),
        h('span', voted ? 'głos oddany' : player?.connected ? 'myśli' : 'offline'));
    }));
  };
  update(state);

  return {
    el: h('div.vote.host-vote', timer.el,
      h('div.host-vote-grid',
        h('div', photo.el, state.round.answer && h('p.host-answer', 'Prawidłowa odpowiedź: ', answerTag(state.round.answer))),
        h('section.panel', counter, list,
          h('button.btn.plain', { type: 'button', onclick: () => ctx.act('round:finish') }, 'Zakończ głosowanie teraz')))),
    update,
    images: ({ fragment }) => photo.show(fragment),
    destroy: () => timer.destroy(),
  };
}
