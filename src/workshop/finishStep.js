import * as THREE from 'three';
import { h, toast, sliderRow, swatch, confirmBox } from '../util/dom.js';
import { MASK_RES } from '../garment/bake.js';
import { OUT } from '../garment/compose.js';
import { seamLengthM, pieceAt } from '../garment/patterns.js';
import { threadById, ribbonById, buttonById, EMBROIDERY_MOTIFS, BORDER_STYLES, fabricById } from '../game/data.js';
import { threadLabel, ribbonLabel, buttonLabel, CELL } from '../game/state.js';
import { swatchURL } from '../garment/fabricTex.js';

// ---------------------------------------------------------------------------------------------
// Workbench: sew the pieces with a thread (auto stitches + seams), rip seams, go dye, decorate
// with embroidery / trims / pockets / buttons (all texture decals), then deliver.
// ---------------------------------------------------------------------------------------------
export class FinishStep {
  constructor(ws) {
    this.ws = ws;
    this.threadId = null;
    this.tool = null;
    this.opt = { motif: 'flower', motifSize: 0.05, rot: 0, border: 'running', borderSize: 0.012, trimW: 0.015, trimSource: null, pocket: 'square', pocketSize: 0.12, buttonSize: 0.018, buttonId: null, edge: 'click' };
  }
  get g() { return this.ws.garment; }
  get st() { return this.ws.game.state; }

  enter() {
    this.ws.customer.anim.play('pose');
    this._down = e => this.onCanvasClick(e);
    this.ws.engine.canvas.addEventListener('pointerdown', this._down);
    if (!this.threadId && this.st.threads.length) this.threadId = this.st.threads[0].id;
    this.render();
  }
  exit() { this.ws.engine.canvas.removeEventListener('pointerdown', this._down); this.setTool(null); }

  setTool(t) {
    this.tool = t;
    const oc = this.ws.engine.controls;
    oc.mouseButtons.LEFT = t ? -1 : THREE.MOUSE.ROTATE;
    oc.mouseButtons.RIGHT = t ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
    this.ws.engine.canvas.style.cursor = t ? 'crosshair' : '';
  }

  render() {
    const ws = this.ws, g = this.g, st = this.st;
    ws.left.innerHTML = ''; ws.right.innerHTML = ''; ws.right.classList.remove('narrow');
    const threadList = h('div', { class: 'col' }, st.threads.length ? st.threads.map(t => h('label', { class: 'card row', style: { cursor: 'pointer' } },
      h('input', { type: 'radio', name: 'thr', checked: t.id === this.threadId, onchange: () => { this.threadId = t.id; this.render(); } }),
      swatch(t.color), h('span', { class: 'grow' }, threadLabel(t)), h('span', { class: 'muted' }, `${t.length.toFixed(0)} m`))) : h('p', { class: 'muted' }, 'No thread! Buy some in the catalog.'));
    const need = this.sewThreadNeed();
    const sewing = h('div', { class: 'col' },
      h('h3', {}, '3 · Sew & finish'),
      g.sewn ? h('div', { class: 'card' }, h('b', {}, '✔ Sewn'), ` with ${threadLabel(g.thread)} `, swatch(g.thread.color)) : h('div', { class: 'muted' }, `${g.pieces.length} pieces ready. Sewing joins every shared UV edge and every split you made, and topstitches the outline.`),
      h('h4', {}, 'Thread'), threadList,
      h('div', { class: 'row' },
        h('button', { class: 'primary', disabled: g.sewn || !this.threadId, onclick: () => this.sew() }, `🧵 Sew (${need.toFixed(0)} m thread)`),
        h('button', { disabled: !g.sewn, onclick: () => this.rip() }, '✂ Rip seams'),
        h('button', { onclick: () => ws.setStep('dye') }, '🎨 Dye station')),
      g.sewn ? null : h('div', { class: 'muted' }, 'Tip: dyeing before sewing leaves the stitches their own colour; dyeing after sewing dyes the thread too.'));
    const deco = g.sewn ? this.decoPanel() : h('div', { class: 'muted' }, 'Sew the garment to unlock embroidery, trims, pockets and buttons.');
    const left = h('div', { class: 'panel scroll col', style: { flex: 1 } }, sewing, h('hr'), deco, h('hr'),
      h('div', { class: 'row' },
        h('button', { onclick: () => ws.setStep('cut'), disabled: g.sewn }, '← Cutting'),
        h('button', { class: 'primary', disabled: !g.sewn, onclick: () => ws.deliver() }, '🎁 Give to customer')));
    ws.left.appendChild(left);
    ws.right.appendChild(this.texturePanel());
  }

