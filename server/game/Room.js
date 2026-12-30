import { config as defaultConfig } from '../config.js';
import { createId, createToken } from '../util/ids.js';
import { GameError } from '../util/errors.js';
import { judgeGuess, normalizeAnswer } from './matching.js';
import { Phase } from './phases.js';
import { createQuestion } from './question.js';
import { scoreVote } from './scoring.js';
import { buildView } from './views.js';

const PLAYER_COLORS = 10;

/**
 * Jeden pokój: gracze, fazy gry, rundy i punkty.
 *
 * Klasa nie zna Socket.IO. Dostaje `transport` z dwiema metodami:
 *   send(socketId, event, payload)  – wysyła dane do JEDNEGO połączenia,
 *   release(socketId)               – odpina połączenie od pokoju.
 * W całym projekcie nie ma rozgłaszania do pokoju, więc nic nie trafi do wszystkich przez pomyłkę.
 */
export class Room {
  constructor({ code, transport, config = defaultConfig, now = Date.now }) {
    this.code = code;
    this.transport = transport;
    this.config = config;
    this.now = now;

    this.players = new Map();
    this.hostId = null;
    this.phase = Phase.LOBBY;
    this.settings = { ...config.defaults };
    this.roundNumber = 0;
    this.round = null;

    this.roundTimer = null;
    this.voteGraceTimer = null;
    this.hostTimer = null;
    this.lastActivityAt = now();
    this.emptySince = now();
    this.nextColor = 0;
  }

  // ───────────────────────── Gracze i połączenia ─────────────────────────

  addPlayer(nick) {
    if (this.phase === Phase.VOTING) {
      throw new GameError('ROUND_IN_PROGRESS', 'Właśnie trwa głosowanie. Dołączysz, gdy runda się skończy.');
    }
    if (this.phase === Phase.FINISHED) {
      throw new GameError('GAME_FINISHED', 'Ta gra już się skończyła. Dołączysz, gdy host zacznie nową.');
    }
    if (this.players.size >= this.config.maxPlayersPerRoom) {
      throw new GameError('ROOM_FULL', 'Ten pokój jest pełny.');
    }
    const key = nick.toLocaleLowerCase('pl');
    for (const other of this.players.values()) {
      if (other.nick.toLocaleLowerCase('pl') === key) {
        throw new GameError('NICK_TAKEN', 'Ktoś w pokoju ma już taki nick. Wybierz inny.');
      }
    }
    const player = {
      id: createId(),
      token: createToken(),
      nick,
      color: this.nextColor++ % PLAYER_COLORS,
      score: 0,
      correct: 0,
      played: 0,
      socketId: null,
      disconnectedAt: this.now(),
    };
    this.players.set(player.id, player);
    this.hostId ??= player.id;
    return player;
  }

  findByToken(token) {
    for (const player of this.players.values()) if (player.token === token) return player;
    return null;
  }

  /** Podpina połączenie do gracza (nowe wejście, odświeżenie strony, powrót po zerwaniu). */
  attach(player, socketId) {
    if (player.socketId && player.socketId !== socketId) {
      this.transport.send(player.socketId, 'room:closed', { reason: 'replaced' });
      this.transport.release(player.socketId);
    }
    player.socketId = socketId;
    player.disconnectedAt = null;
    this.emptySince = null;
    this.touch();
    this.updateHostWatch();
    this.sync();
    this.sendImages(player);
    this.sendChat(player);
  }

  detach(player, socketId) {
    if (player.socketId !== socketId) return; // to połączenie zostało już zastąpione nowszym
    player.socketId = null;
    player.disconnectedAt = this.now();
    if (!this.connectedPlayers().length) this.emptySince = this.now();
    this.updateHostWatch();
    this.sync();
    this.checkAllVoted();
  }

