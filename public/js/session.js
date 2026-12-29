/**
 * Sesja gracza. sessionStorage przeżywa odświeżenie i jest osobny dla każdej karty,
 * więc można testować kilku graczy w jednej przeglądarce. Kopia w localStorage pozwala
 * wrócić do pokoju po zamknięciu karty.
 */
const KEY = 'ron.session';
const LAST_SESSION_MS = 6 * 60 * 60 * 1000;

const attempt = (fn) => { try { return fn(); } catch { return null; } }; // storage bywa zablokowany

export const session = {
  current: attempt(() => JSON.parse(sessionStorage.getItem(KEY))),

  save(data) {
    this.current = data;
    attempt(() => sessionStorage.setItem(KEY, JSON.stringify(data)));
    attempt(() => localStorage.setItem(KEY, JSON.stringify({ ...data, savedAt: Date.now() })));
  },

  clear() {
    const token = this.current?.token;
    this.current = null;
    attempt(() => sessionStorage.removeItem(KEY));
    if (!token || this.last()?.token === token) attempt(() => localStorage.removeItem(KEY));
  },

  /** Zapomina sesję tylko w tej karcie (np. gdy przejęła ją inna karta). */
  detach() {
    this.current = null;
    attempt(() => sessionStorage.removeItem(KEY));
  },

  last() {
    const data = attempt(() => JSON.parse(localStorage.getItem(KEY)));
    return data && Date.now() - data.savedAt < LAST_SESSION_MS ? data : null;
  },
};

export const prefs = {
  get: (key, fallback) => attempt(() => localStorage.getItem(`ron.${key}`)) ?? fallback,
  set: (key, value) => attempt(() => localStorage.setItem(`ron.${key}`, value)),
};
