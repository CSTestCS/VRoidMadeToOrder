import * as THREE from 'three';
import { h, fade, toast, modal, fmtMoney } from '../util/dom.js';
import { UVBaker } from '../garment/bake.js';
import { DesignStep } from './designStep.js';
import { CutStep } from './cutStep.js';
import { SewStep } from './sewStep.js';
import { DyeStep } from './dyeStep.js';
import { measureGarment, rateCommission, refAreas } from '../game/rating.js';
import { exportPNGs } from '../engine/storage.js';
import { clockText } from '../game/state.js';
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
    this.garment = null;
    this.steps = { dais: new DesignStep(this), table: new CutStep(this), machine: new SewStep(this), pot: new DyeStep(this) };
    this.raycaster = new THREE.Raycaster();
    this.props = new THREE.Group();
    this.props.name = 'WorkshopProps';
  }

  async enter() {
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
    c.anim.play('pose', 0);
    c.lookAt(this.engine.camera);
    this.engine.scene.add(this.props);
    this.buildBell();
    for (const s of Object.values(this.steps)) s.build && s.build();
    this.ia.setScope('workroom');
    shop.openCurtain(false);
    this.buildUI();
    this.station = null;
    await this.goto('dais', true);
    await fade(false);
    this._tick = dt => { this.game.advance(dt / 3); this.updateClock(); };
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
  }

  drawTicket() {
    const r = this.request, c = this.customer;
    this.ticket.innerHTML = '';
    this.ticket.append(
      h('div', { class: 'tk-head' }, h('b', {}, `No. ${String(this.game.state.stats.customers + 1).padStart(3, '0')}`), h('span', {}, c.name)),
      h('div', { class: 'tk-what' }, `${CATEGORY_LABEL[r.category]} — ${r.noun}`),
      h('div', { class: 'tk-body' }, h('p', {}, '“' + r.text + '”'), requestMeters(r),
        h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', { class: 'muted grow' }, `Budget ${fmtMoney(r.budget)} · paid ${fmtMoney(r.down)}`),
          h('button', { class: 'small danger', onclick: e => { e.stopPropagation(); this.abandon(); } }, 'Tear up ticket'))));
  }

  updateClock() {
    if (!this.clock) return;
    const r = this.request, st = this.game.state;
    const left = r.deadline - st.minutes;
    this.clock.innerHTML = '';
    this.clock.append(
      h('span', {}, `🕰 ${clockText(st.minutes)}`),
      h('span', { style: { color: left < 0 ? 'var(--bad)' : left < 45 ? '#e0a050' : '#9fe0a8', fontWeight: 700 } }, left < 0 ? ` ${Math.round(-left)} min late` : ` · due in ${Math.floor(left / 60)}h ${Math.round(left % 60)}m`));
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

  menu() {
    const m = modal('Workroom', h('div', { class: 'col' },
      h('p', { class: 'muted' }, 'Keys 1–4 walk to a station. Right-drag looks around. Esc puts down the current tool.'),
      h('button', { onclick: () => { m.close(); this.game.settings(); } }, 'Settings'),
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
    c.dress(g.template.category);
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

export function requestMeters(r) {
  const row = (label, lo, hi, v) => h('div', { class: 'meter' }, h('span', { style: { width: '70px' } }, lo), h('div', { class: 'bar' }, h('i', { style: { left: `calc(${v * 100}% - 2px)` } })), h('span', { style: { width: '80px', textAlign: 'right' } }, hi));
  const t = r.targets;
  return h('div', { class: 'col' },
    row('', 'Modest', 'Revealing', t.exposure), row('', 'Simple', 'Decorated', t.deco),
    r.color ? h('div', { class: 'muted' }, `Colour: ${r.color.name}`) : row('', 'Monotone', 'Colourful', t.colorful),
    row('', 'Budget', 'Luxury', t.lux),
    r.tags.length ? h('div', { class: 'muted' }, 'Feel: ' + r.tags.join(', ')) : null);
}
