import { copyText, h, icon, plural } from '../dom.js';
import { toast } from '../ui/feedback.js';
import { avatar } from '../ui/parts.js';
import { managePlayer } from '../ui/scoreboard.js';
import { settingsPanel } from '../ui/settings.js';

const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);

export function lobbyView(state, ctx) {
  const link = `${location.origin}/r/${state.code}`;
  const copy = async (text, message) => toast(await copyText(text) ? message : 'Nie udało się skopiować. Zaznacz i skopiuj ręcznie.');

  const cards = h('ul.player-cards');
  const count = h('h2');
  const action = h('div.lobby-action');
  const settings = settingsPanel(state, ctx);

  const el = h('div.lobby',
    h('section.panel.invite',
      h('div',
        h('h2', 'Kod pokoju'),
        h('button.room-code', { type: 'button', title: 'Kliknij, żeby skopiować', onclick: () => copy(state.code, 'Kod skopiowany.') }, state.code, icon('copy'))),
      h('div.invite-link',
        h('label', { htmlFor: 'invite' }, 'Link zapraszający'),
        h('div.join-row',
          h('input', { id: 'invite', readOnly: true, value: link, onfocus: (e) => e.target.select() }),
          h('button.btn.plain', { type: 'button', onclick: () => copy(link, 'Link skopiowany.') }, icon('copy'), 'Kopiuj'),
          navigator.share && h('button.btn.plain', {
            type: 'button', 'aria-label': 'Udostępnij link',
            onclick: () => navigator.share({ title: 'Rocket or Not', text: `Dołącz do mojej gry! Kod: ${state.code}`, url: link }).catch(() => {}),
          }, icon('share'))),
        isLocal && h('p.muted', 'Ten link zadziała tylko na tym komputerze. Znajomi dołączą, gdy opublikujesz grę (instrukcja jest w README).'))),
    h('section.panel', count, cards),
    settings.el,
    action);

  const update = (s) => {
    settings.update(s);
    count.textContent = `${s.players.length} ${plural(s.players.length, 'osoba', 'osoby', 'osób')} w pokoju`;
    cards.replaceChildren(...s.players.map((p) => {
      const isHost = p.id === s.hostId;
      return h('li.player-card', { className: `player-card${p.connected ? '' : ' offline'}${isHost ? ' host' : ''}` },
        avatar(p),
        h('div', h('b', p.nick), h('span', [isHost && 'Host', p.id === s.me.id && 'to Ty', !p.connected && 'offline'].filter(Boolean).join(', ') || 'Gotowy do gry')),
        s.me.isHost && !isHost && h('button.btn-icon.small', { type: 'button', 'aria-label': `Zarządzaj: ${p.nick}`, onclick: () => managePlayer(p, ctx) }, icon('more')));
    }));

    const enough = s.players.some((p) => p.connected && p.id !== s.hostId);
    if (s.me.isHost) {
      action.replaceChildren(
        h('button.btn.primary.big', { type: 'button', disabled: !enough, onclick: () => ctx.act('game:start') }, 'START GAME'),
        h('p.muted', enough ? 'Ty wybierasz zdjęcia, reszta zgaduje.' : 'Zaproś co najmniej jedną osobę, żeby zacząć.'));
    } else {
      const host = s.players.find((p) => p.id === s.hostId);
      action.replaceChildren(h('p.waiting', `Czekamy, aż ${host?.nick ?? 'host'} zacznie grę.`));
    }
  };
  update(state);
  return { el, update };
}
