import { h, modal, toast, fmtMoney, swatch } from '../util/dom.js';
import { FABRICS, THREADS, INGREDIENTS, RIBBONS, BUTTONS, fabricById } from '../game/data.js';
import { newRoll, fabricLabel, threadLabel, ribbonLabel, buttonLabel, rollFreeArea } from '../game/state.js';
import { swatchURL } from '../garment/fabricTex.js';
import { uid } from '../util/rand.js';

const stars = q => '★'.repeat(1 + Math.round(q * 4)) + '☆'.repeat(4 - Math.round(q * 4));

export function openCatalog(game) {
  const st = game.state;
  let tab = 'fabric';
  const body = h('div', { class: 'col' });
  const moneyEl = h('span', { class: 'money' });
  const buy = (cost, fn) => {
    if (st.money < cost) { toast("You can't afford that.", 'bad'); return; }
    st.money -= cost; st.stats.spent += cost; fn();
    toast(`Bought for ${fmtMoney(cost)}`, 'good');
    game.refreshHUD(); draw();
  };
  const tabs = [['fabric', 'Fabrics'], ['thread', 'Threads'], ['dye', 'Herbs & minerals'], ['trim', 'Ribbons & trims'], ['button', 'Buttons']];
  const draw = () => {
    body.innerHTML = '';
    moneyEl.textContent = fmtMoney(st.money);
    body.appendChild(h('div', { class: 'row' }, tabs.map(([id, l]) => h('button', { class: 'small' + (tab === id ? ' active' : ''), onclick: () => { tab = id; draw(); } }, l)), h('span', { class: 'grow' }), h('span', {}, 'Funds: ', moneyEl)));
    const grid = h('div', { class: 'grid cols2', style: { marginTop: '8px' } });
    if (tab === 'fabric') for (const f of FABRICS) {
      let color = f.colors[0], len = 2;
      const sw = swatch(swatchURL(f.id, color, 96), true);
      const priceEl = h('span', { class: 'price' });
      const upd = () => { priceEl.textContent = fmtMoney(f.price * len); sw.style.backgroundImage = swatchURL(f.id, color, 96); };
      const colors = h('div', { class: 'row' }, f.colors.map(c => h('span', { class: 'swatch', style: { background: c, cursor: 'pointer' }, title: c, onclick: () => { color = c; upd(); } })));
      const lenSel = h('select', { onchange: e => { len = +e.target.value; upd(); } }, [1, 2, 3, 5].map(v => h('option', { value: v, selected: v === len }, `${v} m`)));
      upd();
      grid.appendChild(h('div', { class: 'card row', style: { alignItems: 'flex-start' } }, sw, h('div', { class: 'col grow' },
        h('b', {}, f.name), h('div', { class: 'muted' }, `${stars(f.quality)} · ${f.width} m wide · ${fmtMoney(f.price)}/m`), h('div', {}, f.tags.map(t => h('span', { class: 'tag' }, t))),
        f.mode === 'orig' ? null : colors, h('div', { class: 'row' }, lenSel, priceEl, h('button', { class: 'small primary', onclick: () => buy(f.price * len, () => st.fabrics.push(newRoll(f.id, color, len))) }, 'Buy')))));
    }
    if (tab === 'thread') for (const t of THREADS) {
      let color = t.colors[0];
      const sw = h('span', { class: 'bigswatch', style: { background: color } });
      grid.appendChild(h('div', { class: 'card row', style: { alignItems: 'flex-start' } }, sw, h('div', { class: 'col grow' },
        h('b', {}, t.name), h('div', { class: 'muted' }, `${stars(t.quality)} · ${t.len} m spool · takes dye ${t.dye > 0.6 ? 'well' : t.dye > 0.1 ? 'poorly' : 'not at all'}`),
        h('div', { class: 'row' }, t.colors.map(c => h('span', { class: 'swatch', style: { background: c, cursor: 'pointer' }, onclick: () => { color = c; sw.style.background = c; } }))),
        h('div', { class: 'row' }, h('span', { class: 'price' }, fmtMoney(t.price)), h('button', { class: 'small primary', onclick: () => buy(t.price, () => st.threads.push({ id: uid(), type: t.id, color, length: t.len })) }, 'Buy spool')))));
    }
    if (tab === 'dye') for (const i of INGREDIENTS) {
      grid.appendChild(h('div', { class: 'card row' }, h('span', { class: 'bigswatch', style: { background: i.icon, width: '40px', height: '40px' } }), h('div', { class: 'col grow' },
        h('b', {}, i.name), h('div', { class: 'muted' }, `${i.kind}${i.effect ? ' · ' + i.effect : ''} · you have ${st.ingredients[i.id] || 0}`),
        h('div', { class: 'row' }, h('span', { class: 'price' }, fmtMoney(i.price) + ' each'),
          h('button', { class: 'small primary', onclick: () => buy(i.price, () => { st.ingredients[i.id] = (st.ingredients[i.id] || 0) + 1; }) }, '+1'),
          h('button', { class: 'small primary', onclick: () => buy(i.price * 5, () => { st.ingredients[i.id] = (st.ingredients[i.id] || 0) + 5; }) }, '+5')))));
    }
    if (tab === 'trim') for (const r of RIBBONS) {
      let color = r.colors[0];
      const sw = h('span', { class: 'bigswatch', style: { background: color, height: '24px' } });
      grid.appendChild(h('div', { class: 'card row', style: { alignItems: 'flex-start' } }, sw, h('div', { class: 'col grow' },
        h('b', {}, r.name), h('div', { class: 'muted' }, `${stars(r.quality)} · ${fmtMoney(r.price)}/m`),
        h('div', { class: 'row' }, r.colors.map(c => h('span', { class: 'swatch', style: { background: c, cursor: 'pointer' }, onclick: () => { color = c; sw.style.background = c; } }))),
        h('div', { class: 'row' }, [2, 5].map(m => h('button', { class: 'small primary', onclick: () => buy(r.price * m, () => st.ribbons.push({ id: uid(), type: r.id, color, length: m })) }, `Buy ${m} m (${fmtMoney(r.price * m)})`))))));
    }
    if (tab === 'button') for (const b of BUTTONS) {
      let color = b.colors[0];
      const sw = h('span', { class: 'bigswatch', style: { background: color, borderRadius: '50%', width: '40px', height: '40px' } });
      grid.appendChild(h('div', { class: 'card row' }, sw, h('div', { class: 'col grow' },
        h('b', {}, b.name), h('div', { class: 'muted' }, `${stars(b.quality)} · pack of ${b.pack}`),
        h('div', { class: 'row' }, b.colors.map(c => h('span', { class: 'swatch', style: { background: c, borderRadius: '50%', cursor: 'pointer' }, onclick: () => { color = c; sw.style.background = c; } }))),
        h('div', { class: 'row' }, h('span', { class: 'price' }, fmtMoney(b.price)), h('button', { class: 'small primary', onclick: () => buy(b.price, () => st.buttons.push({ id: uid(), type: b.id, color, count: b.pack })) }, 'Buy pack')))));
    }
    body.appendChild(grid);
  };
  draw();
  modal('Supplier catalog', body, { width: 900 });
}

