/** Wczytywanie pliku od hosta i eksport do JPEG. Wszystko dzieje się lokalnie w przeglądarce. */
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FILE_MB = 25;
const SOURCE_MAX_SIDE = 3200; // bezpieczne dla pamięci telefonów
const FULL_MAX_SIDE = 1600;
const FRAGMENT_MAX_SIDE = 1200;
const FULL_MAX_BYTES = 2.5 * 1024 * 1024;
const FRAGMENT_MAX_BYTES = 1.2 * 1024 * 1024;

export const ACCEPT = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // JPEG nie ma przezroczystości
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

/** Zwraca canvas ze zdjęciem (z uwzględnioną orientacją z telefonu). */
export async function loadImage(file) {
  if (!TYPES.includes(file.type)) throw new Error('Obsługiwane są zdjęcia JPG, PNG i WEBP.');
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`Plik jest za duży. Limit to ${MAX_FILE_MB} MB.`);

  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error('Nie da się otworzyć tego pliku. Spróbuj z innym zdjęciem.'); });
    const { naturalWidth: w, naturalHeight: ht } = img;
    if (Math.min(w, ht) < 40) throw new Error('To zdjęcie jest za małe. Wybierz większe.');
    const scale = Math.min(1, SOURCE_MAX_SIDE / Math.max(w, ht));
    const { canvas, ctx } = makeCanvas(w * scale, ht * scale);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function toJpeg(source, area, maxSide, maxBytes) {
  const scale = Math.min(1, maxSide / Math.max(area.w, area.h));
  const { canvas, ctx } = makeCanvas(area.w * scale, area.h * scale);
  ctx.drawImage(source, area.x, area.y, area.w, area.h, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.86, 0.7, 0.5, 0.3]) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) break;
    if (blob.size <= maxBytes) return blob.arrayBuffer();
  }
  throw new Error('Nie udało się przygotować zdjęcia. Spróbuj z innym plikiem.');
}

/**
 * Fragment powstaje jako OSOBNY plik z samych wyciętych pikseli,
 * więc nie zawiera żadnej informacji o reszcie zdjęcia.
 */
export async function exportRound(source, selection) {
  const whole = { x: 0, y: 0, w: source.width, h: source.height };
  const [full, fragment] = await Promise.all([
    toJpeg(source, whole, FULL_MAX_SIDE, FULL_MAX_BYTES),
    toJpeg(source, selection, FRAGMENT_MAX_SIDE, FRAGMENT_MAX_BYTES),
  ]);
  const crop = {
    x: selection.x / source.width,
    y: selection.y / source.height,
    w: selection.w / source.width,
    h: selection.h / source.height,
  };
  return { full, fragment, crop };
}

/** Pierwszy obraz ze schowka albo z przeciągnięcia. */
export function imageFromTransfer(transfer) {
  const files = [...(transfer?.files ?? [])];
  return files.find((f) => f.type.startsWith('image/')) ?? files[0] ?? null;
}

/** Odczyt schowka po kliknięciu przycisku (tam, gdzie przeglądarka na to pozwala). */
export async function imageFromClipboard() {
  let items;
  try {
    items = await navigator.clipboard.read();
  } catch {
    throw new Error('Przeglądarka nie dała dostępu do schowka. Użyj skrótu Ctrl+V.');
  }
  for (const item of items) {
    const type = item.types.find((t) => TYPES.includes(t));
    if (type) return item.getType(type);
  }
  throw new Error('W schowku nie ma zdjęcia.');
}
