import { copyText, h, icon } from './dom.js';
import { net } from './net.js';
import { session } from './session.js';
import { sound } from './sound.js';
import { confirmAction, toast } from './ui/feedback.js';
import { logo } from './ui/parts.js';
import { scoreboard } from './ui/scoreboard.js';
import { chatVoteView } from './views/chat.js';
import { finalView } from './views/final.js';
import { homeView } from './views/home.js';
import { lobbyView } from './views/lobby.js';
import { prepareView } from './views/prepare.js';
import { resultView } from './views/result.js';
import { summaryView } from './views/summary.js';
import { hostVoteView, voteView } from './views/vote.js';
import { waitingView } from './views/waiting.js';

const root = document.getElementById('app');
const app = { state: null, images: {}, chat: { roundId: null, messages: [] }, summaryFor: null };

/** Narzędzia przekazywane widokom. */
const ctx = {
  app,
  request: (...args) => net.request(...args),
  /** Wysyła akcję; błąd pokazuje jako komunikat. Zwraca true/false. */
  async act(event, payload) {
    try {
      await net.request(event, payload);
      return true;
    } catch (error) {
      toast(error.message, 'error');
      return false;
    }
  },
  showSummary() { app.summaryFor = app.state.round?.id; render(); },
  showResult() { app.summaryFor = null; render(); },
};

// ───────────── Wybór ekranu ─────────────

/** Zwraca klucz ekranu i funkcję, która go tworzy. Nowy klucz = nowy ekran. */
function pickView(s) {
  if (!s) return ['home', homeView];
  const { round } = s;
  switch (s.phase) {
    case 'lobby': return ['lobby', lobbyView];
    case 'prepare': return s.me.isHost ? [`prepare:${s.roundNumber}`, prepareView] : ['waiting', waitingView];
    case 'voting':
      if (round.participating) return [`vote:${round.id}`, round.kind === 'chat' ? chatVoteView : voteView];
      return s.me.isHost || round.isAuthor ? [`host-vote:${round.id}`, hostVoteView] : ['waiting', waitingView];
    case 'results': {
      const personal = round.results.some((r) => r.id === s.me.id) && app.summaryFor !== round.id;
      return personal ? [`result:${round.id}`, resultView] : [`summary:${round.id}`, summaryView];
    }
    default: return ['final', finalView];
  }
}

let current = { key: null, view: null };
let shell = null;

function render() {
  const { state } = app;
  const [key, create] = pickView(state);

  if (state && !shell) root.replaceChildren((shell = createShell(state)).el);
  if (!state && shell) shell = null;

  const created = key !== current.key;
  if (created) {
    current.view?.destroy?.();
    current = { key, view: create(state, ctx) };
    (shell ? shell.stage : root).replaceChildren(current.view.el);
    scrollTo(0, 0);
  } else current.view.update(state);

  shell?.update(state);
  current.view.images?.(app.images);
  if (created) showChat();
}

function showChat() {
  if (app.state?.round) current.view?.chat?.(app.chat.roundId === app.state.round.id ? app.chat.messages : []);
}

// ───────────── Obudowa: pasek u góry i ranking ─────────────