  sewThreadNeed() { return seamLengthM(this.g.template, this.g.pieces, this.g.cutLines) * 2.2 + 1; }

  sew() {
    const t = this.st.threads.find(x => x.id === this.threadId);
    const need = this.sewThreadNeed();
    if (!t || t.length < need) { toast(`Not enough thread: need ${need.toFixed(0)} m.`, 'bad'); return; }
    t.length -= need;
    if (t.length <= 0.5) this.st.threads.splice(this.st.threads.indexOf(t), 1);
    const g = this.g;
    g.sewn = true; g.thread = { type: t.type, color: t.color }; g.stitchDyes = [];
    this.ws.spend(20 + need * 1.5);
    this.ws.busy('Sewing…', () => { g.refreshMaterial(); toast('Sewn together!', 'good'); this.render(); });
  }

  async rip() {
    if (!(await confirmBox('Rip seams', 'Unpick all seams? The thread is lost, but the pieces (and their dyes) are kept. Decorations stay where they are.', 'Rip seams'))) return;
    const g = this.g;
    g.sewn = false; g.thread = null; g.stitchDyes = [];
    this.ws.spend(15);
    this.ws.busy('Unpicking…', () => { g.refreshMaterial(); this.render(); });
  }

  // ------------------------------------------------------------------ decorations
  decoPanel() {
    const o = this.opt, st = this.st;
    const tb = (id, label) => h('button', { class: 'small' + (this.tool === id ? ' active' : ''), onclick: () => { this.setTool(this.tool === id ? null : id); this.render(); } }, label);
    const sel = (opts, val, on) => h('select', { onchange: e => { on(e.target.value); } }, opts.map(x => h('option', { value: x.id, selected: x.id === val }, x.name)));
    const ribbonOpts = [...st.ribbons.map(r => ({ id: 'r:' + r.id, name: `${ribbonLabel(r)} (${r.length.toFixed(1)} m)` })), ...st.fabrics.map(f => ({ id: 'f:' + f.id, name: `Strip of ${fabricById(f.type).name}` }))];
    if (!o.trimSource && ribbonOpts.length) o.trimSource = ribbonOpts[0].id;
    if (!o.buttonId && st.buttons.length) o.buttonId = st.buttons[0].id;
    const panel = h('div', { class: 'col' },
      h('h4', {}, 'Decorate'),
      h('div', { class: 'muted' }, 'Pick a tool, then click on the garment (3D) or on the texture view. Embroidery uses the selected thread.'),
      h('div', { class: 'row' }, tb('motif', '✿ Embroidery'), tb('border', '〰 Border stitch'), tb('trim', '▭ Trim'), tb('pocket', '▢ Pocket'), tb('button', '● Button')),
      this.tool === 'motif' ? h('div', { class: 'card col' }, h('div', { class: 'row' }, 'Motif', sel(EMBROIDERY_MOTIFS, o.motif, v => { o.motif = v; })),
        sliderRow('Size (cm)', { min: 1, max: 30, step: 0.5, value: o.motifSize * 100, onInput: v => { o.motifSize = v / 100; } }),
        sliderRow('Rotation (°)', { min: -180, max: 180, step: 5, value: o.rot, onInput: v => { o.rot = v; } })) : null,
      this.tool === 'border' ? h('div', { class: 'card col' }, h('div', { class: 'row' }, 'Stitch', sel(BORDER_STYLES, o.border, v => { o.border = v; })),
        sliderRow('Stitch size (cm)', { min: 0.4, max: 4, step: 0.1, value: o.borderSize * 100, onInput: v => { o.borderSize = v / 100; } }),
        this.edgeChoice()) : null,
      this.tool === 'trim' ? h('div', { class: 'card col' }, h('div', { class: 'row' }, 'Material', ribbonOpts.length ? sel(ribbonOpts, o.trimSource, v => { o.trimSource = v; }) : h('span', { class: 'muted' }, 'no ribbon or fabric')),
        sliderRow('Width (cm)', { min: 0.5, max: 8, step: 0.25, value: o.trimW * 100, onInput: v => { o.trimW = v / 100; } }), this.edgeChoice()) : null,
      this.tool === 'pocket' ? h('div', { class: 'card col' }, h('div', { class: 'row' }, 'Shape', sel([{ id: 'square', name: 'Patch' }, { id: 'round', name: 'Rounded' }, { id: 'flap', name: 'Angled' }], o.pocket, v => { o.pocket = v; })),
        sliderRow('Size (cm)', { min: 4, max: 30, step: 0.5, value: o.pocketSize * 100, onInput: v => { o.pocketSize = v / 100; } })) : null,
      this.tool === 'button' ? h('div', { class: 'card col' }, h('div', { class: 'row' }, 'Buttons', st.buttons.length ? sel(st.buttons.map(b => ({ id: b.id, name: `${buttonLabel(b)} ×${b.count}` })), o.buttonId, v => { o.buttonId = v; }) : h('span', { class: 'muted' }, 'none left')),
        sliderRow('Size (mm)', { min: 6, max: 50, step: 1, value: o.buttonSize * 1000, onInput: v => { o.buttonSize = v / 1000; } })) : null,
      h('div', { class: 'row' }, h('button', { class: 'small', disabled: !this.g.decals.length, onclick: () => { this.g.decals.pop(); this.ws.busy('Unpicking…', () => { this.g.refreshMaterial(); this.render(); }); } }, '↶ Remove last decoration'),
        h('span', { class: 'muted' }, `${this.g.decals.length} decoration(s)`)));
    return panel;
  }

