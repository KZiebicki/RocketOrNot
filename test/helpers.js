import { createServer } from 'node:http';
import { io as connect } from 'socket.io-client';
import { config } from '../server/config.js';
import { createApp } from '../server/app.js';
import { attachSockets } from '../server/sockets/index.js';

const segment = (marker, body) => {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
};

/** Minimalny JPEG o poprawnej strukturze. `tag` pozwala rozpoznać obraz po stronie odbiorcy. */
export function makeJpeg(width, height, tag, { exif } = {}) {
  const sof = Buffer.from([8, 0, 0, 0, 0, 1, 1, 0x11, 0]);
  sof.writeUInt16BE(height, 1);
  sof.writeUInt16BE(width, 3);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    ...(exif ? [segment(0xe1, Buffer.from(`Exif\0\0${exif}`))] : []),
    segment(0xc0, sof),
    segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
    Buffer.from(tag),
    Buffer.from([0xff, 0xd9]),
  ]);
}

export const FULL = makeJpeg(1200, 900, 'CALE-ZDJECIE');
export const FRAGMENT = makeJpeg(200, 150, 'FRAGMENT');
export const CROP = { x: 0.1, y: 0.1, w: 0.2, h: 0.2 };

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Uruchamia prawdziwy serwer na losowym porcie; `overrides` skraca czasy na potrzeby testów. */
export async function startServer(t, overrides = {}) {
  const http = createServer(createApp());
  const sockets = attachSockets(http, { config: { ...config, ...overrides } });
  await new Promise((resolve) => http.listen(0, resolve));
  const url = `http://localhost:${http.address().port}`;
  const clients = [];
  t.after(async () => {
    clients.forEach((c) => c.socket.disconnect());
    await sockets.close();
  });

  const client = async () => {
    const socket = connect(url, { transports: ['websocket'], forceNew: true, reconnection: false });
    const c = {
      socket,
      state: null,
      received: [], // KAŻDE zdarzenie, które przyszło siecią
      images: () => c.received.filter(([event]) => event === 'round:image').map(([, p]) => p),
      closed: () => c.received.find(([event]) => event === 'room:closed')?.[1].reason,
      send: (event, payload) => socket.timeout(3000).emitWithAck(event, payload),
      ok: async (event, payload) => {
        const reply = await c.send(event, payload);
        if (!reply.ok) throw new Error(`${event}: ${reply.code}`);
        return reply;
      },
      until: async (check, label = String(check)) => {
        for (let i = 0; i < 300; i += 1) {
          if (check(c.state, c)) return c.state;
          await sleep(10);
        }
        throw new Error(`Nie doczekano się: ${label}`);
      },
    };
    socket.onAny((event, payload) => {
      c.received.push([event, payload]);
      if (event === 'state') c.state = payload;
    });
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
    clients.push(c);
    return c;
  };

  /** Pokój z hostem i graczami o podanych nickach. */
  const room = async (...nicks) => {
    const host = await client();
    host.session = await host.ok('room:create', { nick: 'Host' });
    const players = [];
    for (const nick of nicks) {
      const p = await client();
      p.session = await p.ok('room:join', { code: host.session.code, nick });
      players.push(p);
    }
    return { host, players, code: host.session.code };
  };

  return { url, client, room, sockets };
}

export async function startRound(host, extra = {}) {
  if (host.state.phase === 'lobby') await host.ok('game:start');
  await host.ok('round:start', { answer: 'rocket', crop: CROP, full: FULL, fragment: FRAGMENT, ...extra });
  await host.until((s) => s.phase === 'voting');
  return host.state.round.id;
}