function createShell(state) {
  const stage = h('main.stage');
  const board = scoreboard(state, ctx);
  const round = h('span.round-label');
  const banner = h('div.banner', { role: 'status', hidden: true });

  const soundButton = h('button.btn-icon', { type: 'button', onclick: () => { sound.toggle(); drawSound(); } });
  const drawSound = () => {
    soundButton.replaceChildren(icon(sound.enabled ? 'soundOn' : 'soundOff'));
    soundButton.setAttribute('aria-label', sound.enabled ? 'Wyłącz dźwięk' : 'Włącz dźwięk');
    soundButton.title = soundButton.getAttribute('aria-label');
  };
  drawSound();

  const end = h('button.btn.ghost.small', {
    type: 'button', 'aria-label': 'Zakończ grę', title: 'Zakończ grę',
    onclick: async () => {
      if (await confirmAction({ title: 'Zakończyć grę?', text: 'Wszyscy zobaczą końcowy ranking. Niedokończona runda się nie liczy.', label: 'Zakończ grę' })) ctx.act('game:end');
    },
  }, icon('flag'), h('span.wide-only', 'Zakończ grę'));

  const leave = h('button.btn-icon', {
    type: 'button', 'aria-label': 'Wyjdź z pokoju', title: 'Wyjdź z pokoju',
    onclick: async () => {
      const text = app.state.me.isHost && app.state.players.length > 1
        ? 'Rolę hosta przejmie inny gracz, a Twoje punkty przepadną.' : 'Twoje punkty w tej grze przepadną.';
      if (await confirmAction({ title: 'Wyjść z pokoju?', text, label: 'Wyjdź' })) {
        await net.leave();
        goHome();
      }
    },
  }, icon('leave'));

  const code = h('button.code-chip', {
    type: 'button', title: 'Skopiuj kod pokoju',
    onclick: async () => toast(await copyText(state.code) ? 'Kod skopiowany.' : `Kod pokoju: ${state.code}`),
  }, state.code, icon('copy'));

  const el = h('div.game', h('header.topbar', logo(), code, round, h('div.topbar-actions', end, soundButton, leave)),
    banner, h('div.layout', stage, h('aside.side', board.el)));

  let handoverTimer;
  const update = (s) => {
    board.update(s);
    const inGame = ['prepare', 'voting', 'results'].includes(s.phase);
    end.hidden = !(s.me.isHost && inGame);
    const number = s.phase === 'prepare' ? s.roundNumber + 1 : s.roundNumber;
    round.textContent = inGame ? `Runda ${number}${s.settings.totalRounds ? ` / ${s.settings.totalRounds}` : ''}` : '';

    clearInterval(handoverTimer);
    const drawBanner = () => {
      if (!net.online) banner.textContent = 'Brak połączenia. Łączymy ponownie, Twoje miejsce i punkty czekają.';
      else if (s.hostHandoverAt) {
        const left = Math.max(0, Math.ceil((s.hostHandoverAt - net.serverNow()) / 1000));
        banner.textContent = left ? `Host stracił połączenie. Za ${left} s rolę przejmie inny gracz.` : 'Host stracił połączenie.';
      }
      banner.hidden = net.online && !s.hostHandoverAt;
    };
    drawBanner();
    if (s.hostHandoverAt) handoverTimer = setInterval(() => (el.isConnected ? drawBanner() : clearInterval(handoverTimer)), 1000);
  };
  return { el, stage, update };
}

// ───────────── Zdarzenia sieciowe ─────────────

function clearImages() {
  URL.revokeObjectURL(app.images.fragment);
  URL.revokeObjectURL(app.images.full);
  app.images = {};
}

function goHome() {
  app.state = null;
  clearImages();
  history.replaceState(null, '', '/');
  render();
}

net.addEventListener('state', ({ detail: state }) => {
  const previousHost = app.state?.hostId;
  app.state = state;
  if (app.images.roundId && app.images.roundId !== state.round?.id) clearImages();
  if (previousHost && previousHost !== state.hostId) {
    toast(state.me.isHost ? 'Jesteś teraz hostem.' : `Nowy host: ${state.players.find((p) => p.id === state.hostId)?.nick}.`);
  }
  const path = `/r/${state.code}`;
  if (location.pathname !== path) history.replaceState(null, '', path);
  render();
});

net.addEventListener('image', ({ detail: { roundId, kind, data, crop } }) => {
  if (roundId !== app.state?.round?.id) return;
  if (app.images.roundId !== roundId) { clearImages(); app.images.roundId = roundId; }
  if (app.images[kind]) return; // ponowne wysłanie po powrocie do gry
  app.images[kind] = URL.createObjectURL(new Blob([data], { type: 'image/jpeg' }));
  if (crop) app.images.crop = crop;
  current.view?.images?.(app.images);
});

net.addEventListener('chat', ({ detail: { roundId, message, messages } }) => {
  if (messages) app.chat = { roundId, messages }; // pełna historia (powrót do gry, uznanie odpowiedzi)
  else {
    if (app.chat.roundId !== roundId) app.chat = { roundId, messages: [] };
    app.chat.messages.push(message);
  }
  showChat();
});

net.addEventListener('online', () => { if (app.state) render(); });

const CLOSED = {
  kicked: 'Host usunął Cię z pokoju.',
  replaced: 'Ta gra została otwarta w innej karcie.',
  timeout: 'Zbyt długo nie było Cię w pokoju.',
  idle: 'Pokój został zamknięty, bo nic się w nim nie działo.',
  restart: 'Serwer się restartuje. Utwórzcie za chwilę nowy pokój.',
  expired: 'Tego pokoju już nie ma albo Twoje miejsce wygasło.',
};
net.addEventListener('closed', ({ detail: reason }) => {
  document.querySelector('dialog[open]')?.close();
  goHome();
  toast(CLOSED[reason] ?? 'Pokój został zamknięty.', 'error');
});

// Upuszczenie pliku poza edytorem nie może otworzyć go zamiast gry.
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => e.preventDefault());

// ───────────── Start ─────────────

if (session.current) {
  root.replaceChildren(h('div.boot', logo(), h('p', 'Wracamy do gry…')));
  net.connect();
} else render();