  edgeChoice() {
    const o = this.opt;
    return h('div', { class: 'row' },
      h('label', {}, h('input', { type: 'radio', name: 'edge', checked: o.edge === 'click', onchange: () => { o.edge = 'click'; } }), ' clicked edge'),
      h('label', {}, h('input', { type: 'radio', name: 'edge', checked: o.edge === 'all', onchange: () => { o.edge = 'all'; } }), ' all open edges'),
      o.edge === 'all' ? h('button', { class: 'small', onclick: () => this.place(null) }, 'Apply to all edges') : null);
  }

  texturePanel() {
    const box = h('div', { class: 'uvbox', style: { width: '100%', aspectRatio: '1 / 1' } });
    const c = h('canvas', { width: 1024, height: 1024 });
    box.appendChild(c);
    const draw = () => {
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#26201a'; ctx.fillRect(0, 0, 1024, 1024);
      for (let y = 0; y < 1024; y += 32) for (let x = (y / 32) % 2 ? 32 : 0; x < 1024; x += 64) { ctx.fillStyle = '#2e2720'; ctx.fillRect(x, y, 32, 32); }
      if (this.g.maps) ctx.drawImage(this.g.maps.albedo, 0, 0, 1024, 1024);
    };
    draw();
    c.addEventListener('pointerdown', e => {
      if (!this.tool) return;
      const r = c.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width * MASK_RES, y = (e.clientY - r.top) / r.height * MASK_RES;
      this.place([x, y]);
    });
    return h('div', { class: 'panel col' }, h('b', {}, 'Garment texture (UV)'), box,
      h('div', { class: 'muted' }, `Final textures are ${OUT}×${OUT} and are exported as PNG when you hand the item over.`));
  }

  onCanvasClick(e) {
    if (!this.tool || e.button !== 0) return;
    const hit = this.ws.raycastGarment(e);
    if (!hit || !hit.uv) return;
    this.place([hit.uv.x * MASK_RES, hit.uv.y * MASK_RES]);
  }

