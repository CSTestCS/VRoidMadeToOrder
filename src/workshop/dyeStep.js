import { h, toast, swatch, promptBox } from '../util/dom.js';
import { INGREDIENTS, ingredientById, fabricById } from '../game/data.js';
import { hex, describeColor, fromHex } from '../util/color.js';
import { applyDyes } from '../garment/compose.js';
import { uid } from '../util/rand.js';

// Dye colour from pot contents (Beer–Lambert): transmittance per channel for a white cloth.
export function mixDye(contents) {
  let A = [0, 0, 0], units = 0, alum = 0, iron = 0, chalk = 0;
  for (const [id, n] of Object.entries(contents)) {
    if (!n) continue;
    const ing = ingredientById(id);
    if (ing.effect === 'brighten') alum += n;
    if (ing.effect === 'sadden') iron += n;
    if (ing.effect === 'dilute') chalk += n;
    if (!ing.effect || ing.effect === 'sadden') units += n;
    for (let k = 0; k < 3; k++) A[k] += ing.absorb[k] * n;
  }
  const strength = 0.55;
  A = A.map(a => a * strength);
  // alum mordant brightens: pushes channels away from their mean (more saturated) and fixes the dye
  const mean = (A[0] + A[1] + A[2]) / 3;
  if (alum) A = A.map(a => Math.max(0, a + (a - mean) * Math.min(1, alum * 0.25)));
  // iron saddens: pulls towards grey
  if (iron) { const m2 = (A[0] + A[1] + A[2]) / 3; A = A.map(a => a + (m2 - a) * Math.min(0.8, iron * 0.2)); }
  if (chalk) A = A.map(a => a * Math.pow(0.72, chalk));
  const T = A.map(a => Math.exp(-a));
  return { rgb: T, units, fast: alum > 0 };
}

// ---------------------------------------------------------------------------------------------
export class DyeStep {
  constructor(ws) { this.ws = ws; this.pot = {}; this.selDye = null; this.selPieces = new Set(); }
  get st() { return this.ws.game.state; }
  get g() { return this.ws.garment; }

  async enter() {
    const v = this.ws.game.shop.views().dye;
    this.ws.engine.controls.enabled = false;
    this.render();
    await this.ws.engine.flyTo(v.pos, v.target, 0.9);
  }
  async exit() {
    this.ws.engine.controls.enabled = true;
    this.ws.game.shop.setDyeColor([0.35, 0.15, 0.4]);
  }

  render() {
    const ws = this.ws, st = this.st, g = this.g;
    ws.left.innerHTML = ''; ws.right.innerHTML = ''; ws.right.classList.add('narrow');
    const mix = mixDye(this.pot);
    ws.game.shop.setDyeColor(mix.rgb);
    const ingRow = ing => {
      const have = st.ingredients[ing.id] || 0, inPot = this.pot[ing.id] || 0;
      return h('div', { class: 'row card', style: { padding: '4px 8px' } },
        h('span', { class: 'swatch', style: { background: ing.icon } }), h('span', { class: 'grow' }, ing.name, h('span', { class: 'muted' }, ` (${ing.kind})`)),
        h('span', { class: 'muted' }, `${have - inPot} left`),
        h('button', { class: 'small', disabled: !inPot, onclick: () => { this.pot[ing.id]--; this.render(); } }, '−'),
        h('b', {}, inPot),
        h('button', { class: 'small', disabled: inPot >= have, onclick: () => { this.pot[ing.id] = inPot + 1; this.render(); } }, '+'));
    };
    const owned = INGREDIENTS.filter(i => (st.ingredients[i.id] || 0) > 0);
    const left = h('div', { class: 'panel scroll col', style: { flex: 1 } },
      h('h3', {}, 'Dye station'),
      h('div', { class: 'muted' }, 'Add herbs and minerals to the pot. Alum brightens and fixes colours, iron dulls them, chalk dilutes. Brew a batch to dye with — batches are kept on your shelf.'),
      owned.length ? h('div', { class: 'col' }, owned.map(ingRow)) : h('p', { class: 'muted' }, 'You have no dye ingredients. Buy some from the catalog.'),
      h('div', { class: 'pot', style: { background: `radial-gradient(circle at 40% 35%, ${hex(mix.rgb.map(v => Math.min(1, v * 1.15)))}, ${hex(mix.rgb.map(v => v * 0.75))})` } }),
      h('div', { style: { textAlign: 'center' } }, mix.units ? `Colour on white cloth: ${describeColor(mix.rgb)}` : 'Clear water'),
      h('div', { class: 'row' },
        h('button', { onclick: () => { this.pot = {}; this.render(); } }, 'Empty pot'),
        h('button', { class: 'primary', disabled: !Object.values(this.pot).some(v => v), onclick: () => this.brew() }, 'Brew dye batch')),
      h('hr'),
      h('h4', {}, 'Dye shelf'),
      st.dyes.length ? h('div', { class: 'col' }, st.dyes.map(d => h('label', { class: 'card row', style: { cursor: 'pointer' } },
        h('input', { type: 'radio', name: 'dye', checked: this.selDye === d.id, onchange: () => { this.selDye = d.id; this.render(); } }),
        h('span', { class: 'swatch', style: { background: hex(d.rgb) } }), h('span', { class: 'grow' }, d.name), h('span', { class: 'muted' }, `${d.dips} dip(s)`),
        h('button', { class: 'small danger', title: 'Pour away', onclick: e => { e.preventDefault(); st.dyes.splice(st.dyes.indexOf(d), 1); this.render(); } }, '✕')))) : h('p', { class: 'muted' }, 'No dye batches yet.'),
      h('hr'),
      this.targetPanel(),
      h('hr'),
      h('button', { onclick: () => ws.setStep('finish') }, '← Back to workbench'));
    ws.left.appendChild(left);
  }

