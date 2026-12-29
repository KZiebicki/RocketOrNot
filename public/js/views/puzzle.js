import { h, icon, reducedMotion } from '../dom.js';
import { ANSWERS, corners } from '../ui/parts.js';

/**
 * Zagadka na ekranie głównym: gra w pigułce.
 * Oba rysunki mają w kadrze identyczny wycinek (pasy i okrągłe okno), więc naprawdę trzeba zgadywać.
 */
const CROP = [148, 214, 104, 78];
const FULL = [-60, -20, 520, 390];

const BODY = `
  <path d="M160 150h80v170h-80z" fill="#f3f0ff"/>
  <path d="M160 186h80v34h-80zM160 262h80v40h-80z" fill="#ff3b53"/>
  <path d="M222 150h18v170h-18z" fill="#0b1238" opacity=".16"/>
  <circle cx="200" cy="241" r="13" fill="#0b1238"/><circle cx="200" cy="241" r="8.500" fill="#8fd0ff"/>`;

const PUZZLES = [
  { answer: 'rocket', reveal: 'To rakieta!', svg: `
    <rect x="-200" y="-200" width="800" height="700" fill="#27307f"/>
    <circle cx="322" cy="70" r="30" fill="#ffe3b8"/><circle cx="312" cy="64" r="6" fill="#eec78e"/><circle cx="332" cy="80" r="4" fill="#eec78e"/>
    <path d="M60 60h3v3h-3zM100 130h3v3h-3zM290 170h3v3h-3zM40 220h3v3h-3zM350 200h3v3h-3zM120 30h3v3h-3zM250 25h3v3h-3zM80 280h3v3h-3z" fill="#fff"/>
    <g transform="translate(0 -36)">
      <path d="M160 294l-38 34v40l38-24zM240 294l38 34v40l-38-24z" fill="#46a6ff"/>
      ${BODY}<path d="M160 152c4-44 20-72 40-92 20 20 36 48 40 92z" fill="#ff3b53"/>
      <path d="M172 320h56l8 14h-72z" fill="#5a64a8"/>
      <path d="M176 334h48l-24 60z" fill="#ff9a3d"/><path d="M188 334h24l-12 34z" fill="#ffe08a"/>
    </g>` , shift: 36 },
  { answer: 'not', reveal: 'To latarnia morska.', svg: `
    <rect x="-200" y="-200" width="800" height="700" fill="#27307f"/>
    <g transform="translate(0 -36)">
      <path d="M200 118L-160 40v156zM200 118L560 40v156z" fill="#ffd36b" opacity=".38"/>
      <path d="M-200 296h800v200h-800z" fill="#1a74c9"/><path d="M0 316h120v5H0zM280 310h120v5H280zM30 332h90v4H30z" fill="#7cc4ff"/>
      ${BODY}
      <path d="M150 140h100v12H150z" fill="#5a64a8"/><path d="M172 100h56v40h-56z" fill="#ffe08a"/><path d="M198 100h4v40h-4z" fill="#5a64a8"/>
      <path d="M164 100l36-34 36 34z" fill="#ff3b53"/>
      <path d="M110 340c10-30 40-38 60-34 20-10 50-8 66 2 26-4 48 10 54 32z" fill="#5a64a8"/>
    </g>`, shift: 36 },
];

export function puzzle() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.setAttribute('role', 'img');
  const title = h('p.puzzle-title', { 'aria-live': 'polite' });
  const buttons = h('div.puzzle-buttons');
  let current;
  let frame;

  const cropBox = () => [CROP[0], CROP[1] - current.shift, CROP[2], CROP[3]];
  const setBox = (box) => svg.setAttribute('viewBox', box.map((n) => n.toFixed(2)).join(' '));

  const deal = () => {
    cancelAnimationFrame(frame);
    current = PUZZLES[Math.floor(Math.random() * PUZZLES.length)];
    svg.innerHTML = current.svg; // stałe rysunki z tego pliku
    svg.setAttribute('aria-label', 'Zbliżenie: czerwono-białe pasy i okrągłe okienko');
    setBox(cropBox());
    title.textContent = 'Rakieta czy nie?';
    buttons.replaceChildren(...['rocket', 'not'].map((a) =>
      h('button.btn', { type: 'button', 'data-answer': a, onclick: () => reveal(a) }, icon(ANSWERS[a].icon), ANSWERS[a].label)));
  };

  const reveal = (guess) => {
    const hit = guess === current.answer;
    title.textContent = `${hit ? 'Trafione.' : 'Pudło.'} ${current.reveal}`;
    svg.setAttribute('aria-label', current.reveal);
    const again = h('button.btn.plain', { type: 'button', onclick: deal }, 'Jeszcze raz');
    buttons.replaceChildren(again);
    again.focus({ preventScroll: true });
    if (reducedMotion()) return setBox(FULL);
    const from = cropBox();
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / 1000);
      const k = 1 - (1 - t) ** 4;
      setBox(from.map((v, i) => v + (FULL[i] - v) * k));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };

  deal();
  return h('section.puzzle', { 'aria-label': 'Przykładowa zagadka' },
    h('div.puzzle-frame', svg, corners()), title, buttons);
}
