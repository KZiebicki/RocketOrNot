/** Błąd, którego treść można bezpiecznie pokazać użytkownikowi. */
export class GameError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GameError';
    this.code = code;
  }
}