  /** Usuwa gracza na stałe: sam wyszedł, został usunięty przez hosta albo zbyt długo był offline. */
  removePlayer(player, reason) {
    this.players.delete(player.id);
    if (player.socketId) {
      if (reason !== 'left') this.transport.send(player.socketId, 'room:closed', { reason });
      this.transport.release(player.socketId);
    }
    if (this.round && !this.round.results) {
      this.round.participants.delete(player.id);
      this.round.votes.delete(player.id);
    }
    if (!this.connectedPlayers().length) this.emptySince ??= this.now();
    if (this.hostId === player.id) this.assignNewHost({ allowDisconnected: true });
    this.updateHostWatch();
    this.sync();
    this.checkAllVoted();
  }

  connectedPlayers() {
    return [...this.players.values()].filter((p) => p.socketId);
  }

  // ───────────────────────── Host ─────────────────────────

  assertHost(player) {
    if (player.id !== this.hostId) throw new GameError('NOT_HOST', 'To może zrobić tylko host.');
  }

  transferHost(targetId) {
    const target = this.requirePlayer(targetId);
    if (target.id === this.hostId) throw new GameError('INVALID', 'Ta osoba już jest hostem.');
    if (!target.socketId) throw new GameError('INVALID', 'Ta osoba jest teraz offline.');
    if (this.phase === Phase.VOTING) throw new GameError('WRONG_PHASE', 'Poczekaj, aż skończy się głosowanie.');
    this.hostId = target.id;
    this.updateHostWatch();
    this.sync();
  }

  kick(targetId) {
    const target = this.requirePlayer(targetId);
    if (target.id === this.hostId) throw new GameError('INVALID', 'Nie możesz usunąć siebie. Użyj opcji wyjścia z pokoju.');
    this.removePlayer(target, 'kicked');
  }

  /** Host offline dostaje chwilę na powrót; potem rolę przejmuje najdłużej obecny gracz online. */
  updateHostWatch() {
    clearTimeout(this.hostTimer);
    this.hostTimer = null;
    const host = this.players.get(this.hostId);
    if (!host || host.socketId) return;
    const wait = host.disconnectedAt + this.config.hostGraceMs - this.now();
    if (wait <= 0) this.assignNewHost({ allowDisconnected: false });
    else {
      this.hostTimer = setTimeout(() => {
        this.updateHostWatch();
        this.sync();
      }, wait);
    }
  }

  assignNewHost({ allowDisconnected }) {
    const candidate = this.connectedPlayers().find((p) => p.id !== this.hostId)
      ?? (allowDisconnected ? this.players.values().next().value : null);
    if (candidate) this.hostId = candidate.id;
    else if (!this.players.has(this.hostId)) this.hostId = null;
  }

  updateSettings(patch) {
    if (this.phase === Phase.VOTING) throw new GameError('WRONG_PHASE', 'Ustawienia zmienisz po zakończeniu głosowania.');
    if (patch.totalRounds && patch.totalRounds < this.roundNumber) {
      throw new GameError('INVALID', `Rozegraliście już ${this.roundNumber} rund – limit nie może być niższy.`);
    }
    Object.assign(this.settings, patch);
    this.sync();
  }

  // ───────────────────────── Przebieg gry ─────────────────────────

  startGame() {
    this.requirePhase(Phase.LOBBY);
    this.requireOpponents();
    this.phase = Phase.PREPARE;
    this.sync();
  }

  startRound({ question, crop, images }) {
    this.requirePhase(Phase.PREPARE);
    this.requireOpponents();

    this.clearRound();
    const startedAt = this.now();
    this.roundNumber += 1;
    this.round = {
      id: createId(),
      authorId: this.hostId,
      question: createQuestion(question),
      crop,
      images,
      startedAt,
      endsAt: startedAt + this.settings.roundSeconds * 1000,
      participants: new Set([...this.players.keys()].filter((id) => id !== this.hostId)),
      votes: new Map(), // id gracza → { choice, correct, votedAt }; na czacie tylko trafienia
      chat: [],
      results: null,
    };
    this.phase = Phase.VOTING;
    this.roundTimer = setTimeout(() => this.finishRound(), this.settings.roundSeconds * 1000);

    this.sync();
    for (const player of this.connectedPlayers()) this.sendImages(player);
  }

