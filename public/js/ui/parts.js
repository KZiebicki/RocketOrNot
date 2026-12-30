import { h, icon } from '../dom.js';

export const ANSWERS = {
  rocket: { label: 'ROCKET', icon: 'rocket' },
  not: { label: 'NOT', icon: 'not' },
};

export const logo = (tag = 'span') => h(`${tag}.logo`, { 'aria-label': 'Rocket or Not' },
  h('span.logo-rocket', { 'aria-hidden': 'true' }, 'Rocket'),
  h('span.logo-or', { 'aria-hidden': 'true' }, 'or'),
  h('span.logo-not', { 'aria-hidden': 'true' }, 'Not'));

export const answerTag = (answer) => h('span.answer-tag', { 'data-answer': answer }, icon(ANSWERS[answer].icon), ANSWERS[answer].label);

export const avatar = ({ nick, color }) =>
  h('span.avatar', { 'data-color': color, 'aria-hidden': 'true' }, [...nick][0].toLocaleUpperCase('pl'));

/** Prawidłowe odpowiedzi rundy: ROCKET/NOT albo teksty wpisane przez hosta. */
export const answerTags = ({ kind, answers }) => (kind === 'classic'
  ? answerTag(answers[0])
  : h('span.answer-tags', answers.map((text) => h('span.answer-tag.own', text))));

export const answersLabel = ({ answers }) => (answers.length > 1 ? 'Prawidłowe odpowiedzi: ' : 'Prawidłowa odpowiedź: ');

/** Przełącznik z kilku wykluczających się opcji. */
export function segmented({ label, options, value, onchange }) {
  const buttons = options.map(([id, text]) => h('button.segment', {
    type: 'button', onclick: () => { if (id !== current) { set(id); onchange(id); } },
  }, text));
  let current;
  const set = (next) => {
    current = next;
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', options[i][0] === next));
  };
  set(value);
  return { el: h('div.setting.stacked', h('span', label), h('div.segments', { role: 'group', 'aria-label': label }, buttons)), set };
}

/** Narożniki kadru – znak rozpoznawczy gry: „widzisz tylko to, co w ramce”. */
export const corners = () => ['tl', 'tr', 'bl', 'br'].map((c) => h(`i.corner.${c}`, { 'aria-hidden': 'true' }));

/** Zdjęcie w ramce. Obraz może dojść później niż stan gry, więc ramka najpierw pokazuje ładowanie. */
export function photoFrame({ alt }) {
  const img = h('img', { alt, draggable: false });
  const el = h('div.photo.loading', h('div.photo-clip', img), corners());
  return {
    el,
    img,
    async show(url) {
      if (!url || img.src === url) return;
      img.src = url;
      try { await img.decode(); } catch { /* onload i tak ustawi rozmiar */ }
      if (img.naturalWidth) el.style.setProperty('--ratio', img.naturalWidth / img.naturalHeight);
      el.classList.remove('loading');
    },
  };
}

/** Pole liczbowe z dużymi przyciskami − i +. */
export function stepper({ label, value, min, max, step, format, onchange }) {
  const output = h('output', { 'aria-live': 'polite' });
  const change = (direction) => () => {
    const aligned = direction > 0 ? Math.floor(current / step) : Math.ceil(current / step);
    set(Math.min(max, Math.max(min, (aligned + direction) * step)));
    onchange(current);
  };
  const minus = h('button.btn-icon', { type: 'button', 'aria-label': `${label}: mniej`, onclick: change(-1) }, icon('minus'));
  const plus = h('button.btn-icon', { type: 'button', 'aria-label': `${label}: więcej`, onclick: change(1) }, icon('plus'));
  let current = value;
  const set = (next) => {
    current = next;
    output.textContent = format(next);
    minus.disabled = next <= min;
    plus.disabled = next >= max;
  };
  set(value);
  return { el: h('div.setting', h('span', label), h('div.stepper', minus, output, plus)), set };
}
