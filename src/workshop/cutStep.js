import * as THREE from 'three';
import { h, toast } from '../util/dom.js';
import { MASK_RES } from '../garment/bake.js';
import { footprint } from '../garment/patterns.js';
import { getFabricTile, fabricMaterial } from '../garment/fabricTex.js';
import { fabricById } from '../game/data.js';
import { CELL, trimRoll, fabricLabel } from '../game/state.js';
import { snipSound } from './designStep.js';

const R = MASK_RES;
const CW = 2048, CH = 970;           // table texture (the cutting mat is 1.9 × 0.9 m)
const FAB = { x0: 30, x1: 1570, y0: 30, y1: 940 };
const PILE = { x0: 1610, x1: 2030, y0: 30, y1: 940 };

// ---------------------------------------------------------------------------------------------
// The cutting table. Bolts of your fabric stand on the shelf behind it; click one to unroll it on
// the table. Paper pattern pieces wait at the end of the table: drag them onto the cloth, right-click
// to turn them. Pick up the scissors to cut a piece out (click it), split it (drag across it) or
// cut off used cloth (drag across the roll).
// ---------------------------------------------------------------------------------------------
export class CutStep {
  constructor(ws) {
    this.ws = ws;
    this.roll = null;
    this.scroll = 0;
    this.tool = 'hand';
  }
  get g() { return this.ws.garment; }
  get rolls() { return this.ws.game.state.fabrics; }

