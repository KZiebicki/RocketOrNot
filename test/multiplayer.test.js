import assert from 'node:assert/strict';
import test from 'node:test';
import { CROP, FRAGMENT, FULL, makeJpeg, sleep, startRound, startServer } from './helpers.js';

const containsFull = (c) => c.received.some(([, payload]) =>
  Buffer.isBuffer(payload?.data) && payload.data.includes('CALE-ZDJECIE'));

test('pełne zdjęcie dostają wyłącznie ci, którzy się pomylili lub nie zagłosowali', async (t) => {
  const { room } = await startServer(t);
  const { host, players: [good, bad, silent] } = await room('Dobry', 'Zły', 'Cichy');
  const roundId = await startRound(host);
  for (const p of [good, bad, silent]) await p.until(() => p.images().length === 1);

  // W trakcie głosowania: tylko fragment i ani śladu odpowiedzi.
  for (const p of [good, bad, silent]) {
    assert.equal(p.images()[0].kind, 'fragment');
    assert.ok(p.images()[0].data.equals(FRAGMENT));
    assert.equal(containsFull(p), false);
    assert.equal('answers' in p.state.round, false);
    assert.equal('voters' in p.state.round, false);
    assert.equal(JSON.stringify(p.state).includes('token'), false);
  }
  assert.deepEqual(host.state.round.answers, ['rocket']);

  await good.ok('vote:cast', { roundId, choice: 'rocket' });
  await bad.ok('vote:cast', { roundId, choice: 'not' });
  await silent.until((s) => s.round.votedCount === 2);
  assert.equal(containsFull(bad), false, 'przed końcem rundy nikt nie dostaje całości');
  assert.equal(bad.state.round.votedCount, 2);
  assert.equal('results' in bad.state.round, false);

  await host.ok('round:finish');
  for (const p of [good, bad, silent]) await p.until((s) => s.phase === 'results');
  await bad.until(() => containsFull(bad));
  await silent.until(() => containsFull(silent));
  assert.deepEqual(bad.images().at(-1).crop, CROP);

  await host.ok('round:next');
  await good.until((s) => s.phase === 'prepare');
  await host.ok('game:end');
  await good.until((s) => s.phase === 'finished');
  assert.equal(containsFull(good), false, 'kto trafił, nigdy nie dostaje całego zdjęcia');
});

test('punkty liczy serwer; drugi głos, głos po czasie i głos hosta są odrzucane', async (t) => {
  const { room } = await startServer(t);
  const { host, players: [a, b] } = await room('Ala', 'Bartek');
  const roundId = await startRound(host);

  assert.equal((await host.send('vote:cast', { roundId, choice: 'rocket' })).code, 'NOT_PARTICIPANT');
  assert.equal((await a.send('vote:cast', { roundId: 'inna', choice: 'rocket' })).code, 'VOTE_CLOSED');
  assert.equal((await a.send('vote:cast', { roundId, choice: 'maybe' })).code, 'INVALID');
  await a.ok('vote:cast', { roundId, choice: 'rocket', score: 9999, votedAt: 0 });
  assert.equal((await a.send('vote:cast', { roundId, choice: 'not' })).code, 'ALREADY_VOTED');
  await b.ok('vote:cast', { roundId, choice: 'not' });

  await a.until((s) => s.phase === 'results', 'runda kończy się, gdy wszyscy zagłosują');
  assert.equal((await b.send('vote:cast', { roundId, choice: 'rocket' })).code, 'VOTE_CLOSED');
  const score = (nick) => a.state.players.find((p) => p.nick === nick).score;
  assert.ok(score('Ala') >= 145 && score('Ala') <= 150);
  assert.equal(score('Bartek'), 0);
});

test('zegar serwera sam kończy rundę', async (t) => {
  const { room } = await startServer(t, { defaults: { roundSeconds: 1, totalRounds: 1, speedBonus: true } });
  const { host, players: [a] } = await room('Ala');
  await startRound(host);
  await a.until((s) => s.phase === 'results');
  assert.equal(a.state.round.results[0].outcome, 'missed');
  await a.until(() => containsFull(a));
  await host.ok('round:next');
  await a.until((s) => s.phase === 'finished');
  assert.deepEqual(a.state.winners, []);
  await host.ok('game:reset');
  await a.until((s) => s.phase === 'lobby' && s.roundNumber === 0);
});

test('gracz nie wykona żadnej akcji hosta', async (t) => {
  const { room } = await startServer(t);
  const { host, players: [a, b] } = await room('Ala', 'Bartek');
  const round = { answer: 'not', crop: CROP, full: FULL, fragment: FRAGMENT };
  for (const [event, payload] of [
    ['game:start'], ['game:end'], ['game:reset'], ['round:next'], ['round:finish'], ['round:start', round],
    ['host:settings', { roundSeconds: 5 }], ['host:kick', { playerId: b.session.playerId }],
    ['host:transfer', { playerId: a.session.playerId }],
  ]) assert.equal((await a.send(event, payload)).code, 'NOT_HOST', event);
  assert.equal(host.state.phase, 'lobby');
});

