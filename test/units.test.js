import assert from 'node:assert/strict';
import test from 'node:test';
import { rankPlayers, scoreVote } from '../server/game/scoring.js';
import { sanitizeJpeg } from '../server/images/jpeg.js';
import { validators } from '../server/sockets/validate.js';
import { makeJpeg } from './helpers.js';

const vote = (patch) => scoreVote({
  choice: 'rocket', answer: 'rocket', startedAt: 0, endsAt: 20_000, votedAt: 0, speedBonus: true, ...patch,
});

test('punktacja: 100 za trafienie i do 50 za szybkość, proporcjonalnie do czasu', () => {
  assert.deepEqual(vote(), { base: 100, bonus: 50, total: 150 });
  assert.equal(vote({ votedAt: 10_000 }).total, 125);
  assert.equal(vote({ votedAt: 20_000 }).total, 100);
  assert.equal(vote({ speedBonus: false }).total, 100);
  assert.equal(vote({ choice: 'not' }).total, 0);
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
