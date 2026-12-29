/** Prosty limiter: najwyżej `limit` zdarzeń na klucz w oknie `windowMs`. */
export class RateLimiter {
  #hits = new Map();

  constructor({ limit, windowMs }) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  #entry(key) {
    const now = Date.now();
    const entry = this.#hits.get(key);
    if (entry && entry.resetAt > now) return entry;
    const fresh = { count: 0, resetAt: now + this.windowMs };
    this.#hits.set(key, fresh);
    return fresh;
  }

  isBlocked(key) {
    return this.#entry(key).count >= this.limit;
  }

  /** Rejestruje zdarzenie. Zwraca false, gdy limit został przekroczony. */
  hit(key) {
    const entry = this.#entry(key);
    entry.count += 1;
    return entry.count <= this.limit;
  }

  sweep() {
    const now = Date.now();
    for (const [key, entry] of this.#hits) if (entry.resetAt <= now) this.#hits.delete(key);
  }
}
