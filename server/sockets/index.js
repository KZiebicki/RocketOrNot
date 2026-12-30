import { Server } from 'socket.io';
import { config as defaultConfig } from '../config.js';
import { RoomManager } from '../game/RoomManager.js';
import { createRoundImages } from '../images/imageStore.js';
import { GameError } from '../util/errors.js';
import { RateLimiter } from '../util/rateLimiter.js';
import { validators } from './validate.js';

/** Podpina Socket.IO do serwera HTTP i zamienia zdarzenia sieciowe na akcje w pokojach. */
export function attachSockets(httpServer, { config = defaultConfig } = {}) {
  const io = new Server(httpServer, {
    maxHttpBufferSize: config.maxMessageBytes,
    pingInterval: 20_000,
    pingTimeout: 30_000, // zapas na wolne łącza podczas wysyłania zdjęcia
  });

  const transport = {
    send: (socketId, event, payload) => io.sockets.sockets.get(socketId)?.emit(event, payload),
    release: (socketId) => {
      const socket = io.sockets.sockets.get(socketId);
      if (socket) socket.data.session = null;
    },
  };
  const rooms = new RoomManager({ transport, config });

  const createLimiter = new RateLimiter({ limit: 10, windowMs: 60_000 });
  const badCodeLimiter = new RateLimiter({ limit: 25, windowMs: 60_000 }); // utrudnia zgadywanie kodów
  const limiterSweep = setInterval(() => { createLimiter.sweep(); badCodeLimiter.sweep(); }, 60_000);
  limiterSweep.unref();

  io.on('connection', (socket) => {
    socket.data.session = null; // { room, player }
    const eventLimiter = new RateLimiter({ limit: 60, windowMs: 10_000 });
    const ip = clientIp(socket);

    /**
     * Rejestruje zdarzenie: limit częstotliwości → walidacja → uprawnienia → akcja → odpowiedź.
     * access: 'public' (bez pokoju), 'player' (w pokoju), 'host' (tylko host).
     */
    const on = (event, access, validate, action) => {
      socket.on(event, (...args) => {
        const reply = typeof args.at(-1) === 'function' ? args.pop() : () => {};
        try {
          if (!eventLimiter.hit('all')) throw new GameError('RATE_LIMIT', 'Za dużo akcji naraz. Odczekaj chwilę.');
          const payload = validate(args[0]);
          const { session } = socket.data;
          if (access !== 'public') {
            if (!session) throw new GameError('NO_SESSION', 'Nie jesteś teraz w żadnym pokoju.');
            if (access === 'host') session.room.assertHost(session.player);
            session.room.touch();
          }
          reply({ ok: true, ...action(payload, session) });
        } catch (error) {
          if (error instanceof GameError) reply({ ok: false, code: error.code, message: error.message });
          else {
            console.error(`Błąd zdarzenia ${event}:`, error);
            reply({ ok: false, code: 'INTERNAL', message: 'Coś poszło nie tak po stronie serwera. Spróbuj ponownie.' });
          }
        }
      });
    };

    const enter = (room, player) => {
      leaveCurrent();
      socket.data.session = { room, player };
      room.attach(player, socket.id);
      return { code: room.code, playerId: player.id, token: player.token };
    };

    const leaveCurrent = () => {
      const { session } = socket.data;
      if (!session) return;
      socket.data.session = null;
      session.room.removePlayer(session.player, 'left');
      if (!session.room.players.size) rooms.close(session.room, 'empty');
    };

    const findRoom = (code) => {
      if (badCodeLimiter.isBlocked(ip)) throw new GameError('RATE_LIMIT', 'Za dużo błędnych kodów. Spróbuj za minutę.');
      try {
        return rooms.get(code);
      } catch (error) {
        badCodeLimiter.hit(ip);
        throw error;
      }
    };

    // ── Wejście i wyjście ──
    on('room:create', 'public', validators.create, ({ nick }) => {
      if (!createLimiter.hit(ip)) throw new GameError('RATE_LIMIT', 'Za dużo nowych pokoi. Spróbuj za minutę.');
      const room = rooms.create();
      return enter(room, room.addPlayer(nick));
    });

    on('room:join', 'public', validators.join, ({ code, nick }) => {
      const room = findRoom(code);
      return enter(room, room.addPlayer(nick));
    });

    on('session:resume', 'public', validators.resume, ({ code, token }) => {
      const room = findRoom(code);
      const player = room.findByToken(token);
      if (!player) throw new GameError('SESSION_EXPIRED', 'Nie ma Cię już w tym pokoju. Możesz dołączyć ponownie.');
      if (socket.data.session?.player === player) return {};
      return enter(room, player);
    });

    on('room:leave', 'player', validators.none, () => { leaveCurrent(); });

    // ── Gracz ──
    on('vote:cast', 'player', validators.vote, (vote, { room, player }) => { room.castVote(player, vote); });

    on('guess:send', 'player', validators.guess, (guess, { room, player }) => ({ verdict: room.sendGuess(player, guess) }));

    // ── Host ──
    // 'player', bo prawo do uznawania ma autor zdjęcia, a nie ktoś, kto przejął rolę hosta w trakcie rundy.
    on('guess:accept', 'player', validators.accept, (accept, { room, player }) => { room.acceptGuess(player, accept); });
    on('host:settings', 'host', validators.settings, (patch, { room }) => { room.updateSettings(patch); });
    on('host:kick', 'host', validators.player, ({ playerId }, { room }) => { room.kick(playerId); });
    on('host:transfer', 'host', validators.player, ({ playerId }, { room }) => { room.transferHost(playerId); });
    on('game:start', 'host', validators.none, (_, { room }) => { room.startGame(); });
    on('game:end', 'host', validators.none, (_, { room }) => { room.endGame(); });
    on('game:reset', 'host', validators.none, (_, { room }) => { room.resetGame(); });
    on('round:finish', 'host', validators.none, (_, { room }) => { room.finishRound(); });
    on('round:next', 'host', validators.none, (_, { room }) => { room.nextRound(); });
    on('round:start', 'host', validators.round, ({ question, crop, full, fragment }, { room }) => {
      const images = createRoundImages({ full, fragment });
      try {
        room.startRound({ question, crop, images });
      } catch (error) {
        images.release();
        throw error;
      }
    });

    // Pomiar różnicy zegarów: klient liczy przesunięcie z najkrótszej odpowiedzi.
    on('time:sync', 'public', validators.none, () => ({ serverNow: Date.now() }));

    socket.on('disconnect', () => {
      const { session } = socket.data;
      if (session) session.room.detach(session.player, socket.id);
    });
  });

  return {
    io,
    rooms,
    close: () => {
      clearInterval(limiterSweep);
      rooms.shutdown();
      return io.close();
    },
  };
}

/** Za proxy (Render) prawdziwy adres jest w nagłówku. Służy tylko do limitów, nie do autoryzacji. */
function clientIp(socket) {
  const forwarded = socket.handshake.headers['x-forwarded-for'];
  return (typeof forwarded === 'string' && forwarded.split(',')[0].trim()) || socket.handshake.address;
}
