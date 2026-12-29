import { config as defaultConfig } from '../config.js';
import { GameError } from '../util/errors.js';
import { createRoomCode } from '../util/ids.js';
import { Room } from './Room.js';

/** Rejestr pokoi: tworzenie, wyszukiwanie i sprzątanie nieużywanych. */
export class RoomManager {
  #rooms = new Map();

  constructor({ transport, config = defaultConfig }) {
    this.transport = transport;
    this.config = config;
    this.sweepTimer = setInterval(() => this.sweep(), config.sweepIntervalMs);
    this.sweepTimer.unref();
  }

  get size() {
    return this.#rooms.size;
  }

  create() {
    if (this.#rooms.size >= this.config.maxRooms) {
      throw new GameError('SERVER_FULL', 'Wszystkie pokoje są zajęte. Spróbuj za kilka minut.');
    }
    const code = createRoomCode((candidate) => this.#rooms.has(candidate));
    const room = new Room({ code, transport: this.transport, config: this.config });
    this.#rooms.set(code, room);
    return room;
  }

  get(code) {
    const room = this.#rooms.get(code);
    if (!room) throw new GameError('ROOM_NOT_FOUND', 'Nie ma pokoju o tym kodzie. Sprawdź kod i spróbuj ponownie.');
    return room;
  }

  close(room, reason) {
    room.destroy(reason);
    this.#rooms.delete(room.code);
  }

  sweep(now = Date.now()) {
    for (const room of [...this.#rooms.values()]) {
      room.removeGhosts();
      const abandoned = room.emptySince !== null && now - room.emptySince > this.config.emptyRoomMs;
      const idle = now - room.lastActivityAt > this.config.idleRoomMs;
      if (!room.players.size || abandoned || idle) this.close(room, 'idle');
    }
  }

  shutdown() {
    clearInterval(this.sweepTimer);
    for (const room of [...this.#rooms.values()]) this.close(room, 'restart');
  }
}