  place(pt) {
    const g = this.g, o = this.opt, st = this.st;
    const pieces = g.pieces;
    if (pt && !pieceAt(pieces, pt[0], pt[1]) && !['border', 'trim'].includes(this.tool)) { toast('Click on the fabric.'); return; }
    const thread = st.threads.find(t => t.id === this.threadId);
    const piece = pt ? (pieceAt(pieces, pt[0], pt[1]) || pieces[0]) : pieces[0];
    const perimM = (o.edge === 'all' || !pt) ? pieces.reduce((s, p) => s + 2 * (p.widthM + p.heightM) * 0.6, 0) : 2 * (piece.widthM + piece.heightM) * 0.5;
    let d = null, minutes = 5;
    switch (this.tool) {
      case 'motif': {
        const use = Math.max(0.5, o.motifSize * o.motifSize * 900);
        if (!thread || thread.length < use) { toast(`Need ${use.toFixed(1)} m of thread.`, 'bad'); return; }
        thread.length -= use;
        d = { kind: 'motif', x: pt[0], y: pt[1], sizeM: o.motifSize, rot: THREE.MathUtils.degToRad(o.rot), motif: o.motif, thread: { type: thread.type, color: thread.color }, dyes: [] };
        minutes = 8 + o.motifSize * 200; break;
      }
      case 'border': {
        const use = perimM * 2.5;
        if (!thread || thread.length < use) { toast(`Need ${use.toFixed(1)} m of thread.`, 'bad'); return; }
        thread.length -= use;
        d = { kind: 'border', seed: o.edge === 'all' ? null : pt, style: o.border, sizeM: o.borderSize, offsetM: o.borderSize * 0.9 + 0.004, thread: { type: thread.type, color: thread.color }, dyes: [] };
        minutes = 10 + perimM * 8; break;
      }
      case 'trim': {
        if (!o.trimSource) { toast('No trim material.', 'bad'); return; }
        const [kind, id] = o.trimSource.split(':');
        if (kind === 'r') {
          const r = st.ribbons.find(x => x.id === id);
          if (!r || r.length < perimM) { toast(`Need ${perimM.toFixed(1)} m of ribbon.`, 'bad'); return; }
          r.length -= perimM; if (r.length < 0.05) st.ribbons.splice(st.ribbons.indexOf(r), 1);
          d = { kind: 'trim', seed: o.edge === 'all' ? null : pt, widthM: o.trimW, ribbon: { type: r.type, color: r.color }, dyes: [] };
        } else {
          const f = st.fabrics.find(x => x.id === id);
          const rows = Math.ceil((perimM * o.trimW * 2 / f.width) / CELL) + 1;
          if (!f || f.rows < rows) { toast('Not enough of that fabric for a strip.', 'bad'); return; }
          f.holes = f.holes.slice(rows * f.cols); f.rows -= rows; f.length = f.rows * CELL;
          if (f.rows <= 0) st.fabrics.splice(st.fabrics.indexOf(f), 1);
          d = { kind: 'trim', seed: o.edge === 'all' ? null : pt, widthM: o.trimW, ribbon: { type: 'tape', color: f.color, fabric: f.type }, dyes: [] };
        }
        minutes = 10 + perimM * 6; break;
      }
      case 'pocket':
        d = { kind: 'pocket', x: pt[0], y: pt[1], sizeM: o.pocketSize, shape: o.pocket, dyes: [] }; minutes = 20; break;
      case 'button': {
        const b = st.buttons.find(x => x.id === o.buttonId);
        if (!b || b.count < 1) { toast('No buttons left.', 'bad'); return; }
        b.count--; if (!b.count) st.buttons.splice(st.buttons.indexOf(b), 1);
        d = { kind: 'button', x: pt[0], y: pt[1], sizeM: o.buttonSize, button: { type: b.type, color: b.color }, dyes: [] }; minutes = 4; break;
      }
    }
    if (!d) return;
    d.quality = this.tool === 'button' ? buttonById(d.button.type).quality : d.thread ? threadById(d.thread.type).quality : d.ribbon ? (ribbonById(d.ribbon.type)?.quality || 0.3) : 0.3;
    g.decals.push(d);
    this.ws.spend(minutes);
    this.ws.busy('Stitching…', () => { g.refreshMaterial(); this.render(); });
  }
}

export { swatchURL };
