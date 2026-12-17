import * as THREE from 'three';
import { h, fade, toast, modal, fmtMoney } from '../util/dom.js';
import { UVBaker } from '../garment/bake.js';
import { DesignStep } from './designStep.js';
import { CutStep } from './cutStep.js';
import { SewStep } from './sewStep.js';
import { DyeStep } from './dyeStep.js';
import { measureGarment, rateCommission, refAreas } from '../game/rating.js';
import { exportPNGs } from '../engine/storage.js';
import { clockText, packBits, unpackBits } from '../game/state.js';
import { MASK_RES } from '../garment/bake.js';
import { CATEGORY_LABEL } from './labels.js';
import { uid } from '../util/rand.js';

// The back room. Four physical stations you walk between: the fitting dais (design + decorate on the
// customer), the cutting table, the sewing machine and the dye pot. A service bell hands the work over.
export const STATIONS = [
  { id: 'dais', icon: '🧍', label: 'Fitting dais' },
  { id: 'table', icon: '✂️', label: 'Cutting table' },
  { id: 'machine', icon: '🧵', label: 'Sewing machine' },
  { id: 'pot', icon: '🫕', label: 'Dye pot' },
];

export class Workshop {
  constructor(game, customer, request) {
    this.game = game; this.engine = game.engine; this.customer = customer; this.request = request;
    this.ia = game.interactor;
    this.baker = game.baker || (game.baker = new UVBaker(game.engine.renderer));
    this.holoOpacity = +(localStorage.getItem('vmto.holo') || 1);
    this.garment = null;
    this.steps = { dais: new DesignStep(this), table: new CutStep(this), machine: new SewStep(this), pot: new DyeStep(this) };
    this.raycaster = new THREE.Raycaster();
    this.props = new THREE.Group();
    this.props.name = 'WorkshopProps';
  }

  // saved: a commission from serialize() when continuing a saved game
  async enter(saved = null) {
    const game = this.game, c = this.customer, shop = game.shop;
    shop.openCurtain(true);
    await fade(true);
    const dais = shop.pt('Dais_Center');
    c.path = null;
    c.root.position.copy(dais);
    c.root.rotation.y = 0; c.targetYaw = 0;
    c.avatar.vrm.springBoneManager?.reset();
    c.strip();
    c.setExpression('relaxed', 0.4);
    this.applyPose(0);
    c.lookAt(this.engine.camera);
    this.engine.scene.add(this.props);
    this.buildBell();
    for (const s of Object.values(this.steps)) s.build && s.build();
    shop.openCurtain(false);
    await this.attach('dais');
    if (saved) {
      try { await this.restoreGarment(saved); } catch (e) { console.error(e); toast('Part of the saved commission could not be restored: ' + e.message, 'bad'); }
      this.posed = !!saved.posed;
      this.applyPose(0);
      if (saved.station && saved.station !== 'dais') await this.goto(saved.station, true);
    }
    await fade(false);
    this.autosaveT = 0;
  }

  // ------------------------------------------------------------------ save / continue
  // Everything needed to pick the commission up again after quitting: who the customer is (their
  // model and random seed), the order, and the garment in whatever state it's in.
  serialize() {
    const c = this.customer, g = this.garment;
    const out = {
      v: 1, entryId: c.entry.id, seed: c.seed, name: c.name, request: this.request,
      station: this.station || this.lastStation || 'dais', posed: !!this.posed,
    };
    if (g) {
      out.garment = {
        templateId: g.template.id, designId: g.designId || null, designName: g.designName || null,
        morphs: { ...g.morphs }, mask: packBits(g.mask), stage: g.stage, sewn: g.sewn, thread: g.thread, stitchDyes: g.stitchDyes,
        decals: g.decals, cutLines: g.cutLines,
        pieces: g.pieces.map(p => {
          const q = {};
          for (const [k, v] of Object.entries(p)) if (!k.startsWith('_') && k !== 'bitmap') q[k] = v;
          q.bitmap = packBits(p.bitmap);
          return q;
        }),
      };
    }
    return out;
  }