  build() {
    const ws = this.ws;
    const c = document.createElement('canvas'); c.width = CW; c.height = CH;
    this.canvas = c;
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    const mat = new THREE.MeshPhysicalMaterial({ map: this.tex, roughness: 0.85, sheen: 0.3, sheenColor: new THREE.Color(0xffffff), emissive: 0x000000 });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.9), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(-2.6, 0.9395, -4.6);
    plane.receiveShadow = true;
    ws.props.add(plane);
    this.plane = plane;
    ws.ia.add(plane, {
      scope: 'workroom', glow: false, cursor: 'default',
      enabled: () => ws.station === 'table',
      onDown: (hit, e) => this.down(this.px(hit), e),
      onDrag: (e, p) => this.drag(p && p.obj === plane ? this.px(p.hit) : null, e),
      onUp: e => this.up(e),
      onHover: hit => { this.hover = this.px(hit); if (this.carry || this.tool === 'scissors') this.draw(); },
      onWheel: e => { if (!this.roll) return; this.scroll = Math.max(-0.1, Math.min(this.roll.length - 0.3, this.scroll + e.deltaY * 0.0012)); this.draw(); },
      label: hit => this.tipLabel(this.px(hit)), sub: hit => this.tipSub(this.px(hit)),
    });
    // shelf of bolts behind the table
    const lib = ws.game.shop.lib;
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.0, 0.3), lib.M_WoodDark);
    shelf.position.set(-2.6, 0.5, -5.45);
    shelf.castShadow = shelf.receiveShadow = true;
    ws.props.add(shelf);
    this.bolts = new THREE.Group();
    ws.props.add(this.bolts);
    // scissors + pattern weights on the end of the table
    this.scissors = makeScissors();
    this.scissors.position.set(-1.58, 0.94, -4.3);
    this.scissors.rotation.y = 0.6;
    ws.props.add(this.scissors);
    ws.ia.add(this.scissors, { scope: 'workroom', enabled: () => ws.station === 'table', label: () => this.tool === 'scissors' ? 'Put the scissors down' : 'Fabric shears', sub: 'Click a piece on the cloth to cut it out · drag across a piece to split it · drag across the roll to cut off used cloth', onClick: () => this.setTool(this.tool === 'scissors' ? 'hand' : 'scissors') });
    const tin = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.022, 20), lib.M_Brass);
      w.position.set((i - 1) * 0.04, 0.011 + (i === 1 ? 0.022 : 0), i === 1 ? 0 : 0.02);
      w.castShadow = true;
      tin.add(w);
    }
    tin.position.set(-1.6, 0.94, -4.95);
    ws.props.add(tin);
    ws.ia.add(tin, { scope: 'workroom', enabled: () => ws.station === 'table', label: 'Pattern weights', sub: 'Click to lay out all waiting pieces on this cloth as tightly as possible', onClick: () => this.autoArrange() });
  }

  dispose() {}

  enter() {
    const ws = this.ws;
    ws.applyPose();
    if (!this.roll || !this.rolls.includes(this.roll)) { this.roll = this.rolls[0] || null; this.scroll = 0; }
    this._key = e => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'r' || e.key === 'R') this.rotateAt();
      if (e.key === 'Delete' || e.key === 'Backspace') this.unplaceAt();
    };
    this._ctx = e => { e.preventDefault(); this.rotateAt(); };
    window.addEventListener('keydown', this._key);
    ws.engine.canvas.addEventListener('contextmenu', this._ctx);
    this.refreshBolts();
    this.renderBelt();
    this.setTool('hand');
    this.draw();
  }

  escape() { if (this.carry) { this.carry = null; this.draw(); return true; } if (this.tool !== 'hand') { this.setTool('hand'); return true; } return false; }

  exit() {
    window.removeEventListener('keydown', this._key);
    this.ws.engine.canvas.removeEventListener('contextmenu', this._ctx);
    this.setTool('hand');
  }

  setTool(t) {
    this.tool = t;
    this.ws.ia.toolCursor = t === 'scissors' ? 'crosshair' : '';
    this.ws.engine.canvas.style.cursor = this.ws.ia.toolCursor;
    this.scissors.visible = t !== 'scissors';
    this.renderBelt();
    this.hintNow();
    this.draw();
  }

  hintNow() {
    const g = this.g;
    if (!g) return;
    const ws = this.ws;
    if (!this.rolls.length) ws.hint('You have no fabric — order some from the catalog in the shop.');
    else if (!this.roll) ws.hint('Click a bolt on the shelf to unroll it.');
    else if (g.allCut()) ws.hint('Every piece is cut! Take them to the sewing machine (3).');
    else if (this.tool === 'scissors') ws.hint('Shears: click a piece on the cloth to cut it out · drag across any piece (on the cloth or in the pile) to split it along a straight horizontal or vertical line · drag across the roll to cut off used cloth · Esc: put down');
    else ws.hint('Drag paper pieces from the end of the table onto the cloth · right-click turns · wheel slides the roll · pick up the shears to cut');
  }

  renderBelt() {
    const belt = this.ws.belt;
    belt.innerHTML = '';
    belt.style.display = '';
    const g = this.g;
    const tb = (id, ico, label, title, on) => h('button', { class: 'tool' + (on ? ' held' : ''), title, onclick: () => (typeof id === 'function' ? id() : this.setTool(this.tool === id ? 'hand' : id)) }, h('span', { class: 'ico' }, ico), h('span', { class: 'lbl' }, label));
    belt.append(
      tb('hand', '🖐', 'Hand', 'Move pattern pieces', this.tool === 'hand'),
      tb('scissors', '✂️', 'Shears', 'Cut, split and trim', this.tool === 'scissors'),
      tb(() => this.autoArrange(), '⚖', 'Weights', 'Lay out every waiting piece automatically', false),
      tb(() => this.rotateAt(), '⟳', 'Turn', 'Turn the piece under the cursor (or right-click / R)', false),
      h('span', { class: 'belt-note' }, g ? `${g.pieces.filter(p => p.status === 'cut').length}/${g.pieces.length} cut` : ''));
  }

  // ------------------------------------------------------------------ bolts
  refreshBolts() {
    const ws = this.ws;
    for (const b of [...this.bolts.children]) { ws.ia.remove(b); b.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); this.bolts.remove(b); }
    this.rolls.slice(0, 9).forEach((r, i) => {
      const f = fabricById(r.type);
      const rad = 0.03 + 0.045 * Math.min(1, r.length / 5);
      const grp = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.42, 24), fabricMaterial(r.type, r.color, 1));
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.44, 10), new THREE.MeshStandardMaterial({ color: 0x9a7a52, roughness: 0.9 }));
      body.castShadow = true;
      grp.add(body, core);
      // bolts lie on the shelf, running front to back; the one on the table is pulled forward
      grp.rotation.x = Math.PI / 2;
      grp.position.set(-3.5 + i * 0.2, 1.0 + rad, -5.45 + (r === this.roll ? 0.12 : 0));
      this.bolts.add(grp);
      ws.ia.add(grp, {
        scope: 'workroom', enabled: () => ws.station === 'table',
        label: `${fabricLabel(r)}${r === this.roll ? ' (on the table)' : ''}`,
        sub: `${f.width.toFixed(2)} m wide · ${r.length.toFixed(2)} m left · quality ${'★'.repeat(1 + Math.round(f.quality * 4))}${r === this.roll ? '' : ' · click to unroll'}`,
        onClick: () => { this.roll = r; this.scroll = 0; this.carry = null; this.refreshBolts(); this.hintNow(); this.draw(); },
      });
    });
  }

  // ------------------------------------------------------------------ geometry
  px(hit) { return hit && hit.uv ? { x: hit.uv.x * CW, y: (1 - hit.uv.y) * CH } : null; }

  scale() { return this.roll ? (FAB.y1 - FAB.y0) / fabricById(this.roll.type).width : 650; }
  // fabric metres (fx across the width, fy along the roll) <-> table texture pixels
  mat() { const s = this.scale(), W = fabricById(this.roll.type).width; return { s, W, e: FAB.x0 - this.scroll * s, f: FAB.y0 + W * s }; }
  toFabric(p) { const m = this.mat(); return { x: (m.f - p.y) / m.s, y: (p.x - m.e) / m.s }; }
  toCanvas(fx, fy) { const m = this.mat(); return { x: m.e + fy * m.s, y: m.f - fx * m.s }; }
  onFabric(p) { return p && p.x >= FAB.x0 && p.x <= FAB.x1 && p.y >= FAB.y0 - 6 && p.y <= FAB.y1 + 6; }
  inPile(p) { return p && p.x >= PILE.x0 && p.x <= PILE.x1; }
  dims(p, rot) { return rot % 2 ? { W: p.heightM, H: p.widthM } : { W: p.widthM, H: p.heightM }; }
  placedHere() { return this.roll ? this.g.pieces.filter(p => p.status === 'placed' && p.place.rollId === this.roll.id) : []; }

  occupancy(except) {
    const r = this.roll;
    const occ = new Uint8Array(r.holes);
    for (const p of this.placedHere()) {
      if (p === except) continue;
      const fp = footprint(p, p.place.rot, CELL);
      const x0 = Math.round(p.place.x / CELL), y0 = Math.round(p.place.y / CELL);
      for (let y = 0; y < fp.h; y++) for (let x = 0; x < fp.w; x++) if (fp.g[y * fp.w + x]) {
        const gx = x0 + x, gy = y0 + y;
        if (gx >= 0 && gy >= 0 && gx < r.cols && gy < r.rows) occ[gy * r.cols + gx] = 2;
      }
    }
    return occ;
  }

  fits(p, rot, x0, y0, occ) {
    const r = this.roll, fp = footprint(p, rot, CELL);
    if (x0 < 0 || y0 < 0 || x0 + fp.w > r.cols || y0 + fp.h > r.rows) return false;
    for (let y = 0; y < fp.h; y++) { const row = (y0 + y) * r.cols + x0, frow = y * fp.w; for (let x = 0; x < fp.w; x++) if (fp.g[frow + x] && occ[row + x]) return false; }
    return true;
  }

  valid(p) {
    if (!p.place || p.place.rollId !== this.roll.id) return true;
    return this.fits(p, p.place.rot, Math.round(p.place.x / CELL), Math.round(p.place.y / CELL), this.occupancy(p));
  }

  pieceUnder(fx, fy) {
    for (const p of this.placedHere().reverse()) {
      const d = this.dims(p, p.place.rot);
      if (fx >= p.place.x && fy >= p.place.y && fx <= p.place.x + d.W && fy <= p.place.y + d.H) {
        const fp = footprint(p, p.place.rot, CELL);
        const cx = Math.floor((fx - p.place.x) / CELL), cy = Math.floor((fy - p.place.y) / CELL);
        if (cx >= 0 && cy >= 0 && cx < fp.w && cy < fp.h && fp.g[cy * fp.w + cx]) return p;
      }
    }
    return null;
  }

  // pending pieces laid out at the end of the table
  // pending pieces laid out in rows at one shared scale, so every piece keeps its true size relative
  // to the others (a piece that is split doesn't appear to shrink)
  pileSlots() {
    const pend = this.g ? this.g.pieces.filter(p => p.status === 'pending') : [];
    const W = PILE.x1 - PILE.x0 - 20, top = PILE.y0 + 40, H = PILE.y1 - 50 - top, gap = 10;
    const layout = sc => {
      const slots = []; let x = 0, y = 0, rowH = 0;
      for (const p of pend) {
        const pw = p.widthM * sc, ph = p.heightM * sc;
        if (x > 0 && x + pw > W) { x = 0; y += rowH + gap; rowH = 0; }
        slots.push({ p, x, y, w: pw, h: ph });
        x += pw + gap; rowH = Math.max(rowH, ph);
      }
      return { slots, h: y + rowH };
    };
    const maxW = Math.max(0.01, ...pend.map(p => p.widthM));
    let sc = Math.min(this.scale(), W / maxW), L = layout(sc);
    for (let i = 0; i < 40 && L.h > H; i++) { sc *= 0.93; L = layout(sc); }
    // centre each row
    const rows = new Map();
    for (const q of L.slots) { if (!rows.has(q.y)) rows.set(q.y, []); rows.get(q.y).push(q); }
    for (const row of rows.values()) { const end = Math.max(...row.map(q => q.x + q.w)); for (const q of row) q.x += (W - end) / 2; }
    return L.slots.map(q => ({ ...q, x: PILE.x0 + 10 + q.x, y: top + q.y }));
  }

  // ------------------------------------------------------------------ drawing
  draw() {
    const ctx = this.canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#2f5a46'; ctx.fillRect(0, 0, CW, CH);
    // cutting-mat grid
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
    for (let x = 0; x < CW; x += 27) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, CH); ctx.stroke(); }
    for (let y = 0; y < CH; y += 27) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(CW, y); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.font = '18px sans-serif';
    for (let x = 0, n = 0; x < CW; x += 108, n += 4) ctx.fillText(String(n), x + 2, CH - 6);
    if (!this.g) { this.tex.needsUpdate = true; return; }
    if (this.roll) this.drawRoll(ctx);
    else {
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = 'italic 48px Georgia'; ctx.textAlign = 'center';
      ctx.fillText(this.rolls.length ? 'Click a bolt on the shelf to unroll it here' : 'No fabric — order some from the catalog', (FAB.x0 + FAB.x1) / 2, CH / 2);
      ctx.textAlign = 'left';
    }
    // pattern paper waiting at the end of the table
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = 'rgba(240,230,205,0.18)'; ctx.fillRect(PILE.x0, PILE.y0, PILE.x1 - PILE.x0, PILE.y1 - PILE.y0);
    ctx.fillStyle = '#f3ead6'; ctx.font = 'bold 26px Georgia'; ctx.fillText('Pattern pieces', PILE.x0 + 12, PILE.y0 + 28);
    for (const s of this.pileSlots()) {
      if (s.p === this.carry) continue;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
      ctx.drawImage(pieceCanvas(s.p, '#f7f0dc'), s.x, s.y, s.w, s.h);
      ctx.restore();
      ctx.fillStyle = '#5a4630'; ctx.font = 'bold 20px sans-serif'; ctx.fillText(s.p.name, s.x + 4, s.y + 20);
    }
    const done = this.g.pieces.filter(p => p.status === 'cut').length;
    ctx.fillStyle = '#f3ead6'; ctx.font = '22px Georgia';
    ctx.fillText(`${done} of ${this.g.pieces.length} cut`, PILE.x0 + 12, PILE.y1 - 12);
    // carried piece follows the cursor
    if (this.carry && this.hover) {
      if (this.roll && this.onFabric(this.hover)) {
        const pl = this.dropPlace(this.hover);
        const ok = this.fits(this.carry, pl.rot, Math.round(pl.x / CELL), Math.round(pl.y / CELL), this.occupancy(this.carry));
        this.withFabric(ctx, () => this.drawPiece(ctx, this.carry, pl, ok, true, 0.75));
      } else {
        const s = this.scale(), d = this.dims(this.carry, this.carryRot || 0);
        ctx.globalAlpha = 0.8;
        ctx.drawImage(pieceCanvas(this.carry, '#f7f0dc'), this.hover.x - d.H * s / 2, this.hover.y - d.W * s / 2, this.carry.widthM * s, this.carry.heightM * s);
        ctx.globalAlpha = 1;
      }
    }
    // scissors line
    if (this.cutLine) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.strokeStyle = '#ffeb7a'; ctx.lineWidth = 4; ctx.setLineDash([14, 8]);
      ctx.beginPath(); ctx.moveTo(this.cutLine.a.x, this.cutLine.a.y); ctx.lineTo(this.cutLine.b.x, this.cutLine.b.y); ctx.stroke(); ctx.setLineDash([]);
    }
    this.tex.needsUpdate = true;
  }

  withFabric(ctx, fn) {
    const m = this.mat();
    ctx.save();
    ctx.beginPath(); ctx.rect(FAB.x0, FAB.y0 - 10, FAB.x1 - FAB.x0, FAB.y1 - FAB.y0 + 20); ctx.clip();
    ctx.setTransform(0, -m.s, m.s, 0, m.e, m.f);
    fn(m);
    ctx.restore();
  }

  drawRoll(ctx) {
    const r = this.roll, f = fabricById(r.type);
    const tile = getFabricTile(r.type, r.color);
    this.withFabric(ctx, m => {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 14;
      const pat = ctx.createPattern(tile.albedo, 'repeat');
      const k = f.tileM / 512;
      pat.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, f.width, r.length);
      ctx.restore();
      // holes left by earlier cuts
      if (!this._holesC || this._holesFor !== r || this._holesN !== r.holes.length || this._holesDirty) {
        const hc = document.createElement('canvas'); hc.width = r.cols; hc.height = Math.max(1, r.rows);
        const hx = hc.getContext('2d'); const id = hx.createImageData(hc.width, hc.height);
        for (let i = 0; i < r.holes.length; i++) if (r.holes[i]) { id.data[i * 4] = 47; id.data[i * 4 + 1] = 90; id.data[i * 4 + 2] = 70; id.data[i * 4 + 3] = 255; }
        hx.putImageData(id, 0, 0);
        this._holesC = hc; this._holesFor = r; this._holesN = r.holes.length; this._holesDirty = false;
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this._holesC, 0, 0, r.cols * CELL, r.rows * CELL);
      ctx.imageSmoothingEnabled = true;
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2 / m.s; ctx.setLineDash([6 / m.s, 6 / m.s]);
      ctx.strokeRect(0, 0, f.width, r.length); ctx.setLineDash([]);
      for (const p of this.placedHere()) if (p !== this.dragging) this.drawPiece(ctx, p, p.place, this.valid(p), false, 1);
      if (this.dragging) this.drawPiece(ctx, this.dragging, this.dragging.place, this.valid(this.dragging), true, 0.85);
    });
    // the rolled-up rest of the bolt and a length ruler along the near edge
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const end = this.toCanvas(0, r.length);
    if (end.x < FAB.x1) {
      const grd = ctx.createLinearGradient(end.x, 0, end.x + 34, 0);
      grd.addColorStop(0, 'rgba(0,0,0,0.35)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grd; ctx.fillRect(end.x, FAB.y0, 34, FAB.y1 - FAB.y0);
    }
    ctx.fillStyle = '#f3ead6'; ctx.font = '20px sans-serif';
    for (let mm = Math.ceil(this.scroll * 10) / 10; mm <= r.length + 1e-6; mm += 0.1) {
      const c = this.toCanvas(0, mm);
      if (c.x > FAB.x1) break;
      const major = Math.abs(mm - Math.round(mm * 2) / 2) < 1e-3;
      ctx.fillRect(c.x, FAB.y1 + 4, 2, major ? 22 : 10);
      if (major) ctx.fillText(mm.toFixed(1) + ' m', c.x + 4, FAB.y1 + 24);
    }
    ctx.font = 'bold 26px Georgia'; ctx.fillStyle = '#f3ead6';
    ctx.fillText(`${fabricLabel(r)} · ${f.width.toFixed(2)} × ${r.length.toFixed(2)} m`, FAB.x0, FAB.y0 - 6);
  }

  drawPiece(ctx, p, pl, ok, selected, alpha) {
    const W = p.widthM, H = p.heightM;
    ctx.save();
    const rot = pl.rot | 0;
    ctx.translate(pl.x, pl.y);
    if (rot === 1) { ctx.translate(H, 0); ctx.rotate(Math.PI / 2); }
    else if (rot === 2) { ctx.translate(W, H); ctx.rotate(Math.PI); }
    else if (rot === 3) { ctx.translate(0, W); ctx.rotate(-Math.PI / 2); }
    ctx.globalAlpha = 0.7 * alpha;
    ctx.drawImage(pieceCanvas(p, ok ? (selected ? '#ffd56a' : '#e8cf8a') : '#ff4050'), 0, 0, W, H);
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // ------------------------------------------------------------------ pointer
  dropPlace(px) {
    const rot = this.carryRot || 0, d = this.dims(this.carry, rot);
    const f = this.toFabric(px);
    return { x: Math.round((f.x - d.W / 2) / CELL) * CELL, y: Math.round((f.y - d.H / 2) / CELL) * CELL, rot };
  }

  down(px, e) {
    if (!px || !this.g) return;
    if (this.tool === 'scissors') { this.cutLine = { a: px, b: px }; return; }
    if (this.inPile(px)) {
      const s = this.pileSlots().find(s => px.x >= s.x && px.x <= s.x + s.w && px.y >= s.y && px.y <= s.y + s.h);
      if (s) { this.carry = s.p; this.carryRot = this.carryRot || 0; this.hover = px; this.draw(); }
      return;
    }
    if (this.roll && this.onFabric(px)) {
      const f = this.toFabric(px);
      const p = this.pieceUnder(f.x, f.y);
      if (p) { this.dragging = p; this.dragOff = { x: f.x - p.place.x, y: f.y - p.place.y }; this.draw(); }
    }
  }

  drag(px) {
    if (!px) return;
    this.hover = px;
    if (this.cutLine) {
      // shears cut straight: snapped to the horizontal or vertical, whichever is closer
      const a = this.cutLine.a;
      this.cutLine.b = Math.abs(px.x - a.x) >= Math.abs(px.y - a.y) ? { x: px.x, y: a.y } : { x: a.x, y: px.y };
      this.draw(); return;
    }
    if (this.dragging && this.onFabric(px)) {
      const f = this.toFabric(px);
      this.dragging.place.x = Math.round((f.x - this.dragOff.x) / CELL) * CELL;
      this.dragging.place.y = Math.round((f.y - this.dragOff.y) / CELL) * CELL;
    }
    this.draw();
  }

  up() {
    const px = this.hover;
    if (this.cutLine) {
      const { a, b } = this.cutLine;
      this.cutLine = null;
      if (Math.hypot(b.x - a.x, b.y - a.y) < 12) this.snipAt(a);
      else if (this.inPile(a) || this.inPile(b)) this.pileSplit(a, b);
      else this.scissorLine(a, b);
      this.draw();
      return;
    }
    if (this.carry) {
      if (this.roll && this.onFabric(px)) {
        const p = this.carry, pl = this.dropPlace(px);
        p.place = { rollId: this.roll.id, type: this.roll.type, color: this.roll.color, ...pl };
        p.status = 'placed';
        if (!this.valid(p)) {
          const W = fabricById(this.roll.type).width;
          toast(Math.min(p.widthM, p.heightM) > W ? `Piece ${p.name} is wider than this cloth (${W.toFixed(2)} m). Pick up the shears and drag across it in the pattern pile to split it in two.` : 'That overlaps another piece or hangs off the cloth — move it before cutting.', 'bad');
        }
      }
      this.carry = null;
      this.draw();
      return;
    }
    if (this.dragging) {
      if (px && this.inPile(px)) { this.dragging.status = 'pending'; this.dragging.place = null; }
      this.dragging = null;
      this.draw();
    }
  }

  tipLabel(px) {
    if (!px || !this.g) return null;
    if (this.inPile(px)) { const s = this.pileSlots().find(s => px.x >= s.x && px.x <= s.x + s.w && px.y >= s.y && px.y <= s.y + s.h); return s ? `Pattern piece ${s.p.name}` : null; }
    if (this.roll && this.onFabric(px)) { const f = this.toFabric(px); const p = this.pieceUnder(f.x, f.y); return p ? `Piece ${p.name}${this.valid(p) ? '' : ' (overlapping!)'}` : null; }
    return null;
  }
  tipSub(px) {
    if (!px || !this.g) return null;
    if (this.inPile(px)) { const s = this.pileSlots().find(s => px.x >= s.x && px.x <= s.x + s.w && px.y >= s.y && px.y <= s.y + s.h); return s ? `${(s.p.widthM * 100).toFixed(0)} × ${(s.p.heightM * 100).toFixed(0)} cm · drag it onto the cloth` : null; }
    if (this.roll && this.onFabric(px)) { const f = this.toFabric(px); const p = this.pieceUnder(f.x, f.y); return p ? (this.tool === 'scissors' ? 'Click to cut it out' : 'Drag to move · right-click to turn · drag back to the paper pile to lift it') : null; }
    return null;
  }

  rotateAt() {
    if (this.carry) { this.carryRot = ((this.carryRot || 0) + 1) % 4; this.draw(); return; }
    const px = this.hover;
    if (!px || !this.roll || !this.onFabric(px)) return;
    const f = this.toFabric(px);
    const p = this.pieceUnder(f.x, f.y);
    if (!p) return;
    const d0 = this.dims(p, p.place.rot);
    p.place.rot = (p.place.rot + 1) % 4;
    const d1 = this.dims(p, p.place.rot);
    p.place.x = Math.round((p.place.x + d0.W / 2 - d1.W / 2) / CELL) * CELL; p.place.y = Math.round((p.place.y + d0.H / 2 - d1.H / 2) / CELL) * CELL;
    this.draw();
  }

  unplaceAt() {
    const px = this.hover;
    if (!px || !this.roll || !this.onFabric(px)) return;
    const f = this.toFabric(px);
    const p = this.pieceUnder(f.x, f.y);
    if (p) { p.status = 'pending'; p.place = null; this.draw(); }
  }

  // ------------------------------------------------------------------ scissors
  snipAt(px) {
    if (!this.roll || !this.onFabric(px)) return;
    const f = this.toFabric(px);
    const p = this.pieceUnder(f.x, f.y);
    if (!p) { toast('Click a pattern piece on the cloth to cut it out.'); return; }
    this.cut([p]);
  }

  scissorLine(a, b) {
    if (!this.roll || !this.onFabric(a) || !this.onFabric(b)) return;
    const fa = this.toFabric(a), fb = this.toFabric(b);
    let target = null;
    for (let t = 0; t <= 1 && !target; t += 0.02) target = this.pieceUnder(fa.x + (fb.x - fa.x) * t, fa.y + (fb.y - fa.y) * t);
    if (target) { this.doSplit(fa, fb); return; }
    // a cut straight across the roll: discard everything before it
    const W = fabricById(this.roll.type).width;
    if (Math.abs(fb.x - fa.x) > W * 0.6) this.trimAt((fa.y + fb.y) / 2);
    else toast('Drag across a piece to split it, or all the way across the cloth to cut off the used part.');
  }

  toMask(p, fx, fy) {
    const pl = p.place, W = p.widthM, H = p.heightM;
    const x = fx - pl.x, y = fy - pl.y;
    let lx, ly;
    switch (pl.rot | 0) {
      case 1: lx = y; ly = H - x; break;
      case 2: lx = W - x; ly = H - y; break;
      case 3: lx = W - y; ly = x; break;
      default: lx = x; ly = y;
    }
    return [p.x + lx / p.su * R, p.y + ly / p.sv * R];
  }

  // shears across a paper piece still in the pile: split the pattern before it goes on the cloth
  pileSplit(a, b) {
    const slots = this.pileSlots();
    let s = null;
    for (let t = 0; t <= 1 && !s; t += 0.02) {
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      s = slots.find(q => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h && q.p.bitmap[Math.floor((y - q.y) / q.h * q.p.h) * q.p.w + Math.floor((x - q.x) / q.w * q.p.w)]);
    }
    if (!s) { toast('Drag the shears across a pattern piece to split it.'); return; }
    const p = s.p;
    const toM = v => [p.x + (v.x - s.x) / s.w * p.w, p.y + (v.y - s.y) / s.h * p.h];
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const ext = Math.max(s.w, s.h) * 2 / len;
    const A = toM({ x: a.x - dx * ext, y: a.y - dy * ext }), B = toM({ x: b.x + dx * ext, y: b.y + dy * ext });
    const parts = this.g.split(p, A[0], A[1], B[0], B[1]);
    if (!parts) { toast('That line does not divide the piece.'); return; }
    for (const q of parts) { q.status = 'pending'; q.place = null; }
    snipSound();
    this.ws.spend(2);
    toast(`Pattern ${p.name} split into ${parts.map(q => q.name).join(' + ')} — the new edge will be sewn back together.`);
    this.renderBelt();
    this.draw();
  }

  doSplit(a, b) {
    let target = null;
    for (let t = 0; t <= 1 && !target; t += 0.02) target = this.pieceUnder(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
    if (!target) return;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    const ext = Math.max(target.widthM, target.heightM) * 2 / len;
    const A = this.toMask(target, a.x - dx * ext, a.y - dy * ext), B = this.toMask(target, b.x + dx * ext, b.y + dy * ext);
    const parent = target;
    const parts = this.g.split(parent, A[0], A[1], B[0], B[1]);
    if (!parts) { toast('That line does not divide the piece.'); return; }
    for (const s of parts) {
      const corners = [[s.x, s.y], [s.x + s.w, s.y], [s.x, s.y + s.h], [s.x + s.w, s.y + s.h]].map(([mx, my]) => {
        const lx = (mx - parent.x) * parent.su / R, ly = (my - parent.y) * parent.sv / R;
        const W = parent.widthM, H = parent.heightM;
        switch (parent.place.rot | 0) { case 1: return [H - ly, lx]; case 2: return [W - lx, H - ly]; case 3: return [ly, W - lx]; default: return [lx, ly]; }
      });
      s.place = { ...parent.place, x: Math.round((parent.place.x + Math.min(...corners.map(c => c[0]))) / CELL) * CELL, y: Math.round((parent.place.y + Math.min(...corners.map(c => c[1]))) / CELL) * CELL };
      s.status = 'placed';
    }
    snipSound();
    this.ws.spend(2);
    toast(`Piece ${parent.name} split into ${parts.map(p => p.name).join(' + ')} — the new edge will be sewn back together.`);
    this.renderBelt();
  }

  trimAt(y) {
    const r = this.roll;
    const rows = Math.round(y / CELL);
    if (rows <= 0) return;
    const lost = this.placedHere().filter(p => p.place.y < y);
    for (const p of lost) { p.status = 'pending'; p.place = null; }
    trimRoll(r, rows);
    for (const p of this.placedHere()) p.place.y = Math.round((p.place.y - rows * CELL) / CELL) * CELL;
    this._holesDirty = true;
    this.scroll = 0;
    snipSound();
    toast(`Cut off ${y.toFixed(2)} m of used cloth${lost.length ? ` (${lost.length} piece(s) went back to the pile)` : ''}.`);
    if (r.rows <= 0) { this.rolls.splice(this.rolls.indexOf(r), 1); this.roll = this.rolls[0] || null; toast('That bolt is used up.'); }
    this.refreshBolts();
    this.ws.spend(2);
  }

  autoArrange() {
    if (!this.roll || !this.g) { toast('Unroll a bolt first.'); return; }
    const pend = this.g.pieces.filter(p => p.status === 'pending').sort((a, b) => b.areaM2 - a.areaM2);
    if (!pend.length) { toast('Nothing left to place.'); return; }
    const r = this.roll;
    let placed = 0;
    for (const p of pend) {
      const occ = this.occupancy(null);
      let best = null;
      for (let rot = 0; rot < 4; rot++) {
        const fp = footprint(p, rot, CELL);
        outer: for (let y = 0; y + fp.h <= r.rows; y += 2) for (let x = 0; x + fp.w <= r.cols; x += 2) {
          if (this.fits(p, rot, x, y, occ)) { if (!best || y + fp.h < best.y + best.h || (y + fp.h === best.y + best.h && x < best.x)) best = { rot, x, y, h: fp.h }; break outer; }
        }
      }
      if (best) {
        p.place = { rollId: r.id, type: r.type, color: r.color, x: best.x * CELL, y: best.y * CELL, rot: best.rot };
        p.status = 'placed'; placed++;
      }
    }
    toast(placed ? `Weighted down ${placed} piece(s).` : 'No room on this cloth — split pieces or use another bolt.', placed ? '' : 'bad');
    this.draw();
  }

  cut(list) {
    const r = this.roll;
    if (list.some(p => !this.valid(p))) { toast('That piece overlaps another or hangs off the cloth.', 'bad'); return; }
    for (const p of list) {
      const fp = footprint(p, p.place.rot, CELL);
      const x0 = Math.round(p.place.x / CELL), y0 = Math.round(p.place.y / CELL);
      for (let y = 0; y < fp.h; y++) for (let x = 0; x < fp.w; x++) if (fp.g[y * fp.w + x]) r.holes[(y0 + y) * r.cols + x0 + x] = 1;
      p.status = 'cut';
      p.fabricQuality = fabricById(r.type).quality;
    }
    this._holesDirty = true;
    snipSound();
    this.ws.spend(4 + list.length * 3);
    this.ws.garment.refreshMaterial();
    this.renderBelt();
    this.ws.drawDock();
    this.hintNow();
    if (this.g.allCut()) toast('All pieces cut! On to the sewing machine.', 'good');
    this.draw();
  }
}

function pieceCanvas(p, color) {
  const key = '_pc' + color;
  if (p[key]) return p[key];
  const c = document.createElement('canvas'); c.width = p.w; c.height = p.h;
  const ctx = c.getContext('2d'); const id = ctx.createImageData(p.w, p.h);
  const col = [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)];
  const on = (x, y) => x >= 0 && y >= 0 && x < p.w && y < p.h && p.bitmap[y * p.w + x];
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const i = y * p.w + x;
    if (!p.bitmap[i]) continue;
    // pencil line along the pattern's edge so it reads as paper on any cloth
    const edge = !on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1);
    const c = edge ? [70, 45, 25] : col;
    id.data[i * 4] = c[0]; id.data[i * 4 + 1] = c[1]; id.data[i * 4 + 2] = c[2]; id.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(id, 0, 0);
  p[key] = c;
  return c;
}

function makeScissors() {
  const g = new THREE.Group();
  const steel = new THREE.MeshPhysicalMaterial({ color: 0xd8dde2, metalness: 1, roughness: 0.22 });
  const handle = new THREE.MeshPhysicalMaterial({ color: 0x1c1c22, roughness: 0.5, clearcoat: 0.6 });
  for (const s of [-1, 1]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.004, 0.012), steel);
    blade.position.set(0.075, 0.004, 0); blade.rotation.y = s * 0.12;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 8, 18), handle);
    ring.rotation.x = Math.PI / 2; ring.position.set(-0.035, 0.006, s * 0.024);
    g.add(blade, ring);
  }
  const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.012, 10), steel);
  pivot.position.set(0, 0.006, 0);
  g.add(pivot);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