  targetPanel() {
    const g = this.g;
    if (!g || !g.pieces.length) return h('div', { class: 'muted' }, 'Nothing to dye yet.');
    const d = this.st.dyes.find(x => x.id === this.selDye);
    if (g.sewn) {
      return h('div', { class: 'col' }, h('h4', {}, 'Dip the garment'), h('div', { class: 'muted' }, 'The whole sewn garment goes in — stitches and embroidery take the dye too (depending on their fibre).'),
        h('button', { class: 'primary', disabled: !d || d.dips < 2, onclick: () => this.dip(null) }, 'Dip whole garment (2 dips)'));
    }
    const cut = g.pieces.filter(p => p.status === 'cut');
    return h('div', { class: 'col' }, h('h4', {}, 'Dip pattern pieces'),
      h('div', { class: 'pieces-list' }, cut.map(p => h('label', { class: 'card', style: { padding: '2px 6px' } },
        h('input', { type: 'checkbox', checked: this.selPieces.has(p.id), onchange: e => { e.target.checked ? this.selPieces.add(p.id) : this.selPieces.delete(p.id); this.render(); } }),
        ` ${p.name} `, h('span', { class: 'swatch', style: { background: swatchCSS(p) } })))),
      h('div', { class: 'row' }, h('button', { class: 'small', onclick: () => { cut.forEach(p => this.selPieces.add(p.id)); this.render(); } }, 'Select all'),
        h('button', { class: 'primary', disabled: !d || !this.selPieces.size || d.dips < 1, onclick: () => this.dip([...this.selPieces]) }, `Dip ${this.selPieces.size} piece(s)`)));
  }

  async brew() {
    const mix = mixDye(this.pot);
    const name = await promptBox('Brew dye', 'Name this dye:', describeColor(mix.rgb).replace(/^./, c => c.toUpperCase()) + ' dye');
    if (name === null) return;
    for (const [id, n] of Object.entries(this.pot)) { this.st.ingredients[id] -= n; if (this.st.ingredients[id] <= 0) delete this.st.ingredients[id]; }
    const units = Object.values(this.pot).reduce((a, b) => a + b, 0);
    const dye = { id: uid(), name, rgb: mix.rgb, dips: 2 + Math.min(4, Math.ceil(units / 2)), recipe: { ...this.pot } };
    this.st.dyes.push(dye);
    this.selDye = dye.id;
    this.pot = {};
    this.ws.spend(10);
    toast(`Brewed "${name}" (${dye.dips} dips)`, 'good');
    this.render();
  }

  dip(pieceIds) {
    const g = this.g, d = this.st.dyes.find(x => x.id === this.selDye);
    if (!d) return;
    const entry = { rgb: d.rgb.slice(), name: d.name };
    if (!pieceIds) {
      d.dips -= 2;
      for (const p of g.pieces) p.dyes.push(entry);
      g.stitchDyes.push(entry);
      for (const dec of g.decals) (dec.dyes = dec.dyes || []).push(entry);
    } else {
      d.dips -= 1;
      for (const p of g.pieces) if (pieceIds.includes(p.id)) p.dyes.push(entry);
    }
    if (d.dips <= 0) { this.st.dyes.splice(this.st.dyes.indexOf(d), 1); this.selDye = null; }
    this.ws.spend(15);
    this.ws.busy('Dyeing…', () => { g.refreshMaterial(); toast('Dyed!', 'good'); this.render(); });
  }
}

function swatchCSS(p) {
  if (!p.place) return '#ccc';
  const f = fabricById(p.place.type);
  return hex(applyDyes(fromHex(p.place.color), p.dyes, f.dye));
}