  async restoreGarment(saved) {
    const sg = saved.garment;
    if (!sg) return;
    const t = this.game.templates.byId(sg.templateId);
    if (!t) throw new Error('the pattern template is missing');
    const dais = this.steps.dais;
    await dais.chooseTemplate(t, true);
    const g = this.garment;
    for (const [k, v] of Object.entries(sg.morphs || {})) g.setMorph(k, v);
    g.designId = sg.designId; g.designName = sg.designName;
    g.mask = unpackBits(sg.mask, MASK_RES * MASK_RES);
    g.undo.length = 0;
    g.stage = sg.stage || 'design'; g.sewn = !!sg.sewn; g.thread = sg.thread || null; g.stitchDyes = sg.stitchDyes || [];
    g.decals = sg.decals || []; g.cutLines = sg.cutLines || [];
    g.syncMask(); // before the pieces go back: a mask change on an uncut design clears them
    g.pieces = (sg.pieces || []).map(q => ({ ...q, bitmap: unpackBits(q.bitmap, q.w * q.h) }));
    g.refreshMaterial();
    dais.buildHandles(); dais.renderBelt(); dais.renderDrawer(); dais.refreshBoard();
    this.drawDock();
  }

  autosave(dt) {
    this.autosaveT = (this.autosaveT || 0) + dt;
    if (this.autosaveT < 45) return;
    this.autosaveT = 0;
    this.game.save();
  }

  // workroom UI, clock and keys (on entering, and on coming back from the shop)
  async attach(station) {
    this.game.mode = 'workshop';
    this.ia.setScope('workroom');
    this.buildUI();
    this.station = null;
    await this.goto(station, true);
    this._tick = dt => {
      this.game.advance(dt / 5); this.updateClock(); this.autosave(dt);
      // keep the ticket's hint markers current while it is unfolded
      this._tkT = (this._tkT || 0) + dt;
      if (this._tkT > 1.5) { this._tkT = 0; if (showMeters() && this.ticket && !this.ticket.classList.contains('mini')) this.drawTicket(); }
    };
    this.engine.updaters.add(this._tick);
    this._key = e => {
      if (e.target.tagName === 'INPUT' || document.querySelector('.modal-wrap')) return;
      const n = ['1', '2', '3', '4'].indexOf(e.key);
      if (n >= 0) this.goto(STATIONS[n].id);
      if (e.key === 'Escape' && this.current && this.current.escape && this.current.escape()) return;
      if (e.key === 'Escape') this.menu();
    };
    window.addEventListener('keydown', this._key);
  }

  // ------------------------------------------------------------------ UI: dock, ticket, clock
  buildUI() {
    const ui = document.getElementById('ui');
    ui.innerHTML = '';
    this.dock = h('div', { class: 'dock' });
    this.clock = h('div', { class: 'ws-clock' });
    this.ticket = h('div', { class: 'ticket mini', onclick: () => this.ticket.classList.toggle('mini') });
    this.hintEl = h('div', { class: 'hint' });
    this.belt = h('div', { class: 'belt' });
    this.drawer = h('div', { class: 'drawer' });
    ui.append(this.dock, this.clock, this.ticket, this.hintEl, this.belt, this.drawer);
    this.drawTicket();
    this.updateClock();
    this.drawDock();
  }

  drawDock() {
    this.dock.innerHTML = '';
    for (const s of STATIONS) {
      const ok = this.canGo(s.id);
      this.dock.appendChild(h('button', { class: 'station' + (this.station === s.id ? ' here' : '') + (ok ? '' : ' locked'), title: `${s.label}${ok ? '' : ' — ' + this.whyNot(s.id)}`,
        onclick: () => this.goto(s.id) }, h('span', { class: 'ico' }, s.icon), h('span', { class: 'lbl' }, s.label)));
    }
    this.dock.appendChild(h('button', { class: 'station' + (this.posed ? ' here' : ''), title: 'Ask the customer to hold still in a T-pose (otherwise they stand naturally)', onclick: () => { this.posed = !this.posed; this.applyPose(); this.drawDock(); } }, h('span', { class: 'ico' }, '🧍'), h('span', { class: 'lbl' }, 'T-pose')));
    this.dock.appendChild(h('button', { class: 'station', title: 'Go out to the shop; the commission waits here', onclick: () => this.stepOut() }, h('span', { class: 'ico' }, '🚪'), h('span', { class: 'lbl' }, 'Shop')));
  }

