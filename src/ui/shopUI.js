import { h, toast, fmtMoney, swatch } from '../util/dom.js';
import { FABRICS, THREADS, INGREDIENTS, RIBBONS, BUTTONS, fabricById } from '../game/data.js';
import { newRoll, fabricLabel, threadLabel, ribbonLabel, buttonLabel, rollFreeArea } from '../game/state.js';
import { swatchURL } from '../garment/fabricTex.js';
import { uid } from '../util/rand.js';

const stars = q => '★'.repeat(1 + Math.round(q * 4)) + '☆'.repeat(4 - Math.round(q * 4));

// A book you leaf through: ribbon bookmarks per section, click a page corner (or wheel / arrow keys)
// to turn the page. Returns { close, redraw }.
function openBook(title, sections, { onClose, footer } = {}) {
  let si = 0, spread = 0;
  const wrap = h('div', { class: 'book-wrap' });
  const left = h('div', { class: 'page left' }), right = h('div', { class: 'page right' });
  const ribbons = h('div', { class: 'ribbons' });
  const foot = h('div', { class: 'book-foot' });
  const prev = h('div', { class: 'corner prev', title: 'Previous page', onclick: () => turn(-1) });
  const next = h('div', { class: 'corner next', title: 'Next page', onclick: () => turn(1) });
  const book = h('div', { class: 'book' }, left, right, ribbons, foot, prev, next,
    h('button', { class: 'book-close', title: 'Close (Esc)', onclick: () => close() }, '✕'));
  wrap.appendChild(book);
  const pages = () => {
    const s = sections[si], pp = s.perPage || 2;
    const out = [];
    let cur = null;
    if (s.intro) { cur = [s.intro]; out.push(cur); }
    for (const it of s.items()) { if (!cur || cur.length >= pp) { cur = []; out.push(cur); } cur.push(it); }
    return out;
  };
  const draw = () => {
    const ps = pages();
    const n = Math.max(1, Math.ceil(ps.length / 2));
    spread = Math.max(0, Math.min(spread, n - 1));
    left.innerHTML = ''; right.innerHTML = '';
    left.append(h('div', { class: 'running' }, `${title} · ${sections[si].label}`), ...(ps[spread * 2] || []).map(f => f()), h('div', { class: 'folio' }, String(spread * 2 + 1)));
    right.append(h('div', { class: 'running r' }, sections[si].label), ...(ps[spread * 2 + 1] || []).map(f => f()), h('div', { class: 'folio r' }, String(spread * 2 + 2)));
    ribbons.innerHTML = '';
    sections.forEach((s, i) => ribbons.appendChild(h('div', { class: 'ribbon' + (i === si ? ' on' : ''), style: { background: s.color }, onclick: () => { if (i !== si) { const d = i > si ? 1 : -1; si = i; spread = 0; flip(d); } } }, s.label)));
    foot.innerHTML = '';
    if (footer) foot.appendChild(footer());
    prev.style.visibility = spread > 0 || si > 0 ? 'visible' : 'hidden';
    next.style.visibility = spread < n - 1 || si < sections.length - 1 ? 'visible' : 'hidden';
  };
  const flip = dir => {
    const leaf = h('div', { class: 'leaf ' + (dir > 0 ? 'fwd' : 'back') });
    book.appendChild(leaf);
    setTimeout(() => leaf.remove(), 520);
    rustle();
    setTimeout(draw, 200);
  };
  const turn = dir => {
    const n = Math.ceil(pages().length / 2);
    if (dir > 0) { if (spread < n - 1) spread++; else if (si < sections.length - 1) { si++; spread = 0; } else return; }
    else { if (spread > 0) spread--; else if (si > 0) { si--; spread = 99; } else return; }
    flip(dir);
  };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } if (e.key === 'ArrowRight') turn(1); if (e.key === 'ArrowLeft') turn(-1); };
  const close = () => { wrap.classList.add('closing'); window.removeEventListener('keydown', key, true); setTimeout(() => wrap.remove(), 250); onClose && onClose(); };
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
  let wheelT = 0;
  wrap.addEventListener('wheel', e => { e.preventDefault(); const now = performance.now(); if (now - wheelT < 350) return; wheelT = now; turn(e.deltaY > 0 ? 1 : -1); }, { passive: false });
  window.addEventListener('keydown', key, true);
  document.body.appendChild(wrap);
  draw();
  return { close, redraw: draw };
}

