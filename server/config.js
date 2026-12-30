/** Stałe konfiguracyjne serwera. Część z nich można nadpisać zmiennymi środowiskowymi. */
const intFromEnv = (name, fallback) => {
  const value = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

const KB = 1024;
const MB = 1024 * KB;
const SECOND = 1000;
const MINUTE = 60 * SECOND;

export const config = Object.freeze({
  port: intFromEnv('PORT', 3000),

  // Pokoje
  maxRooms: intFromEnv('MAX_ROOMS', 100),
  maxPlayersPerRoom: intFromEnv('MAX_PLAYERS', 30),
  nickMin: 2,
  nickMax: 16,

  // Ustawienia gry
  defaults: Object.freeze({
    mode: 'classic', // 'classic' = ROCKET/NOT, 'custom' = odpowiedzi wpisane przez hosta
    answerStyle: 'choice', // tryb 'custom': 'choice' = wybór z opcji, 'chat' = wpisywanie na czacie
    roundSeconds: 20,
    totalRounds: 10,
    speedBonus: true,
  }),
  roundSecondsMin: 5,
  roundSecondsMax: 120,
  totalRoundsMax: 50, // 0 = bez limitu

  // Tryb własnych odpowiedzi
  answerMax: 40, // znaków w jednej odpowiedzi
  optionsMin: 2,
  optionsMax: 6,
  chatAnswersMax: 10,
  guessMax: 60,
  guessIntervalMs: 500, // najkrótsza przerwa między wiadomościami jednego gracza
  chatHistoryMax: 200,

  // Punktacja
  pointsCorrect: 100,
  pointsSpeedMax: 50,

  // Zdjęcia (klient zawsze wysyła JPEG, już pomniejszony)
  fullImageMaxBytes: 3 * MB,
  fullImageMaxSide: 2400,
  fragmentMaxBytes: 1.5 * MB,
  fragmentMaxSide: 1600,
  // Łączny limit pamięci na zdjęcia we wszystkich pokojach – darmowe instancje mają mało RAM-u.
  imageMemoryBudget: intFromEnv('IMAGE_MEMORY_MB', 150) * MB,
  maxMessageBytes: 5 * MB,

  // Rozłączenia
  voteReconnectGraceMs: 5 * SECOND, // tyle runda czeka na głos gracza, który właśnie stracił połączenie
  hostGraceMs: intFromEnv('HOST_GRACE_SECONDS', 45) * SECOND, // po tym czasie host przechodzi na innego gracza
  lobbyGhostMs: 2 * MINUTE, // rozłączony gracz znika z lobby
  gameGhostMs: 10 * MINUTE, // rozłączony gracz znika z trwającej gry
  emptyRoomMs: 10 * MINUTE, // pokój bez połączonych osób jest usuwany
  idleRoomMs: 60 * MINUTE, // pokój bez żadnej akcji jest zamykany (oszczędza darmowe godziny)
  sweepIntervalMs: 30 * SECOND,
});
