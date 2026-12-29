import { h } from '../dom.js';
import { net } from '../net.js';
import { sound } from '../sound.js';

/** Timer w formie palącego się lontu. O końcu rundy decyduje serwer – to tylko wskaźnik. */
export function fuseTimer({ startedAt, endsAt }, { ticking = false } = {}) {
  const burn = h('div.fuse-burn');
  const digits = h('span.fuse-digits');
  const el = h('div.fuse', { role: 'timer', 'aria-label': 'Pozostały czas' }, h('div.fuse-track', burn), digits);
  let shown = null;
  let frame = 0;

  const tick = () => {
    const left = Math.max(0, endsAt - net.serverNow());
    const share = Math.min(1, left / (endsAt - startedAt));
    burn.style.setProperty('--left', share);
    const secondsLeft = Math.ceil(left / 1000);
    if (secondsLeft !== shown) {
      if (ticking && shown !== null && secondsLeft <= 5 && secondsLeft > 0) sound.play('tick');
      shown = secondsLeft;
      digits.textContent = secondsLeft;
      el.classList.toggle('urgent', secondsLeft <= 5);
    }
    if (left > 0) frame = requestAnimationFrame(tick);
  };
  tick();
  return { el, stopTicking: () => { ticking = false; }, destroy: () => cancelAnimationFrame(frame) };
}
