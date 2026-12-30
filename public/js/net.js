import { io } from '/socket.io/socket.io.esm.min.js';
import { session } from './session.js';

/**
 * Warstwa sieciowa: połączenie, wznawianie sesji, żądania z potwierdzeniem i zegar serwera.
 * Zdarzenia: 'state', 'image', 'chat', 'closed' (reason), 'online' (bool).
 */
class Net extends EventTarget {
  #socket = io({ autoConnect: false, reconnectionDelayMax: 4000 });
  #clockOffset = 0;
  #bestRtt = Infinity;
  #ready = false; // połączony ORAZ wznowiona sesja

  constructor() {
    super();
    const socket = this.#socket;
    socket.on('connect', () => this.#onConnect());
    socket.on('disconnect', () => this.#setReady(false));
    socket.on('state', (state) => {
      // Pierwsze przybliżenie, zanim skończy się dokładny pomiar.
      if (this.#bestRtt === Infinity) this.#clockOffset = state.serverNow - Date.now();
      this.#emit('state', state);
    });
    socket.on('round:image', (image) => this.#emit('image', image));
    socket.on('round:chat', (chat) => this.#emit('chat', chat));
    socket.on('room:closed', ({ reason }) => {
      if (reason === 'replaced') session.detach();
      else session.clear();
      this.disconnect();
      this.#emit('closed', reason);
    });
    // Telefon po odblokowaniu ekranu: nie czekaj na kolejną próbę, połącz od razu.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && session.current && !socket.connected) socket.connect();
    });
  }

  #emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  #setReady(ready) {
    if (this.#ready === ready) return;
    this.#ready = ready;
    this.#emit('online', ready);
  }

  async #onConnect() {
    if (session.current) {
      try {
        const { code, token } = session.current;
        await this.#raw('session:resume', { code, token }, 10_000);
      } catch (error) {
        if (error.code === 'ROOM_NOT_FOUND' || error.code === 'SESSION_EXPIRED') {
          session.clear();
          this.disconnect();
          this.#emit('closed', 'expired');
        } else if (this.#socket.connected) {
          this.#socket.disconnect().connect(); // chwilowy problem – spróbuj od nowa
        }
        return;
      }
    }
    this.#setReady(true);
    this.#syncClock();
  }

  /** Kilka pomiarów; wygrywa ten z najkrótszą drogą tam i z powrotem. */
  async #syncClock() {
    this.#bestRtt = Infinity;
    for (let i = 0; i < 5; i += 1) {
      const sentAt = Date.now();
      try {
        const { serverNow } = await this.#raw('time:sync', {}, 5000);
        const receivedAt = Date.now();
        const rtt = receivedAt - sentAt;
        if (rtt < this.#bestRtt) {
          this.#bestRtt = rtt;
          this.#clockOffset = serverNow + rtt / 2 - receivedAt;
        }
      } catch { return; }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  async #raw(event, payload, timeout) {
    let reply;
    try {
      reply = await this.#socket.timeout(timeout).emitWithAck(event, payload);
    } catch {
      throw Object.assign(new Error('Serwer nie odpowiada. Sprawdź połączenie i spróbuj ponownie.'), { code: 'TIMEOUT' });
    }
    if (!reply.ok) throw Object.assign(new Error(reply.message), { code: reply.code });
    return reply;
  }

  get online() { return this.#ready; }

  serverNow() { return Date.now() + this.#clockOffset; }

  connect() { this.#socket.connect(); }

  disconnect() {
    this.#socket.disconnect();
    this.#setReady(false);
  }

  #whenReady(timeout) {
    if (this.#ready) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const done = (error) => {
        clearTimeout(timer);
        this.removeEventListener('online', listener);
        if (error) reject(error); else resolve();
      };
      const listener = ({ detail }) => { if (detail) done(); };
      const timer = setTimeout(() => done(new Error('Nie udało się połączyć z serwerem. Spróbuj za chwilę.')), timeout);
      this.addEventListener('online', listener);
    });
  }

  /** Akcja w trakcie gry – wymaga działającego połączenia, niczego nie kolejkuje na później. */
  request(event, payload = {}, { timeout = 10_000 } = {}) {
    if (!this.#ready) return Promise.reject(new Error('Brak połączenia. Trwa łączenie ponownie…'));
    return this.#raw(event, payload, timeout);
  }

  /** Wejście do pokoju: nawiązuje połączenie (uśpiony serwer może potrzebować minuty). */
  async enter(event, payload) {
    this.connect();
    await this.#whenReady(75_000);
    const { code, token } = await this.#raw(event, payload, 15_000);
    session.save({ code, token, nick: payload.nick });
  }

  resume(saved) {
    session.save(saved);
    this.connect();
  }

  async leave() {
    try { if (this.#ready) await this.#raw('room:leave', {}, 3000); } catch { /* i tak wychodzimy */ }
    session.clear();
    this.disconnect();
  }
}

export const net = new Net();