export function openInventory(game) {
  const st = game.state;
  const sec = (title, rows, empty) => h('div', {}, h('h3', {}, title), rows.length ? h('table', { class: 'inv' }, rows) : h('p', { class: 'muted' }, empty));
  const body = h('div', { class: 'col' },
    sec('Fabric rolls', st.fabrics.map(f => h('tr', {}, h('td', {}, swatch(swatchURL(f.type, f.color))), h('td', {}, fabricLabel(f)), h('td', {}, `${fabricById(f.type).width} × ${f.length.toFixed(2)} m`), h('td', { class: 'muted' }, `~${rollFreeArea(f).toFixed(2)} m² usable`))), 'No fabric.'),
    sec('Threads', st.threads.map(t => h('tr', {}, h('td', {}, swatch(t.color)), h('td', {}, threadLabel(t)), h('td', {}, `${t.length.toFixed(0)} m`))), 'No thread.'),
    sec('Herbs & minerals', Object.entries(st.ingredients).filter(([, n]) => n > 0).map(([id, n]) => { const i = INGREDIENTS.find(x => x.id === id); return h('tr', {}, h('td', {}, swatch(i.icon)), h('td', {}, i.name), h('td', {}, `× ${n}`)); }), 'None.'),
    sec('Dyes on the shelf', st.dyes.map(d => h('tr', {}, h('td', {}, swatch('rgb(' + d.rgb.map(v => Math.round(v * 255)).join(',') + ')')), h('td', {}, d.name), h('td', {}, `${d.dips} dips`))), 'None brewed yet.'),
    sec('Ribbons & trims', st.ribbons.map(r => h('tr', {}, h('td', {}, swatch(r.color)), h('td', {}, ribbonLabel(r)), h('td', {}, `${r.length.toFixed(1)} m`))), 'None.'),
    sec('Buttons', st.buttons.map(b => h('tr', {}, h('td', {}, swatch(b.color)), h('td', {}, buttonLabel(b)), h('td', {}, `× ${b.count}`))), 'None.'),
    sec('Saved designs', st.designs.map(d => h('tr', {}, h('td', {}, d.name), h('td', { class: 'muted' }, d.category))), 'None yet.'));
  modal('Inventory', body, { width: 640 });
}