  requireOpenRound(roundId) {
    const { round } = this;
    if (this.phase !== Phase.VOTING || round.id !== roundId || this.now() > round.endsAt) {
      throw new GameError('VOTE_CLOSED', 'Głosowanie już się skończyło.');
    }
    return round;
  }

  /** Wspólne warunki dla głosu i wpisu na czacie. */
  requireCanAnswer(player, roundId) {
    const round = this.requireOpenRound(roundId);
    if (!round.participants.has(player.id)) throw new GameError('NOT_PARTICIPANT', 'Nie bierzesz udziału w tej rundzie.');
    if (round.votes.has(player.id)) throw new GameError('ALREADY_VOTED', 'Twoja odpowiedź jest już zapisana.');
    return round;
  }

  castVote(player, { roundId, choice }) {
    const round = this.requireCanAnswer(player, roundId);
    const { question } = round;
    if (!question.options.some((o) => o.id === choice)) throw new GameError('INVALID', 'Nie ma takiej odpowiedzi.');
    round.votes.set(player.id, { choice, correct: question.correct.has(choice), votedAt: this.now() });
    this.sync();
    this.checkAllVoted();
  }

  // ───────────────────────── Zgadywanie na czacie ─────────────────────────

  /** Wpis gracza. Zwraca ocenę, którą dostaje tylko on. */
  sendGuess(player, { roundId, text }) {
    const round = this.requireCanAnswer(player, roundId);
    if (round.question.kind !== 'chat') throw new GameError('INVALID', 'W tej rundzie wybierasz jedną z opcji.');
    const now = this.now();
    if (now - (player.lastGuessAt ?? 0) < this.config.guessIntervalMs) throw new GameError('RATE_LIMIT', 'Wolniej, jedna odpowiedź naraz.');
    player.lastGuessAt = now;

    const normalized = normalizeAnswer(text);
    const verdict = judgeGuess(normalized, round.question.accepted);
    const message = { id: createId(), playerId: player.id, nick: player.nick, color: player.color, text, normalized, verdict, at: now };
    round.chat.push(message);
    if (round.chat.length > this.config.chatHistoryMax) round.chat.shift();
    for (const reader of this.connectedPlayers()) {
      const visible = this.chatMessageFor(reader, message);
      if (visible) this.transport.send(reader.socketId, 'round:chat', { roundId: round.id, message: visible });
    }

    if (verdict === 'correct') {
      round.votes.set(player.id, { choice: text, correct: true, votedAt: now });
      this.sync();
      this.checkAllVoted();
    }
    return verdict;
  }

  /**
   * Kto widzi treść wpisu. Trafienia, literówki i zdania zawierające odpowiedź zdradziłyby ją
   * innym, więc ich treść dostaje tylko autor wpisu i autor zdjęcia.
   */
  chatMessageFor(reader, message) {
    const { id, playerId, nick, color, text, verdict } = message;
    const insider = reader.id === playerId || reader.id === this.round.authorId;
    if (verdict === 'wrong' || insider) return { id, playerId, nick, color, verdict, text };
    if (verdict === 'correct') return { id, playerId, nick, color, verdict };
    return null;
  }

  sendChat(player) {
    if (this.phase !== Phase.VOTING || this.round.question.kind !== 'chat' || !player.socketId) return;
    const messages = this.round.chat.map((m) => this.chatMessageFor(player, m)).filter(Boolean);
    this.transport.send(player.socketId, 'round:chat', { roundId: this.round.id, messages });
  }

