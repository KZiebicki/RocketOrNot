import { countTo, h, reducedMotion } from '../dom.js';
import { sound } from '../sound.js';
import { answerTag, photoFrame } from '../ui/parts.js';

const AUTO_SUMMARY_MS = 5000;

/**
 * Indywidualny wynik. Kto trafił, widzi punkty i za chwilę podsumowanie.
 * Kto się pomylił albo nie zdążył, dostaje pełne zdjęcie: kadr rozjeżdża się
 * z fragmentu, który widział przed chwilą, do całości.
 */
export function resultView(state, ctx) {
  const mine = state.round.results.find((r) => r.id === state.me.id);
  const { answer } = state.round;
  const correct = mine.outcome === 'correct';
  const next = h('button.btn.plain', { type: 'button', onclick: () => ctx.showSummary() }, 'Zobacz wyniki rundy');
  sound.play(correct ? 'correct' : 'wrong');

  if (correct) {
    const points = h('span.big-points', '+0');
    requestAnimationFrame(() => countTo(points, mine.total, { format: (n) => `+${n}` }));
    const timer = setTimeout(() => ctx.showSummary(), AUTO_SUMMARY_MS);
    return {
      el: h('div.result.correct',
        h('h1', 'Dobrze!'),
        points,
        h('p', mine.bonus ? `${mine.base} za trafienie i ${mine.bonus} za szybkość` : `${mine.base} za trafienie`),
        h('p.result-answer', 'Prawidłowa odpowiedź: ', answerTag(answer)),
        next),
      update() {},
      destroy: () => clearTimeout(timer),
    };
  }

  const photo = photoFrame({ alt: 'Pełne zdjęcie z tej rundy' });
  photo.el.classList.add('reveal');
  let shown = false;
  return {
    el: h('div.result.wrong',
      h('header.result-head',
        h('h1', mine.outcome === 'missed' ? 'Czas minął' : 'Pudło'),
        h('p.result-answer', 'Prawidłowa odpowiedź: ', answerTag(answer)),
        h('p.muted', mine.outcome === 'missed' ? 'Brak głosu, 0 punktów.' : '0 punktów w tej rundzie.')),
      photo.el, next),
    update() {},
    async images({ full, crop }) {
      if (!full || shown) return;
      shown = true;
      await photo.show(full);
      const { x, y, w, h: height } = crop;
      photo.el.append(h('div.crop-marker', { title: 'Ten fragment było widać', vars: { x, y, w, h: height } }));
      if (reducedMotion()) return photo.el.classList.add('open');
      const scale = Math.min(14, 1 / w, 1 / height);
      const shift = (center) => `${(0.5 - scale * center) * 100}%`;
      await photo.img.animate([
        { transform: `translate(${shift(x + w / 2)}, ${shift(y + height / 2)}) scale(${scale})` },
        { transform: 'none' },
      ], { duration: 1300, delay: 350, fill: 'backwards', easing: 'cubic-bezier(.65,0,.15,1)' }).finished.catch(() => {});
      photo.el.classList.add('open');
    },
  };
}
