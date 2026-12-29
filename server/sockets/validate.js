import { config } from '../config.js';
import { GameError } from '../util/errors.js';

/** Walidatory danych przychodzących. Zwracają nowy, oczyszczony obiekt albo rzucają GameError. */
const fail = (message) => { throw new GameError('INVALID', message); };

function asObject(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload) || Buffer.isBuffer(payload)) {
    fail('Nieprawidłowe dane.');
  }
  return payload;
}

function asId(value) {
  if (typeof value !== 'string' || !/^[\w-]{1,64}$/.test(value)) fail('Nieprawidłowy identyfikator.');
  return value;
}

function asInt(value, min, max, label) {
  if (!Number.isInteger(value) || value < min || value > max) fail(`${label}: dozwolone wartości od ${min} do ${max}.`);
  return value;
}

function asChoice(value) {
  if (value !== 'rocket' && value !== 'not') fail('Odpowiedź musi być ROCKET albo NOT.');
  return value;
}

function asNick(value) {
  if (typeof value !== 'string') fail('Wpisz nick.');
  // \p{C} usuwa znaki sterujące i niewidoczne (także odwracające kierunek tekstu)
  const nick = value.slice(0, 200).normalize('NFC').replace(/\p{C}/gu, '').replace(/\s+/gu, ' ').trim();
  const length = [...nick].length;
  if (length < config.nickMin || length > config.nickMax) {
    fail(`Nick musi mieć od ${config.nickMin} do ${config.nickMax} znaków.`);
  }
  return nick;
}

function asCode(value) {
  const code = typeof value === 'string' ? value.slice(0, 40).replace(/\s/g, '').toUpperCase() : '';
  if (!/^[A-Z]{3,10}\d{2}$/.test(code)) fail('Kod pokoju wygląda tak: ROCKET42.');
  return code;
}

function asBuffer(value, label) {
  if (!Buffer.isBuffer(value) || !value.length) fail(`${label}: brak danych obrazu.`);
  return value;
}

/** Położenie fragmentu na zdjęciu w ułamkach 0–1. Służy tylko do animacji odsłonięcia. */
function asCrop(value) {
  const { x, y, w, h } = asObject(value);
  const eps = 0.001;
  const ok = [x, y, w, h].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1 + eps)
    && w > 0 && h > 0 && x + w <= 1 + eps && y + h <= 1 + eps;
  if (!ok) fail('Nieprawidłowe zaznaczenie fragmentu.');
  return { x, y, w, h };
}

export const validators = {
  none: () => ({}),
  create: (p) => ({ nick: asNick(asObject(p).nick) }),
  join: (p) => ({ code: asCode(asObject(p).code), nick: asNick(p.nick) }),
  resume: (p) => ({ code: asCode(asObject(p).code), token: asId(p.token) }),
  player: (p) => ({ playerId: asId(asObject(p).playerId) }),
  vote: (p) => ({ roundId: asId(asObject(p).roundId), choice: asChoice(p.choice) }),
  settings: (p) => {
    const patch = {};
    const input = asObject(p);
    if (input.roundSeconds !== undefined) {
      patch.roundSeconds = asInt(input.roundSeconds, config.roundSecondsMin, config.roundSecondsMax, 'Czas rundy');
    }
    if (input.totalRounds !== undefined) patch.totalRounds = asInt(input.totalRounds, 0, config.totalRoundsMax, 'Liczba rund');
    if (input.speedBonus !== undefined) {
      if (typeof input.speedBonus !== 'boolean') fail('Nieprawidłowe ustawienie bonusu.');
      patch.speedBonus = input.speedBonus;
    }
    return patch;
  },
  round: (p) => ({
    answer: asChoice(asObject(p).answer),
    crop: asCrop(p.crop),
    full: asBuffer(p.full, 'Zdjęcie'),
    fragment: asBuffer(p.fragment, 'Fragment'),
  }),
};
