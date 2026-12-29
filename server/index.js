import { createServer } from 'node:http';
import { createApp } from './app.js';
import { config } from './config.js';
import { attachSockets } from './sockets/index.js';

const httpServer = createServer(createApp());
const sockets = attachSockets(httpServer);

httpServer.on('error', (error) => {
  if (error.code === 'EADDRINUSE') console.error(`Port ${config.port} jest zajęty. Uruchom z innym, np. PORT=3001.`);
  else console.error(error);
  process.exit(1);
});

httpServer.listen(config.port, '0.0.0.0', () => {
  console.log(`Rocket or Not działa: http://localhost:${config.port}`);
});

// Hosting wysyła SIGTERM przed restartem lub uśpieniem – uprzedzamy graczy i zamykamy czysto.
let closing = false;
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, async () => {
    if (closing) return;
    closing = true;
    setTimeout(() => process.exit(0), 3000).unref();
    await sockets.close();
    process.exit(0);
  });
}
