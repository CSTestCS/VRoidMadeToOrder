import * as THREE from 'three';
import { h, toast, sliderRow, confirmBox } from '../util/dom.js';
import { MASK_RES } from '../garment/bake.js';
import { islandMap, pieceAt, mirrorMap } from '../garment/patterns.js';
import { dilate } from '../garment/bake.js';
import { Garment } from './garment.js';
import { CATEGORY_LABEL } from './labels.js';
import { UNDERWEAR_FROM } from '../game/requests.js';
import { roundRect } from '../engine/interact.js';
import { threadById, ribbonById, buttonById, EMBROIDERY_MOTIFS, BORDER_STYLES, fabricById } from '../game/data.js';
import { threadLabel, ribbonLabel, buttonLabel, CELL } from '../game/state.js';

// ---------------------------------------------------------------------------------------------
// The fitting dais. Patterns hang on a pinboard: take one and it appears as a hologram on the
// customer. Shape it by dragging the glowing handles, cut it with chalk, scissors, the hem line
// and necklines from the stencil tray, all directly on the body. After sewing, the same spot is used
// to decorate: embroidery hoop, border stitches, trims, pockets and buttons go straight on.
// ---------------------------------------------------------------------------------------------

const NECKLINES = ['V-neck', 'Scoop', 'Square', 'Sweetheart', 'Boat', 'Keyhole', 'Halter', 'Off-shoulder'];
const DESIGN_TOOLS = [
  { id: 'hand', icon: '🖐', label: 'Hand', tip: 'Drag the glowing handles to reshape · drag elsewhere to look around' },
  { id: 'chalk', icon: '🖍', label: 'Chalk', tip: 'Paint over the hologram to cut that part away · wheel: chalk size' },
  { id: 'needle', icon: '➕', label: 'Add back', tip: 'Paint over cut-away areas to put the fabric back · wheel: size' },
  { id: 'scissors', icon: '✂️', label: 'Scissors', tip: 'Draw a loop around what to cut away (front layer) · Shift: through both layers' },
  { id: 'points', icon: '📍', label: 'Point cut', tip: 'Click points around an area, then click the first point (or press Enter / double-click) to cut it · Backspace: remove last point · Shift: through both layers' },
  { id: 'hem', icon: '📏', label: 'Hem line', tip: 'Point at a height and click to cut everything below · Shift-click cuts above · wheel: tilt' },
  { id: 'snip', icon: '✄', label: 'Snip', tip: 'Click on a sleeve or trouser leg to shorten it there' },
  { id: 'stencil', icon: '◠', label: 'Stencils', tip: 'Drag a neckline from the tray onto the body: drop height sets the depth · wheel while dragging: width' },
];
const DECO_TOOLS = [
  { id: 'hand', icon: '🖐', label: 'Look', tip: 'Drag to look around' },
  { id: 'motif', icon: '⭕', label: 'Hoop', tip: 'Click to embroider the motif · wheel: size' },
  { id: 'border', icon: '〰', label: 'Edge stitch', tip: 'Click near an edge to stitch along it · Shift-click: every open edge' },
  { id: 'trim', icon: '🎀', label: 'Trim', tip: 'Click an edge to bind it with ribbon · Shift-click: every open edge' },
  { id: 'pocket', icon: '▢', label: 'Pocket', tip: 'Click to sew a pocket on · wheel: size' },
  { id: 'button', icon: '●', label: 'Button', tip: 'Click to sew on a button · wheel: size' },
];

export class DesignStep {
  constructor(ws) {
    this.ws = ws;
    this.tool = 'hand';
    this.brush = 0.035;
    this.neck = { width: 0.075 };
    this.tilt = 0;
    this.page = 0;
    this.mirror = true;     // every tool works on both sides of the body (Alt flips it for one action)
    this.addMode = false;   // cutting tools put fabric back instead
    this.opt = { motif: 'flower', motifSize: 0.05, rot: 0, border: 'running', borderSize: 0.012, trimW: 0.015, trimSource: null, pocket: 'square', pocketSize: 0.12, buttonSize: 0.018, buttonId: null };
  }

  get g() { return this.ws.garment; }
  get st() { return this.ws.game.state; }
  get locked() { const g = this.g; return !!g && g.pieces.some(p => p.status !== 'pending'); }
  get decorating() { return !!this.g && this.g.sewn; }