export function openCatalog(game) {
  const st = game.state;
  let book;
  const buy = (cost, fn, what) => {
    if (st.money < cost) { toast("You can't afford that.", 'bad'); return; }
    st.money -= cost; st.stats.spent += cost; fn();
    toast(`Ordered ${what} for ${fmtMoney(cost)} — delivered to the workroom.`, 'good');
    game.refreshHUD(); book.redraw();
  };
  const order = (label, onclick) => h('button', { class: 'order-stamp', onclick }, label);
  const sel = {};
  const get = (k, def) => (k in sel ? sel[k] : def);
  const dots = (k, colors, round) => h('div', { class: 'row dots' }, colors.map(c => h('span', { class: 'swatch' + (get(k, colors[0]) === c ? ' on' : ''), style: { background: c, borderRadius: round ? '50%' : '3px' }, title: c, onclick: () => { sel[k] = c; book.redraw(); } })));
  const sections = [
    { label: 'Fabrics', color: '#8c2f39', perPage: 3,
      intro: () => h('div', { class: 'intro' }, h('h2', {}, 'Fabrics'), h('p', {}, 'Bolts cut to length. Every bolt arrives on the shelf behind your cutting table.'), h('p', { class: 'muted' }, 'Width matters: wider cloth fits bigger pattern pieces.')),
      items: () => FABRICS.map(f => () => {
        const color = get('fc' + f.id, f.colors[0]), len = get('fl' + f.id, 2);
        return h('div', { class: 'entry' },
          h('div', { class: 'plate', style: { backgroundImage: swatchURL(f.id, color, 160) } }),
          h('div', { class: 'col grow' }, h('h3', {}, f.name), h('div', { class: 'muted' }, `${stars(f.quality)} · ${f.width} m wide · ${fmtMoney(f.price)} per metre`),
            h('div', {}, f.tags.map(t => h('span', { class: 'tag' }, t))),
            f.mode === 'orig' ? null : dots('fc' + f.id, f.colors),
            h('div', { class: 'row' }, [1, 2, 3, 5].map(v => h('span', { class: 'len' + (len === v ? ' on' : ''), onclick: () => { sel['fl' + f.id] = v; book.redraw(); } }, `${v} m`)),
              h('span', { class: 'grow' }), order(`Order · ${fmtMoney(f.price * len)}`, () => buy(f.price * len, () => st.fabrics.push(newRoll(f.id, color, len)), `${len} m of ${f.name}`)))));
      }) },
    { label: 'Threads', color: '#3f6d8c', perPage: 3,
      intro: () => h('div', { class: 'intro' }, h('h2', {}, 'Threads'), h('p', {}, 'Spools for the machine and the embroidery hoop. Natural fibres take dye; polyester keeps its colour.')),
      items: () => THREADS.map(t => () => {
        const color = get('tc' + t.id, t.colors[0]);
        return h('div', { class: 'entry' }, h('div', { class: 'plate spool', style: { background: color } }),
          h('div', { class: 'col grow' }, h('h3', {}, t.name), h('div', { class: 'muted' }, `${stars(t.quality)} · ${t.len} m spool · takes dye ${t.dye > 0.6 ? 'well' : t.dye > 0.1 ? 'poorly' : 'not at all'}`),
            dots('tc' + t.id, t.colors),
            h('div', { class: 'row' }, h('span', { class: 'grow' }), order(`Order · ${fmtMoney(t.price)}`, () => buy(t.price, () => st.threads.push({ id: uid(), type: t.id, color, length: t.len }), `a spool of ${t.name}`)))));
      }) },
    { label: 'Dye stuffs', color: '#5f8a3a', perPage: 6,
      intro: () => h('div', { class: 'intro' }, h('h2', {}, 'Herbs & minerals'), h('p', {}, 'Jars for the dye bench. Alum, tin and cream of tartar brighten and fix; iron and rust sadden; chalk softens; salt makes colours wash-fast.'), h('p', { class: 'muted' }, 'Vinegar and washing soda shift berry, cabbage, hibiscus and logwood dyes from pink to blue or green.')),
      items: () => INGREDIENTS.map(i => () => h('div', { class: 'entry small' }, h('div', { class: 'plate jar', style: { background: i.icon } }),
        h('div', { class: 'col grow' }, h('h3', {}, i.name), h('div', { class: 'muted' }, `${i.kind}${i.effect ? ' · ' + i.effect : i.absorbAcid ? ' · pH-sensitive' : ''} · in your jar: ${st.ingredients[i.id] || 0}`),
          h('div', { class: 'row' }, h('span', { class: 'grow price' }, fmtMoney(i.price) + ' a handful'),
            order('+1', () => buy(i.price, () => { st.ingredients[i.id] = (st.ingredients[i.id] || 0) + 1; }, `a handful of ${i.name}`)),
            order('+5', () => buy(i.price * 5, () => { st.ingredients[i.id] = (st.ingredients[i.id] || 0) + 5; }, `5 × ${i.name}`)))))) },
    { label: 'Ribbons', color: '#b5893f', perPage: 3,
      items: () => RIBBONS.map(r => () => {
        const color = get('rc' + r.id, r.colors[0]);
        return h('div', { class: 'entry' }, h('div', { class: 'plate ribbonplate', style: { background: color } }),
          h('div', { class: 'col grow' }, h('h3', {}, r.name), h('div', { class: 'muted' }, `${stars(r.quality)} · ${fmtMoney(r.price)} per metre`),
            dots('rc' + r.id, r.colors),
            h('div', { class: 'row' }, h('span', { class: 'grow' }), [2, 5].map(m => order(`${m} m · ${fmtMoney(r.price * m)}`, () => buy(r.price * m, () => st.ribbons.push({ id: uid(), type: r.id, color, length: m }), `${m} m of ${r.name}`))))));
      }) },
    { label: 'Buttons', color: '#5a2a6a', perPage: 3,
      items: () => BUTTONS.map(b => () => {
        const color = get('bc' + b.id, b.colors[0]);
        return h('div', { class: 'entry' }, h('div', { class: 'plate', style: { background: color, borderRadius: '50%' } }),
          h('div', { class: 'col grow' }, h('h3', {}, b.name), h('div', { class: 'muted' }, `${stars(b.quality)} · card of ${b.pack}`),
            dots('bc' + b.id, b.colors, true),
            h('div', { class: 'row' }, h('span', { class: 'grow' }), order(`Order · ${fmtMoney(b.price)}`, () => buy(b.price, () => st.buttons.push({ id: uid(), type: b.id, color, count: b.pack }), `a card of ${b.name}`)))));
      }) },
  ];
  book = openBook('Supplier catalog', sections, { footer: () => h('span', {}, 'Your purse: ', h('b', { class: 'money' }, fmtMoney(st.money))) });
  return book;
}