test('odświeżenie w trakcie rundy przywraca gracza, a oddany głos zostaje', async (t) => {
  const { room, client } = await startServer(t);
  const { host, players: [a, b] } = await room('Ala', 'Bartek');
  const roundId = await startRound(host);
  await a.ok('vote:cast', { roundId, choice: 'rocket' });
  a.socket.disconnect();

  const again = await client();
  await again.ok('session:resume', a.session);
  await again.until(() => again.images().length === 1);
  assert.equal(again.state.round.myVote, 'rocket');
  assert.equal(again.images()[0].kind, 'fragment');
  assert.equal((await again.send('vote:cast', { roundId, choice: 'not' })).code, 'ALREADY_VOTED');

  // Druga karta z tą samą sesją przejmuje połączenie, pierwsza traci dostęp.
  const third = await client();
  await third.ok('session:resume', a.session);
  await again.until(() => again.closed() === 'replaced');
  assert.equal((await again.send('vote:cast', { roundId, choice: 'not' })).code, 'NO_SESSION');

  // Autor rundy po odświeżeniu odzyskuje oba obrazy.
  host.socket.disconnect();
  const hostAgain = await client();
  await hostAgain.ok('session:resume', host.session);
  await hostAgain.until(() => hostAgain.images().length === 2);
  assert.equal(hostAgain.state.me.isHost, true);
  assert.equal(b.state.phase, 'voting');
});

test('gracz, który chwilowo zniknął, nie kończy rundy od razu', async (t) => {
  const { room, client } = await startServer(t, { voteReconnectGraceMs: 400 });
  const { host, players: [a, b] } = await room('Ala', 'Bartek');
  const roundId = await startRound(host);
  b.socket.disconnect();
  await a.ok('vote:cast', { roundId, choice: 'rocket' });
  await sleep(150);
  assert.equal(host.state.phase, 'voting');
  const again = await client();
  await again.ok('session:resume', b.session);
  await sleep(500);
  assert.equal(host.state.phase, 'voting', 'wrócił, więc runda na niego czeka');
  again.socket.disconnect();
  await host.until((s) => s.phase === 'results');
});

test('gdy host zniknie, rolę przejmuje gracz; stary host wraca jako gracz', async (t) => {
  const { room, client } = await startServer(t, { hostGraceMs: 200 });
  const { host, players: [a, b] } = await room('Ala', 'Bartek');
  await startRound(host);
  host.socket.disconnect();
  await a.until((s) => s.me.isHost);
  assert.equal(b.state.me.isHost, false);
  assert.equal('answers' in a.state.round, false, 'nowy host nadal gra w tej rundzie i nie zna odpowiedzi');
  await a.ok('round:finish');
  await a.until((s) => s.phase === 'results');

  const back = await client();
  await back.ok('session:resume', host.session);
  await back.until((s) => s && !s.me.isHost);
});

test('dołączanie: zajęty nick, zły kod, trwające głosowanie, wejście między rundami', async (t) => {
  const { room, client } = await startServer(t);
  const { host, players: [a], code } = await room('Ala');
  const late = await client();
  assert.equal((await late.send('room:join', { code, nick: 'ALA' })).code, 'NICK_TAKEN');
  assert.equal((await late.send('room:join', { code: 'ZZZZ99', nick: 'Celina' })).code, 'ROOM_NOT_FOUND');
  const roundId = await startRound(host);
  assert.equal((await late.send('room:join', { code, nick: 'Celina' })).code, 'ROUND_IN_PROGRESS');
  await a.ok('vote:cast', { roundId, choice: 'not' });
  await late.ok('room:join', { code, nick: 'Celina' });
  await late.until((s) => s?.phase === 'results');
  await sleep(100);
  assert.equal(late.images().length, 0, 'spóźniony gracz nie dostaje zdjęć z cudzej rundy');
});

test('usunięcie gracza, wyjście hosta i przekazanie roli', async (t) => {
  const { room, client } = await startServer(t);
  const { host, players: [a, b, c] } = await room('Ala', 'Bartek', 'Celina');
  await host.ok('host:kick', { playerId: a.session.playerId });
  await a.until(() => a.closed() === 'kicked');
  const again = await client();
  assert.equal((await again.send('session:resume', a.session)).code, 'SESSION_EXPIRED');
  await host.ok('host:transfer', { playerId: c.session.playerId });
  await c.until((s) => s.me.isHost);
  await c.ok('room:leave');
  await host.until((s) => s.me.isHost && s.players.length === 2);
  assert.equal(b.state.players.length, 2);
});

test('złe pliki i śmieciowe dane nie psują serwera', async (t) => {
  const { room, sockets } = await startServer(t);
  const { host } = await room('Ala');
  await host.ok('game:start');
  const base = { answer: 'rocket', crop: CROP, full: FULL, fragment: FRAGMENT };
  const code = async (patch) => (await host.send('round:start', { ...base, ...patch })).code;
  assert.equal(await code({ full: Buffer.from('nie obraz') }), 'IMAGE_INVALID');
  assert.equal(await code({ full: makeJpeg(9000, 10, 'x') }), 'IMAGE_TOO_LARGE');
  assert.equal(await code({ fragment: makeJpeg(10, 10, 'x'.repeat(2_000_000)) }), 'IMAGE_TOO_LARGE');
  assert.equal(await code({ full: 'tekst' }), 'INVALID');
  assert.equal(await code({ crop: { x: 0.9, y: 0, w: 0.5, h: 1 } }), 'INVALID');
  for (const junk of [null, 1, 'x', [], { a: { b: 1 } }]) {
    for (const event of ['vote:cast', 'host:kick', 'host:settings', 'room:join', 'session:resume']) {
      host.socket.emit(event, junk);
    }
  }
  assert.equal((await host.send('time:sync')).ok, true);
  assert.equal(sockets.rooms.size, 1);
  assert.equal(host.state.phase, 'prepare');
});