  // ------------------------------------------------------------------ 3D props: pattern board + handles
  build() {
    const ws = this.ws, lib = ws.game.shop.lib;
    const board = new THREE.Group();
    const backing = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.18, 0.03), new THREE.MeshPhysicalMaterial({ color: 0xb08a60, roughness: 0.95 }));
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.24, 0.02), lib.M_WoodDark);
    frame.position.z = -0.02;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.8, 0.05), lib.M_WoodDark);
    leg.position.set(0, -0.98, -0.05);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.3), lib.M_WoodDark);
    foot.position.set(0, -1.37, -0.05);
    board.add(backing, frame, leg, foot);
    const title = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.08), new THREE.MeshBasicMaterial({ map: textTex('Patterns', 512, 80, 'bold 52px Georgia', '#3b2414'), transparent: true }));
    title.position.set(0, 0.54, 0.017);
    board.add(title);
    board.position.set(1.32, 1.39, -5.95);
    board.rotation.y = -0.55;
    board.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    ws.props.add(board);
    this.board = board;
    this.cards = [];
    for (let i = 0; i < 8; i++) {
      const card = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.235), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, emissive: 0x000000 }));
      card.position.set(-0.18 + (i % 2) * 0.36, 0.36 - Math.floor(i / 2) * 0.255, 0.018);
      card.rotation.z = (Math.random() - 0.5) * 0.05;
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc03030, roughness: 0.4 }));
      pin.position.set(0, 0.1, 0.006);
      card.add(pin);
      board.add(card);
      this.cards.push(card);
      ws.ia.add(card, {
        scope: 'workroom', enabled: () => ws.station === 'dais' && !!card.userData.item,
        label: () => card.userData.item?.label, sub: () => this.locked ? 'Pieces are already cut — this design is fixed' : card.userData.item?.sub,
        onClick: () => !this.locked && card.userData.item && card.userData.item.pick(),
        onWheel: e => this.flipPage(e.deltaY > 0 ? 1 : -1),
      });
    }
    // page tabs
    this.tabs = [-1, 1].map(d => {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.06), new THREE.MeshStandardMaterial({ map: textTex(d < 0 ? '◀' : '▶', 128, 80, 'bold 60px sans-serif', '#3b2414', '#f3e6cc'), roughness: 0.9 }));
      t.position.set(d * 0.3, -0.54, 0.018);
      board.add(t);
      ws.ia.add(t, { scope: 'workroom', label: d < 0 ? 'Previous patterns' : 'More patterns', enabled: () => ws.station === 'dais', onClick: () => this.flipPage(d) });
      return t;
    });
    this.refreshBoard();
    // morph handles
    this.handles = [];
    this.handleGroup = new THREE.Group();
    ws.props.add(this.handleGroup);
    this._hu = () => { this.updateHandles(); if (this.pts) this.drawOverlay(); };
    ws.engine.updaters.add(this._hu);
  }

  dispose() { this.ws.engine.updaters.delete(this._hu); }

  boardItems() {
    const ws = this.ws, want = ws.request.category;
    const under = want === 'underwear' ? UNDERWEAR_FROM[ws.request.underKind] || [] : null;
    const ok = c => (under ? under.includes(c) : c === want || (want === 'top' && c === 'outer') || (want === 'outer' && c === 'top') || (want === 'dress' && (c === 'top' || c === 'bottom')));
    const items = [];
    for (const d of this.st.designs.filter(d => ok(d.category))) {
      const t = ws.game.templates.byId(d.templateId);
      if (!t) continue;
      items.push({ key: 'd' + d.id, label: d.name, sub: `Your design · based on ${t.displayName}`, template: t, design: d, pick: () => this.chooseDesign(d) });
    }
    for (const t of ws.game.templates.list.filter(t => ok(t.category))) items.push({ key: 't' + t.id, label: t.displayName || t.name, sub: `${CATEGORY_LABEL[t.category] || t.category} · ${t.source === 'builtin' ? 'VRoid base' : 'imported'} · click to try it on`, template: t, pick: () => this.chooseTemplate(t) });
    // everything else at the back of the board
    for (const t of ws.game.templates.list.filter(t => !ok(t.category))) items.push({ key: 't' + t.id, label: t.displayName || t.name, sub: `${CATEGORY_LABEL[t.category] || t.category} (not what was asked for)`, template: t, pick: () => this.chooseTemplate(t), off: true });
    return items;
  }

  flipPage(d) {
    const n = Math.max(1, Math.ceil(this.boardItems().length / 8));
    this.page = (this.page + d + n) % n;
    this.refreshBoard();
  }

  refreshBoard() {
    const items = this.boardItems();
    const n = Math.max(1, Math.ceil(items.length / 8));
    this.page = Math.min(this.page, n - 1);
    const cur = this.g;
    this.cards.forEach((card, i) => {
      const it = items[this.page * 8 + i];
      card.userData.item = it || null;
      card.visible = !!it;
      if (!it) return;
      const sel = cur && (it.design ? cur.designId === it.design.id : (cur.template === it.template && !cur.designId));
      const key = it.key + (sel ? ':sel' : '');
      if (card.userData.key === key) return;
      card.userData.key = key;
      if (card.material.map) card.material.map.dispose();
      card.material.map = cardTexture(this.ws, it, sel);
      card.material.needsUpdate = true;
    });
    for (const t of this.tabs) t.visible = n > 1;
  }

  async chooseTemplate(t, keep) {
    const ws = this.ws;
    if (this.g && this.g.undo.length && !keep && !(await confirmBox('Take down this pattern?', 'Your changes to the current design will be lost.', 'Switch'))) return;
    if (this.g) this.g.dispose();
    ws.garment = new Garment(t, ws.customer);
    ws.garment.underKind = ws.request.underKind || null;
    ws.garment.onMaskChange = () => { this.drawUV(); this.dirty(); };
    ws.spend(1);
    this.refreshBoard();
    this.buildHandles();
    this.renderDrawer();
    ws.drawDock();
    this.setTool('hand');
    toast(`${t.displayName || t.name}: the hologram shows on ${ws.customer.name.split(' ')[0]}. Drag the handles, cut with the tools below.`);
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
    this.refreshBoard();
    this.renderDrawer();
  }

  // edits after tracing a pattern (but before cutting) mean the pattern must be traced again
  dirty() { const g = this.g; if (g && g.pieces.length && !this.locked) { g.pieces = []; g.cutLines = []; this.ws.drawDock(); } }

  // ------------------------------------------------------------------ enter / exit
  enter() {
    const ws = this.ws, eng = ws.engine;
    ws.applyPose();
    const dais = ws.game.shop.pt('Dais_Center');
    eng.controls.target.set(dais.x, 1.0, dais.z);
    eng.controls.enabled = true;
    eng.controls.minDistance = 0.6; eng.controls.maxDistance = 4.5;
    eng.controls.maxPolarAngle = Math.PI * 0.62;
    this.overlay = h('canvas', { class: 'overlay2d' });
    this.overlay.width = innerWidth; this.overlay.height = innerHeight;
    document.body.appendChild(this.overlay);
    this._onDown = e => this.pointerDown(e);
    this._onMove = e => this.pointerMove(e);
    this._onUp = e => this.pointerUp(e);
    this._onWheel = e => this.wheel(e);
    eng.canvas.addEventListener('pointerdown', this._onDown);
    window.addEventListener('pointermove', this._onMove);
    window.addEventListener('pointerup', this._onUp);
    eng.canvas.addEventListener('wheel', this._onWheel, { passive: false });
    this._key = e => {
      if (e.target.tagName === 'INPUT') return;
      if (this.pointKey(e)) { e.preventDefault(); return; }
      if (e.ctrlKey && e.key === 'z') { this.g && !this.locked && this.g.doUndo(); }
      if (e.ctrlKey && e.key === 'y') { this.g && !this.locked && this.g.doRedo(); }
    };
    window.addEventListener('keydown', this._key);
    this.planeHelper = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.6, 48), new THREE.MeshBasicMaterial({ color: 0xff5566, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
    this.planeHelper.visible = false;
    eng.scene.add(this.planeHelper);
    this.refreshBoard();
    this.buildHandles();
    this.renderBelt();
    this.renderDrawer();
    this.setTool('hand');
    if (!this.g) ws.hint('Take a pattern from the board beside the dais to start.');
  }

  escape() { if (this.pts) { this.pts = null; this.drawOverlay(); return true; } if (this.tool !== 'hand') { this.setTool('hand'); return true; } return false; }

  exit() {
    const eng = this.ws.engine;
    eng.canvas.removeEventListener('pointerdown', this._onDown);
    window.removeEventListener('pointermove', this._onMove);
    window.removeEventListener('pointerup', this._onUp);
    eng.canvas.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('keydown', this._key);
    this.overlay.remove();
    this.planeHelper.removeFromParent();
    this.tray?.remove(); this.tray = null;
    this.setTool('hand');
    for (const hd of this.handles) hd.visible = false;
    eng.controls.enabled = false;
  }

  // ------------------------------------------------------------------ tool belt
  renderBelt() {
    const ws = this.ws, belt = ws.belt;
    belt.innerHTML = '';
    const tools = this.decorating ? DECO_TOOLS : DESIGN_TOOLS;
    if (!this.g) { belt.style.display = 'none'; return; }
    belt.style.display = '';
    if (this.locked && !this.decorating) {
      belt.appendChild(h('div', { class: 'belt-note' }, 'The pieces are being cut — the design is fixed. Sew them at the machine, then decorate here.'));
      return;
    }
    for (const t of tools) belt.appendChild(h('button', { class: 'tool' + (this.tool === t.id ? ' held' : ''), title: `${t.label} — ${t.tip}`, onclick: () => this.setTool(this.tool === t.id && t.id !== 'hand' ? 'hand' : t.id) },
      h('span', { class: 'ico' }, t.icon), h('span', { class: 'lbl' }, t.label)));
    belt.appendChild(h('span', { class: 'belt-gap' }));
    belt.appendChild(h('button', { class: 'tool' + (this.mirror ? ' held' : ''), title: 'Mirror: every tool also works on the other side of the body (hold Alt to flip for one action)', onclick: () => { this.mirror = !this.mirror; this.renderBelt(); this.drawOverlay(); } }, h('span', { class: 'ico' }, '🪞'), h('span', { class: 'lbl' }, this.mirror ? 'Mirror on' : 'Mirror off')));
    if (!this.decorating) belt.appendChild(h('button', { class: 'tool' + (this.addMode ? ' held' : ''), title: 'Add mode: chalk, scissors, point cut and hem line put fabric back instead of cutting it away', onclick: () => { this.addMode = !this.addMode; this.renderBelt(); this.drawOverlay(); this.ws.hint(this.addMode ? 'Add mode — cutting tools now put fabric back.' : 'Cut mode.'); } }, h('span', { class: 'ico' }, this.addMode ? '➕' : '➖'), h('span', { class: 'lbl' }, this.addMode ? 'Adding' : 'Cutting')));
    if (!this.decorating) {
      const slider = (label, title, min, max, step, value, onInput) => {
        const out = h('span', {}, '');
        const inp = h('input', { type: 'range', min, max, step, value, oninput: e => { onInput(+e.target.value); out.textContent = ''; } });
        return h('label', { class: 'bslider', title }, h('span', { class: 'lbl' }, label), inp);
      };
      belt.appendChild(slider('Brush', 'Chalk and add-back brush size (also the wheel); shared with the pattern paper', 0.5, 15, 0.5, +(this.brush * 100).toFixed(1), v => { this.brush = v / 100; this.drawOverlay(); }));
      belt.appendChild(slider('Preview', 'How solid the hologram of the pattern looks', 0.3, 2.5, 0.05, this.ws.holoOpacity, v => { this.ws.holoOpacity = v; localStorage.setItem('vmto.holo', String(v)); if (this.g) this.g.holoMat.uniforms.uOpacity.value = v; }));
      belt.appendChild(h('button', { class: 'tool', title: 'Undo (Ctrl+Z)', onclick: () => this.g.doUndo() }, h('span', { class: 'ico' }, '↶'), h('span', { class: 'lbl' }, 'Undo')));
      belt.appendChild(h('button', { class: 'tool', title: 'Redo (Ctrl+Y)', onclick: () => this.g.doRedo() }, h('span', { class: 'ico' }, '↷'), h('span', { class: 'lbl' }, 'Redo')));
    } else {
      belt.appendChild(h('button', { class: 'tool', title: 'Unpick the last decoration', disabled: !this.g.decals.length, onclick: () => { this.g.decals.pop(); ws.busy('Unpicking…', () => { this.g.refreshMaterial(); this.renderBelt(); }); } }, h('span', { class: 'ico' }, '⌫'), h('span', { class: 'lbl' }, 'Unpick')));
    }
    belt.appendChild(h('button', { class: 'tool' + (ws.drawer.classList.contains('open') ? ' held' : ''), title: 'Tape measure & pattern paper: exact numbers', onclick: () => { ws.drawer.classList.toggle('open'); this.renderDrawer(); this.renderBelt(); } }, h('span', { class: 'ico' }, '📐'), h('span', { class: 'lbl' }, 'Measure')));
  }

  setTool(t) {
    this.tool = t;
    const ws = this.ws, oc = ws.engine.controls;
    const paint = t !== 'hand';
    oc.mouseButtons.LEFT = paint ? -1 : THREE.MOUSE.ROTATE;
    oc.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
    if (t !== 'points') this.pts = null;
    const cursors = { points: 'crosshair', chalk: 'crosshair', needle: 'crosshair', scissors: 'crosshair', hem: 'row-resize', snip: 'crosshair', motif: 'copy', border: 'crosshair', trim: 'crosshair', pocket: 'copy', button: 'copy', stencil: 'grab' };
    ws.ia.toolCursor = cursors[t] || '';
    ws.engine.canvas.style.cursor = ws.ia.toolCursor;
    if (this.planeHelper) this.planeHelper.visible = false;
    this.tray?.remove(); this.tray = null;
    if (t === 'stencil') this.openStencilTray();
    if (this.decorating && ['motif', 'border', 'trim', 'pocket', 'button'].includes(t)) this.openDecoTray(t);
    const all = [...DESIGN_TOOLS, ...DECO_TOOLS];
    ws.hint(this.g ? (all.find(x => x.id === t)?.tip || '') : 'Take a pattern from the board beside the dais to start.');
    if (ws.belt.isConnected) this.renderBelt();
    this.drawOverlay();
  }

  // ------------------------------------------------------------------ morph handles
  buildHandles() {
    for (const hd of this.handles) { this.ws.ia.remove(hd); hd.removeFromParent(); }
    this.handles = [];
    const g = this.g;
    if (!g) return;
    const geo = new THREE.SphereGeometry(0.016, 14, 10);
    for (const m of g.template.morphs) {
      // the vertex this shape key moves the most is where its handle sits
      let best = -1, bestD = 1e-5;
      const d = m.deltas;
      for (let i = 0; i < g.template.count; i++) { const l = d[i * 3] ** 2 + d[i * 3 + 1] ** 2 + d[i * 3 + 2] ** 2; if (l > bestD) { bestD = l; best = i; } }
      if (best < 0) continue;
      const mat = new THREE.MeshBasicMaterial({ color: m.imported ? 0xffd27a : 0x7df3ff, depthTest: false, transparent: true, opacity: 0.95 });
      const hd = new THREE.Mesh(geo, mat);
      hd.renderOrder = 20;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.026, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.7, side: THREE.DoubleSide }));
      ring.renderOrder = 21;
      hd.add(ring);
      hd.userData = { morph: m.name, vi: best };
      this.handleGroup.add(hd);
      this.handles.push(hd);
      let drag = null;
      this.ws.ia.add(hd, {
        scope: 'workroom', glow: false, cursor: 'grab',
        enabled: () => this.ws.station === 'dais' && this.tool === 'hand' && !this.locked && !this.decorating,
        label: () => `${m.name}${m.imported ? ' ★' : ''}`, sub: () => `${(g.morphs[m.name] || 0).toFixed(2)} · drag to shape (Shift: fine)`,
        onDown: (hit, e) => { g.pushUndo(); drag = { x: e.clientX, y: e.clientY, v0: g.morphs[m.name] || 0, dir: this.handleScreenDir(hd) }; this.ws.engine.controls.enabled = false; },
        onDrag: e => {
          if (!drag) return;
          const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
          const { sx, sy, len } = drag.dir;
          let dv = len > 4 ? (dx * sx + dy * sy) / (len * len) * 0.25 : -dy / 220;
          if (e.shiftKey) dv *= 0.25;
          g.setMorph(m.name, Math.round((drag.v0 + dv) * 100) / 100);
          this.dirty();
          this.ws.ia.refreshTip();
          this.syncDrawerMorph(m.name);
        },
        onUp: () => { if (drag) { this.ws.spend(1); drag = null; } this.ws.engine.controls.enabled = this.ws.station === 'dais'; },
      });
    }
  }

  vertexWorld(vi, out) {
    const mesh = this.g.mesh;
    mesh.getVertexPosition(vi, out);
    return mesh.localToWorld(out);
  }

  // screen direction (px) of +0.25 on a handle's shape key
  handleScreenDir(hd) {
    const g = this.g, name = hd.userData.morph, cam = this.ws.engine.camera;
    const v0 = g.morphs[name] || 0;
    const a = this.vertexWorld(hd.userData.vi, new THREE.Vector3()).project(cam);
    g.setMorph(name, v0 + 0.25);
    const b = this.vertexWorld(hd.userData.vi, new THREE.Vector3()).project(cam);
    g.setMorph(name, v0);
    const sx = (b.x - a.x) * innerWidth / 2, sy = -(b.y - a.y) * innerHeight / 2;
    return { sx, sy, len: Math.hypot(sx, sy) };
  }

  updateHandles() {
    const show = this.ws.station === 'dais' && this.g && this.tool === 'hand' && !this.locked && !this.decorating && this.ws.current === this;
    const cam = this.ws.engine.camera;
    for (const hd of this.handles) {
      hd.visible = !!show;
      if (!show) continue;
      this.vertexWorld(hd.userData.vi, hd.position);
      hd.children[0].lookAt(cam.position);
      const d = hd.position.distanceTo(cam.position);
      hd.scale.setScalar(Math.max(0.6, d / 2.2));
    }
  }

  // ------------------------------------------------------------------ drawer: exact numbers + pattern paper (UV)
  renderDrawer() {
    const ws = this.ws, dr = ws.drawer;
    dr.innerHTML = '';
    if (!dr.classList.contains('open') || !this.g) return;
    const g = this.g;
    const head = h('div', { class: 'row' }, h('h3', { class: 'grow' }, '📐 Tape measure'), h('button', { class: 'small', onclick: () => { dr.classList.remove('open'); this.renderBelt(); } }, '✕'));
    dr.appendChild(head);
    if (this.decorating || this.locked) {
      dr.appendChild(h('div', { class: 'muted' }, 'The design is fixed now. This shows the finished texture.'));
      const c = h('canvas', { width: 1024, height: 1024, class: 'uvpaper' });
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#26201a'; ctx.fillRect(0, 0, 1024, 1024);
      if (g.maps) ctx.drawImage(g.maps.albedo, 0, 0, 1024, 1024);
      dr.appendChild(c);
      return;
    }
    this.morphRows = {};
    const rows = g.template.morphs.map(m => {
      const r = sliderRow(m.name + (m.imported ? ' ★' : ''), {
        min: -1, max: 2, step: 0.01, value: g.morphs[m.name] || 0, unbounded: true, fmt: v => Math.round(v * 100) / 100,
        onInput: v => { g.setMorph(m.name, v); this.dirty(); },
      });
      this.morphRows[m.name] = r;
      return r;
    });
    dr.append(
      h('div', { class: 'muted' }, 'Type any number for extreme shapes (beyond −1…2). ★ = imported VRoid shape key.'),
      ...rows,
      h('button', { class: 'small', onclick: () => { for (const m of g.template.morphs) g.setMorph(m.name, m.def || 0); this.dirty(); this.renderDrawer(); } }, 'Reset shape'),
      h('hr'));
    dr.appendChild(this.uvPanel());
  }

  syncDrawerMorph(name) {
    const r = this.morphRows && this.morphRows[name];
    if (!r || !r.isConnected) return;
    const v = this.g.morphs[name] || 0;
    for (const inp of r.querySelectorAll('input')) inp.value = Math.round(v * 100) / 100;
  }

  uvPanel() {
    const box = h('div', { class: 'uvbox', style: { width: '100%', aspectRatio: '1 / 1' } });
    const c = h('canvas', { width: 1024, height: 1024 });
    box.appendChild(c);
    this.uvCanvas = c;
    this.uvView = this.uvView || { zoom: 1, ox: 0, oy: 0 };
    this.uvTool = this.uvTool || 'uvBrushCut';
    const tb = (id, label) => h('button', { class: 'small' + (this.uvTool === id ? ' active' : ''), onclick: () => { this.uvTool = id; this.renderDrawer(); } }, label);
    const panel = h('div', { class: 'col' },
      h('div', { class: 'row' }, h('b', { class: 'grow' }, 'Pattern paper'), tb('uvBrushCut', '✂ Paint cut'), tb('uvBrushRestore', '✚ Restore'), tb('uvLassoCut', '⬠ Loop cut'), tb('uvLassoRestore', '⬠ Loop restore'),
        h('button', { class: 'small', title: 'Reset view', onclick: () => { this.uvView = { zoom: 1, ox: 0, oy: 0 }; this.drawUV(); } }, '⟲')),
      sliderRow('Brush size (cm)', { min: 0.5, max: 15, step: 0.5, value: +(this.brush * 100).toFixed(1), onInput: v => { this.brush = v / 100; this.drawOverlay(); } }),
      box,
      h('div', { class: 'muted' }, 'Wheel: zoom · right-drag: pan. Red = cut away. Outlines are UV islands; each visible island becomes a pattern piece. The brush size is shared with the chalk on the body, and the mirror (🪞, Alt flips it) works here too.'));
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
      if (e.button !== 0) { drag = { pan: true, sx, sy, ox: this.uvView.ox, oy: this.uvView.oy }; return; }
      this._sc = this.g.scales();
      if (this.uvTool.startsWith('uvBrush')) { this.g.pushUndo(); drag = { brush: true, mirror: this.mirrored(e) }; this.uvPaint(ux, uy, drag.mirror); }
      else { this.uvLasso = [[ux, uy]]; drag = { lasso: true, mirror: this.mirrored(e) }; }
    });
    c.addEventListener('pointermove', e => {
      if (!drag) return;
      const [ux, uy, sx, sy] = toUV(e);
      if (drag.pan) { this.uvView.ox = drag.ox + sx - drag.sx; this.uvView.oy = drag.oy + sy - drag.sy; this.drawUV(); }
      else if (drag.brush) this.uvPaint(ux, uy, drag.mirror);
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
        if (drag.mirror) this.mirrorCoverage(cov);
        this.g.applyCoverage(cov, this.uvTool === 'uvLassoCut' ? 'cut' : 'restore');
        this.ws.spend(1);
      }
      if (drag && drag.brush) this.ws.spend(1);
      this.uvLasso = null; drag = null; this.drawUV();
    });
  }

  // paint on the pattern paper; the brush is the same physical size as the chalk on the body
  uvPaint(x, y, mirror = false) {
    const map = islandMap(this.g.template);
    const isl = map[Math.max(0, Math.min(MASK_RES - 1, Math.floor(y))) * MASK_RES + Math.max(0, Math.min(MASK_RES - 1, Math.floor(x)))];
    const sc = (this._sc || (this._sc = this.g.scales()));
    const su = isl && sc[isl - 1] && sc[isl - 1].su ? sc[isl - 1].su : 1;
    const r = Math.max(1.5, this.brush / su * MASK_RES);
    const m = this.g.mask, val = this.uvTool === 'uvBrushCut' ? 0 : 1;
    const mm = mirror ? mirrorMap(this.g.template) : null;
    for (let yy = Math.max(0, Math.floor(y - r)); yy <= Math.min(MASK_RES - 1, y + r); yy++)
      for (let xx = Math.max(0, Math.floor(x - r)); xx <= Math.min(MASK_RES - 1, x + r); xx++) {
        if ((xx - x) ** 2 + (yy - y) ** 2 > r * r) continue;
        const i = yy * MASK_RES + xx;
        m[i] = val;
        const j = mm ? mm[i] : -1;
        if (j >= 0) for (const k of [j, j - 1, j + 1, j - MASK_RES, j + MASK_RES]) if (k >= 0 && k < m.length && map[k]) m[k] = val;
      }
    this.g.syncMask();
  }

  // add the left/right mirror image of a pattern-paper coverage to it
  mirrorCoverage(cov) {
    const mm = mirrorMap(this.g.template), map = islandMap(this.g.template);
    let add = new Uint8Array(cov.length);
    for (let i = 0; i < cov.length; i++) if (cov[i] > 110 && mm[i] >= 0) add[mm[i]] = 255;
    add = dilate(add, MASK_RES, 1);
    for (let i = 0; i < cov.length; i++) if (add[i] && map[i] && add[i] > cov[i]) cov[i] = add[i];
    return cov;
  }

  // ------------------------------------------------------------------ pointer on the body
  pointerDown(e) {
    if (!this.g || e.button !== 0 || this.tool === 'hand') return;
    if (this.decorating) { this.decoClick(e); return; }
    if (this.locked) return;
    switch (this.tool) {
      case 'chalk': case 'needle':
        this.stroke = { last: 0 }; this.g.pushUndo(); this.brushAt(e, true); break;
      case 'scissors':
        this.lasso = [[e.clientX, e.clientY]]; this.lassoThrough = e.shiftKey; break;
      case 'points': this.pointClick(e); break;
      case 'hem': this.hemCut(e); break;
      case 'snip': this.snip(e); break;
    }
  }

  pointerMove(e) {
    this.mouse = e;
    if (this.stroke) this.brushAt(e);
    if (this.lasso) { this.lasso.push([e.clientX, e.clientY]); }
    if (this.stencilDrag) this.stencilMove(e);
    if (this.tool === 'hem' && this.g && !this.locked) this.hemPreview(e);
    if (e.target === this.ws.engine.canvas || this.stencilDrag) this.drawOverlay();
  }

  pointerUp(e) {
    if (this.stroke) { this.stroke = null; this.ws.spend(1); }
    if (this.stencilDrag) this.stencilDrop(e);
    if (this.lasso) {
      const pts = this.lasso; this.lasso = null; this.drawOverlay();
      if (pts.length < 3) return;
      const cam = this.ws.engine.camera;
      const lc = document.createElement('canvas'); lc.width = lc.height = 1024;
      const ctx = lc.getContext('2d'); ctx.fillStyle = '#fff';
      const r = this.ws.engine.canvas.getBoundingClientRect();
      ctx.beginPath(); pts.forEach(([x, y], i) => { const px = (x - r.left) / r.width * 1024, py = (y - r.top) / r.height * 1024; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }); ctx.closePath(); ctx.fill();
      this.bakeLasso(lc, cam, this.op(), !this.lassoThrough, true, this.mirrored(e));
      snipSound();
      this.ws.spend(1);
    }
  }

  wheel(e) {
    if (!this.g) return;
    const k = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    if (this.stencilDrag) { e.preventDefault(); this.neck.width = clamp(this.neck.width * k, 0.025, 0.25); this.drawOverlay(); return; }
    if (this.tool === 'chalk' || this.tool === 'needle') { e.preventDefault(); this.brush = clamp(this.brush * k, 0.005, 0.15); this.drawOverlay(); return; }
    if (this.tool === 'hem') { e.preventDefault(); this.tilt = clamp(this.tilt + (e.deltaY < 0 ? 3 : -3), -45, 45); this.hemPreview(e); return; }
    const o = this.opt;
    if (this.tool === 'motif') { e.preventDefault(); o.motifSize = clamp(o.motifSize * k, 0.01, 0.3); this.drawOverlay(); }
    if (this.tool === 'pocket') { e.preventDefault(); o.pocketSize = clamp(o.pocketSize * k, 0.04, 0.3); this.drawOverlay(); }
    if (this.tool === 'button') { e.preventDefault(); o.buttonSize = clamp(o.buttonSize * k, 0.006, 0.05); this.drawOverlay(); }
  }

  drawOverlay() {
    const o = this.overlay; if (!o) return;
    const ctx = o.getContext('2d');
    if (o.width !== innerWidth || o.height !== innerHeight) { o.width = innerWidth; o.height = innerHeight; }
    ctx.clearRect(0, 0, o.width, o.height);
    if (this.lasso) {
      ctx.strokeStyle = '#ff5a6a'; ctx.lineWidth = 2; ctx.setLineDash([8, 5]);
      ctx.fillStyle = 'rgba(255,80,100,0.12)';
      ctx.beginPath(); this.lasso.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (this.pts && this.pts.length) {
      const sp = this.pts.map(v => this.screenOf(v));
      const m = this.mouse;
      ctx.strokeStyle = this.addMode ? '#7dffb0' : '#ff5a6a'; ctx.lineWidth = 2; ctx.setLineDash([8, 5]);
      ctx.fillStyle = this.addMode ? 'rgba(80,255,150,0.12)' : 'rgba(255,80,100,0.12)';
      ctx.beginPath(); sp.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (m && m.target === this.ws.engine.canvas) ctx.lineTo(m.clientX, m.clientY);
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
      sp.forEach(([x, y], i) => { ctx.fillStyle = i === 0 ? '#ffe08a' : '#ffffff'; ctx.beginPath(); ctx.arc(x, y, i === 0 ? 6 : 4, 0, Math.PI * 2); ctx.fill(); });
      if (this.mirror) {
        // ghost of the mirrored shape
        const root = this.ws.customer.root;
        const ms = this.pts.map(v => { const l = root.worldToLocal(v.clone()); l.x = -l.x; return this.screenOf(root.localToWorld(l)); });
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ms.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    if (this.stencilDrag && this.stencilDrag.screen) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.setLineDash([7, 5]); ctx.fillStyle = 'rgba(255,80,100,0.18)';
      ctx.beginPath(); this.stencilDrag.screen.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
    }
    // size ring under the cursor for sized tools
    const e = this.mouse;
    if (!e || !this.g || e.target !== this.ws.engine.canvas) return;
    let sizeM = null;
    if (this.tool === 'chalk' || this.tool === 'needle') sizeM = this.brush * 2;
    else if (this.decorating && this.tool === 'motif') sizeM = this.opt.motifSize;
    else if (this.decorating && this.tool === 'pocket') sizeM = this.opt.pocketSize;
    else if (this.decorating && this.tool === 'button') sizeM = this.opt.buttonSize;
    if (!sizeM) return;
    const hit = this.ws.raycastGarment(e);
    if (!hit) return;
    const cam = this.ws.engine.camera;
    const px = sizeM / (2 * hit.distance * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) * innerHeight;
    ctx.strokeStyle = ((this.tool === 'needle') !== this.addMode) && !this.decorating ? '#7dffb0' : this.decorating ? '#ffe08a' : '#ff5a6a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(e.clientX, e.clientY, Math.max(3, px / 2), 0, Math.PI * 2); ctx.stroke();
  }

  brushAt(e, force) {
    const now = performance.now();
    if (!force && now - this.stroke.last < 50) return;
    this.stroke.last = now;
    const hit = this.ws.raycastGarment(e);
    if (!hit) return;
    const op = (this.tool === 'chalk') !== this.addMode ? 'cut' : 'restore';
    const baker = this.ws.baker;
    let cov = baker.bake(this.g.mesh, 'sphere', { center: hit.point, radius: this.brush, soft: 0.2 });
    // mirrored left/right (Alt flips the belt setting for this stroke)
    if (this.mirrored(e)) {
      const root = this.ws.customer.root;
      const lp = root.worldToLocal(hit.point.clone()); lp.x = -lp.x;
      const mp = root.localToWorld(lp);
      const c2 = baker.bake(this.g.mesh, 'sphere', { center: mp, radius: this.brush, soft: 0.2 });
      for (let i = 0; i < cov.length; i++) if (c2[i] > cov[i]) cov[i] = c2[i];
    }
    this.g.applyCoverage(cov, op, false);
  }

  // cut or add, depending on the belt's mode
  op() { return this.addMode ? 'restore' : 'cut'; }
  mirrored(e) { return e && e.altKey ? !this.mirror : this.mirror; }

  // a camera that sees the body flipped left/right: what it projects inside a screen shape is the
  // mirror image of what the real camera sees there
  mirrorCam(camera) {
    const root = this.ws.customer.root;
    root.updateMatrixWorld(true); camera.updateMatrixWorld();
    const M = root.matrixWorld.clone().multiply(new THREE.Matrix4().makeScale(-1, 1, 1)).multiply(root.matrixWorld.clone().invert());
    const c = camera.clone();
    // set the matrices directly and freeze them: three's Camera.updateMatrixWorld strips scale from
    // the view matrix, which would silently undo the reflection
    c.matrixAutoUpdate = false; c.matrixWorldAutoUpdate = false;
    c.matrix.copy(M.multiply(camera.matrixWorld));
    c.matrixWorld.copy(c.matrix);
    c.matrixWorldInverse.copy(c.matrix).invert();
    c.updateMatrixWorld = () => {};
    return c;
  }

  bakeLasso(canvas, camera, op, frontOnly, push = true, mirror = false) {
    const tex = new THREE.CanvasTexture(canvas);
    const cov = this.ws.baker.bake(this.g.mesh, 'lasso', { texture: tex, frontOnly }, camera);
    if (mirror) {
      const c2 = this.ws.baker.bake(this.g.mesh, 'lasso', { texture: tex, frontOnly }, this.mirrorCam(camera));
      for (let i = 0; i < cov.length; i++) if (c2[i] > cov[i]) cov[i] = c2[i];
    }
    tex.dispose();
    this.g.applyCoverage(cov, op, push);
  }

  // ------------------------------------------------------------------ point-to-point cut
  pointClick(e) {
    const hit = this.ws.raycastGarment(e);
    if (!hit) return;
    const pts = this.pts || (this.pts = []);
    if (pts.length >= 3) {
      const first = this.screenOf(pts[0]);
      if (Math.hypot(first[0] - e.clientX, first[1] - e.clientY) < 14) { this.finishPoints(e); return; }
    }
    if (e.detail >= 2 && pts.length >= 3) { this.finishPoints(e); return; }
    pts.push(hit.point.clone());
    this.ptsThrough = e.shiftKey;
    this.ws.hint(`${pts.length} point${pts.length > 1 ? 's' : ''} · click the first point (or Enter) to ${this.addMode ? 'add' : 'cut'} · Backspace: undo point · Esc: cancel`);
    this.drawOverlay();
  }

  screenOf(v) {
    const p = v.clone().project(this.ws.engine.camera);
    const r = this.ws.engine.canvas.getBoundingClientRect();
    return [r.left + (p.x * 0.5 + 0.5) * r.width, r.top + (-p.y * 0.5 + 0.5) * r.height];
  }

  finishPoints(e) {
    const pts = this.pts; this.pts = null;
    if (!pts || pts.length < 3) return;
    const cam = this.ws.engine.camera, r = this.ws.engine.canvas.getBoundingClientRect();
    const lc = document.createElement('canvas'); lc.width = lc.height = 1024;
    const ctx = lc.getContext('2d'); ctx.fillStyle = '#fff';
    ctx.beginPath();
    pts.forEach((v, i) => { const [x, y] = this.screenOf(v); const px = (x - r.left) / r.width * 1024, py = (y - r.top) / r.height * 1024; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    ctx.closePath(); ctx.fill();
    this.bakeLasso(lc, cam, this.op(), !this.ptsThrough, true, this.mirrored(e));
    snipSound();
    this.ws.spend(1);
    this.ws.hint(DESIGN_TOOLS.find(t => t.id === 'points').tip);
    this.drawOverlay();
  }

  pointKey(e) {
    if (this.tool !== 'points' || !this.pts) return false;
    if (e.key === 'Enter') { this.finishPoints(e); return true; }
    if (e.key === 'Backspace') { this.pts.pop(); if (!this.pts.length) this.pts = null; this.drawOverlay(); return true; }
    return false;
  }

  // ------------------------------------------------------------------ body-relative helpers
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

  // ------------------------------------------------------------------ hem line
  hemPlane(localY, below) {
    const root = this.ws.customer.root;
    const nLocal = new THREE.Vector3(0, below ? -1 : 1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(this.tilt));
    const point = root.localToWorld(new THREE.Vector3(0, localY, 0));
    const normal = nLocal.applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
    return { point, normal };
  }

  hemPreview(e) {
    const hit = e && e.target === this.ws.engine.canvas ? this.ws.raycastGarment(e) : null;
    if (!hit) { this.planeHelper.visible = false; return; }
    const y = this.ws.customer.root.worldToLocal(hit.point.clone()).y;
    const { point, normal } = this.hemPlane(y, true);
    this.planeHelper.position.copy(point);
    this.planeHelper.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    this.planeHelper.visible = true;
    this.hemY = y;
  }

  hemCut(e) {
    const hit = this.ws.raycastGarment(e);
    if (!hit) return;
    const y = this.ws.customer.root.worldToLocal(hit.point.clone()).y;
    const { point, normal } = this.hemPlane(y, !e.shiftKey);
    const cov = this.ws.baker.bake(this.g.mesh, 'plane', { point, normal });
    this.g.applyCoverage(cov, this.op());
    snipSound();
    this.ws.spend(3);
  }

  // ------------------------------------------------------------------ snip a sleeve / leg where clicked
  snip(e) {
    const hit = this.ws.raycastGarment(e);
    if (!hit) return;
    const hum = this.ws.customer.avatar.vrm.humanoid;
    let best = null;
    for (const side of ['left', 'right']) for (const kind of ['arm', 'leg']) {
      const chain = kind === 'arm' ? [side + 'UpperArm', side + 'LowerArm', side + 'Hand'] : [side + 'UpperLeg', side + 'LowerLeg', side + 'Foot'];
      const pts = chain.map(b => hum.getRawBoneNode(b)?.getWorldPosition(new THREE.Vector3()));
      if (pts.some(p => !p)) continue;
      for (let s = 0; s < 2; s++) {
        const a = pts[s], b = pts[s + 1], ab = b.clone().sub(a);
        const t = clamp(hit.point.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
        const q = a.clone().addScaledVector(ab, t);
        const d = q.distanceTo(hit.point);
        if (!best || d < best.d) best = { d, side, kind, dir: ab.normalize(), point: q, t, seg: s };
      }
    }
    if (!best || best.d > 0.16 || (best.seg === 0 && best.t < 0.12 && best.kind === 'leg')) { toast('Snip works on sleeves and trouser legs — use the hem line or chalk for the body.'); return; }
    const s = best.side === 'left' ? 'L' : 'R', lr = best.side;
    const re = best.kind === 'arm' ? new RegExp(`(_${s}_|${lr})(UpperArm|LowerArm|Hand|Thumb|Index|Middle|Ring|Little)`, 'i') : new RegExp(`(_${s}_|${lr})(UpperLeg|LowerLeg|Foot|Toe)`, 'i');
    const sel = this.g.template.regionWeights(re);
    const both = this.mirrored(e);
    this.g.pushUndo();
    const cut = (point, dir, rx) => {
      const cov = this.ws.baker.bake(this.g.mesh, 'planeSel', { point, normal: dir, values: rx, threshold: 0.3 });
      this.g.applyCoverage(cov, this.op(), false);
    };
    cut(best.point, best.dir, sel);
    if (both) {
      const o = best.side === 'left' ? 'right' : 'left', so = o === 'left' ? 'L' : 'R';
      const root = this.ws.customer.root;
      const mirror = v => { const l = root.worldToLocal(v.clone()); l.x = -l.x; return root.localToWorld(l); };
      const mp = mirror(best.point), md = mirror(best.point.clone().add(best.dir)).sub(mp).normalize();
      const re2 = best.kind === 'arm' ? new RegExp(`(_${so}_|${o})(UpperArm|LowerArm|Hand|Thumb|Index|Middle|Ring|Little)`, 'i') : new RegExp(`(_${so}_|${o})(UpperLeg|LowerLeg|Foot|Toe)`, 'i');
      cut(mp, md, this.g.template.regionWeights(re2));
    }
    snipSound();
    this.ws.spend(3);
  }

  // ------------------------------------------------------------------ neckline stencils
  openStencilTray() {
    const tray = h('div', { class: 'tray' }, h('div', { class: 'tray-title' }, 'Stencils — drag one onto the body'));
    for (const n of NECKLINES) {
      const c = stencilIcon(n);
      const it = h('div', { class: 'stencil', title: n }, c, h('span', {}, n));
      it.addEventListener('pointerdown', e => { e.preventDefault(); this.stencilDrag = { kind: n }; this.ws.engine.controls.enabled = false; this.ghost(n, e); });
      tray.appendChild(it);
    }
    document.getElementById('ui').appendChild(tray);
    this.tray = tray;
  }

  ghost(n, e) {
    this.ghostEl?.remove();
    const g = h('div', { class: 'stencil-ghost' }, stencilIcon(n));
    document.body.appendChild(g);
    this.ghostEl = g;
    this.stencilMove(e);
  }

  stencilMove(e) {
    const sd = this.stencilDrag;
    if (this.ghostEl) { this.ghostEl.style.left = e.clientX + 'px'; this.ghostEl.style.top = e.clientY + 'px'; }
    sd.screen = null;
    if (e.target !== this.ws.engine.canvas) return;
    const hit = this.ws.raycastGarment(e);
    if (!hit) return;
    const root = this.ws.customer.root;
    const lp = root.worldToLocal(hit.point.clone());
    const camL = root.worldToLocal(this.ws.engine.camera.position.clone());
    const back = camL.z < 0;
    const neck = this.local('neck');
    if (!neck) return;
    const depth = clamp(neck.y - lp.y, 0.02, 0.5);
    const spec = this.necklinePoly(sd.kind, depth, this.neck.width);
    sd.spec = { ...spec, back, depth };
    if (this.ghostEl) this.ghostEl.style.opacity = '0.25';
    // project the stencil outline onto the screen on the front (or back) of the chest
    const zc = (back ? -1 : 1) * 0.16;
    const cam = this.ws.engine.camera;
    const r = this.ws.engine.canvas.getBoundingClientRect();
    const polys = spec.polys;
    sd.screen = polys[0].map(p => {
      const w = root.localToWorld(new THREE.Vector3(back ? -p[0] : p[0], Math.min(p[1], neck.y + 0.12), zc)).project(cam);
      return [r.left + (w.x * 0.5 + 0.5) * r.width, r.top + (-w.y * 0.5 + 0.5) * r.height];
    });
  }

  stencilDrop() {
    const sd = this.stencilDrag;
    this.stencilDrag = null;
    this.ghostEl?.remove(); this.ghostEl = null;
    this.ws.engine.controls.enabled = true;
    this.ws.engine.controls.mouseButtons.LEFT = -1;
    this.drawOverlay();
    if (!sd || !sd.spec || !this.g || this.locked) return;
    const { polys, through, back } = sd.spec;
    const cam = this.viewCam(back ? 'back' : 'front');
    this.g.pushUndo();
    for (const poly of polys) this.bakeLasso(this.polyCanvas(cam, poly), cam, 'cut', !through, false);
    snipSound();
    toast(`${sd.kind} neckline cut, ${(sd.spec.depth * 100).toFixed(0)} cm deep.`);
    this.ws.spend(3);
  }

  necklinePoly(kind, d, w) {
    const neck = this.local('neck'), chest = this.local('upperChest') || this.local('chest'), sh = this.local('leftUpperArm');
    const y0 = neck.y - 0.01, top = neck.y + 0.4;
    const sw = sh ? Math.abs(sh.x) + 0.05 : 0.2;
    const arc = (cx, cy, rx, ry, a0, a1, n = 16) => { const out = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); } return out; };
    switch (kind) {
      case 'Scoop': return { polys: [[[-w, top], ...arc(0, y0, w, d, Math.PI, 2 * Math.PI), [w, top]]] };
      case 'Square': return { polys: [[[-w, top], [-w, y0 - d], [w, y0 - d], [w, top]]] };
      case 'Sweetheart': return { polys: [[[-w, top], [-w, y0], [-w * 0.75, y0 - d * 0.9], [-w * 0.35, y0 - d], [0, y0 - d * 0.65], [w * 0.35, y0 - d], [w * 0.75, y0 - d * 0.9], [w, y0], [w, top]]] };
      case 'Boat': return { polys: [[[-sw, top], [-sw, y0 + 0.01], [-w, y0 - d * 0.3], [w, y0 - d * 0.3], [sw, y0 + 0.01], [sw, top]]] };
      case 'Keyhole': return { polys: [[[-0.04, top], [-0.04, y0], ...arc(0, y0 - d * 0.6, Math.max(0.015, w * 0.35), d * 0.4, Math.PI * 0.5, Math.PI * 2.5, 20), [0.04, y0], [0.04, top]]] };
      case 'Halter': {
        const cy = chest ? chest.y : neck.y - 0.15;
        const L = [[-w * 0.6, top], [-w * 0.6, neck.y - 0.03], [-w * 1.2, cy - d * 0.5], [-sw - 0.3, cy - d * 0.5], [-sw - 0.3, top]];
        return { polys: [L, L.map(([x, y]) => [-x, y])], through: true };
      }
      case 'Off-shoulder': {
        const cy = chest ? chest.y + 0.05 : neck.y - 0.1;
        return { polys: [[[-1.2, top], [-1.2, cy - d * 0.3], [1.2, cy - d * 0.3], [1.2, top]]], through: true };
      }
      default: return { polys: [[[-w, top], [-w, y0], [0, y0 - d], [w, y0], [w, top]]] };
    }
  }

  // ------------------------------------------------------------------ decorating (after sewing)
  openDecoTray(tool) {
    const st = this.st, o = this.opt;
    const tray = h('div', { class: 'tray' });
    const chip = (sel, label, onclick, swatchBg) => h('div', { class: 'chip' + (sel ? ' on' : ''), onclick }, swatchBg ? h('span', { class: 'swatch', style: { background: swatchBg } }) : null, label);
    const redraw = () => { this.tray?.remove(); this.openDecoTray(tool); };
    const thread = this.ws.steps.machine.currentThread();
    if (tool === 'motif') {
      tray.append(h('div', { class: 'tray-title' }, `Hoop — embroidered in ${thread ? threadLabel(thread) : 'no thread!'} (spool on the machine)`));
      for (const m of EMBROIDERY_MOTIFS) tray.appendChild(chip(o.motif === m.id, m.name, () => { o.motif = m.id; redraw(); }));
    }
    if (tool === 'border') {
      tray.append(h('div', { class: 'tray-title' }, `Edge stitch in ${thread ? threadLabel(thread) : 'no thread!'}`));
      for (const b of BORDER_STYLES) tray.appendChild(chip(o.border === b.id, b.name, () => { o.border = b.id; redraw(); }));
    }
    if (tool === 'trim') {
      const opts = [...st.ribbons.map(r => ({ id: 'r:' + r.id, name: `${ribbonLabel(r)} · ${r.length.toFixed(1)} m`, color: r.color })), ...st.fabrics.map(f => ({ id: 'f:' + f.id, name: `Strip of ${fabricById(f.type).name}`, color: f.color }))];
      if (!o.trimSource || !opts.some(x => x.id === o.trimSource)) o.trimSource = opts[0]?.id || null;
      tray.append(h('div', { class: 'tray-title' }, 'Trim — pick a ribbon or a fabric strip'));
      if (!opts.length) tray.appendChild(h('div', { class: 'muted' }, 'No ribbons or fabric. Order some from the catalog.'));
      for (const x of opts) tray.appendChild(chip(o.trimSource === x.id, x.name, () => { o.trimSource = x.id; redraw(); }, x.color));
    }
    if (tool === 'pocket') {
      tray.append(h('div', { class: 'tray-title' }, 'Pocket shape'));
      for (const [id, name] of [['square', 'Patch'], ['round', 'Rounded'], ['flap', 'Angled']]) tray.appendChild(chip(o.pocket === id, name, () => { o.pocket = id; redraw(); }));
    }
    if (tool === 'button') {
      if (!o.buttonId || !st.buttons.some(b => b.id === o.buttonId)) o.buttonId = st.buttons[0]?.id || null;
      tray.append(h('div', { class: 'tray-title' }, 'Button tin'));
      if (!st.buttons.length) tray.appendChild(h('div', { class: 'muted' }, 'The tin is empty — order buttons from the catalog.'));
      for (const b of st.buttons) tray.appendChild(chip(o.buttonId === b.id, `${buttonLabel(b)} ×${b.count}`, () => { o.buttonId = b.id; redraw(); }, b.color));
    }
    document.getElementById('ui').appendChild(tray);
    this.tray = tray;
  }

  decoClick(e) {
    const hit = this.ws.raycastGarment(e);
    if (!hit || !hit.uv) return;
    const all = e.shiftKey && ['border', 'trim'].includes(this.tool);
    this.place(all ? null : [hit.uv.x * MASK_RES, hit.uv.y * MASK_RES]);
    // the same decoration on the other side of the body
    if (!all && this.mirrored(e) && ['motif', 'pocket', 'button', 'border', 'trim'].includes(this.tool)) {
      const m = this.mirrorHit(hit);
      if (m && m.uv && Math.hypot(m.uv.x - hit.uv.x, m.uv.y - hit.uv.y) * MASK_RES > 6) this.place([m.uv.x * MASK_RES, m.uv.y * MASK_RES]);
    }
  }

  // find the garment surface at the mirror image of a hit (seen from the mirrored camera position)
  mirrorHit(hit) {
    const root = this.ws.customer.root, cam = this.ws.engine.camera;
    const mir = v => { const l = root.worldToLocal(v.clone()); l.x = -l.x; return root.localToWorld(l); };
    const target = mir(hit.point), from = mir(cam.position.clone());
    const dir = target.clone().sub(from).normalize();
    const rc = new THREE.Raycaster(from, dir);
    const hits = rc.intersectObject(this.g.mesh, false);
    if (!hits.length) return null;
    hits.sort((a, b) => a.point.distanceTo(target) - b.point.distanceTo(target));
    return hits[0].point.distanceTo(target) < 0.05 ? hits[0] : null;
  }

  place(pt) {
    const g = this.g, o = this.opt, st = this.st;
    const pieces = g.pieces;
    if (pt && !pieceAt(pieces, pt[0], pt[1]) && !['border', 'trim'].includes(this.tool)) { toast('Click on the fabric.'); return; }
    const thread = this.ws.steps.machine.currentThread();
    const piece = pt ? (pieceAt(pieces, pt[0], pt[1]) || pieces[0]) : pieces[0];
    const perimM = !pt ? pieces.reduce((s, p) => s + 2 * (p.widthM + p.heightM) * 0.6, 0) : 2 * (piece.widthM + piece.heightM) * 0.5;
    let d = null, minutes = 5;
    switch (this.tool) {
      case 'motif': {
        const use = Math.max(0.5, o.motifSize * o.motifSize * 900);
        if (!thread || thread.length < use) { toast(`Need ${use.toFixed(1)} m of thread on the machine's spool.`, 'bad'); return; }
        thread.length -= use;
        d = { kind: 'motif', x: pt[0], y: pt[1], sizeM: o.motifSize, rot: THREE.MathUtils.degToRad(o.rot), motif: o.motif, thread: { type: thread.type, color: thread.color }, dyes: [] };
        minutes = 8 + o.motifSize * 200; break;
      }
      case 'border': {
        const use = perimM * 2.5;
        if (!thread || thread.length < use) { toast(`Need ${use.toFixed(1)} m of thread on the machine's spool.`, 'bad'); return; }
        thread.length -= use;
        d = { kind: 'border', seed: pt, style: o.border, sizeM: o.borderSize, offsetM: o.borderSize * 0.9 + 0.004, thread: { type: thread.type, color: thread.color }, dyes: [] };
        minutes = 10 + perimM * 8; break;
      }
      case 'trim': {
        if (!o.trimSource) { toast('No trim material.', 'bad'); return; }
        const [kind, id] = o.trimSource.split(':');
        if (kind === 'r') {
          const r = st.ribbons.find(x => x.id === id);
          if (!r || r.length < perimM) { toast(`Need ${perimM.toFixed(1)} m of ribbon.`, 'bad'); return; }
          r.length -= perimM; if (r.length < 0.05) st.ribbons.splice(st.ribbons.indexOf(r), 1);
          d = { kind: 'trim', seed: pt, widthM: o.trimW, ribbon: { type: r.type, color: r.color }, dyes: [] };
        } else {
          const f = st.fabrics.find(x => x.id === id);
          const rows = f ? Math.ceil((perimM * o.trimW * 2 / fabricById(f.type).width) / CELL) + 1 : 0;
          if (!f || f.rows < rows) { toast('Not enough of that fabric for a strip.', 'bad'); return; }
          f.holes = f.holes.slice(rows * f.cols); f.rows -= rows; f.length = f.rows * CELL;
          if (f.rows <= 0) st.fabrics.splice(st.fabrics.indexOf(f), 1);
          d = { kind: 'trim', seed: pt, widthM: o.trimW, ribbon: { type: 'tape', color: f.color, fabric: f.type }, dyes: [] };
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
    this.ws.busy('Stitching…', () => { g.refreshMaterial(); this.renderBelt(); if (this.tray) { const t = this.tool; this.tray.remove(); this.openDecoTray(t); } });
  }
}

// ---------------------------------------------------------------------------------------------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function textTex(text, w, hh, font, color, bg) {
  const c = document.createElement('canvas'); c.width = w; c.height = hh;
  const ctx = c.getContext('2d');
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, w, hh); }
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, hh / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// pattern card: paper, a rendered silhouette of the template and its name
function cardTexture(ws, it, selected) {
  const W = 512, H = 364;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = it.off ? '#d9d0c0' : it.design ? '#f6e7c4' : '#fbf5e8'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = selected ? '#1aa0c0' : '#c9b494'; ctx.lineWidth = selected ? 14 : 4; ctx.strokeRect(6, 6, W - 12, H - 12);
  const th = templateThumb(ws.engine.renderer, it.template);
  if (th) ctx.drawImage(th, (W - 290) / 2, 24, 290, 250);
  ctx.fillStyle = '#2b2118'; ctx.font = 'bold 30px Georgia'; ctx.textAlign = 'center';
  let label = it.label;
  while (ctx.measureText(label).width > W - 40 && label.length > 4) label = label.slice(0, -2);
  if (label !== it.label) label += '…';
  ctx.fillText(label, W / 2, H - 42);
  ctx.font = 'italic 22px Georgia'; ctx.fillStyle = '#7a6a58';
  ctx.fillText(it.design ? 'your design' : CATEGORY_LABEL[it.template.category] || it.template.category, W / 2, H - 14);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// front-view silhouette of a template, rendered once into a small canvas
const thumbs = new WeakMap();
export function templateThumb(renderer, t) {
  if (thumbs.has(t)) return thumbs.get(t);
  const W = 290, H = 250;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(t.positions), 3));
  geo.setIndex(new THREE.BufferAttribute(t.indices, 1));
  geo.computeVertexNormals();
  const scene = new THREE.Scene();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x46719a, side: THREE.DoubleSide }));
  scene.add(mesh, new THREE.AmbientLight(0xffffff, 0.45));
  const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(0.6, 1, 2); scene.add(dl);
  const bb = new THREE.Box3().setFromBufferAttribute(geo.attributes.position);
  const ctr = bb.getCenter(new THREE.Vector3()), size = bb.getSize(new THREE.Vector3());
  const half = Math.max(size.x / W * H, size.y) * 0.55;
  const cam = new THREE.OrthographicCamera(-half * W / H, half * W / H, half, -half, 0.01, 10);
  cam.position.set(ctr.x, ctr.y, ctr.z + 3); cam.lookAt(ctr);
  const rt = new THREE.WebGLRenderTarget(W, H);
  const prevRT = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha();
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0); renderer.clear();
  renderer.render(scene, cam);
  const px = new Uint8Array(W * H * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, W, H, px);
  renderer.setRenderTarget(prevRT); renderer.setClearColor(prevClear, prevA);
  rt.dispose(); geo.dispose(); mesh.material.dispose();
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'); const id = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = ((H - 1 - y) * W + x) * 4, d = (y * W + x) * 4;
    for (let k = 0; k < 3; k++) id.data[d + k] = Math.round(255 * Math.pow(px[s + k] / 255, 1 / 2.2));
    id.data[d + 3] = px[s + 3];
  }
  ctx.putImageData(id, 0, 0);
  thumbs.set(t, c);
  return c;
}

