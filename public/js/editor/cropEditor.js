import { h, icon } from '../dom.js';

const HANDLES = [
  ['nw', 0, 0], ['n', 0.5, 0], ['ne', 1, 0], ['e', 1, 0.5],
  ['se', 1, 1], ['s', 0.5, 1], ['sw', 0, 1], ['w', 0, 0.5],
];
const CURSORS = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
const MAX_ZOOM = 12;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * Edytor kadrowania na canvasie.
 *
 * Dwa układy współrzędnych:
 *   - obraz: piksele zdjęcia; w nich trzymane jest zaznaczenie `sel`,
 *   - ekran: piksele CSS canvasu; ekran = obraz * view.scale + (view.x, view.y).
 *
 * Obsługa: przeciągnięcie wewnątrz ramki przesuwa ją, za uchwyt zmienia rozmiar, poza ramką
 * rysuje nową. Kółko myszy, gest dwoma palcami i przyciski przybliżają obraz.
 */
export class CropEditor {
  constructor(source, { onchange }) {
    this.source = source;
    this.onchange = onchange;
    this.view = { scale: 1, x: 0, y: 0 };
    this.tool = 'select';
    this.pointers = new Map();
    this.drag = null;
    this.minSize = Math.max(16, Math.max(source.width, source.height) * 0.02);

    const side = Math.min(source.width, source.height) * 0.36;
    this.sel = { x: (source.width - side) / 2, y: (source.height - side) / 2, w: side, h: side };

    this.canvas = h('canvas.crop-canvas', {
      tabIndex: 0,
      role: 'application',
      'aria-label': 'Edytor kadru. Strzałki przesuwają zaznaczenie, Shift i strzałki zmieniają rozmiar, plus i minus przybliżają.',
    });
    this.ctx = this.canvas.getContext('2d');
    this.zoomLabel = h('span.zoom-label');
    this.toolButtons = {
      select: this.#toolButton('select', 'select', 'Zaznaczanie'),
      pan: this.#toolButton('pan', 'hand', 'Przesuwanie widoku'),
    };
    const zoomButton = (name, label, onclick) => h('button.btn-icon', { type: 'button', title: label, 'aria-label': label, onclick }, icon(name));
    this.el = h('div.crop-editor',
      h('div.crop-stage', this.canvas),
      h('div.crop-tools',
        h('div.tool-group', this.toolButtons.select, this.toolButtons.pan),
        h('div.tool-group',
          zoomButton('minus', 'Oddal', () => this.zoomBy(1 / 1.35)),
          this.zoomLabel,
          zoomButton('plus', 'Przybliż', () => this.zoomBy(1.35)),
          zoomButton('fit', 'Pokaż całe zdjęcie', () => this.fit()))));

    this.#listen();
    this.#setTool('select');
    this.observer = new ResizeObserver(() => this.#resize());
    this.observer.observe(this.canvas.parentElement);
  }

  destroy() {
    this.observer.disconnect();
    cancelAnimationFrame(this.frame);
  }

  /** Zaznaczenie w pełnych pikselach zdjęcia. */
  get selection() {
    const { width, height } = this.source;
    const x = Math.round(clamp(this.sel.x, 0, width - 1));
    const y = Math.round(clamp(this.sel.y, 0, height - 1));
    return { x, y, w: clamp(Math.round(this.sel.w), 1, width - x), h: clamp(Math.round(this.sel.h), 1, height - y) };
  }

  // ── Widok ──

  #resize() {
    const { clientWidth: w, clientHeight: ht } = this.canvas.parentElement;
    if (!w || !ht) return;
    const first = !this.width;
    const wasFit = first || this.view.scale <= this.fitScale * 1.001;
    this.width = w;
    this.height = ht;
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(ht * dpr);
    this.dpr = dpr;
    this.fitScale = Math.min((w - 24) / this.source.width, (ht - 24) / this.source.height);
    if (wasFit) this.fit(); else this.#changed();
  }

  fit() {
    this.view.scale = this.fitScale;
    this.#changed();
  }

  zoomBy(factor, cx = this.width / 2, cy = this.height / 2) {
    const { view } = this;
    const scale = clamp(view.scale * factor, this.fitScale, this.fitScale * MAX_ZOOM);
    const k = scale / view.scale;
    // Punkt pod kursorem zostaje w miejscu.
    view.x = cx - (cx - view.x) * k;
    view.y = cy - (cy - view.y) * k;
    view.scale = scale;
    this.#changed();
  }

