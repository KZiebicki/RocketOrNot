import { h, icon } from '../dom.js';
import { ANSWERS } from '../ui/parts.js';

const ANSWER_MAX = 40;
const OPTIONS_START = 4;
const OPTIONS_MAX = 6;
const CHAT_MAX = 10;

/**
 * Część panelu hosta, w której ustala prawidłową odpowiedź. Każdy tryb ma własny formularz;
 * wpisane teksty zostają, gdy host przełącza się między trybami.
 *   missing() – czego jeszcze brakuje (pusty tekst = komplet),
 *   value()   – dane rundy dla serwera.
 */
export function answerEditor({ onchange }) {
  const forms = { classic: classicForm(onchange), choice: choiceForm(onchange), chat: chatForm(onchange) };
  const el = h('div');
  let kind = null;
  return {
    el,
    update({ mode, answerStyle }) {
      const next = mode === 'custom' ? answerStyle : 'classic';
      if (next === kind) return;
      kind = next;
      el.replaceChildren(forms[kind].el);
    },
    missing: () => forms[kind].missing(),
    value: () => ({ kind, ...forms[kind].value() }),
    /** Nowe zdjęcie: ROCKET/NOT trzeba wybrać od nowa, żeby nie poszła odpowiedź od poprzedniego. */
    resetPick: () => forms.classic.reset(),
  };
}

function classicForm(onchange) {
  let answer = null;
  const buttons = ['rocket', 'not'].map((value) => h('button.btn.answer-pick', {
    type: 'button', 'data-answer': value, onclick: () => { pick(value); onchange(); },
  }, icon(ANSWERS[value].icon), ANSWERS[value].label));
  const pick = (value) => {
    answer = value;
    for (const b of buttons) b.setAttribute('aria-pressed', b.dataset.answer === value);
  };
  pick(null);
  return {
    el: h('div', h('h3', 'Co jest na zdjęciu?'), h('div.answer-picks', { role: 'group', 'aria-label': 'Prawidłowa odpowiedź' }, buttons)),
    missing: () => (answer ? '' : 'Zaznacz, co naprawdę jest na zdjęciu.'),
    value: () => ({ answer }),
    reset: () => pick(null),
  };
}

/** Enter przechodzi do następnego pola. */
const focusNext = (list) => (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  const inputs = [...list.querySelectorAll('input')];
  inputs[inputs.indexOf(e.target) + 1]?.focus();
};

function choiceForm(onchange) {
  const rows = [];
  const list = h('div.answer-rows');
  const add = h('button.btn.ghost.small', { type: 'button', onclick: () => { addRow().input.focus(); } }, icon('plus'), 'Dodaj opcję');

  function addRow() {
    const n = rows.length + 1;
    const row = { correct: false };
    row.input = h('input', { maxLength: ANSWER_MAX, placeholder: `Opcja ${n}`, 'aria-label': `Opcja ${n}`, autocomplete: 'off', oninput: onchange });
    row.mark = h('button.mark', {
      type: 'button', title: 'Poprawna odpowiedź', 'aria-label': `Opcja ${n} jest poprawna`, 'aria-pressed': 'false',
      onclick: () => { row.correct = !row.correct; row.mark.setAttribute('aria-pressed', row.correct); onchange(); },
    }, icon('check'));
    rows.push(row);
    list.append(h('div.answer-row', row.mark, row.input));
    add.hidden = rows.length >= OPTIONS_MAX;
    return row;
  }
  for (let i = 0; i < OPTIONS_START; i += 1) addRow();
  list.addEventListener('keydown', focusNext(list));

  const filled = () => rows.filter((r) => r.input.value.trim()).map((r) => ({ text: r.input.value.trim(), correct: r.correct }));
  return {
    el: h('div', h('h3', 'Opcje dla graczy'), list, add,
      h('p.muted', 'Zaznacz ✓ przy każdej poprawnej. Puste pola pomijamy, a kolejność losujemy.')),
    missing() {
      const options = filled();
      if (options.length < 2) return 'Wpisz co najmniej dwie opcje.';
      if (!options.some((o) => o.correct)) return 'Zaznacz ✓ przy poprawnej opcji.';
      return options.every((o) => o.correct) ? 'Dodaj co najmniej jedną błędną opcję.' : '';
    },
    value: () => ({ options: filled() }),
  };
}

function chatForm(onchange) {
  const list = h('div.answer-rows');
  const add = h('button.btn.ghost.small', { type: 'button', onclick: () => { addInput().focus(); } }, icon('plus'), 'Dodaj inną wersję');
  const inputs = () => [...list.children];

  function addInput() {
    const label = list.children.length ? 'Też zaliczamy, np. synonim' : 'Poprawna odpowiedź';
    const input = h('input', { maxLength: ANSWER_MAX, placeholder: label, 'aria-label': label, autocomplete: 'off', oninput: onchange });
    list.append(input);
    add.hidden = list.children.length >= CHAT_MAX;
    return input;
  }
  addInput();
  list.addEventListener('keydown', focusNext(list));

  const filled = () => inputs().map((i) => i.value.trim()).filter(Boolean);
  return {
    el: h('div', h('h3', 'Co jest na zdjęciu?'), list, add,
      h('p.muted', 'Wielkość liter i polskie znaki nie mają znaczenia. Inne trafne odpowiedzi uznasz w trakcie rundy.')),
    missing: () => (filled().length ? '' : 'Wpisz poprawną odpowiedź.'),
    value: () => ({ answers: filled() }),
  };
}
