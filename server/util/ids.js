import { randomBytes, randomInt } from 'node:crypto';

const WORDS = [
  'ROCKET', 'ORBIT', 'COMET', 'LUNAR', 'SOLAR', 'APOLLO', 'SATURN', 'MARS', 'VENUS', 'PLUTO',
  'NOVA', 'QUASAR', 'PULSAR', 'METEOR', 'GALAXY', 'COSMOS', 'ASTRO', 'BOOSTER', 'LAUNCH', 'NEBULA',
  'TITAN', 'EUROPA', 'VOSTOK', 'GEMINI', 'ZENITH', 'PHOTON', 'PLASMA', 'IGNITE', 'THRUST', 'VECTOR',
  'KEPLER', 'HUBBLE', 'SPUTNIK', 'ROVER', 'PROBE', 'CRATER', 'ECLIPSE', 'AURORA', 'RADAR', 'CAPSULE',
];

/** Kod pokoju w stylu ROCKET42. `isTaken` pozwala uniknąć kolizji. */
export function createRoomCode(isTaken) {
  for (;;) {
    const code = WORDS[randomInt(WORDS.length)] + randomInt(10, 100);
    if (!isTaken(code)) return code;
  }
}

/** Publiczny identyfikator (gracza, rundy) – widoczny dla wszystkich. */
export const createId = () => randomBytes(6).toString('base64url');

/** Sekretny token sesji – zna go tylko jego właściciel i serwer. */
export const createToken = () => randomBytes(24).toString('base64url');