  /**
   * Host uznaje wpis, którego nie przewidział (np. synonim). Zalicza się każdemu, kto napisał
   * to samo – z czasem jego pierwszego takiego wpisu, a nie chwili uznania.
   */
  acceptGuess(player, { roundId, messageId }) {
    const round = this.requireOpenRound(roundId);
    if (round.authorId !== player.id) throw new GameError('NOT_HOST', 'Uznać odpowiedź może tylko autor zdjęcia.');
    const picked = round.chat.find((m) => m.id === messageId);
    if (!picked) throw new GameError('INVALID', 'Nie ma już tej wiadomości.');
    if (picked.verdict === 'correct') return;

    round.question.accepted.push(picked.normalized);
    round.question.answers.push(picked.text);
    round.chat = round.chat.filter((message) => {
      if (message.normalized !== picked.normalized || message.verdict === 'correct') return true;
      if (round.votes.has(message.playerId)) return false; // powtórka albo gracz trafił już inaczej
      if (round.participants.has(message.playerId)) {
        round.votes.set(message.playerId, { choice: message.text, correct: true, votedAt: message.at });
      }
      message.verdict = 'correct';
      return true;
    });
    this.sync();
    for (const reader of this.connectedPlayers()) this.sendChat(reader);
    this.checkAllVoted();
  }

  /** Kończy rundę przed czasem, gdy nie ma już na kogo czekać. */
  checkAllVoted() {
    clearTimeout(this.voteGraceTimer);
    this.voteGraceTimer = null;
    if (this.phase !== Phase.VOTING) return;

    const { participants, votes } = this.round;
    if (!participants.size) return this.finishRound();

    let recheckIn = Infinity;
    for (const id of participants) {
      if (votes.has(id)) continue;
      const player = this.players.get(id);
      if (player.socketId) return; // aktywny gracz jeszcze myśli
      // Świeżo rozłączony (np. odświeża stronę) – daj mu chwilę na powrót.
      const graceLeft = player.disconnectedAt + this.config.voteReconnectGraceMs - this.now();
      if (graceLeft > 0) recheckIn = Math.min(recheckIn, graceLeft);
    }
    if (recheckIn !== Infinity) this.voteGraceTimer = setTimeout(() => this.checkAllVoted(), recheckIn);
    // Bez żadnego głosu (wszyscy offline) czekamy do końca zegara.
    else if (votes.size) this.finishRound();
  }

  finishRound() {
    this.requirePhase(Phase.VOTING);
    this.clearTimers();
    const { round } = this;

    round.results = [...round.participants].map((id) => {
      const player = this.players.get(id);
      const vote = round.votes.get(id);
      const points = vote
        ? scoreVote({ ...vote, startedAt: round.startedAt, endsAt: round.endsAt, speedBonus: this.settings.speedBonus })
        : { base: 0, bonus: 0, total: 0 };
      // Na czacie „pomyłka” to ktoś, kto próbował i nie trafił; pokazujemy jego ostatni wpis.
      const lastGuess = vote ? null : round.chat.findLast((m) => m.playerId === id)?.text;
      const outcome = vote?.correct ? 'correct' : vote || lastGuess ? 'wrong' : 'missed';
      const choice = round.question.options.find((o) => o.id === vote?.choice)?.text ?? vote?.choice ?? lastGuess ?? null;

      player.played += 1;
      player.score += points.total;
      if (outcome === 'correct') player.correct += 1;
      return { id, nick: player.nick, color: player.color, choice, outcome, ...points };
    }).sort((a, b) => b.total - a.total || a.nick.localeCompare(b.nick, 'pl'));

    this.phase = Phase.RESULTS;
    this.touch();
    this.sync();
    for (const player of this.connectedPlayers()) this.sendImages(player);
  }

  isLastRound() {
    return this.settings.totalRounds > 0 && this.roundNumber >= this.settings.totalRounds;
  }

  nextRound() {
    this.requirePhase(Phase.RESULTS);
    if (this.isLastRound()) return this.endGame();
    this.clearRound();
    this.phase = Phase.PREPARE;
    this.sync();
  }

