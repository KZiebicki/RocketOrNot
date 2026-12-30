import { Phase } from './phases.js';
import { rankPlayers } from './scoring.js';

/**
 * Buduje stan gry widoczny dla KONKRETNEGO gracza.
 *
 * To jedyne miejsce, w którym stan pokoju jest zamieniany na dane wysyłane do klienta.
 * Dane prywatne (tokeny, cudze głosy, odpowiedź w trakcie głosowania) nie mogą się tu
 * pojawić, dopóki odbiorca nie ma do nich prawa. Zdjęć nie ma tu nigdy – idą osobnymi
 * zdarzeniami do pojedynczych osób (patrz Room#sendImages).
 */
export function buildView(room, me) {
  const ranking = rankPlayers(room.players.values(), room.hostId);
  const host = room.players.get(room.hostId);

  return {
    code: room.code,
    phase: room.phase,
    serverNow: room.now(),
    settings: { ...room.settings },
    roundNumber: room.roundNumber,
    hostId: room.hostId,
    hostHandoverAt: host && !host.socketId ? host.disconnectedAt + room.config.hostGraceMs : null,
    me: { id: me.id, isHost: me.id === room.hostId },
    players: ranking.map(({ player, rank }) => ({
      id: player.id,
      nick: player.nick,
      color: player.color,
      score: player.score,
      correct: player.correct,
      played: player.played,
      connected: Boolean(player.socketId),
      rank,
    })),
    round: room.round ? buildRoundView(room, me) : null,
    winners: room.phase === Phase.FINISHED
      ? ranking.filter(({ player, rank }) => rank === 1 && player.score > 0).map(({ player }) => player.id)
      : [],
  };
}

function buildRoundView(room, me) {
  const { round } = room;
  const isAuthor = round.authorId === me.id;
  const participating = round.participants.has(me.id);
  const finished = Boolean(round.results);
  const isHost = room.hostId === me.id;

  const view = {
    id: round.id,
    startedAt: round.startedAt,
    endsAt: round.endsAt,
    votedCount: round.votes.size,
    participantCount: round.participants.size,
    participating,
    isAuthor,
    kind: round.question.kind,
    options: round.question.options, // bez informacji, które są poprawne
    myVote: round.votes.get(me.id)?.choice ?? null,
  };

  // Kto już zagłosował (bez treści głosu) – tylko dla prowadzącego.
  if (isAuthor || isHost) {
    view.voters = [...round.participants].map((id) => ({ id, voted: round.votes.has(id) }));
  }
  // Odpowiedź przed końcem rundy zna tylko autor zdjęcia.
  if (isAuthor || finished) view.answers = round.question.answers;
  if (finished) {
    view.results = round.results;
    view.isLast = room.isLastRound();
  }
  return view;
}
