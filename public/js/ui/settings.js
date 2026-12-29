import { h } from '../dom.js';
import { stepper } from './parts.js';

const seconds = (n) => `${n} s`;
const rounds = (n) => (n === 0 ? 'bez limitu' : String(n));

export const roundTimeControl = (settings, ctx) => stepper({
  label: 'Czas na odpowiedź', value: settings.roundSeconds, min: 5, max: 120, step: 5, format: seconds,
  onchange: (roundSeconds) => ctx.act('host:settings', { roundSeconds }),
});

/** Ustawienia gry: host je zmienia, pozostali widzą aktualne wartości. */
export function settingsPanel(state, ctx) {
  const el = h('section.panel.settings');
  let editable = null;
  let controls;

  const build = (settings) => {
    controls = editable ? {
      time: roundTimeControl(settings, ctx),
      total: stepper({
        label: 'Liczba rund', value: settings.totalRounds, min: 0, max: 50, step: 1, format: rounds,
        onchange: (totalRounds) => ctx.act('host:settings', { totalRounds }),
      }),
      bonus: h('input', {
        type: 'checkbox', checked: settings.speedBonus, role: 'switch',
        onchange: (e) => ctx.act('host:settings', { speedBonus: e.target.checked }),
      }),
    } : { time: h('b'), total: h('b'), bonus: h('b') };

    el.replaceChildren(h('h2', 'Ustawienia gry'), ...(editable
      ? [controls.time.el, controls.total.el, h('label.setting', h('span', 'Bonus za szybkość (do +50)'), controls.bonus)]
      : [
        h('div.setting', h('span', 'Czas na odpowiedź'), controls.time),
        h('div.setting', h('span', 'Liczba rund'), controls.total),
        h('div.setting', h('span', 'Bonus za szybkość (do +50)'), controls.bonus),
      ]));
  };

  const update = ({ settings, me }) => {
    if (editable !== me.isHost) {
      editable = me.isHost;
      build(settings);
    }
    if (editable) {
      controls.time.set(settings.roundSeconds);
      controls.total.set(settings.totalRounds);
      controls.bonus.checked = settings.speedBonus;
    } else {
      controls.time.textContent = seconds(settings.roundSeconds);
      controls.total.textContent = rounds(settings.totalRounds);
      controls.bonus.textContent = settings.speedBonus ? 'włączony' : 'wyłączony';
    }
  };
  update(state);
  return { el, update };
}