// The ledger on the counter: accounts, customers, and what's in stock in the back room.
export function openLedger(game) {
  const st = game.state;
  const avg = st.stats.ratings.length ? st.stats.ratings.reduce((a, b) => a + b, 0) / st.stats.ratings.length : 0;
  const sec = (title, rows, empty) => () => h('div', {}, h('h3', {}, title), rows.length ? h('table', { class: 'inv' }, rows) : h('p', { class: 'muted' }, empty));
  const sections = [
    { label: 'Accounts', color: '#2f4a3a', perPage: 1, items: () => [
      () => h('div', { class: 'col' }, h('h2', {}, 'Accounts'), h('p', {}, 'Money: ', h('b', { class: 'money' }, fmtMoney(st.money))),
        h('p', {}, `Customers served: ${st.stats.customers}`), h('p', {}, `Average rating: ${avg.toFixed(0)} / 100`),
        h('p', {}, `Earned ${fmtMoney(st.stats.earned)} · spent ${fmtMoney(st.stats.spent)}`)),
      () => h('div', {}, h('h3', {}, 'Commissions'), st.log.length ? h('table', { class: 'inv' }, h('tr', {}, h('th', {}, 'Day'), h('th', {}, 'Customer'), h('th', {}, 'Item'), h('th', {}, 'Score'), h('th', {}, 'Paid')),
        st.log.slice(-12).reverse().map(l => h('tr', {}, h('td', {}, l.day), h('td', {}, l.name), h('td', {}, l.design || l.category), h('td', {}, l.score), h('td', { class: 'money' }, fmtMoney(l.paid))))) : h('p', { class: 'muted' }, 'Nothing yet.')),
    ] },
    { label: 'Stock', color: '#8c2f39', perPage: 2, items: () => [
      sec('Fabric bolts', st.fabrics.map(f => h('tr', {}, h('td', {}, swatch(swatchURL(f.type, f.color))), h('td', {}, fabricLabel(f)), h('td', {}, `${fabricById(f.type).width} × ${f.length.toFixed(2)} m`), h('td', { class: 'muted' }, `~${rollFreeArea(f).toFixed(2)} m²`))), 'No fabric.'),
      sec('Thread spools', st.threads.map(t => h('tr', {}, h('td', {}, swatch(t.color)), h('td', {}, threadLabel(t)), h('td', {}, `${t.length.toFixed(0)} m`))), 'No thread.'),
      sec('Dye jars', Object.entries(st.ingredients).filter(([, n]) => n > 0).map(([id, n]) => { const i = INGREDIENTS.find(x => x.id === id); return h('tr', {}, h('td', {}, swatch(i.icon)), h('td', {}, i.name), h('td', {}, `× ${n}`)); }), 'None.'),
      sec('Bottled dyes', st.dyes.map(d => h('tr', {}, h('td', {}, swatch('rgb(' + d.rgb.map(v => Math.round(v * 255)).join(',') + ')')), h('td', {}, d.name), h('td', {}, `${d.dips} dips`))), 'None yet.'),
      sec('Ribbons & buttons', [...st.ribbons.map(r => h('tr', {}, h('td', {}, swatch(r.color)), h('td', {}, ribbonLabel(r)), h('td', {}, `${r.length.toFixed(1)} m`))), ...st.buttons.map(b => h('tr', {}, h('td', {}, swatch(b.color)), h('td', {}, buttonLabel(b)), h('td', {}, `× ${b.count}`)))], 'None.'),
      sec('Pinned designs', st.designs.map(d => h('tr', {}, h('td', {}, d.name), h('td', { class: 'muted' }, d.category))), 'None yet.'),
    ] },
  ];
  return openBook('Ledger', sections);
}

let actx = null;
function rustle() {
  try {
    actx = actx || new AudioContext();
    const n = Math.floor(actx.sampleRate * 0.25), buf = actx.createBuffer(1, n, actx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(i / n * Math.PI) * 0.5;
    const src = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
    src.buffer = buf; f.type = 'bandpass'; f.frequency.value = 3000; f.Q.value = 0.6; g.gain.value = 0.12;
    src.connect(f).connect(g).connect(actx.destination); src.start();
  } catch (e) { /* no audio */ }
}
