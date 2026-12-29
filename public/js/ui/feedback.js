import { h } from '../dom.js';

export function toast(message, kind = 'info') {
  const box = document.getElementById('toasts');
  const el = h('div.toast', { 'data-kind': kind }, message);
  box.append(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => el.remove(), kind === 'error' ? 5500 : 3000);
}

/** Okno z wyborem. Zwraca wartość klikniętej akcji albo null po zamknięciu. */
export function choose({ title, text, actions, cancel = 'Anuluj' }) {
  return new Promise((resolve) => {
    let result = null;
    const pick = (value) => () => { result = value; dialog.close(); };
    const dialog = h('dialog.dialog', { onclose: () => { dialog.remove(); resolve(result); } },
      h('h2', title),
      text && h('p', text),
      h('div.dialog-actions',
        actions.map(({ label, value, kind = 'plain' }) => h(`button.btn.${kind}`, { type: 'button', onclick: pick(value) }, label)),
        h('button.btn.ghost', { type: 'button', onclick: pick(null) }, cancel)));
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export const confirmAction = async ({ title, text, label }) =>
  (await choose({ title, text, actions: [{ label, value: true, kind: 'danger' }] })) === true;