  /** Nie pozwala „zgubić” zdjęcia poza ekranem. */
  #clampView() {
    const { view } = this;
    for (const [axis, size, length] of [['x', this.width, this.source.width], ['y', this.height, this.source.height]]) {
      const extent = length * view.scale;
      view[axis] = extent <= size ? (size - extent) / 2 : clamp(view[axis], size - extent - 12, 12);
    }
  }

  #changed() {
    this.#clampView();
    this.zoomLabel.textContent = `${Math.round((this.view.scale / this.fitScale) * 100)}%`;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      this.#draw();
      this.onchange(this.selection);
    });
  }

  // ── Narzędzia ──

  #toolButton(tool, iconName, label) {
    return h('button.btn-icon', { type: 'button', title: label, 'aria-label': label, onclick: () => this.#setTool(tool) }, icon(iconName));
  }

  #setTool(tool) {
    this.tool = tool;
    for (const [name, button] of Object.entries(this.toolButtons)) button.setAttribute('aria-pressed', name === tool);
    this.canvas.style.cursor = tool === 'pan' ? 'grab' : 'crosshair';
  }

  // ── Interakcja ──

  #listen() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.#down(e));
    c.addEventListener('pointermove', (e) => this.#move(e));
    for (const type of ['pointerup', 'pointercancel']) c.addEventListener(type, (e) => this.#up(e));
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const { x, y } = this.#point(e);
      const lines = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      this.zoomBy(Math.exp(-clamp(lines, -120, 120) * (e.ctrlKey ? 0.01 : 0.0022)), x, y);
    }, { passive: false });
    c.addEventListener('keydown', (e) => this.#key(e));
  }

  #point(e) {
    const box = this.canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  }

  #toImage({ x, y }) {
    return {
      x: clamp((x - this.view.x) / this.view.scale, 0, this.source.width),
      y: clamp((y - this.view.y) / this.view.scale, 0, this.source.height),
    };
  }

  #screenSel() {
    const { view, sel } = this;
    return { x: sel.x * view.scale + view.x, y: sel.y * view.scale + view.y, w: sel.w * view.scale, h: sel.h * view.scale };
  }

  #hit(point, touch) {
    const s = this.#screenSel();
    const inside = point.x >= s.x && point.x <= s.x + s.w && point.y >= s.y && point.y <= s.y + s.h;
    const base = touch ? 24 : 11;
    // W małej ramce uchwyty nie mogą zająć całego środka, bo nie dałoby się jej przesunąć.
    const reach = inside ? Math.min(base, s.w / 4, s.h / 4) : base;
    let best = null;
    for (const [name, fx, fy] of HANDLES) {
      const distance = Math.hypot(point.x - (s.x + s.w * fx), point.y - (s.y + s.h * fy));
      if (distance <= reach && (!best || distance < best.distance)) best = { name, distance };
    }
    return best?.name ?? (inside ? 'move' : null);
  }

  #down(e) {
    this.canvas.setPointerCapture(e.pointerId);
    const point = this.#point(e);
    this.pointers.set(e.pointerId, point);

    if (this.pointers.size === 2) {
      // Drugi palec: porzuć zaczęte zaznaczanie i przejdź do przybliżania.
      if (this.drag?.sel) this.sel = this.drag.sel;
      this.drag = { mode: 'pinch', ...this.#pinch() };
      return;
    }
    if (this.pointers.size > 2) return;

    if (this.tool === 'pan' || e.button === 1 || e.button === 2) {
      this.drag = { mode: 'pan', from: point, view: { ...this.view } };
      this.canvas.style.cursor = 'grabbing';
      return;
    }
    const hit = this.#hit(point, e.pointerType !== 'mouse');
    this.drag = { mode: hit ?? 'draw', from: this.#toImage(point), start: point, sel: { ...this.sel } };
  }

  #pinch() {
    const [a, b] = [...this.pointers.values()];
    return { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  #move(e) {
    const point = this.#point(e);
    if (!this.pointers.has(e.pointerId)) {
      if (this.tool === 'select') {
        const hit = this.#hit(point, false);
        this.canvas.style.cursor = CURSORS[hit] ?? (hit === 'move' ? 'move' : 'crosshair');
      }
      return;
    }
    this.pointers.set(e.pointerId, point);
    const { drag } = this;
    if (!drag) return;

    if (drag.mode === 'pinch') {
      const now = this.#pinch();
      this.view.x += now.x - drag.x;
      this.view.y += now.y - drag.y;
      this.zoomBy(now.distance / drag.distance, now.x, now.y);
      Object.assign(drag, now);
      return;
    }
    if (drag.mode === 'pan') {
      this.view.x = drag.view.x + point.x - drag.from.x;
      this.view.y = drag.view.y + point.y - drag.from.y;
      this.#changed();
      return;
    }

    const at = this.#toImage(point);
    if (drag.mode === 'move') this.#moveTo(drag.sel.x + at.x - drag.from.x, drag.sel.y + at.y - drag.from.y);
    else if (drag.mode === 'draw') {
      // Samo kliknięcie nie kasuje ramki – dopiero wyraźne przeciągnięcie.
      if (Math.hypot(point.x - drag.start.x, point.y - drag.start.y) < 6) return;
      this.#setEdges(drag.from.x, drag.from.y, at.x, at.y);
    } else {
      const s = drag.sel;
      const m = drag.mode;
      this.#setEdges(
        m.includes('w') ? at.x : s.x,
        m.includes('n') ? at.y : s.y,
        m.includes('e') ? at.x : s.x + s.w,
        m.includes('s') ? at.y : s.y + s.h,
      );
    }
    this.#changed();
  }

  #up(e) {
    this.pointers.delete(e.pointerId);
    this.drag = null;
    if (this.tool === 'pan') this.canvas.style.cursor = 'grab';
  }

  #moveTo(x, y) {
    this.sel.x = clamp(x, 0, this.source.width - this.sel.w);
    this.sel.y = clamp(y, 0, this.source.height - this.sel.h);
  }

  /** Ustawia ramkę z dwóch narożników: pilnuje kolejności, minimalnego rozmiaru i granic zdjęcia. */
  #setEdges(x1, y1, x2, y2) {
    const w = Math.max(this.minSize, Math.abs(x2 - x1));
    const ht = Math.max(this.minSize, Math.abs(y2 - y1));
    this.sel = { x: 0, y: 0, w, h: ht };
    this.#moveTo(Math.min(x1, x2), Math.min(y1, y2));
  }

  #key(e) {
    const step = Math.max(this.source.width, this.source.height) * 0.01;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (delta) {
      const { x, y, w, h: ht } = this.sel;
      if (e.shiftKey) {
        this.sel.w = clamp(w + delta[0], this.minSize, this.source.width - x);
        this.sel.h = clamp(ht + delta[1], this.minSize, this.source.height - y);
      } else this.#moveTo(x + delta[0], y + delta[1]);
      this.#changed();
    } else if (e.key === '+' || e.key === '=') this.zoomBy(1.25);
    else if (e.key === '-') this.zoomBy(0.8);
    else return;
    e.preventDefault();
  }

  // ── Rysowanie ──

  #draw() {
    const { ctx, view, source, width, height } = this;
    if (!width) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, view.x, view.y, source.width * view.scale, source.height * view.scale);

    const s = this.#screenSel();
    ctx.fillStyle = 'rgba(7, 11, 36, .68)';
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.rect(s.x, s.y, s.w, s.h);
    ctx.fill('evenodd');

    ctx.strokeStyle = 'rgba(255, 255, 255, .55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(s.x + 0.5, s.y + 0.5, s.w - 1, s.h - 1);

    // Narożniki w kolorze akcentu i uchwyty na krawędziach.
    const arm = Math.min(22, s.w / 3, s.h / 3);
    ctx.strokeStyle = '#ff9a3d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (const [cx, cy, dx, dy] of [[s.x, s.y, 1, 1], [s.x + s.w, s.y, -1, 1], [s.x, s.y + s.h, 1, -1], [s.x + s.w, s.y + s.h, -1, -1]]) {
      ctx.moveTo(cx + dx * arm, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * arm);
    }
    if (s.w > 70) for (const y of [s.y, s.y + s.h]) { ctx.moveTo(s.x + s.w / 2 - 9, y); ctx.lineTo(s.x + s.w / 2 + 9, y); }
    if (s.h > 70) for (const x of [s.x, s.x + s.w]) { ctx.moveTo(x, s.y + s.h / 2 - 9); ctx.lineTo(x, s.y + s.h / 2 + 9); }
    ctx.stroke();
  }
}
