import assert from 'node:assert/strict';
import test from 'node:test';
import { rankPlayers, scoreVote } from '../server/game/scoring.js';
import { judgeGuess, normalizeAnswer } from '../server/game/matching.js';
import { sanitizeJpeg } from '../server/images/jpeg.js';
import { validators } from '../server/sockets/validate.js';
import { makeJpeg } from './helpers.js';

const vote = (patch) => scoreVote({
  correct: true, startedAt: 0, endsAt: 20_000, votedAt: 0, speedBonus: true, ...patch,
});

test('punktacja: 100 za trafienie i do 50 za szybkość, proporcjonalnie do czasu', () => {
  assert.deepEqual(vote(), { base: 100, bonus: 50, total: 150 });
  assert.equal(vote({ votedAt: 10_000 }).total, 125);
  assert.equal(vote({ votedAt: 20_000 }).total, 100);
  assert.equal(vote({ speedBonus: false }).total, 100);
  assert.equal(vote({ correct: false }).total, 0);
});

test('ranking: remisy mają to samo miejsce, a prowadzący bez głosów nie jest klasyfikowany', () => {
  const p = (id, score, correct, played = 1) => ({ id, nick: id, score, correct, played });
  const result = rankPlayers([p('h', 0, 0, 0), p('a', 100, 1), p('b', 300, 2), p('c', 100, 1), p('d', 0, 0)], 'h');
  assert.deepEqual(result.map((r) => [r.player.id, r.rank]), [['b', 1], ['a', 2], ['c', 2], ['d', 4], ['h', null]]);
});

test('JPEG: odczyt wymiarów i usunięcie EXIF (miniatura całego zdjęcia, GPS)', () => {
  const image = sanitizeJpeg(makeJpeg(640, 480, 'x', { exif: 'MINIATURA' }));
  assert.equal(image.width, 640);
  assert.equal(image.height, 480);
  assert.equal(image.data.includes('MINIATURA'), false);
  for (const bad of ['', '<svg onload=alert(1)>', '\xff\xd8\xff']) {
    assert.throws(() => sanitizeJpeg(Buffer.from(bad, 'latin1')), { code: 'IMAGE_INVALID' });
  }
});

test('walidacja nicków, kodów i ustawień', () => {
  assert.equal(validators.create({ nick: '  Ala \u202e  Ma ' }).nick, 'Ala Ma');
  assert.equal(validators.join({ nick: 'Ala', code: ' rocket42 ' }).code, 'ROCKET42');
  for (const nick of ['', 'x', 'a'.repeat(17), null, 5, {}]) assert.throws(() => validators.create({ nick }));
  for (const bad of [null, [], 'x', undefined]) assert.throws(() => validators.vote(bad));
  assert.throws(() => validators.settings({ roundSeconds: 1 }));
  assert.throws(() => validators.settings({ totalRounds: 2.5 }));
  assert.deepEqual(validators.settings({ score: 999, phase: 'finished' }), {});
});

test('czat: wielkość liter, polskie znaki i interpunkcja nie mają znaczenia, a literówka to „blisko”', () => {
  const judge = (guess, ...answers) => judgeGuess(normalizeAnswer(guess), answers.map(normalizeAnswer));
  assert.equal(judge('  LODZ! ', 'Łódź'), 'correct');
  assert.equal(judge('wieza eiffla', 'Wieża Eiffla', 'Eiffel'), 'correct');
  assert.equal(judge('latarnia morka', 'latarnia morska'), 'close');
  assert.equal(judge('to chyba kot?', 'kot'), 'contains');
  assert.equal(judge('kotlet', 'kot'), 'wrong');
  assert.equal(judge('pot', 'kot'), 'wrong', 'przy krótkich słowach literówka to inne słowo');
  assert.equal(judge('latarnia', 'latarnia morska'), 'wrong');
});

test('walidacja własnych odpowiedzi', () => {
  const round = (patch) => validators.round({ crop: { x: 0, y: 0, w: 1, h: 1 }, full: Buffer.from('x'), fragment: Buffer.from('x'), ...patch });
  const o = (text, correct = false) => ({ text, correct });
  assert.deepEqual(round({ kind: 'chat', answers: [' Kot '] }).question, { kind: 'chat', answers: ['Kot'] });
  for (const bad of [
    { kind: 'chat', answers: [] }, { kind: 'chat', answers: ['!!!'] }, { kind: 'chat', answers: ['Łoś', 'los'] },
    { kind: 'chat', answers: ['x'.repeat(41)] }, { kind: 'chat', answers: 'kot' }, { kind: 'inne' },
    { kind: 'choice', options: [o('a', true)] }, { kind: 'choice', options: [o('a'), o('b')] },
    { kind: 'choice', options: [o('a', true), o('b', true)] }, { kind: 'choice', options: [o('a', true), null] },
  ]) assert.throws(() => round(bad), { code: 'INVALID' }, JSON.stringify(bad));
});
