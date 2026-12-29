import { fileURLToPath } from 'node:url';
import express from 'express';

const publicDir = fileURLToPath(new URL('../public', import.meta.url));

const CSP = [
  "default-src 'self'",
  "img-src 'self' blob: data:",
  "connect-src 'self' ws: wss:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** Część HTTP: pliki statyczne, link zapraszający i kontrola stanu. Zdjęcia NIE są dostępne przez HTTP. */
export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    next();
  });

  app.get('/healthz', (req, res) => { res.json({ ok: true }); });

  app.use(express.static(publicDir, {
    setHeaders: (res, path) => {
      res.set('Cache-Control', path.endsWith('.woff2') ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  }));

  // Link zapraszający, np. /r/ROCKET42 – kod odczytuje frontend.
  app.get('/r/:code', (req, res) => { res.set('Cache-Control', 'no-cache').sendFile('index.html', { root: publicDir }); });

  app.use((req, res) => { res.redirect('/'); });
  return app;
}
