import { h, icon } from '../dom.js';
import { sound } from '../sound.js';
import { toast } from '../ui/feedback.js';
import { fuseTimer } from '../ui/fuse.js';
import { avatar, photoFrame } from '../ui/parts.js';

const NOTES = {
  close: 'Blisko! Sprawdź pisownię.',
  contains: 'Odpowiedź jest w tym zdaniu. Wpisz tylko ją.',
};

/**
 * Lista wpisów. Serwer przysyła tylko to, co dana osoba może zobaczyć: cudze trafienie
 * przychodzi bez treści. Autor zdjęcia może uznać wpis, którego nie przewidział.
 */
export function chatFeed(state, ctx) {
  const list = h('ol.chat-list', { 'aria-live': 'polite', 'aria-label': 'Czat', tabIndex: 0 });
  const roundId = state.round.id;
  const isAuthor = state.round.isAuthor;
  let count = -1;

  const row = (m) => {
    const mine = m.playerId === state.me.id;
    const solved = m.verdict === 'correct';
    return h('li.chat-row', { className: `chat-row ${m.verdict}${mine ? ' mine' : ''}` },
      avatar(m),
      h('div',
        h('b', m.nick),
        h('span', solved ? (m.text ? `trafia: ${m.text}` : 'zna odpowiedź!') : m.text),
        NOTES[m.verdict] && h('em', isAuthor ? 'Widzisz to tylko Ty i autor wpisu.' : NOTES[m.verdict])),
      isAuthor && !solved && h('button.btn.plain.small', {
        type: 'button', 'aria-label': `Uznaj odpowiedź: ${m.text}`,
        onclick: () => ctx.act('guess:accept', { roundId, messageId: m.id }),
      }, 'Uznaj'));
  };

  return {
    el: list,
    toEnd: () => { list.scrollTop = list.scrollHeight; },
    show(messages) {
      // Nie przewijaj na siłę, jeśli ktoś czyta starsze wpisy.
      const pinned = count < 0 || list.scrollHeight - list.scrollTop - list.clientHeight < 60;
      count = messages.length;
      list.replaceChildren(...(count ? messages.map(row) : [h('li.muted', 'Tu pojawią się odpowiedzi.')]));
      if (pinned) list.scrollTop = list.scrollHeight;
    },
  };
}

/** Ekran gracza w rundzie na czacie: fragment, wpisy wszystkich i pole odpowiedzi. */
export function chatVoteView(state, ctx) {
  const roundId = state.round.id;
  const timer = fuseTimer(state.round, { ticking: true });
  const photo = photoFrame({ alt: 'Fragment zdjęcia do odgadnięcia' });
  const feed = chatFeed(state, ctx);
  const counter = h('p.vote-count', { 'aria-live': 'polite' });
  const input = h('input', {
    maxLength: 60, placeholder: 'Co to jest?', 'aria-label': 'Twoja odpowiedź', autocomplete: 'off', enterKeyHint: 'send',
  });
  const send = h('button.btn.primary', { type: 'submit', 'aria-label': 'Wyślij odpowiedź' }, icon('send'));
  const form = h('form.chat-form', { onsubmit: submit }, input, send);
  const footer = h('div.chat-footer', form);
  let solved = false;
  let busy = false;

  async function submit(e) {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || busy) return;
    busy = true;
    input.value = '';
    try {
      const { verdict } = await ctx.request('guess:send', { roundId, text });
      if (verdict !== 'correct') sound.play('miss');
    } catch (error) {
      if (!input.value) input.value = text; // wpis nie doszedł – nie każ pisać go od nowa
      toast(error.message, 'error');
    }
    busy = false;
  }

  const update = (s) => {
    if (s.phase !== 'voting' || s.round.id !== roundId) return;
    counter.textContent = `Zgadło ${s.round.votedCount} z ${s.round.participantCount}`;
    if (s.round.myVote && !solved) {
      solved = true;
      timer.stopTicking();
      sound.play('vote');
      footer.replaceChildren(h('div.vote-saved.solved', { role: 'status' },
        h('p', 'Dobrze! Odpowiedź: ', h('span.answer-tag.own', s.round.myVote)),
        h('p.muted', 'Czekamy na pozostałych.')));
    }
  };
  update(state);
  sound.play('start');
  // Na telefonie automatyczny fokus otworzyłby klawiaturę, zanim gracz zobaczy zdjęcie.
  if (matchMedia('(hover: hover)').matches) requestAnimationFrame(() => input.focus());

  const el = h('div.vote.chat-vote', timer.el, photo.el,
    h('section.chat-panel', { 'aria-label': 'Czat' }, counter, feed.el, footer));

  // Klawiatura ekranowa zmniejsza widoczny obszar: dopasuj do niego cały ekran, żeby zdjęcie nie uciekło.
  const viewport = window.visualViewport;
  const fit = () => {
    el.style.setProperty('--visible', `${viewport.height}px`);
    const typing = document.activeElement === input && viewport.height < 520;
    el.classList.toggle('typing', typing);
    if (typing) el.scrollIntoView({ block: 'start' });
    feed.toEnd();
  };
  if (viewport) {
    fit();
    viewport.addEventListener('resize', fit);
    input.addEventListener('focus', fit);
    input.addEventListener('blur', fit);
  }

  return {
    el,
    update,
    images: ({ fragment }) => photo.show(fragment),
    chat: feed.show,
    destroy() {
      timer.destroy();
      viewport?.removeEventListener('resize', fit);
    },
  };
}