  drawTicket() {
    const r = this.request, c = this.customer;
    this.ticket.innerHTML = '';
    this.ticket.append(
      h('div', { class: 'tk-head' }, h('b', {}, `No. ${String(this.game.state.stats.customers + 1).padStart(3, '0')}`), h('span', {}, c.name)),
      h('div', { class: 'tk-what' }, `${CATEGORY_LABEL[r.category]} — ${r.noun}`),
      h('div', { class: 'tk-body' }, h('p', {}, '“' + r.text + '”'), requestMeters(r, this.liveMeasure()),
        showMeters() && this.garment ? h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Light marks show how your garment measures up right now (Settings → order hints).') : null,
        h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', { class: 'muted grow' }, `Budget ${fmtMoney(r.budget)} · paid ${fmtMoney(r.down)}`),
          h('button', { class: 'small danger', onclick: e => { e.stopPropagation(); this.abandon(); } }, 'Tear up ticket'))));
  }

  // how the garment currently scores on the order's scales (for the ticket's hint markers)
  liveMeasure() {
    if (!showMeters() || !this.garment) return null;
    try {
      const m = measureGarment(this.garment, refAreas(this.game.templates.list));
      return m;
    } catch (e) { return null; }
  }

  updateClock() {
    if (!this.clock) return;
    const r = this.request, st = this.game.state;
    const left = r.deadline - st.minutes;
    this.clock.innerHTML = '';
    this.clock.append(
      h('span', {}, `🕰 ${clockText(st.minutes)}`),
      h('span', { style: { color: left < 0 ? 'var(--bad)' : left < 45 ? '#e0a050' : '#9fe0a8', fontWeight: 700 } }, left < 0 ? ` ${Math.round(-left)} min late` : ` · due in ${Math.floor(Math.round(left) / 60)}h ${Math.round(left) % 60}m`));
  }

  hint(text) { this.hintEl.textContent = text || ''; this.hintEl.style.display = text ? 'block' : 'none'; }

  // ------------------------------------------------------------------ stations
  canGo(id) {
    const g = this.garment;
    if (id === 'dais') return true;
    if (id === 'table') return !!g && !g.sewn && g.coverage().visible > 0.02;
    if (id === 'machine') return !!g && g.allCut();
    if (id === 'pot') return true;
    return true;
  }
  whyNot(id) {
    const g = this.garment;
    if (id === 'table') return !g ? 'pick a pattern on the dais first' : g.sewn ? 'already sewn' : 'nothing left of the design';
    if (id === 'machine') return !g ? 'nothing to sew yet' : 'cut every pattern piece first';
    return '';
  }

  views() {
    const v = this.game.shop.views();
    return {
      dais: v.workroom,
      table: { pos: new THREE.Vector3(-2.45, 2.25, -3.45), target: new THREE.Vector3(-2.55, 0.9, -4.75) },
      machine: { pos: new THREE.Vector3(2.55, 1.62, -3.45), target: new THREE.Vector3(2.85, 0.88, -4.45) },
      pot: v.dye,
    };
  }

  async goto(id, instant = false) {
    if (this.busyMove) return;
    if (!this.canGo(id)) { toast(`${STATIONS.find(s => s.id === id).label}: ${this.whyNot(id)}.`); return; }
    if (id === this.station) return;
    if (id === 'table' && this.garment && !this.garment.pieces.length) { if (!this.finishDesign()) return; }
    this.busyMove = true;
    this.ia.clearHover();
    if (this.current) await this.current.exit();
    this.station = id;
    this.current = this.steps[id];
    this.belt.innerHTML = ''; this.drawer.innerHTML = ''; this.drawer.classList.remove('open'); this.hint('');
    this.drawDock();
    const v = this.views()[id];
    this.engine.controls.enabled = false;
    if (instant) this.engine.setView(v.pos, v.target); else await this.engine.flyTo(v.pos, v.target, 0.85);
    this.busyMove = false;
    await this.current.enter();
  }

  // design -> pattern pieces (and saved to "My designs") the first time the work goes to the table
  finishDesign() {
    const g = this.garment;
    const cov = g.coverage();
    if (cov.visible < 0.02) { toast('There is almost nothing left of this garment!', 'bad'); return false; }
    const t = g.template, st = this.game.state;
    const existing = g.designId && st.designs.find(d => d.id === g.designId);
    const name = existing ? existing.name : `${t.displayName || t.name} for ${this.customer.name.split(' ')[0]}`;
    const rec = { id: existing ? existing.id : uid(), name, templateId: t.id, category: t.category, morphs: { ...g.morphs }, mask: g.maskCanvas.toDataURL('image/png') };
    const i = st.designs.findIndex(d => d.id === rec.id);
    if (i >= 0) st.designs[i] = rec; else st.designs.push(rec);
    g.designId = rec.id; g.designName = rec.name;
    g.extractPieces();
    if (!g.pieces.length) { toast('No pattern pieces could be traced.', 'bad'); return false; }
    this.spend(5);
    toast(`Pattern traced: ${g.pieces.length} piece${g.pieces.length > 1 ? 's' : ''}. “${name}” pinned to your pattern board.`, 'good');
    return true;
  }

  // ------------------------------------------------------------------ the service bell (deliver)
  buildBell() {
    const g = new THREE.Group();
    const wood = this.game.shop.lib.M_WoodDark, brass = this.game.shop.lib.M_Brass;
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.78, 20), wood);
    stand.position.y = 0.39;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.015, 24), wood);
    base.position.y = 0.79;
    const pts = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(0.065 * Math.sin(t * Math.PI * 0.5) + 0.002, 0.065 * Math.cos(t * Math.PI * 0.5))); }
    const dome = new THREE.Mesh(new THREE.LatheGeometry(pts.reverse(), 24), brass);
    dome.position.y = 0.798;
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.025, 8), brass);
    knob.position.y = 0.875;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 8), brass);
    ball.position.y = 0.89;
    g.add(stand, base, dome, knob, ball);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.position.set(-1.05, 0, -5.55);
    this.props.add(g);
    this.bell = g;
    this.ia.add(g, {
      scope: 'workroom', label: 'Service bell', sub: () => this.garment && this.garment.sewn ? 'Ring to hand the finished piece over' : 'Ring when the garment is sewn and ready',
      onClick: () => this.ringBell(),
    });
  }

  ringBell() {
    const b = this.bell;
    let t = 0;
    const u = dt => { t += dt; b.children[2].position.y = 0.798 - Math.max(0, Math.sin(t * 30)) * 0.004 * Math.exp(-t * 6); b.rotation.z = Math.sin(t * 40) * 0.03 * Math.exp(-t * 5); if (t > 0.8) { this.engine.updaters.delete(u); b.rotation.z = 0; } };
    this.engine.updaters.add(u);
    ding();
    const g = this.garment;
    if (!g || !g.sewn) { this.customer.setExpression('surprised', 0.6); setTimeout(() => this.customer.setExpression('relaxed', 0.4), 1500); toast(`${this.customer.name.split(' ')[0]}: “Is it ready? It doesn't look finished yet…”`); return; }
    this.deliver();
  }

  spend(minutes) { this.game.advance(minutes); this.updateClock(); }

  // run a heavy step after the browser has painted a "working" chip
  busy(label, fn) {
    const o = h('div', { class: 'busy-chip' }, label);
    document.body.appendChild(o);
    setTimeout(() => { try { fn(); } catch (e) { console.error(e); toast('Something went wrong: ' + e.message, 'bad'); } o.remove(); }, 30);
  }

  ray(e) {
    const r = this.engine.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.engine.camera);
    return this.raycaster;
  }

  raycastGarment(e) {
    if (!this.garment) return null;
    const hits = this.ray(e).intersectObject(this.garment.mesh, false);
    return hits[0] || null;
  }

  // customers stand naturally (their idle animation) unless asked to hold a T-pose
  applyPose(fadeT = 0.4) { this.customer.headLookOff = !!this.posed; this.customer.anim.play(this.posed ? 'tpose' : 'idle', fadeT); }

  // leave the commission as it is and go back out to the shop (to buy supplies, or just to look);
  // the customer waits on the dais and the curtain brings you back
  async stepOut() {
    if (this.busyMove) return;
    this.lastStation = this.station || 'dais';
    this.engine.updaters.delete(this._tick);
    window.removeEventListener('keydown', this._key);
    this.ia.clearHover();
    if (this.current) { await this.current.exit(); this.current = null; }
    this.station = null;
    this.ia.toolCursor = '';
    this.customer.anim.play('idle');
    await fade(true);
    this.game.enterShop();
    await fade(false);
    toast(`${this.customer.name} waits in the back room. Use “Back to the workroom” to return.`);
  }

  async resume() {
    await fade(true);
    this.applyPose(0);
    await this.attach(this.lastStation || 'dais');
    await fade(false);
  }

  menu() {
    const m = modal('Workroom', h('div', { class: 'col' },
      h('p', { class: 'muted' }, 'Keys 1–4 walk to a station. Right-drag looks around. Esc puts down the current tool.'),
      h('button', { class: 'primary', onclick: () => { m.close(); this.stepOut(); } }, 'Step out to the shop (keeps the commission)'),
      h('button', { onclick: async () => { m.close(); await this.game.save(); toast('Saved — the commission is saved with the shop.', 'good'); } }, 'Save'),
      h('button', { onclick: () => { m.close(); this.game.settings(); } }, 'Settings'),
      h('button', { onclick: () => { m.close(); this.game.quitToMenu(); } }, 'Save & quit to the main menu (keeps the commission)'),
      h('button', { class: 'danger', onclick: () => { m.close(); this.abandon(); } }, 'Give up this commission')), { width: 360 });
  }

  async abandon() {
    const ok = await new Promise(res => modal('Tear up the ticket?', h('p', {}, `Tell ${this.customer.name} you can't make it? You keep the down payment, but they'll leave unhappy and the materials used are lost.`), {
      width: 420, onClose: () => res(false), buttons: [{ label: 'Keep working', onClick: () => res(false) }, { label: 'Give up', class: 'primary', onClick: () => res(true) }] }));
    if (!ok) return;
    this.result = { score: 0, stars: 1, pay: 0, tip: 0, notes: [{ text: 'You said you would make it…', bad: true }], mood: 'sad', abandoned: true };
    await this.leave(false);
  }

  // ------------------------------------------------------------------ delivery
  async deliver() {
    const g = this.garment, game = this.game;
    if (!g || !g.sewn) return;
    const measured = measureGarment(g, refAreas(game.templates.list));
    measured.category = g.template.category;
    const res = rateCommission(this.request, measured, game.state.minutes);
    this.result = res;
    let where = null;
    try {
      const safe = s => s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_');
      const folder = `Day${game.state.day}_${safe(this.customer.name)}_${safe(g.designName || g.template.displayName || 'garment')}`;
      where = await exportPNGs(folder, [
        { name: 'albedo.png', canvas: g.maps.albedo }, { name: 'normal.png', canvas: g.maps.normal },
        { name: 'roughness_metal.png', canvas: g.maps.orm }, { name: 'sheen.png', canvas: g.maps.sheen }, { name: 'mask.png', canvas: g.maskCanvas },
      ]);
    } catch (e) { console.warn('export failed', e); }
    await fade(true);
    if (this.current) await this.current.exit();
    this.current = null;
    document.getElementById('ui').innerHTML = '';
    const c = this.customer;
    // underwear is shown as it is (the customer stays undressed for the fitting); clothes go over it later
    if (this.request.category !== 'underwear') c.dress(g.template.category);
    c.garmentMesh = g.mesh;
    c.anim.play('idle', 0);
    c.setExpression(res.mood, 0.9);
    this.engine.controls.enabled = false;
    const dais = game.shop.pt('Dais_Center');
    this.engine.setView(new THREE.Vector3(dais.x + 0.4, 1.35, dais.z + 2.4), new THREE.Vector3(dais.x, 1.0, dais.z));
    await fade(false);
    this.engine.controls.enabled = true;
    let tt = 0;
    const spin = dt => { tt += dt; c.root.rotation.y = Math.sin(tt * 0.6) * 0.9; };
    this.engine.updaters.add(spin);
    await this.showRating(res, where);
    this.engine.updaters.delete(spin);
    await this.leave(true);
  }

  showRating(res, where) {
    const r = this.request;
    const total = r.down + res.pay + res.tip;
    return new Promise(done => {
      const body = h('div', { class: 'receipt col' },
        h('div', { class: 'stars' }, '★'.repeat(res.stars) + '☆'.repeat(5 - res.stars), h('span', { class: 'muted', style: { fontSize: '14px', marginLeft: '10px' } }, `${res.score} / 100`)),
        h('div', { class: 'col' }, res.notes.slice(0, 5).map(n => h('div', {}, (n.bad ? '✗ ' : '✓ ') + '“' + n.text + '”'))),
        h('hr'),
        h('table', { class: 'inv' },
          h('tr', {}, h('td', {}, 'Down payment (already paid)'), h('td', { class: 'money' }, fmtMoney(r.down))),
          h('tr', {}, h('td', {}, 'Follow-up payment'), h('td', { class: 'money' }, fmtMoney(res.pay))),
          res.tip ? h('tr', {}, h('td', {}, 'Tip!'), h('td', { class: 'money' }, fmtMoney(res.tip))) : null,
          h('tr', {}, h('td', {}, h('b', {}, 'Total for this commission')), h('td', { class: 'money' }, fmtMoney(total)))),
        where ? h('div', { class: 'muted' }, `Texture + mask PNGs exported to ${where}`) : null);
      modal(`${this.customer.name} tries it on`, body, { width: 520, onClose: done, buttons: [{ label: 'Say goodbye', class: 'primary' }] });
    });
  }

  async leave(delivered) {
    const game = this.game, c = this.customer, res = this.result;
    this.engine.updaters.delete(this._tick);
    window.removeEventListener('keydown', this._key);
    if (this.current) { await this.current.exit(); this.current = null; }
    for (const s of Object.values(this.steps)) s.dispose && s.dispose();
    this.ia.clearScope('workroom');
    this.ia.toolCursor = '';
    this.props.removeFromParent();
    if (delivered) {
      game.state.money += res.pay + res.tip;
      game.state.stats.earned += res.pay + res.tip;
    }
    game.state.stats.customers++;
    game.state.stats.ratings.push(res.score);
    game.state.log.push({ day: game.state.day, name: c.name, category: this.request.category, score: res.score, paid: this.request.down + res.pay + res.tip, design: this.garment?.designName || null });
    if (!delivered && this.garment) { this.garment.dispose(); this.garment = null; }
    this.engine.controls.enabled = false;
    await fade(true);
    if (!delivered) c.dress('none');
    else if (this.request.category === 'underwear') { c.dress('none'); if (this.garment) this.garment.mesh.visible = false; }
    await game.customerLeaves(c, res);
  }
}

