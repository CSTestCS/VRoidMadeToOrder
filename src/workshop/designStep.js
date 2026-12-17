import * as THREE from 'three';
import { h, toast, sliderRow, promptBox, confirmBox } from '../util/dom.js';
import { MASK_RES } from '../garment/bake.js';
import { islandMap } from '../garment/patterns.js';
import { Garment } from './garment.js';
import { uid } from '../util/rand.js';
import { CATEGORY_LABEL } from './labels.js';

// ---------------------------------------------------------------------------------------------
// Design step: choose a template (built-in, imported or one of your saved designs), shape it with
// shape keys, and mask it on the hologram / UV layout. Finishing adds it to your template list.
// ---------------------------------------------------------------------------------------------

const NECKLINES = ['V-neck', 'Scoop', 'Square', 'Sweetheart', 'Boat', 'Keyhole', 'Halter', 'Off-shoulder'];

export class DesignStep {
  constructor(ws) {
    this.ws = ws;
    this.tool = 'orbit';
    this.brush = 0.035;
    this.uvBrush = 14;
    this.frontOnly = true;
    this.mirror = true;
    this.showAll = false;
    this.preset = { neck: 'V-neck', depth: 0.12, width: 0.075, back: false, crop: 0.0, tilt: 0, cropBelow: true, sleeve: 0.5, leg: 0.5, slitSide: 'left', slitH: 0.25, slitW: 0.04 };
  }

  get g() { return this.ws.garment; }

