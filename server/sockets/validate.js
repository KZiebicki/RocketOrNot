import { config } from '../config.js';
import { normalizeAnswer } from '../game/matching.js';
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

function asOneOf(value, allowed, label) {
  if (!allowed.includes(value)) fail(`${label}: nieprawidłowa wartość.`);
  return value;
}

function asChoice(value) {
  if (value !== 'rocket' && value !== 'not') fail('Odpowiedź musi być ROCKET albo NOT.');
  return value;
}

// \p{C} usuwa znaki sterujące i niewidoczne (także odwracające kierunek tekstu)
const cleanText = (value) => value.slice(0, 200).normalize('NFC').replace(/\p{C}/gu, '').replace(/\s+/gu, ' ').trim();

function asText(value, max, label) {
  if (typeof value !== 'string') fail(`${label}: brak tekstu.`);
  const text = cleanText(value);
  if ([...text].length > max) fail(`${label}: najwyżej ${max} znaków.`);
  if (!normalizeAnswer(text)) fail(`${label}: wpisz co najmniej jedną literę lub cyfrę.`);
  return text;
}

function asList(value, min, max, label) {
  if (!Array.isArray(value) || value.length < min || value.length > max) fail(`${label}: od ${min} do ${max}.`);
  return value;
}

function requireDistinct(texts) {
  if (new Set(texts.map(normalizeAnswer)).size !== texts.length) fail('Dwie odpowiedzi są takie same.');
}

function asQuestion(p) {
  if (p.kind === undefined || p.kind === 'classic') return { kind: 'classic', answer: asChoice(p.answer) };
  if (p.kind === 'choice') {
    const options = asList(p.options, config.optionsMin, config.optionsMax, 'Liczba opcji')
      .map((o) => ({ text: asText(asObject(o).text, config.answerMax, 'Opcja'), correct: o.correct === true }));
    requireDistinct(options.map((o) => o.text));
    if (!options.some((o) => o.correct)) fail('Zaznacz co najmniej jedną poprawną opcję.');
    if (options.every((o) => o.correct)) fail('Co najmniej jedna opcja musi być błędna.');
    return { kind: 'choice', options };
  }
  if (p.kind === 'chat') {
    const answers = asList(p.answers, 1, config.chatAnswersMax, 'Liczba odpowiedzi')
      .map((a) => asText(a, config.answerMax, 'Odpowiedź'));
    requireDistinct(answers);
    return { kind: 'chat', answers };
  }
  return fail('Nieznany tryb rundy.');
}

function asNick(value) {
  if (typeof value !== 'string') fail('Wpisz nick.');
  const nick = cleanText(value);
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
  vote: (p) => ({ roundId: asId(asObject(p).roundId), choice: asId(p.choice) }),
  guess: (p) => ({ roundId: asId(asObject(p).roundId), text: asText(p.text, config.guessMax, 'Odpowiedź') }),
  accept: (p) => ({ roundId: asId(asObject(p).roundId), messageId: asId(p.messageId) }),
  settings: (p) => {
    const patch = {};
    const input = asObject(p);
    if (input.mode !== undefined) patch.mode = asOneOf(input.mode, ['classic', 'custom'], 'Tryb gry');
    if (input.answerStyle !== undefined) patch.answerStyle = asOneOf(input.answerStyle, ['choice', 'chat'], 'Sposób odpowiadania');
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
    question: asQuestion(asObject(p)),
    crop: asCrop(p.crop),
    full: asBuffer(p.full, 'Zdjęcie'),
    fragment: asBuffer(p.fragment, 'Fragment'),
  }),
};
