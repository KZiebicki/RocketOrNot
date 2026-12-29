import { GameError } from '../util/errors.js';

const invalid = () => new GameError('IMAGE_INVALID', 'Plik zdjęcia jest uszkodzony lub nie jest obrazem JPEG.');

const isFrameHeader = (marker) =>
  marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

// Zostają tylko segmenty potrzebne do poprawnego wyświetlenia obrazu: JFIF, profil koloru ICC, Adobe.
const isRemovableMetadata = (marker) =>
  marker === 0xfe || (marker >= 0xe1 && marker <= 0xef && marker !== 0xe2 && marker !== 0xee);

/**
 * Sprawdza, czy bufor jest JPEG-iem, odczytuje wymiary i usuwa metadane.
 *
 * Usuwanie metadanych jest częścią ochrony gry: EXIF potrafi zawierać miniaturę
 * CAŁEGO zdjęcia oraz lokalizację GPS, więc nie może wyciec razem z fragmentem.
 */
export function sanitizeJpeg(input) {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) throw invalid();

  const kept = [input.subarray(0, 2)];
  let size = null;
  let offset = 2;

  while (offset + 4 <= input.length) {
    if (input[offset] !== 0xff) throw invalid();
    const marker = input[offset + 1];
    if (marker === 0xff) { offset += 1; continue; } // bajty wypełniające

    const length = input.readUInt16BE(offset + 2);
    const end = offset + 2 + length;
    if (length < 2 || end > input.length) throw invalid();

    if (isFrameHeader(marker)) {
      if (length < 8) throw invalid();
      size = { height: input.readUInt16BE(offset + 5), width: input.readUInt16BE(offset + 7) };
    }

    if (marker === 0xda) { // początek danych obrazu – reszta pliku bez zmian, do znacznika końca
      const eoi = input.lastIndexOf(Buffer.from([0xff, 0xd9]));
      if (!size || !size.width || !size.height || eoi < end) throw invalid();
      kept.push(input.subarray(offset, eoi + 2));
      return { data: Buffer.concat(kept), ...size };
    }

    if (!isRemovableMetadata(marker)) kept.push(input.subarray(offset, end));
    offset = end;
  }
  throw invalid();
}