  /** Host może zakończyć grę w każdej chwili. Przerwana runda nie daje nikomu punktów. */
  endGame() {
    if (this.phase === Phase.LOBBY || this.phase === Phase.FINISHED) {
      throw new GameError('WRONG_PHASE', 'Gra teraz nie trwa.');
    }
    if (this.phase === Phase.VOTING) this.roundNumber -= 1;
    this.clearRound();
    this.phase = Phase.FINISHED;
    this.sync();
  }

  resetGame() {
    this.requirePhase(Phase.FINISHED);
    for (const player of this.players.values()) Object.assign(player, { score: 0, correct: 0, played: 0 });
    this.roundNumber = 0;
    this.phase = Phase.LOBBY;
    this.sync();
  }

  // ───────────────────────── Wysyłanie danych ─────────────────────────

  /** Każdy dostaje własną, przefiltrowaną wersję stanu. */
  sync() {
    for (const player of this.connectedPlayers()) {
      this.transport.send(player.socketId, 'state', buildView(this, player));
    }
  }

  /**
   * NAJWAŻNIEJSZA REGUŁA GRY: kto i kiedy dostaje które zdjęcie.
   *   - autor zdjęcia: fragment i całość (i tak je ma; potrzebne po odświeżeniu strony),
   *   - uczestnik w trakcie głosowania: tylko fragment,
   *   - uczestnik po rundzie: całość WYŁĄCZNIE po błędnej odpowiedzi lub braku głosu,
   *   - kto odpowiedział poprawnie albo dołączył później: nic.
   */
  sendImages(player) {
    const { round } = this;
    if (!round || !player.socketId) return;
    const { full, fragment } = round.images;
    const send = (payload) => this.transport.send(player.socketId, 'round:image', { roundId: round.id, ...payload });

    if (round.authorId === player.id) {
      send({ kind: 'fragment', data: fragment.data });
      send({ kind: 'full', data: full.data, crop: round.crop });
      return;
    }
    if (!round.participants.has(player.id)) return;
    if (!round.results) {
      send({ kind: 'fragment', data: fragment.data });
      return;
    }
    const result = round.results.find((r) => r.id === player.id);
    if (result && result.outcome !== 'correct') send({ kind: 'full', data: full.data, crop: round.crop });
  }

  // ───────────────────────── Pomocnicze ─────────────────────────

  requirePhase(phase) {
    if (this.phase !== phase) throw new GameError('WRONG_PHASE', 'Ta akcja nie jest teraz dostępna.');
  }

  requirePlayer(id) {
    const player = this.players.get(id);
    if (!player) throw new GameError('PLAYER_NOT_FOUND', 'Tej osoby nie ma już w pokoju.');
    return player;
  }

  requireOpponents() {
    if (!this.connectedPlayers().some((p) => p.id !== this.hostId)) {
      throw new GameError('NO_PLAYERS', 'Potrzebny jest co najmniej jeden gracz online oprócz hosta.');
    }
  }

  touch() {
    this.lastActivityAt = this.now();
  }

  /** Usuwa graczy, którzy zbyt długo są offline. */
  removeGhosts() {
    const limit = this.phase === Phase.LOBBY ? this.config.lobbyGhostMs : this.config.gameGhostMs;
    for (const player of [...this.players.values()]) {
      if (!player.socketId && this.now() - player.disconnectedAt > limit) this.removePlayer(player, 'timeout');
    }
  }

  clearTimers() {
    clearTimeout(this.roundTimer);
    clearTimeout(this.voteGraceTimer);
    this.roundTimer = null;
    this.voteGraceTimer = null;
  }

  clearRound() {
    this.clearTimers();
    this.round?.images.release();
    this.round = null;
  }

  destroy(reason) {
    this.clearRound();
    clearTimeout(this.hostTimer);
    for (const player of this.connectedPlayers()) {
      this.transport.send(player.socketId, 'room:closed', { reason });
      this.transport.release(player.socketId);
      player.socketId = null;
    }
    this.players.clear();
  }
}
