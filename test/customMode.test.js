import assert from 'node:assert/strict';
import test from 'node:test';
import { sleep, startRound, startServer } from './helpers.js';

const OPTIONS = [
  { text: 'Latarnia', correct: true }, { text: 'Komin', correct: false },
  { text: 'Wieża', correct: true }, { text: 'Silos', correct: false },
];
const chat = (c) => {
  const messages = [];
  for (const [event, p] of c.received) {
    if (event !== 'round:chat') continue;
    if (p.messages) messages.splice(0, messages.length, ...p.messages);
    else messages.push(p.message);
  }
  return messages;
};
const everything = (c) => JSON.stringify(c.received.filter(([e]) => e !== 'round:image'));
const gotFull = (c) => c.images().some((i) => i.kind === 'full');
const player = (c, nick) => c.state.players.find((p) => p.nick === nick);

test('wybór z opcji: kilka poprawnych, bez zdradzania których; pełne zdjęcie tylko po błędzie', async (t) => {
  const { room } = await startServer(t);
  const { host, players: [a, b, c] } = await room('Ala', 'Bartek', 'Celina');
  await host.ok('host:settings', { mode: 'custom', answerStyle: 'choice' });
  const roundId = await startRound(host, { kind: 'choice', options: OPTIONS });
  await a.until((s) => s.phase === 'voting');

  assert.equal(a.state.round.kind, 'choice');
  assert.deepEqual(a.state.round.options.map((o) => o.text).sort(), OPTIONS.map((o) => o.text).sort());
  assert.ok(a.state.round.options.every((o) => Object.keys(o).join() === 'id,text'));
  assert.equal('answers' in a.state.round, false);
  assert.deepEqual([...host.state.round.answers].sort(), ['Latarnia', 'Wieża']);

  const id = (text) => a.state.round.options.find((o) => o.text === text).id;
  assert.equal((await a.send('vote:cast', { roundId, choice: 'o9' })).code, 'INVALID');
  assert.equal((await a.send('guess:send', { roundId, text: 'Latarnia' })).code, 'INVALID');
  await a.ok('vote:cast', { roundId, choice: id('Latarnia') });
  await b.ok('vote:cast', { roundId, choice: id('Wieża') });
  await c.ok('vote:cast', { roundId, choice: id('Komin') });
  await c.until((s) => s.phase === 'results');
  await c.until(() => gotFull(c));
  assert.deepEqual(Object.fromEntries(c.state.round.results.map((r) => [r.nick, [r.outcome, r.choice]])), {
    Ala: ['correct', 'Latarnia'], Bartek: ['correct', 'Wieża'], Celina: ['wrong', 'Komin'],
  });
  assert.equal(gotFull(a) || gotFull(b), false);
});

test('czat: trafienie i „blisko” nie zdradzają odpowiedzi innym graczom', async (t) => {
  const { room, client } = await startServer(t, { guessIntervalMs: 0 });
  const { host, players: [a, b, c] } = await room('Ala', 'Bartek', 'Celina');
  const roundId = await startRound(host, { kind: 'chat', answers: ['Latarnia morska', 'Farola'] });
  const guess = async (who, text) => (await who.ok('guess:send', { roundId, text })).verdict;

  assert.equal(await guess(a, 'komin'), 'wrong');
  assert.equal(await guess(a, 'latarnia morka'), 'close');
  assert.equal(await guess(a, 'to latarnia morska'), 'contains');
  assert.equal(await guess(a, 'LATARNIA MORSKA!'), 'correct');
  assert.equal((await a.send('guess:send', { roundId, text: 'jeszcze' })).code, 'ALREADY_VOTED');
  assert.equal((await b.send('vote:cast', { roundId, choice: 'rocket' })).code, 'INVALID');
  assert.equal((await host.send('guess:send', { roundId, text: 'x' })).code, 'NOT_PARTICIPANT');
  await b.until((s) => s.round.votedCount === 1);

  assert.deepEqual(chat(b).map((m) => [m.verdict, m.text]), [['wrong', 'komin'], ['correct', undefined]]);
  assert.doesNotMatch(everything(b), /latarnia|farola/i);
  assert.equal(chat(host).length, 4, 'host widzi wszystkie wpisy');

  // Historia po odświeżeniu strony przechodzi przez ten sam filtr.
  b.socket.disconnect();
  const b2 = await client();
  await b2.ok('session:resume', b.session);
  await b2.until(() => chat(b2).length === 2);
  assert.doesNotMatch(everything(b2), /latarnia|farola/i);

  await guess(b2, 'silos');
  await host.ok('round:finish');
  await c.until(() => c.state.phase === 'results' && gotFull(c));
  await b2.until(() => gotFull(b2));
  assert.deepEqual(Object.fromEntries(c.state.round.results.map((r) => [r.nick, [r.outcome, r.choice]])), {
    Ala: ['correct', 'LATARNIA MORSKA!'], Bartek: ['wrong', 'silos'], Celina: ['missed', null],
  });
  assert.equal(gotFull(a), false);
});

test('host uznaje nieprzewidzianą odpowiedź: punkty według czasu wpisu, dla każdego, kto tak napisał', async (t) => {
  const { room } = await startServer(t, {
    guessIntervalMs: 0, defaults: { mode: 'custom', answerStyle: 'chat', roundSeconds: 5, totalRounds: 1, speedBonus: true },
  });
  const { host, players: [a, b, c] } = await room('Ala', 'Bartek', 'Celina');
  const roundId = await startRound(host, { kind: 'chat', answers: ['samochód'] });
  await a.ok('guess:send', { roundId, text: 'Auto' });
  await a.ok('guess:send', { roundId, text: 'auto' });
  await b.ok('guess:send', { roundId, text: 'AUTO!' });
  await c.ok('guess:send', { roundId, text: 'rower' });
  await host.until(() => chat(host).length === 4);
  await sleep(1000);
  const messageId = chat(host)[0].id;
  assert.equal((await c.send('guess:accept', { roundId, messageId })).code, 'NOT_HOST');
  await host.ok('guess:accept', { roundId, messageId });
  await c.until((s) => s.round.votedCount === 2 && chat(c).length === 3);
  assert.equal(chat(c).filter((m) => m.verdict === 'correct').every((m) => m.text === undefined), true);
  await c.ok('guess:send', { roundId, text: 'samochod' });
  await a.until((s) => s.phase === 'results', 'wszyscy trafili, więc runda się kończy');
  assert.ok(player(a, 'Ala').score >= 147, `czas liczy się od wpisu: ${player(a, 'Ala').score}`);
  assert.ok(player(a, 'Bartek').score >= 147);
  assert.ok(player(a, 'Celina').score <= 141);
});

test('zbyt szybkie wpisy są odrzucane', async (t) => {
  const { room } = await startServer(t);
  const { host, players: [a] } = await room('Ala');
  const roundId = await startRound(host, { kind: 'chat', answers: ['kot'] });
  await a.ok('guess:send', { roundId, text: 'pies' });
  assert.equal((await a.send('guess:send', { roundId, text: 'kot' })).code, 'RATE_LIMIT');
});
