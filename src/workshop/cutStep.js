import { h, toast, confirmBox, swatch } from '../util/dom.js';
import { MASK_RES } from '../garment/bake.js';
import { footprint } from '../garment/patterns.js';
import { getFabricTile, swatchURL } from '../garment/fabricTex.js';
import { fabricById } from '../game/data.js';
import { CELL, trimRoll, fabricLabel } from '../game/state.js';

const R = MASK_RES;

// ---------------------------------------------------------------------------------------------
// Cutting step: lay the pattern pieces out on a fabric roll (limited width × length), split
// pieces if they don't fit, cut them out, discard used fabric off the roll, switch rolls.
// ---------------------------------------------------------------------------------------------
export class CutStep {
  constructor(ws) {
    this.ws = ws;
    this.roll = null;
    this.mode = 'move';
    this.scroll = 0;
    this.zoom = 1;
    this.sel = null;
  }
  get g() { return this.ws.garment; }
  get rolls() { return this.ws.game.state.fabrics; }

  enter() {
    this.ws.customer.anim.play('pose');
    if (!this.roll || !this.rolls.includes(this.roll)) this.roll = this.rolls[0] || null;
    this._key = e => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'r' || e.key === 'R') this.rotateSel();
      if (e.key === 'Delete' || e.key === 'Backspace') this.unplaceSel();
      if (e.key === 'Escape') { this.carry = null; this.setMode('move'); }
    };
    window.addEventListener('keydown', this._key);
    this.render();
  }
  exit() { window.removeEventListener('keydown', this._key); }

  render() {
    const ws = this.ws;
    ws.left.innerHTML = ''; ws.right.innerHTML = ''; ws.right.classList.remove('narrow');
    const g = this.g;
    const pending = g.pieces.filter(p => p.status !== 'cut');
    const done = g.pieces.filter(p => p.status === 'cut');
    const left = h('div', { class: 'panel scroll col', style: { flex: 1 } },
      h('h3', {}, '2 · Cut fabric'),
      h('div', { class: 'muted' }, 'Pick a fabric, place every pattern piece on it, then cut. Pieces can come from different fabrics.'),
      h('h4', {}, 'Your fabric'),
      this.rolls.length ? h('div', { class: 'col' }, this.rolls.map(r => {
        const f = fabricById(r.type);
        return h('div', { class: 'card row' + (r === this.roll ? ' selected' : ''), style: { cursor: 'pointer' }, onclick: () => { this.roll = r; this.scroll = 0; this.render(); } },
          swatch(swatchURL(r.type, r.color)),
          h('div', { class: 'grow' }, h('b', {}, fabricLabel(r)), h('div', { class: 'muted' }, `${f.width.toFixed(2)} m wide · ${r.length.toFixed(2)} m left · quality ${'★'.repeat(1 + Math.round(f.quality * 4))}`)));
      })) : h('p', { class: 'muted' }, 'You have no fabric! Buy some from the catalog (top right).'),
      h('h4', {}, `Pattern pieces (${done.length}/${g.pieces.length} cut)`),
      h('div', { class: 'pieces-list' }, g.pieces.map(p => this.thumb(p))),
      h('div', { class: 'muted' }, 'Click a piece, then click on the fabric to place it. R rotates, Delete takes it off the fabric.'),
      h('hr'),
      h('div', { class: 'row' },
        h('button', { class: 'small' + (this.mode === 'split' ? ' active' : ''), onclick: () => this.setMode(this.mode === 'split' ? 'move' : 'split') }, '✂ Split a piece'),
        h('button', { class: 'small' + (this.mode === 'trim' ? ' active' : ''), onclick: () => this.setMode(this.mode === 'trim' ? 'move' : 'trim') }, '🗑 Trim used fabric'),
        h('button', { class: 'small', onclick: () => this.autoArrange() }, '⚙ Auto-arrange'),
        h('button', { class: 'small', onclick: () => this.rotateSel() }, '⟳ Rotate (R)')),
      this.mode === 'split' ? h('div', { class: 'muted' }, 'Drag a straight line across a placed piece to split it in two. The new edge will be sewn back together.') : null,
      this.mode === 'trim' ? h('div', { class: 'muted' }, 'Click on the fabric where to cut across the roll; everything above the line is discarded.') : null,
      h('hr'),
      h('div', { class: 'row' },
        h('button', { onclick: () => ws.setStep('design'), disabled: done.length > 0 }, '← Back to design'),
        h('button', { class: 'primary', disabled: !this.placedHere().length || this.placedHere().some(p => !this.valid(p)), onclick: () => this.cut() }, `Cut ${this.placedHere().length} piece(s)`),
        h('button', { class: 'primary', disabled: !g.allCut(), onclick: () => ws.setStep('finish') }, 'Next: sew →')),
      pending.length === 0 ? h('div', { class: 'muted' }, 'All pieces are cut!') : null);
    ws.left.appendChild(left);

    const box = h('div', { class: 'fabricbox' });
    const c = h('canvas');
    box.appendChild(c);
    this.canvas = c;
    const f = this.roll ? fabricById(this.roll.type) : null;
    ws.right.appendChild(h('div', { class: 'panel col', style: { flex: 1, display: 'flex' } },
      h('div', { class: 'row' }, h('b', { class: 'grow' }, this.roll ? `${fabricLabel(this.roll)} — ${f.width.toFixed(2)} × ${this.roll.length.toFixed(2)} m` : 'No fabric selected'),
        h('span', { class: 'muted' }, 'wheel: scroll · ctrl+wheel: zoom')),
      box));
    this.bind(c);
    requestAnimationFrame(() => this.draw());
  }

  thumb(p) {
    const c = document.createElement('canvas');
    const s = 58 / Math.max(p.w, p.h);
    c.width = Math.max(1, Math.round(p.w * s)); c.height = Math.max(1, Math.round(p.h * s));
    c.getContext('2d').drawImage(this.pieceCanvas(p), 0, 0, c.width, c.height);
    const cls = 'piece-thumb' + (p.status === 'cut' ? ' done' : '') + (this.sel === p || this.carry === p ? ' card selected' : '');
    return h('div', { class: cls, title: `${p.name}: ${(p.widthM * 100).toFixed(0)} × ${(p.heightM * 100).toFixed(0)} cm`, onclick: () => {
      if (p.status === 'cut') return;
      if (!this.roll) { toast('Select a fabric first.'); return; }
      this.carry = p; this.sel = p; this.setMode('move');
    } }, c, h('span', { class: 'lbl' }, p.name + (p.status === 'placed' ? ' •' : '')));
  }

  pieceCanvas(p, color = '#f2e3c8') {
    const key = '_pc' + color;
    if (p[key]) return p[key];
    const c = document.createElement('canvas'); c.width = p.w; c.height = p.h;
    const ctx = c.getContext('2d'); const id = ctx.createImageData(p.w, p.h);
    const col = [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)];
    for (let i = 0; i < p.bitmap.length; i++) if (p.bitmap[i]) { id.data[i * 4] = col[0]; id.data[i * 4 + 1] = col[1]; id.data[i * 4 + 2] = col[2]; id.data[i * 4 + 3] = 255; }
    ctx.putImageData(id, 0, 0);
    p[key] = c;
    return c;
  }

  setMode(m) { this.mode = m; this.splitLine = null; this.trimY = null; this.render(); }

  placedHere() { return this.roll ? this.g.pieces.filter(p => p.status === 'placed' && p.place.rollId === this.roll.id) : []; }

  // ------------------------------------------------------------------ geometry
  layout() {
    const c = this.canvas, r = this.roll;
    const pad = 20;
    const scale = (c.width - pad * 2) / r.width * this.zoom; // px per metre
    return { pad, scale, ox: pad, oy: pad - this.scroll * scale };
  }
  toFabric(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * this.canvas.width / rect.width, y = (e.clientY - rect.top) * this.canvas.height / rect.height;
    const L = this.layout();
    return { x: (x - L.ox) / L.scale, y: (y - L.oy) / L.scale, cx: x, cy: y };
  }
  dims(p, rot) { return rot % 2 ? { W: p.heightM, H: p.widthM } : { W: p.widthM, H: p.heightM }; }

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

  // ------------------------------------------------------------------ drawing
  draw() {
    const c = this.canvas; if (!c || !c.isConnected) return;
    const rect = c.getBoundingClientRect();
    if (c.width !== Math.round(rect.width) || c.height !== Math.round(rect.height)) { c.width = Math.round(rect.width); c.height = Math.round(rect.height); }
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#3b2f25'; ctx.fillRect(0, 0, c.width, c.height);
    // table grain
    ctx.fillStyle = 'rgba(255,255,255,0.03)'; for (let i = 0; i < c.height; i += 7) ctx.fillRect(0, i, c.width, 2);
    if (!this.roll) return;
    const r = this.roll, f = fabricById(r.type), L = this.layout();
    const tile = getFabricTile(r.type, r.color);
    // fabric
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 12;
    const pat = ctx.createPattern(tile.albedo, 'repeat');
    const k = L.scale * f.tileM / 512;
    pat.setTransform(new DOMMatrix([k, 0, 0, k, L.ox, L.oy]));
    ctx.fillStyle = pat;
    ctx.fillRect(L.ox, L.oy, r.width * L.scale, r.length * L.scale);
    ctx.restore();
    // holes (already cut)
    if (!this._holesC || this._holesFor !== r || this._holesN !== r.holes.length || this._holesDirty) {
      const hc = document.createElement('canvas'); hc.width = r.cols; hc.height = Math.max(1, r.rows);
      const hx = hc.getContext('2d'); const id = hx.createImageData(hc.width, hc.height);
      for (let i = 0; i < r.holes.length; i++) if (r.holes[i]) { id.data[i * 4] = 59; id.data[i * 4 + 1] = 47; id.data[i * 4 + 2] = 37; id.data[i * 4 + 3] = 255; }
      hx.putImageData(id, 0, 0);
      this._holesC = hc; this._holesFor = r; this._holesN = r.holes.length; this._holesDirty = false;
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this._holesC, L.ox, L.oy, r.cols * CELL * L.scale, r.rows * CELL * L.scale);
    ctx.imageSmoothingEnabled = true;
    // selvedge
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.setLineDash([4, 4]);
    ctx.strokeRect(L.ox + 0.5, L.oy + 0.5, r.width * L.scale, r.length * L.scale); ctx.setLineDash([]);
    // ruler
    ctx.fillStyle = '#e8d8bd'; ctx.font = '11px sans-serif';
    for (let m = 0; m <= r.length + 0.001; m += 0.1) {
      const y = L.oy + m * L.scale;
      if (y < -10 || y > c.height + 10) continue;
      const major = Math.abs(m - Math.round(m * 2) / 2) < 0.001;
      ctx.fillRect(L.ox - (major ? 12 : 6), y, major ? 12 : 6, 1);
      if (major) ctx.fillText(m.toFixed(1) + 'm', 2, y - 2);
    }
    // placed pieces
    for (const p of this.placedHere()) this.drawPiece(ctx, p, p.place, L, this.valid(p), p === this.sel);
    // carried piece
    if (this.carry && this.hover) {
      const rot = this.carryRot || 0, d = this.dims(this.carry, rot);
      const pl = { x: Math.round((this.hover.x - d.W / 2) / CELL) * CELL, y: Math.round((this.hover.y - d.H / 2) / CELL) * CELL, rot };
      const ok = this.fits(this.carry, rot, Math.round(pl.x / CELL), Math.round(pl.y / CELL), this.occupancy(this.carry));
      ctx.globalAlpha = 0.75; this.drawPiece(ctx, this.carry, pl, L, ok, true); ctx.globalAlpha = 1;
    }
    if (this.splitLine) {
      ctx.strokeStyle = '#ff4060'; ctx.lineWidth = 2; ctx.setLineDash([8, 4]);
      ctx.beginPath(); ctx.moveTo(this.splitLine[0], this.splitLine[1]); ctx.lineTo(this.splitLine[2], this.splitLine[3]); ctx.stroke(); ctx.setLineDash([]);
    }
    if (this.mode === 'trim' && this.trimY !== null && this.trimY !== undefined) {
      const y = L.oy + this.trimY * L.scale;
      ctx.fillStyle = 'rgba(200,40,40,0.25)'; ctx.fillRect(L.ox, L.oy, r.width * L.scale, y - L.oy);
      ctx.strokeStyle = '#ff4060'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(L.ox - 10, y); ctx.lineTo(L.ox + r.width * L.scale + 10, y); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillText(`✂ discard ${this.trimY.toFixed(2)} m`, L.ox + 6, y - 6);
    }
  }

  drawPiece(ctx, p, pl, L, ok, selected) {
    const W = p.widthM * L.scale, H = p.heightM * L.scale;
    const X = L.ox + pl.x * L.scale, Y = L.oy + pl.y * L.scale;
    ctx.save();
    const rot = pl.rot | 0;
    if (rot === 1) { ctx.translate(X + H, Y); ctx.rotate(Math.PI / 2); }
    else if (rot === 2) { ctx.translate(X + W, Y + H); ctx.rotate(Math.PI); }
    else if (rot === 3) { ctx.translate(X, Y + W); ctx.rotate(-Math.PI / 2); }
    else ctx.translate(X, Y);
    ctx.globalAlpha *= 0.55;
    ctx.drawImage(this.pieceCanvas(p, ok ? (selected ? '#ffe08a' : '#fff6e0') : '#ff4050'), 0, 0, W, H);
    ctx.globalAlpha /= 0.55;
    ctx.strokeStyle = ok ? (selected ? '#ffcc33' : '#ffffff') : '#ff2040'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 3]);
    ctx.strokeRect(0, 0, W, H); ctx.setLineDash([]);
    ctx.restore();
    ctx.fillStyle = '#1b130c'; ctx.font = 'bold 13px sans-serif';
    const d = this.dims(p, rot);
    ctx.fillText(p.name, X + d.W * L.scale / 2 - 4, Y + d.H * L.scale / 2 + 4);
  }

  // ------------------------------------------------------------------ interaction
  pieceUnder(fx, fy) {
    for (const p of this.placedHere().reverse()) {
      const d = this.dims(p, p.place.rot);
      if (fx >= p.place.x && fy >= p.place.y && fx <= p.place.x + d.W && fy <= p.place.y + d.H) {
        // test bitmap
        const fp = footprint(p, p.place.rot, CELL);
        const cx = Math.floor((fx - p.place.x) / CELL), cy = Math.floor((fy - p.place.y) / CELL);
        if (cx >= 0 && cy >= 0 && cx < fp.w && cy < fp.h && fp.g[cy * fp.w + cx]) return p;
      }
    }
    return null;
  }

  bind(c) {
    c.addEventListener('contextmenu', e => { e.preventDefault(); if (this.carry) { this.carryRot = ((this.carryRot || 0) + 1) % 4; this.draw(); } else this.rotateSel(); });
    c.addEventListener('wheel', e => {
      e.preventDefault();
      if (!this.roll) return;
      if (e.ctrlKey) this.zoom = Math.min(4, Math.max(0.3, this.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
      else this.scroll = Math.max(-0.2, Math.min(this.roll.length, this.scroll + e.deltaY * 0.0015 / this.zoom));
      this.draw();
    }, { passive: false });
    let drag = null;
    c.addEventListener('pointerdown', e => {
      if (!this.roll || e.button !== 0) return;
      const f = this.toFabric(e);
      if (this.mode === 'trim') { this.trimY = Math.max(0, Math.min(this.roll.length, f.y)); this.draw(); this.confirmTrim(); return; }
      if (this.mode === 'split') { drag = { split: true, x0: f.cx, y0: f.cy }; this.splitLine = [f.cx, f.cy, f.cx, f.cy]; return; }
      if (this.carry) { this.drop(f); return; }
      const p = this.pieceUnder(f.x, f.y);
      this.sel = p;
      if (p) drag = { p, dx: f.x - p.place.x, dy: f.y - p.place.y };
      this.draw();
    });
    c.addEventListener('pointermove', e => {
      if (!this.roll) return;
      const f = this.toFabric(e);
      this.hover = f;
      if (this.mode === 'trim') { this.trimY = Math.max(0, Math.min(this.roll.length, f.y)); this.draw(); return; }
      if (drag && drag.split) { this.splitLine = [drag.x0, drag.y0, f.cx, f.cy]; this.draw(); return; }
      if (drag && drag.p) {
        drag.p.place.x = Math.round((f.x - drag.dx) / CELL) * CELL; drag.p.place.y = Math.round((f.y - drag.dy) / CELL) * CELL;
      }
      this.draw();
    });
    c.addEventListener('pointerup', e => {
      if (drag && drag.split) {
        const f = this.toFabric(e);
        const L = this.layout();
        const a = { x: (drag.x0 - L.ox) / L.scale, y: (drag.y0 - L.oy) / L.scale }, b = { x: f.x, y: f.y };
        this.splitLine = null;
        if (Math.hypot(b.x - a.x, b.y - a.y) > 0.02) this.doSplit(a, b);
        else this.draw();
      } else if (drag && drag.p) this.render();
      drag = null;
    });
    c.addEventListener('pointerleave', () => { this.hover = null; this.draw(); });
  }

  drop(f) {
    const p = this.carry, rot = this.carryRot || 0, d = this.dims(p, rot);
    p.place = { rollId: this.roll.id, type: this.roll.type, color: this.roll.color, x: Math.round((f.x - d.W / 2) / CELL) * CELL, y: Math.round((f.y - d.H / 2) / CELL) * CELL, rot };
    p.status = 'placed';
    this.carry = null; this.sel = p;
    this.render();
  }

  rotateSel() {
    const p = this.sel;
    if (this.carry) { this.carryRot = ((this.carryRot || 0) + 1) % 4; this.draw(); return; }
    if (!p || p.status !== 'placed') return;
    const d0 = this.dims(p, p.place.rot);
    p.place.rot = (p.place.rot + 1) % 4;
    const d1 = this.dims(p, p.place.rot);
    p.place.x = Math.round((p.place.x + d0.W / 2 - d1.W / 2) / CELL) * CELL; p.place.y = Math.round((p.place.y + d0.H / 2 - d1.H / 2) / CELL) * CELL;
    this.render();
  }

  unplaceSel() {
    const p = this.sel;
    if (!p || p.status !== 'placed') return;
    p.status = 'pending'; p.place = null; this.sel = null;
    this.render();
  }

  // fabric-space point -> piece mask pixel (inverse of the placement)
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

  doSplit(a, b) {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    // find a placed piece crossed by the line
    let target = null;
    for (let t = 0; t <= 1 && !target; t += 0.02) target = this.pieceUnder(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
    if (!target) { toast('Draw the line across a piece on the fabric.'); this.draw(); return; }
    void mid;
    // extend the line well past the piece
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    const ext = Math.max(target.widthM, target.heightM) * 2 / len;
    const A = this.toMask(target, a.x - dx * ext, a.y - dy * ext), B = this.toMask(target, b.x + dx * ext, b.y + dy * ext);
    const parent = target;
    const parts = this.g.split(parent, A[0], A[1], B[0], B[1]);
    if (!parts) { toast('That line does not divide the piece.'); this.draw(); return; }
    // keep the new pieces where the parent was on the fabric
    for (const s of parts) {
      const corners = [[s.x, s.y], [s.x + s.w, s.y], [s.x, s.y + s.h], [s.x + s.w, s.y + s.h]].map(([mx, my]) => {
        const lx = (mx - parent.x) * parent.su / R, ly = (my - parent.y) * parent.sv / R;
        const W = parent.widthM, H = parent.heightM;
        switch (parent.place.rot | 0) { case 1: return [H - ly, lx]; case 2: return [W - lx, H - ly]; case 3: return [ly, W - lx]; default: return [lx, ly]; }
      });
      s.place = { ...parent.place, x: Math.round((parent.place.x + Math.min(...corners.map(c => c[0]))) / CELL) * CELL, y: Math.round((parent.place.y + Math.min(...corners.map(c => c[1]))) / CELL) * CELL };
      s.status = 'placed';
    }
    this.ws.spend(2);
    toast(`Piece ${parent.name} split into ${parts.map(p => p.name).join(' + ')}`);
    this.sel = null;
    this.render();
  }

  async confirmTrim() {
    const r = this.roll, y = this.trimY;
    const rows = Math.round(y / CELL);
    const lost = this.placedHere().filter(p => p.place.y < y);
    const ok = await confirmBox('Trim fabric', `Cut across the roll at ${y.toFixed(2)} m and throw away everything above the line${lost.length ? ` (${lost.length} placed piece(s) there go back to the pile)` : ''}?`, 'Cut & discard');
    if (!ok) { this.setMode('move'); return; }
    for (const p of lost) { p.status = 'pending'; p.place = null; }
    trimRoll(r, rows);
    for (const p of this.placedHere()) p.place.y = Math.round((p.place.y - rows * CELL) / CELL) * CELL;
    this._holesDirty = true;
    if (r.rows <= 0) { this.rolls.splice(this.rolls.indexOf(r), 1); this.roll = this.rolls[0] || null; toast('That roll is used up.'); }
    this.ws.spend(2);
    this.setMode('move');
  }

  autoArrange() {
    if (!this.roll) return;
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
    toast(placed ? `Placed ${placed} piece(s).` : 'No room on this fabric — try splitting pieces or another roll.', placed ? '' : 'bad');
    this.render();
  }

  cut() {
    const r = this.roll, list = this.placedHere();
    if (list.some(p => !this.valid(p))) { toast('Some pieces overlap or hang off the fabric.', 'bad'); return; }
    for (const p of list) {
      const fp = footprint(p, p.place.rot, CELL);
      const x0 = Math.round(p.place.x / CELL), y0 = Math.round(p.place.y / CELL);
      for (let y = 0; y < fp.h; y++) for (let x = 0; x < fp.w; x++) if (fp.g[y * fp.w + x]) r.holes[(y0 + y) * r.cols + x0 + x] = 1;
      p.status = 'cut';
      p.fabricQuality = fabricById(r.type).quality;
    }
    this._holesDirty = true;
    this.ws.spend(6 + list.length * 3);
    toast(`Cut ${list.length} piece(s) from the ${fabricLabel(r)}.`, 'good');
    this.ws.garment.refreshMaterial();
    this.render();
  }
}
