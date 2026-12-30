import { h, icon } from '../dom.js';
import { CropEditor } from '../editor/cropEditor.js';
import { ACCEPT, exportRound, imageFromClipboard, imageFromTransfer, loadImage } from '../editor/imageLoader.js';
import { toast } from '../ui/feedback.js';
import { modeControls, roundTimeControl } from '../ui/settings.js';
import { answerEditor } from './answerEditor.js';

const roundLabel = (s) => `Runda ${s.roundNumber + 1}${s.settings.totalRounds ? ` z ${s.settings.totalRounds}` : ''}`;

/** Panel hosta: zdjęcie → kadr → odpowiedź → START ROUND. */
export function prepareView(state, ctx) {
  let latest = state;
  let source = null;
  let editor = null;
  let sending = false;

  const file = h('input', { type: 'file', accept: ACCEPT, hidden: true, onchange: () => { if (file.files[0]) open(file.files[0]); file.value = ''; } });
  const fromClipboard = async () => { try { await open(await imageFromClipboard()); } catch (e) { toast(e.message, 'error'); } };

  // ── Wybór zdjęcia ──
  const dropzone = h('div.dropzone',
    icon('image'),
    h('p.dropzone-title', 'Przeciągnij tu zdjęcie'),
    h('p.muted.desktop-only', 'albo wklej je skrótem Ctrl+V'),
    h('div.row',
      h('button.btn.primary', { type: 'button', onclick: () => file.click() }, 'Wybierz plik'),
      navigator.clipboard?.read && h('button.btn.plain', { type: 'button', onclick: fromClipboard }, icon('paste'), 'Wklej ze schowka')),
    h('p.muted', 'JPG, PNG lub WEBP, do 25 MB'));
  const workspace = h('div.workspace', dropzone);

  // ── Prawa kolumna ──
  const preview = h('canvas.preview-canvas', { width: 1, height: 1 });
  const previewNote = h('p.muted');
  const previewBox = h('div.preview', h('h3', 'To zobaczą gracze'), h('div.preview-stage', preview), previewNote);
  const mode = modeControls(state.settings, ctx);
  const answers = answerEditor({ onchange: () => refresh() });
  answers.update(state.settings);
  const time = roundTimeControl(state.settings, ctx);
  const start = h('button.btn.primary.big', { type: 'button', onclick: launch }, 'START ROUND');
  const hint = h('p.muted');
  const change = h('button.btn.ghost', { type: 'button', onclick: () => file.click() }, icon('image'), 'Zmień zdjęcie');
  const title = h('h1', roundLabel(state));

  const el = h('div.prepare',
    h('header.stage-head', title, change),
    h('div.mode-box', mode.els),
    h('div.prepare-grid', workspace,
      h('div.prepare-side', previewBox,
        answers.el, time.el)),
    h('div.prepare-action', hint, start),
    file);

  async function open(blob) {
    if (sending) return;
    try {
      const canvas = await loadImage(blob);
      editor?.destroy();
      source = canvas;
      answers.resetPick();
      editor = new CropEditor(source, { onchange: drawPreview });
      workspace.replaceChildren(editor.el);
      refresh();
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  function drawPreview({ x, y, w, h: height }) {
    const scale = Math.min(1, 520 / Math.max(w, height));
    preview.width = Math.max(1, Math.round(w * scale));
    preview.height = Math.max(1, Math.round(height * scale));
    preview.style.setProperty('--ratio', w / height);
    preview.getContext('2d').drawImage(source, x, y, w, height, 0, 0, preview.width, preview.height);
    const share = (100 * w * height) / (source.width * source.height);
    previewNote.textContent = `${share < 1 ? 'Mniej niż 1' : Math.round(share)}% zdjęcia`;
  }

  function refresh() {
    const enough = latest.players.some((p) => p.connected && p.id !== latest.hostId);
    const missing = !source ? 'Najpierw dodaj zdjęcie.'
      : answers.missing() || (enough ? '' : 'Żaden gracz nie jest teraz online.');
    previewBox.hidden = !source;
    change.hidden = !source;
    start.disabled = Boolean(missing) || sending;
    start.textContent = sending ? 'Wysyłanie…' : 'START ROUND';
    hint.textContent = missing;
  }

  async function launch() {
    sending = true;
    refresh();
    try {
      const images = await exportRound(source, editor.selection);
      await ctx.request('round:start', { ...answers.value(), ...images }, { timeout: 60_000 });
    } catch (e) {
      toast(e.message, 'error');
    }
    sending = false;
    refresh();
  }

  // ── Przeciąganie i wklejanie działa na całym oknie ──
  const abort = new AbortController();
  const on = (type, handler) => window.addEventListener(type, handler, { signal: abort.signal });
  let depth = 0;
  const highlight = (value) => { depth = value; el.classList.toggle('dragging', depth > 0); };
  on('dragenter', (e) => { e.preventDefault(); highlight(depth + 1); });
  on('dragleave', () => highlight(Math.max(0, depth - 1)));
  on('drop', (e) => {
    e.preventDefault();
    highlight(0);
    const dropped = imageFromTransfer(e.dataTransfer);
    if (dropped) open(dropped);
    else toast('To nie jest plik ze zdjęciem. Zapisz obraz na dysku i przeciągnij plik.', 'error');
  });
  on('paste', (e) => {
    const pasted = imageFromTransfer(e.clipboardData);
    if (pasted) open(pasted);
    else if (e.target.closest?.('input')) return; // zwykłe wklejanie tekstu do pola
    else toast('W schowku nie ma zdjęcia.', 'error');
  });

  refresh();
  return {
    el,
    update(s) {
      latest = s;
      title.textContent = roundLabel(s);
      mode.update(s.settings);
      answers.update(s.settings);
      time.set(s.settings.roundSeconds);
      refresh();
    },
    destroy() {
      abort.abort();
      editor?.destroy();
    },
  };
}