  enter() {
    const ws = this.ws;
    ws.customer.anim.play('pose');
    this.overlay = h('canvas', { style: { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: 5 } });
    this.overlay.width = innerWidth; this.overlay.height = innerHeight;
    document.body.appendChild(this.overlay);
    this._onDown = e => this.pointerDown(e);
    this._onMove = e => this.pointerMove(e);
    this._onUp = e => this.pointerUp(e);
    const c = ws.engine.canvas;
    c.addEventListener('pointerdown', this._onDown);
    window.addEventListener('pointermove', this._onMove);
    window.addEventListener('pointerup', this._onUp);
    this._key = e => {
      if (e.target.tagName === 'INPUT') return;
      if (e.ctrlKey && e.key === 'z') { this.g && this.g.doUndo(); }
      if (e.ctrlKey && e.key === 'y') { this.g && this.g.doRedo(); }
    };
    window.addEventListener('keydown', this._key);
    this.planeHelper = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), new THREE.MeshBasicMaterial({ color: 0xff5566, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
    this.planeHelper.visible = false;
    ws.engine.scene.add(this.planeHelper);
    this.render();
  }

  exit() {
    const c = this.ws.engine.canvas;
    c.removeEventListener('pointerdown', this._onDown);
    window.removeEventListener('pointermove', this._onMove);
    window.removeEventListener('pointerup', this._onUp);
    window.removeEventListener('keydown', this._key);
    this.overlay.remove();
    this.planeHelper.removeFromParent();
    this.setTool('orbit');
  }

  // ------------------------------------------------------------------ UI
  render() {
    const ws = this.ws;
    ws.left.innerHTML = ''; ws.right.innerHTML = '';
    ws.right.classList.remove('narrow');
    const left = h('div', { class: 'panel scroll', style: { flex: 1 } });
    left.appendChild(this.templateList());
    if (this.g) {
      left.appendChild(h('hr'));
      left.appendChild(this.toolPanel());
      left.appendChild(h('hr'));
      left.appendChild(this.presetPanel());
      left.appendChild(h('hr'));
      left.appendChild(this.morphPanel());
    }
    ws.left.appendChild(left);
    if (this.g) {
      ws.right.appendChild(this.uvPanel());
      const cov = this.g.coverage();
      ws.right.appendChild(h('div', { class: 'panel' },
        h('div', { class: 'row' },
          h('div', { class: 'grow' }, h('b', {}, this.g.template.displayName || this.g.template.name), h('div', { class: 'muted' }, `Visible surface ≈ ${(cov.visible).toFixed(2)} m² of ${(cov.full).toFixed(2)} m²`)),
          h('button', { class: 'primary', onclick: () => this.finish() }, 'Finish design →'))));
    } else {
      ws.right.classList.add('narrow');
      ws.right.appendChild(h('div', { class: 'panel' }, h('h3', {}, 'Pick a base'), h('p', { class: 'muted' }, 'Choose a template on the left. It appears as a hologram on your customer, ready to be shaped and masked.')));
    }
  }

  templateList() {
    const ws = this.ws, req = ws.request;
    const want = req.category;
    const lib = ws.game.templates.list;
    const designs = ws.game.state.designs;
    const ok = t => this.showAll || t.category === want || (want === 'top' && t.category === 'outer') || (want === 'outer' && t.category === 'top');
    const card = (label, sub, cat, onclick, sel, extra) => h('div', { class: 'card' + (sel ? ' selected' : ''), style: { cursor: 'pointer' }, onclick },
      h('div', { class: 'row' }, h('b', { class: 'grow' }, label), h('span', { class: 'tag' }, CATEGORY_LABEL[cat] || cat), extra), sub ? h('div', { class: 'muted' }, sub) : null);
    const cur = this.g && this.g.template;
    const list = h('div', { class: 'col' });
    const mine = designs.filter(d => ok({ category: d.category }));
    if (mine.length) {
      list.appendChild(h('h4', {}, 'My designs'));
      for (const d of mine) list.appendChild(card(d.name, 'based on ' + (ws.game.templates.byId(d.templateId)?.displayName || '?'), d.category, () => this.chooseDesign(d), this.g && this.g.designId === d.id,
        h('button', { class: 'small danger', title: 'Delete design', onclick: async e => { e.stopPropagation(); if (await confirmBox('Delete design', `Delete "${d.name}"?`, 'Delete')) { designs.splice(designs.indexOf(d), 1); this.render(); } } }, '✕')));
    }
    list.appendChild(h('h4', {}, 'Templates'));
    for (const t of lib.filter(ok)) list.appendChild(card(t.displayName || t.name, t.source === 'builtin' ? 'VRoid base' : 'imported', t.category, () => this.chooseTemplate(t), cur === t && !this.g.designId));
    return h('div', {},
      h('div', { class: 'row' }, h('h3', { class: 'grow' }, '1 · Design'), h('label', {}, h('input', { type: 'checkbox', checked: this.showAll, onchange: e => { this.showAll = e.target.checked; this.render(); } }), ' show all types')),
      h('div', { class: 'muted' }, `Request: ${CATEGORY_LABEL[want]}. Templates can be imported from the main menu or here.`),
      h('div', { class: 'row', style: { margin: '6px 0' } }, h('button', { class: 'small', onclick: () => ws.game.importTemplatesFlow().then(() => this.render()) }, '+ Import template (.vrm)'), h('button', { class: 'small', onclick: () => ws.game.importShapeKeysFlow().then(() => this.render()) }, '+ Shape keys (.json)')),
      list);
  }

  async chooseTemplate(t, keep) {
    const ws = this.ws;
    if (this.g && this.g.undo.length && !keep && !(await confirmBox('Switch template', 'Discard the current design?', 'Switch'))) return;
    if (this.g) this.g.dispose();
    ws.garment = new Garment(t, ws.customer);
    ws.garment.onMaskChange = () => this.drawUV();
    ws.spend(1);
    this.render();
  }

  async chooseDesign(d) {
    const t = this.ws.game.templates.byId(d.templateId);
    if (!t) { toast('The template for this design is missing.', 'bad'); return; }
    await this.chooseTemplate(t);
    const g = this.g;
    g.designId = d.id;
    for (const [k, v] of Object.entries(d.morphs || {})) g.setMorph(k, v);
    await g.loadMaskFromDataURL(d.mask);
    g.undo.length = 0;
    this.render();
  }

  toolPanel() {
    const tb = (id, label, title) => h('button', { class: 'small' + (this.tool === id ? ' active' : ''), title, onclick: () => { this.setTool(this.tool === id ? 'orbit' : id); this.render(); } }, label);
    return h('div', { class: 'col tools' },
      h('h4', {}, 'Mask tools'),
      h('div', { class: 'muted' }, 'Left-drag on the hologram to edit, right-drag to orbit. Ctrl+Z / Ctrl+Y undo / redo.'),
      h('div', { class: 'row' }, tb('orbit', '🖐 Orbit'), tb('brushCut', '✂ Brush cut'), tb('brushRestore', '✚ Brush restore'), tb('lassoCut', '⬠ Lasso cut'), tb('lassoRestore', '⬠ Lasso restore')),
      sliderRow('Brush size (cm)', { min: 0.5, max: 15, step: 0.5, value: this.brush * 100, onInput: v => { this.brush = v / 100; } }),
      h('div', { class: 'row' },
        h('label', {}, h('input', { type: 'checkbox', checked: this.mirror, onchange: e => { this.mirror = e.target.checked; } }), ' mirror left/right'),
        h('label', {}, h('input', { type: 'checkbox', checked: this.frontOnly, onchange: e => { this.frontOnly = e.target.checked; } }), ' lasso: front layer only')),
      h('div', { class: 'row' },
        h('button', { class: 'small', onclick: () => this.g.doUndo() }, '↶ Undo'), h('button', { class: 'small', onclick: () => this.g.doRedo() }, '↷ Redo'),
        h('button', { class: 'small', onclick: () => this.g.resetMask() }, 'Reset mask'),
        h('label', {}, h('input', { type: 'checkbox', checked: true, onchange: e => { this.g.holoMat.uniforms.uShowCut.value = e.target.checked ? 1 : 0; } }), ' show cut parts')));
  }

  presetPanel() {
    const P = this.preset;
    const sel = (opts, val, on) => h('select', { onchange: e => on(e.target.value) }, opts.map(o => h('option', { value: o, selected: o === val }, o)));
    const cat = this.g.template.category;
    const hasArms = this.g.template.morphs.some(m => m.name === 'Sleeve length');
    const hasLegs = cat === 'bottom' || cat === 'dress';
    return h('div', { class: 'col' },
      h('h4', {}, 'Shape cuts'),
      h('div', { class: 'card col' },
        h('div', { class: 'row' }, h('b', {}, 'Neckline'), sel(NECKLINES, P.neck, v => { P.neck = v; }), h('label', {}, h('input', { type: 'checkbox', checked: P.back, onchange: e => { P.back = e.target.checked; } }), ' on the back')),
        sliderRow('Depth (cm)', { min: 2, max: 45, step: 1, value: P.depth * 100, onInput: v => { P.depth = v / 100; } }),
        sliderRow('Width (cm)', { min: 3, max: 25, step: 0.5, value: P.width * 100, onInput: v => { P.width = v / 100; } }),
        h('button', { class: 'small', onclick: () => this.applyNeckline() }, 'Cut neckline')),
      h('div', { class: 'card col' },
        h('div', { class: 'row' }, h('b', {}, 'Crop / hem line'), h('label', {}, h('input', { type: 'checkbox', checked: P.cropBelow, onchange: e => { P.cropBelow = e.target.checked; this.previewCrop(); } }), ' remove below')),
        sliderRow('Height (cm from hips)', { min: -110, max: 60, step: 1, value: P.crop * 100, onInput: v => { P.crop = v / 100; this.previewCrop(); } }),
        sliderRow('Tilt (°)', { min: -45, max: 45, step: 1, value: P.tilt, onInput: v => { P.tilt = v; this.previewCrop(); } }),
        h('div', { class: 'row' }, h('button', { class: 'small', onclick: () => this.previewCrop(true) }, 'Show line'), h('button', { class: 'small', onclick: () => this.applyCrop() }, 'Cut along line'))),
      hasArms ? h('div', { class: 'card col' }, h('b', {}, 'Sleeves'),
        sliderRow('Length (% of arm)', { min: 0, max: 100, step: 1, value: P.sleeve * 100, onInput: v => { P.sleeve = v / 100; } }),
        h('div', { class: 'row' }, h('button', { class: 'small', onclick: () => this.applyLimb('arm', 'both') }, 'Shorten both'), h('button', { class: 'small', onclick: () => this.applyLimb('arm', 'L') }, 'Left only'), h('button', { class: 'small', onclick: () => this.applyLimb('arm', 'R') }, 'Right only'))) : null,
      hasLegs ? h('div', { class: 'card col' }, h('b', {}, 'Legs (pants)'),
        sliderRow('Length (% of leg)', { min: 0, max: 100, step: 1, value: P.leg * 100, onInput: v => { P.leg = v / 100; } }),
        h('div', { class: 'row' }, h('button', { class: 'small', onclick: () => this.applyLimb('leg', 'both') }, 'Shorten both'), h('button', { class: 'small', onclick: () => this.applyLimb('leg', 'L') }, 'Left'), h('button', { class: 'small', onclick: () => this.applyLimb('leg', 'R') }, 'Right'))) : null,
      h('div', { class: 'card col' },
        h('div', { class: 'row' }, h('b', {}, 'Slit'), sel(['left', 'right', 'front', 'back', 'front-left', 'front-right'], P.slitSide, v => { P.slitSide = v; })),
        sliderRow('Height (cm)', { min: 3, max: 90, step: 1, value: P.slitH * 100, onInput: v => { P.slitH = v / 100; } }),
        sliderRow('Opening (cm)', { min: 0.5, max: 20, step: 0.5, value: P.slitW * 100, onInput: v => { P.slitW = v / 100; } }),
        h('button', { class: 'small', onclick: () => this.applySlit() }, 'Cut slit')));
  }

  morphPanel() {
    const g = this.g;
    const rows = g.template.morphs.map(m => sliderRow(m.name + (m.imported ? ' ★' : ''), {
      min: -1, max: 2, step: 0.01, value: g.morphs[m.name] || 0, unbounded: true, fmt: v => Math.round(v * 100) / 100,
      onInput: v => { g.setMorph(m.name, v); },
    }));
    return h('div', { class: 'col' },
      h('h4', {}, 'Shape keys'),
      h('div', { class: 'muted' }, 'Drag the sliders or type any number (beyond −1…2 for extreme shapes). ★ = imported VRoid shape key.'),
      ...rows,
      h('button', { class: 'small', onclick: () => { for (const m of g.template.morphs) g.setMorph(m.name, m.def || 0); this.render(); } }, 'Reset shape keys'));
  }

  // ------------------------------------------------------------------ UV editor
  uvPanel() {
    const box = h('div', { class: 'uvbox', style: { width: '100%', aspectRatio: '1 / 1' } });
    const c = h('canvas', { width: 1024, height: 1024 });
    box.appendChild(c);
    this.uvCanvas = c;
    this.uvView = this.uvView || { zoom: 1, ox: 0, oy: 0 };
    const tb = (id, label) => h('button', { class: 'small' + (this.tool === id ? ' active' : ''), onclick: () => { this.setTool(this.tool === id ? 'orbit' : id); this.render(); } }, label);
    const panel = h('div', { class: 'panel col' },
      h('div', { class: 'row' }, h('b', { class: 'grow' }, 'UV layout'), tb('uvBrushCut', '✂ Paint cut'), tb('uvBrushRestore', '✚ Paint restore'), tb('uvLassoCut', '⬠ Lasso cut'), tb('uvLassoRestore', '⬠ Lasso restore'),
        h('button', { class: 'small', title: 'Reset view', onclick: () => { this.uvView = { zoom: 1, ox: 0, oy: 0 }; this.drawUV(); } }, '⟲')),
      sliderRow('UV brush (px)', { min: 2, max: 80, step: 1, value: this.uvBrush, onInput: v => { this.uvBrush = v; } }),
      box,
      h('div', { class: 'muted' }, 'Wheel: zoom · right-drag: pan. Red = cut away. Outlines are UV islands; every visible island part becomes a pattern piece.'));
    this.bindUV(c);
    requestAnimationFrame(() => this.drawUV());
    return panel;
  }

  uvBackground() {
    const t = this.g.template;
    if (t._uvBg) return t._uvBg;
    const c = document.createElement('canvas'); c.width = c.height = MASK_RES;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#18242c'; ctx.fillRect(0, 0, MASK_RES, MASK_RES);
    // island fill (tinted per island) so the layout reads clearly
    const map = islandMap(t);
    const id = ctx.getImageData(0, 0, MASK_RES, MASK_RES);
    for (let i = 0; i < map.length; i++) if (map[i]) { const hue = (map[i] * 0.618) % 1; id.data[i * 4] = 60 + 60 * Math.sin(hue * 6.28); id.data[i * 4 + 1] = 90 + 50 * Math.sin(hue * 6.28 + 2); id.data[i * 4 + 2] = 110 + 50 * Math.sin(hue * 6.28 + 4); }
    ctx.putImageData(id, 0, 0);
    if (t.refImage) { ctx.globalAlpha = 0.45; ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(t.refImage, 0, 0, MASK_RES, MASK_RES); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; }
    ctx.strokeStyle = 'rgba(200,235,255,0.35)'; ctx.lineWidth = 0.6;
    const U = t.uvs, I = t.indices;
    ctx.beginPath();
    for (let k = 0; k < I.length; k += 3) {
      const a = I[k], b = I[k + 1], cc = I[k + 2];
      ctx.moveTo(U[a * 2] * MASK_RES, U[a * 2 + 1] * MASK_RES); ctx.lineTo(U[b * 2] * MASK_RES, U[b * 2 + 1] * MASK_RES); ctx.lineTo(U[cc * 2] * MASK_RES, U[cc * 2 + 1] * MASK_RES); ctx.closePath();
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,220,120,0.9)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const s of t.seams) { ctx.moveTo(s.a[0] * MASK_RES, s.a[1] * MASK_RES); ctx.lineTo(s.a[2] * MASK_RES, s.a[3] * MASK_RES); }
    ctx.stroke();
    t._uvBg = c;
    return c;
  }

