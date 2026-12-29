import { h } from '../dom.js';
import { net } from '../net.js';
import { prefs, session } from '../session.js';
import { toast } from '../ui/feedback.js';
import { logo } from '../ui/parts.js';
import { puzzle } from './puzzle.js';

export function homeView() {
  const invited = location.pathname.match(/^\/r\/([A-Za-z0-9]+)/)?.[1].toUpperCase() ?? '';
  const last = session.last();

  const nick = h('input', {
    id: 'nick', name: 'nick', maxLength: 16, autocomplete: 'nickname', placeholder: 'np. Ala', required: true,
    value: prefs.get('nick', ''),
  });
  const code = h('input.code-input', {
    id: 'code', name: 'code', maxLength: 14, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false,
    placeholder: 'ROCKET42', value: invited,
  });
  const error = h('p.form-error', { role: 'alert' });
  const create = h('button.btn', { type: 'button', onclick: () => submit('create', create) }, 'CREATE ROOM');
  const join = h('button.btn', { type: 'submit' }, 'JOIN ROOM');
  create.classList.add(invited ? 'plain' : 'primary');
  join.classList.add(invited ? 'primary' : 'plain');

  let busy = false;
  async function submit(kind, button) {
    if (busy) return;
    const name = nick.value.trim();
    const problem = [...name].length < 2 ? [nick, 'Wpisz nick (co najmniej 2 znaki).']
      : kind === 'join' && !code.value.trim() ? [code, 'Wpisz kod pokoju, np. ROCKET42.'] : null;
    if (problem) {
      problem[0].focus();
      error.textContent = problem[1];
      return;
    }
    busy = true;
    error.textContent = '';
    prefs.set('nick', name);
    const label = button.textContent;
    create.disabled = join.disabled = true;
    button.textContent = 'Łączenie…';
    // Darmowy hosting usypia nieużywany serwer – uprzedź, zamiast wyglądać na zawieszone.
    const slow = setTimeout(() => { error.textContent = 'Serwer się budzi. To może potrwać około minuty.'; }, 4000);
    try {
      await net.enter(kind === 'create' ? 'room:create' : 'room:join', { nick: name, ...(kind === 'join' && { code: code.value }) });
    } catch (e) {
      error.textContent = e.message;
      if (!session.current) net.disconnect();
    } finally {
      clearTimeout(slow);
      busy = false;
      create.disabled = join.disabled = false;
      button.textContent = label;
    }
  }

  const el = h('div.home',
    h('div.home-main',
      logo('h1'),
      h('p.lead', 'Host pokazuje mały kawałek zdjęcia. Reszta zgaduje: rakieta czy coś innego?'),
      last && h('div.resume',
        h('span', `Masz otwartą grę w pokoju ${last.code}${last.nick ? ` jako ${last.nick}` : ''}.`),
        h('button.btn.plain', { type: 'button', onclick: () => { net.resume(last); toast('Wracamy do pokoju…'); } }, 'Wróć do gry')),
      h('form.home-form', { noValidate: true, onsubmit: (e) => { e.preventDefault(); submit('join', join); } },
        h('label', { htmlFor: 'nick' }, 'Twój nick'), nick,
        !invited && create,
        h('label', { htmlFor: 'code' }, invited ? 'Kod pokoju z zaproszenia' : 'Masz kod od znajomych?'),
        h('div.join-row', code, join),
        invited && h('p.muted', 'Wolisz własny pokój? ', h('button.link', { type: 'button', onclick: () => submit('create', create) }, 'Utwórz nowy')),
        error)),
    puzzle());
  return { el, update() {} };
}