// a little synthesized "ding" for the bell
let actx = null;
export function ding(freq = 1760, dur = 1.2) {
  try {
    actx = actx || new AudioContext();
    const t = actx.currentTime;
    for (const [f, a] of [[freq, 0.25], [freq * 2.76, 0.08], [freq * 5.4, 0.03]]) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur);
    }
  } catch (e) { /* no audio */ }
}

export const showMeters = () => (localStorage.getItem('vmto.meters') || 'on') === 'on';

// the customer's wishes as scales; with `m` (a measured garment) each scale also shows where the
// garment sits now, tinted by how close it is
export function requestMeters(r, m = null) {
  const near = d => (d < 0.12 ? '#3aa860' : d < 0.25 ? '#d8a030' : '#d04040');
  const row = (lo, hi, v, cur) => h('div', { class: 'meter' }, h('span', { style: { width: '70px' } }, lo),
    h('div', { class: 'bar' }, h('i', { style: { left: `calc(${v * 100}% - 2px)` } }),
      cur == null ? null : h('b', { class: 'now', title: `Your garment: ${Math.round(cur * 100)}% (wanted ${Math.round(v * 100)}%)`, style: { left: `calc(${Math.max(0, Math.min(1, cur)) * 100}% - 3px)`, background: near(Math.abs(cur - v)) } })),
    h('span', { style: { width: '80px', textAlign: 'right' } }, hi));
  const t = r.targets;
  return h('div', { class: 'col' },
    row('Modest', 'Revealing', t.exposure, m?.exposure), row('Simple', 'Decorated', t.deco, m?.deco),
    r.color ? h('div', { class: 'muted' }, `Colour: ${r.color.name}`) : row('Monotone', 'Colourful', t.colorful, m?.colorful),
    row('Budget', 'Luxury', t.lux, m?.lux),
    r.tags.length ? h('div', { class: 'muted' }, 'Feel: ' + r.tags.join(', ')) : null);
}