  drawUV() {
    const c = this.uvCanvas; if (!c || !this.g || !c.isConnected) return;
    const ctx = c.getContext('2d');
    const v = this.uvView;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0d151a'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.setTransform(v.zoom, 0, 0, v.zoom, v.ox, v.oy);
    ctx.drawImage(this.uvBackground(), 0, 0);
    // cut overlay
    if (!this._cutC) { this._cutC = document.createElement('canvas'); this._cutC.width = this._cutC.height = MASK_RES; }
    const cc = this._cutC.getContext('2d');
    const id = cc.createImageData(MASK_RES, MASK_RES);
    const map = islandMap(this.g.template);
    const m = this.g.mask;
    for (let i = 0; i < m.length; i++) if (!m[i] && map[i]) { id.data[i * 4] = 230; id.data[i * 4 + 1] = 40; id.data[i * 4 + 2] = 60; id.data[i * 4 + 3] = 190; }
    cc.putImageData(id, 0, 0);
    ctx.drawImage(this._cutC, 0, 0);
    if (this.uvLasso && this.uvLasso.length > 1) {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 / v.zoom; ctx.setLineDash([6 / v.zoom, 4 / v.zoom]);
      ctx.beginPath(); this.uvLasso.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  bindUV(c) {
    const toUV = e => {
      const r = c.getBoundingClientRect();
      const sx = (e.clientX - r.left) / r.width * c.width, sy = (e.clientY - r.top) / r.height * c.height;
      const v = this.uvView;
      return [(sx - v.ox) / v.zoom, (sy - v.oy) / v.zoom, sx, sy];
    };
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('wheel', e => {
      e.preventDefault();
      const [ux, uy, sx, sy] = toUV(e);
      const v = this.uvView;
      v.zoom = Math.min(8, Math.max(0.5, v.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      v.ox = sx - ux * v.zoom; v.oy = sy - uy * v.zoom;
      this.drawUV();
    }, { passive: false });
    let drag = null;
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId);
      const [ux, uy, sx, sy] = toUV(e);
      if (e.button === 2 || this.tool === 'orbit' || !this.tool.startsWith('uv')) { drag = { pan: true, sx, sy, ox: this.uvView.ox, oy: this.uvView.oy }; return; }
      if (this.tool.startsWith('uvBrush')) { this.g.pushUndo(); drag = { brush: true }; this.uvPaint(ux, uy); }
      else { this.uvLasso = [[ux, uy]]; drag = { lasso: true }; }
    });
    c.addEventListener('pointermove', e => {
      if (!drag) return;
      const [ux, uy, sx, sy] = toUV(e);
      if (drag.pan) { this.uvView.ox = drag.ox + sx - drag.sx; this.uvView.oy = drag.oy + sy - drag.sy; this.drawUV(); }
      else if (drag.brush) this.uvPaint(ux, uy);
      else if (drag.lasso) { this.uvLasso.push([ux, uy]); this.drawUV(); }
    });
    c.addEventListener('pointerup', () => {
      if (drag && drag.lasso && this.uvLasso.length > 2) {
        const tmp = document.createElement('canvas'); tmp.width = tmp.height = MASK_RES;
        const t = tmp.getContext('2d'); t.fillStyle = '#fff';
        t.beginPath(); this.uvLasso.forEach(([x, y], i) => (i ? t.lineTo(x, y) : t.moveTo(x, y))); t.closePath(); t.fill();
        const d = t.getImageData(0, 0, MASK_RES, MASK_RES).data;
        const cov = new Uint8Array(MASK_RES * MASK_RES);
        for (let i = 0; i < cov.length; i++) cov[i] = d[i * 4 + 3];
        this.g.applyCoverage(cov, this.tool === 'uvLassoCut' ? 'cut' : 'restore');
        this.ws.spend(1);
      }
      if (drag && drag.brush) this.ws.spend(1);
      this.uvLasso = null; drag = null; this.drawUV();
    });
  }

  uvPaint(x, y) {
    const r = this.uvBrush, m = this.g.mask, val = this.tool === 'uvBrushCut' ? 0 : 1;
    for (let yy = Math.max(0, Math.floor(y - r)); yy <= Math.min(MASK_RES - 1, y + r); yy++)
      for (let xx = Math.max(0, Math.floor(x - r)); xx <= Math.min(MASK_RES - 1, x + r); xx++)
        if ((xx - x) ** 2 + (yy - y) ** 2 <= r * r) m[yy * MASK_RES + xx] = val;
    this.g.syncMask();
  }

  // ------------------------------------------------------------------ 3D tools
  setTool(t) {
    this.tool = t;
    const oc = this.ws.engine.controls;
    const paint = ['brushCut', 'brushRestore', 'lassoCut', 'lassoRestore'].includes(t);
    oc.mouseButtons.LEFT = paint ? -1 : THREE.MOUSE.ROTATE;
    oc.mouseButtons.RIGHT = paint ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
    this.ws.engine.canvas.style.cursor = paint ? 'crosshair' : '';
  }

  pointerDown(e) {
    if (!this.g || e.button !== 0) return;
    if (this.tool === 'brushCut' || this.tool === 'brushRestore') {
      this.stroke = { last: 0 };
      this.g.pushUndo();
      this.brushAt(e, true);
    } else if (this.tool === 'lassoCut' || this.tool === 'lassoRestore') {
      this.lasso = [[e.clientX, e.clientY]];
    }
  }

  pointerMove(e) {
    if (this.stroke) this.brushAt(e);
    if (this.lasso) { this.lasso.push([e.clientX, e.clientY]); this.drawOverlay(); }
  }

  pointerUp() {
    if (this.stroke) { this.stroke = null; this.ws.spend(1); }
    if (this.lasso) {
      const pts = this.lasso; this.lasso = null; this.drawOverlay();
      if (pts.length < 3) return;
      const cam = this.ws.engine.camera;
      const lc = document.createElement('canvas'); lc.width = lc.height = 1024;
      const ctx = lc.getContext('2d'); ctx.fillStyle = '#fff';
      ctx.beginPath(); pts.forEach(([x, y], i) => { const px = x / innerWidth * 1024, py = y / innerHeight * 1024; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }); ctx.closePath(); ctx.fill();
      this.bakeLasso(lc, cam, this.tool === 'lassoCut' ? 'cut' : 'restore', this.frontOnly);
      this.ws.spend(1);
    }
  }

  drawOverlay() {
    const o = this.overlay, ctx = o.getContext('2d');
    if (o.width !== innerWidth) { o.width = innerWidth; o.height = innerHeight; }
    ctx.clearRect(0, 0, o.width, o.height);
    if (!this.lasso) return;
    ctx.strokeStyle = this.tool === 'lassoCut' ? '#ff5a6a' : '#7dffb0'; ctx.lineWidth = 2; ctx.setLineDash([8, 5]);
    ctx.fillStyle = this.tool === 'lassoCut' ? 'rgba(255,80,100,0.12)' : 'rgba(120,255,170,0.12)';
    ctx.beginPath(); this.lasso.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  brushAt(e, force) {
    const now = performance.now();
    if (!force && now - this.stroke.last < 50) return;
    this.stroke.last = now;
    const hit = this.ws.raycastGarment(e);
    if (!hit) return;
    const op = this.tool === 'brushCut' ? 'cut' : 'restore';
    const baker = this.ws.baker;
    let cov = baker.bake(this.g.mesh, 'sphere', { center: hit.point, radius: this.brush, soft: 0.2 });
    if (this.mirror) {
      const root = this.ws.customer.root;
      const lp = root.worldToLocal(hit.point.clone()); lp.x = -lp.x;
      const mp = root.localToWorld(lp);
      const c2 = baker.bake(this.g.mesh, 'sphere', { center: mp, radius: this.brush, soft: 0.2 });
      for (let i = 0; i < cov.length; i++) if (c2[i] > cov[i]) cov[i] = c2[i];
    }
    this.g.applyCoverage(cov, op, false);
  }

  bakeLasso(canvas, camera, op, frontOnly, push = true) {
    const tex = new THREE.CanvasTexture(canvas);
    const cov = this.ws.baker.bake(this.g.mesh, 'lasso', { texture: tex, frontOnly }, camera);
    tex.dispose();
    this.g.applyCoverage(cov, op, push);
  }

  // ------------------------------------------------------------------ presets (body-relative)
  local(bone) {
    const n = this.ws.customer.avatar.vrm.humanoid.getRawBoneNode(bone);
    if (!n) return null;
    return this.ws.customer.root.worldToLocal(n.getWorldPosition(new THREE.Vector3()));
  }

  viewCam(view) {
    const root = this.ws.customer.root;
    root.updateMatrixWorld(true);
    const cam = new THREE.OrthographicCamera(-1.2, 1.2, 1.2, -1.2, 0.1, 10);
    const d = { front: [0, 0, 3], back: [0, 0, -3], left: [3, 0, 0], right: [-3, 0, 0] }[view];
    cam.position.copy(root.localToWorld(new THREE.Vector3(d[0], 1.0, d[2])));
    cam.up.set(0, 1, 0);
    cam.lookAt(root.localToWorld(new THREE.Vector3(0, 1.0, 0)));
    cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    return cam;
  }

  // polygon given in root-local metres (x, y, z) -> lasso canvas for a view camera
  polyCanvas(cam, pts) {
    const root = this.ws.customer.root;
    const c = document.createElement('canvas'); c.width = c.height = 1024;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff';
    ctx.beginPath();
    pts.forEach((p, i) => {
      const w = root.localToWorld(new THREE.Vector3(p[0], p[1], p[2] || 0)).project(cam);
      const x = (w.x * 0.5 + 0.5) * 1024, y = (1 - (w.y * 0.5 + 0.5)) * 1024;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.closePath(); ctx.fill();
    return c;
  }

  applyNeckline() {
    const P = this.preset;
    const neck = this.local('neck'), chest = this.local('upperChest') || this.local('chest'), sh = this.local('leftUpperArm');
    if (!neck) return;
    const y0 = neck.y - 0.01, top = neck.y + 0.4, w = P.width, d = P.depth;
    const sw = sh ? Math.abs(sh.x) + 0.05 : 0.2;
    let poly, through = false;
    const arc = (cx, cy, rx, ry, a0, a1, n = 16) => { const out = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); } return out; };
    switch (P.neck) {
      case 'Scoop': poly = [[-w, top], ...arc(0, y0, w, d, Math.PI, 2 * Math.PI).map(([x, y]) => [x, y]), [w, top]]; break;
      case 'Square': poly = [[-w, top], [-w, y0 - d], [w, y0 - d], [w, top]]; break;
      case 'Sweetheart': poly = [[-w, top], [-w, y0], [-w * 0.75, y0 - d * 0.9], [-w * 0.35, y0 - d], [0, y0 - d * 0.65], [w * 0.35, y0 - d], [w * 0.75, y0 - d * 0.9], [w, y0], [w, top]]; break;
      case 'Boat': poly = [[-sw, top], [-sw, y0 + 0.01], [-w, y0 - d * 0.3], [w, y0 - d * 0.3], [sw, y0 + 0.01], [sw, top]]; break;
      case 'Keyhole': poly = [[-0.04, top], [-0.04, y0], ...arc(0, y0 - d * 0.6, Math.max(0.015, w * 0.35), d * 0.4, Math.PI * 0.5, Math.PI * 2.5, 20), [0.04, y0], [0.04, top]]; break;
      case 'Halter': {
        through = true;
        const cy = chest ? chest.y : neck.y - 0.15;
        const L = [[-w * 0.6, top], [-w * 0.6, neck.y - 0.03], [-w * 1.2, cy - d * 0.5], [-sw - 0.3, cy - d * 0.5], [-sw - 0.3, top]];
        this.g.pushUndo();
        for (const view of ['front']) {
          const cam = this.viewCam(view);
          this.bakeLasso(this.polyCanvas(cam, L), cam, 'cut', false, false);
          this.bakeLasso(this.polyCanvas(cam, L.map(([x, y]) => [-x, y])), cam, 'cut', false, false);
        }
        this.ws.spend(3);
        return;
      }
      case 'Off-shoulder': {
        through = true;
        const cy = chest ? chest.y + 0.05 : neck.y - 0.1;
        poly = [[-1.2, top], [-1.2, cy - d * 0.3], [1.2, cy - d * 0.3], [1.2, top]];
        break;
      }
      default: poly = [[-w, top], [-w, y0], [0, y0 - d], [w, y0], [w, top]];
    }
    const view = P.back ? 'back' : 'front';
    const cam = this.viewCam(view);
    this.bakeLasso(this.polyCanvas(cam, poly), cam, 'cut', !through);
    this.ws.spend(3);
  }

  cropPlane() {
    const P = this.preset;
    const hips = this.local('hips') || new THREE.Vector3(0, 0.9, 0);
    const root = this.ws.customer.root;
    const pLocal = new THREE.Vector3(0, hips.y + P.crop, 0);
    const nLocal = new THREE.Vector3(0, P.cropBelow ? -1 : 1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(P.tilt));
    const point = root.localToWorld(pLocal.clone());
    const q = root.getWorldQuaternion(new THREE.Quaternion());
    const normal = nLocal.clone().applyQuaternion(q);
    return { point, normal };
  }

  previewCrop(force) {
    if (!this.g) return;
    const { point, normal } = this.cropPlane();
    this.planeHelper.position.copy(point);
    this.planeHelper.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    this.planeHelper.visible = true;
    clearTimeout(this._phT);
    this._phT = setTimeout(() => { this.planeHelper.visible = false; }, force ? 4000 : 2500);
  }

  applyCrop() {
    const { point, normal } = this.cropPlane();
    const cov = this.ws.baker.bake(this.g.mesh, 'plane', { point, normal });
    this.g.applyCoverage(cov, 'cut');
    this.planeHelper.visible = false;
    this.ws.spend(3);
  }

  applyLimb(kind, side) {
    const g = this.g, t = g.template;
    const sides = side === 'both' ? ['L', 'R'] : [side];
    g.pushUndo();
    for (const s of sides) {
      const lr = s === 'L' ? 'left' : 'right';
      const chain = kind === 'arm' ? [lr + 'UpperArm', lr + 'LowerArm', lr + 'Hand'] : [lr + 'UpperLeg', lr + 'LowerLeg', lr + 'Foot'];
      const hum = this.ws.customer.avatar.vrm.humanoid;
      const pts = chain.map(b => hum.getRawBoneNode(b).getWorldPosition(new THREE.Vector3()));
      const L1 = pts[0].distanceTo(pts[1]), L2 = pts[1].distanceTo(pts[2]);
      const frac = kind === 'arm' ? this.preset.sleeve : this.preset.leg;
      let target = frac * (L1 + L2), point, dir;
      if (target <= L1) { dir = pts[1].clone().sub(pts[0]).normalize(); point = pts[0].clone().addScaledVector(dir, target); }
      else { dir = pts[2].clone().sub(pts[1]).normalize(); point = pts[1].clone().addScaledVector(dir, target - L1); }
      if (kind === 'arm' && frac < 0.02) point.addScaledVector(dir, -0.02); // sleeveless: cut right at the shoulder
      const re = kind === 'arm' ? new RegExp(`(_${s}_|${lr})(UpperArm|LowerArm|Hand|Thumb|Index|Middle|Ring|Little)`, 'i') : new RegExp(`(_${s}_|${lr})(UpperLeg|LowerLeg|Foot|Toe)`, 'i');
      const sel = t.regionWeights(re);
      const cov = this.ws.baker.bake(g.mesh, 'planeSel', { point, normal: dir, values: sel, threshold: 0.3 });
      g.applyCoverage(cov, 'cut', false);
    }
    this.ws.spend(3);
  }

  applySlit() {
    const P = this.preset;
    const g = this.g;
    // garment hem height in root-local space (posed)
    const root = this.ws.customer.root;
    const bb = new THREE.Box3().setFromObject(g.mesh, true);
    const hem = root.worldToLocal(new THREE.Vector3(0, bb.min.y, 0)).y;
    const yTop = hem + P.slitH, w = P.slitW / 2;
    const legX = Math.abs(this.local('leftUpperLeg')?.x || 0.09);
    let view = 'front', cx = 0, sideView = false;
    switch (P.slitSide) {
      case 'left': view = 'left'; sideView = true; break;
      case 'right': view = 'right'; sideView = true; break;
      case 'back': view = 'back'; break;
      case 'front-left': cx = legX; break;
      case 'front-right': cx = -legX; break;
    }
    const cam = this.viewCam(view);
    let poly;
    if (sideView) {
      // side cameras look along x: horizontal axis is z
      poly = [[0, hem - 0.5, -w], [0, hem - 0.5, w], [0, yTop - w, w], [0, yTop, 0], [0, yTop - w, -w]];
    } else poly = [[cx - w, hem - 0.5], [cx + w, hem - 0.5], [cx + w, yTop - w], [cx, yTop], [cx - w, yTop - w]];
    this.bakeLasso(this.polyCanvas(cam, poly), cam, 'cut', true);
    this.ws.spend(3);
  }

  // ------------------------------------------------------------------ finish
  async finish() {
    const g = this.g;
    const cov = g.coverage();
    if (cov.visible < 0.02) { toast('There is almost nothing left of this garment!', 'bad'); return; }
    const t = g.template;
    const existing = g.designId && this.ws.game.state.designs.find(d => d.id === g.designId);
    const name = await promptBox('Save design', 'Name this design (it will be added to your templates):', existing ? existing.name : `${t.displayName || t.name} for ${this.ws.customer.name.split(' ')[0]}`);
    if (name === null) return;
    const rec = { id: existing && existing.name === name ? existing.id : uid(), name: name || 'Untitled', templateId: t.id, category: t.category, morphs: { ...g.morphs }, mask: g.maskCanvas.toDataURL('image/png') };
    const st = this.ws.game.state;
    const i = st.designs.findIndex(d => d.id === rec.id);
    if (i >= 0) st.designs[i] = rec; else st.designs.push(rec);
    g.designId = rec.id; g.designName = rec.name;
    g.extractPieces();
    if (!g.pieces.length) { toast('No pattern pieces could be extracted.', 'bad'); return; }
    this.ws.spend(5);
    toast(`Design saved · ${g.pieces.length} pattern piece${g.pieces.length > 1 ? 's' : ''}`, 'good');
    this.ws.setStep('cut');
  }
}