function stencilIcon(kind) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d8c9a8'; roundRect(ctx, 4, 4, 56, 56, 8); ctx.fill();
  ctx.fillStyle = '#2b2118';
  ctx.beginPath();
  const cx = 32;
  switch (kind) {
    case 'Scoop': ctx.ellipse(cx, 14, 15, 18, 0, 0, Math.PI); break;
    case 'Square': ctx.rect(cx - 13, 8, 26, 24); break;
    case 'Sweetheart': ctx.moveTo(cx - 15, 8); ctx.lineTo(cx - 15, 18); ctx.quadraticCurveTo(cx - 12, 34, cx, 26); ctx.quadraticCurveTo(cx + 12, 34, cx + 15, 18); ctx.lineTo(cx + 15, 8); break;
    case 'Boat': ctx.moveTo(8, 8); ctx.lineTo(56, 8); ctx.quadraticCurveTo(cx, 22, 8, 8); break;
    case 'Keyhole': ctx.rect(cx - 3, 8, 6, 8); ctx.moveTo(cx + 7, 22); ctx.arc(cx, 22, 7, 0, Math.PI * 2); break;
    case 'Halter': ctx.moveTo(8, 8); ctx.lineTo(cx - 6, 8); ctx.lineTo(cx - 10, 40); ctx.lineTo(8, 40); ctx.moveTo(56, 8); ctx.lineTo(cx + 6, 8); ctx.lineTo(cx + 10, 40); ctx.lineTo(56, 40); break;
    case 'Off-shoulder': ctx.rect(8, 8, 48, 18); break;
    default: ctx.moveTo(cx - 14, 8); ctx.lineTo(cx, 36); ctx.lineTo(cx + 14, 8);
  }
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#8a7350'; ctx.lineWidth = 2; ctx.strokeRect(10, 6, 44, 50);
  return c;
}

let sctx = null;
export function snipSound() {
  try {
    sctx = sctx || new AudioContext();
    const t = sctx.currentTime, n = sctx.sampleRate * 0.08;
    const buf = sctx.createBuffer(1, n, sctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const src = sctx.createBufferSource(), f = sctx.createBiquadFilter(), g = sctx.createGain();
    src.buffer = buf; f.type = 'highpass'; f.frequency.value = 2500; g.gain.value = 0.25;
    src.connect(f).connect(g).connect(sctx.destination); src.start(t);
  } catch (e) { /* no audio */ }
}
