// Tiny DOM helpers used by every UI module.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const ui = () => document.getElementById('ui');

export function clearUI() { ui().innerHTML = ''; }

export function mount(el) { ui().appendChild(el); return el; }

export function toast(msg, kind = '') {
  const t = h('div', { class: 'toast ' + kind }, msg);
  document.getElementById('toasts').appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

export function modal(title, body, { width = 640, buttons = [], onClose } = {}) {
  const wrap = h('div', { class: 'modal-wrap' });
  const close = () => { wrap.remove(); onClose && onClose(); };
  const box = h('div', { class: 'panel modal', style: { width: width + 'px' } },
    h('div', { class: 'head' }, h('h2', {}, title), h('button', { class: 'small', onclick: close }, '✕')),
    h('div', { class: 'body scroll' }, body),
    buttons.length ? h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '10px' } },
      buttons.map(b => h('button', { class: b.class || '', onclick: () => { if (b.onClick && b.onClick() === false) return; close(); } }, b.label))) : null);
  wrap.appendChild(box);
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
  document.body.appendChild(wrap);
  return { close, wrap, box };
}

export function confirmBox(title, text, okLabel = 'OK') {
  return new Promise(res => {
    modal(title, h('p', {}, text), {
      width: 420, onClose: () => res(false),
      buttons: [{ label: 'Cancel', onClick: () => res(false) }, { label: okLabel, class: 'primary', onClick: () => res(true) }],
    });
  });
}

export function promptBox(title, label, value = '') {
  return new Promise(res => {
    const inp = h('input', { value, style: { width: '100%' } });
    let done = false;
    modal(title, h('div', { class: 'col' }, h('label', {}, label), inp), {
      width: 420, onClose: () => { if (!done) res(null); },
      buttons: [{ label: 'Cancel' }, { label: 'OK', class: 'primary', onClick: () => { done = true; res(inp.value); } }],
    });
    setTimeout(() => inp.focus(), 30);
  });
}

export function fade(on) {
  const f = document.getElementById('fade');
  f.classList.toggle('on', on);
  return new Promise(r => setTimeout(r, 470));
}

export function sliderRow(label, { min = 0, max = 1, step = 0.01, value = 0, onInput, unbounded = false, fmt = v => v }) {
  const range = h('input', { type: 'range', min, max, step, value });
  const num = h('input', { type: 'number', step, value: fmt(value) });
  range.addEventListener('input', () => { num.value = fmt(+range.value); onInput(+range.value); });
  num.addEventListener('change', () => {
    let v = +num.value;
    if (!unbounded) v = Math.min(max, Math.max(min, v));
    range.value = v; onInput(v);
  });
  const row = h('div', { class: 'slider-row' }, h('span', {}, label), range, num);
  row.set = v => { range.value = v; num.value = fmt(v); };
  return row;
}

export const fmtMoney = v => '$' + (Math.round(v * 100) / 100).toFixed(2);

export function swatch(css, big = false) {
  const s = h('span', { class: big ? 'bigswatch' : 'swatch' });
  if (css.startsWith('url') || css.includes('gradient')) s.style.backgroundImage = css; else s.style.background = css;
  return s;
}
