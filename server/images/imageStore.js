import { config } from '../config.js';
import { GameError } from '../util/errors.js';
import { sanitizeJpeg } from './jpeg.js';

let bytesInUse = 0;

function prepare(buffer, { maxBytes, maxSide, label }) {
  if (buffer.length > maxBytes) {
    throw new GameError('IMAGE_TOO_LARGE', `${label} jest za duże (limit ${Math.round(maxBytes / 1024)} KB).`);
  }
  const image = sanitizeJpeg(buffer);
  if (Math.max(image.width, image.height) > maxSide) {
    throw new GameError('IMAGE_TOO_LARGE', `${label} ma za duże wymiary (limit ${maxSide} px).`);
  }
  return image;
}

/**
 * Zdjęcia jednej rundy. Trzymane są wyłącznie w pamięci: nigdy nie trafiają na dysk
 * ani pod żaden adres URL, a po przejściu do następnej rundy są zwalniane.
 */
export function createRoundImages({ full, fragment }) {
  const images = {
    full: prepare(full, { maxBytes: config.fullImageMaxBytes, maxSide: config.fullImageMaxSide, label: 'Zdjęcie' }),
    fragment: prepare(fragment, { maxBytes: config.fragmentMaxBytes, maxSide: config.fragmentMaxSide, label: 'Fragment' }),
  };
  const bytes = images.full.data.length + images.fragment.data.length;
  if (bytesInUse + bytes > config.imageMemoryBudget) {
    throw new GameError('SERVER_BUSY', 'Serwer przechowuje teraz zbyt wiele zdjęć. Spróbuj za chwilę.');
  }
  bytesInUse += bytes;

  let released = false;
  images.release = () => {
    if (released) return;
    released = true;
    bytesInUse -= bytes;
    images.full = null;
    images.fragment = null;
  };
  return images;
}

export const imageBytesInUse = () => bytesInUse;
