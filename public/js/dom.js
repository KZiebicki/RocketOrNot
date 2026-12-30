/**
 * Tworzy element DOM. Tekst zawsze trafia do textContent, więc nicki graczy
 * nie mogą wstrzyknąć HTML-a.
 *   h('button.primary', { onclick: fn, disabled: true }, 'Tekst', innyElement)
 */
export function h(selector, props = {}, ...children) {
  if (props instanceof Node || typeof props !== 'object' || props === null || Array.isArray(props)) {
    children.unshift(props);
    props = {};
  }
  const [tag, ...classes] = selector.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.classList.add(...classes);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'vars') for (const [name, v] of Object.entries(value)) el.style.setProperty(`--${name}`, v);
    else if (key in el && !key.startsWith('aria') && key !== 'list') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const ICONS = {
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  share: '<path d="M12 15V4M8 7l4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  cross: '<path d="M6 6l12 12M18 6L6 18"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>',
  soundOn: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
  soundOff: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>',
  leave: '<path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M15 8l4 4-4 4M19 12H9"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  image: '<rect x="3.500" y="5" width="17" height="14" rx="2"/><path d="M4 16l4.500-4.500 4 4 2.500-2.500 5 5"/><path d="M15.500 9h.01" stroke-width="3"/>',
  paste: '<path d="M8 5H6a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2"/><rect x="8" y="3" width="8" height="4" rx="1"/>',
  select: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/>',
  hand: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<rect x="4" y="6" width="16" height="12" rx="1.500"/><path d="M8 10v4M16 10v4"/>',
  rocket: '<path d="M12 1.500c3 2.600 4.200 6 4.200 9.500v6.500H7.800V11c0-3.500 1.200-6.900 4.200-9.500zm0 6.300a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6.400 12v6.200l-3.900 2V16zM17.600 12v6.200l3.900 2V16zM10 18.800h4l-2 4.200z" fill="currentColor" fill-rule="evenodd" stroke="none"/>',
  send: '<path d="M4 12l16-8-5 16-3.500-6.500z"/><path d="M11.500 13.500L20 4"/>',
  flag: '<path d="M6 21V4M6 5h12l-2.500 4L18 13H6"/>',
  not: '<circle cx="12" cy="12" r="8.500" stroke-width="3"/><path d="M6.200 6.200l11.600 11.600" stroke-width="3"/>',
};

export function icon(name) {
  const span = h('span.icon', { 'aria-hidden': 'true' });
  // Stałe z tego pliku, nigdy dane użytkownika.
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return span;
}

/** Polska odmiana: plural(2, 'punkt', 'punkty', 'punktów') → „punkty”. */
export function plural(n, one, few, many) {
  if (n === 1) return one;
  const d = n % 10;
  const t = n % 100;
  return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many;
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Płynnie dolicza liczbę do nowej wartości. */
export function countTo(el, to, { duration = 900, format = String } = {}) {
  const from = Number(el.dataset.value ?? 0);
  el.dataset.value = to;
  if (from === to || reducedMotion() || document.hidden) {
    el.textContent = format(to);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    if (Number(el.dataset.value) !== to) return; // nadeszła nowsza wartość
    const t = Math.min(1, (now - start) / duration);
    el.textContent = format(Math.round(from + (to - from) * (1 - (1 - t) ** 3)));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Starsze przeglądarki i strony bez HTTPS (np. gra w sieci lokalnej).
    const area = h('textarea', { value: text });
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}
