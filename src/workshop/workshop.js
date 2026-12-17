import * as THREE from 'three';
import { h, fade, toast, modal, fmtMoney } from '../util/dom.js';
import { UVBaker } from '../garment/bake.js';
import { DesignStep } from './designStep.js';
import { CutStep } from './cutStep.js';
import { FinishStep } from './finishStep.js';
import { DyeStep } from './dyeStep.js';
import { measureGarment, rateCommission, refAreas } from '../game/rating.js';
import { exportPNGs } from '../engine/storage.js';
import { clockText } from '../game/state.js';
import { CATEGORY_LABEL } from './labels.js';

// The back room: the customer stands on the dais while you design, cut, sew, dye and decorate.
export class Workshop {
  constructor(game, customer, request) {
    this.game = game; this.engine = game.engine; this.customer = customer; this.request = request;
    this.baker = game.baker || (game.baker = new UVBaker(game.engine.renderer));
    this.garment = null;
    this.steps = { design: new DesignStep(this), cut: new CutStep(this), finish: new FinishStep(this), dye: new DyeStep(this) };
    this.raycaster = new THREE.Raycaster();
  }

  async enter() {
    const game = this.game, c = this.customer, shop = game.shop;
    shop.openCurtain(true);
    await fade(true);
    const dais = shop.pt('Dais_Center');
    c.path = null;
    c.root.position.copy(dais);
    c.root.rotation.y = 0; c.targetYaw = 0; // face the workroom door / camera (+z)
    c.avatar.vrm.springBoneManager?.reset();
    c.strip();
    c.setExpression('relaxed', 0.4);
    c.anim.play('pose', 0);
    c.lookAt(this.engine.camera);
    const v = shop.views().workroom;
    this.engine.setView(v.pos, v.target);
    this.engine.controls.enabled = true;
    this.engine.controls.target.copy(new THREE.Vector3(dais.x, 1.0, dais.z));
    this.engine.controls.minDistance = 0.6; this.engine.controls.maxDistance = 4.5;
    this.engine.controls.maxPolarAngle = Math.PI * 0.62;
    shop.openCurtain(false);
    this.buildUI();
    this.setStep('design');
    await fade(false);
    this._tick = dt => { this.game.advance(dt / 3); this.updateClock(); };
    this.engine.updaters.add(this._tick);
  }

  buildUI() {
    const ui = document.getElementById('ui');
    ui.innerHTML = '';
    this.stepBar = h('div', { class: 'panel ws-steps' });
    this.left = h('div', { class: 'ws-left' });
    this.right = h('div', { class: 'ws-right' });
    this.clock = h('div', { class: 'panel', style: { position: 'fixed', bottom: '10px', left: '50%', transform: 'translateX(-50%)', padding: '6px 14px' } });
    ui.append(this.stepBar, this.left, this.right, this.clock);
    this.updateClock();
  }

  updateClock() {
    if (!this.clock) return;
    const r = this.request, st = this.game.state;
    const left = r.deadline - st.minutes;
    this.clock.innerHTML = '';
    this.clock.append(
      h('span', {}, `🕰 ${clockText(st.minutes)}  ·  due ${clockText(r.deadline)} `),
      h('span', { style: { color: left < 0 ? 'var(--bad)' : left < 45 ? '#b5641f' : 'var(--good)', fontWeight: 700 } }, left < 0 ? `(${Math.round(-left)} min late)` : `(${Math.floor(left / 60)}h ${Math.round(left % 60)}m left)`),
      h('span', {}, `  ·  ${this.customer.name} wants: ${CATEGORY_LABEL[r.category]}`),
      h('button', { class: 'small', style: { marginLeft: '10px' }, onclick: () => this.showRequest() }, 'Request'));
  }

  showRequest() {
    const r = this.request;
    modal(`${this.customer.name}'s request`, h('div', { class: 'col' }, h('p', {}, r.text), requestMeters(r)), { width: 480 });
  }

  setStep(name) {
    if (this.current) this.current.exit();
    this.current = this.steps[name];
    this.stepName = name;
    this.stepBar.innerHTML = '';
    const labels = [['design', '1 · Design'], ['cut', '2 · Cut'], ['finish', '3 · Sew & decorate'], ['dye', 'Dye station']];
    for (const [id, l] of labels) this.stepBar.appendChild(h('button', { class: 'small' + (id === name ? ' active' : ''), disabled: !this.canGo(id), onclick: () => this.setStep(id) }, l));
    this.stepBar.appendChild(h('button', { class: 'small danger', onclick: () => this.abandon() }, 'Give up commission'));
    if (name !== 'dye') {
      const v = this.game.shop.views().workroom;
      if (this.engine.camera.position.z < -6.5) this.engine.flyTo(v.pos, v.target, 0.8);
    }
    this.current.enter();
  }

  canGo(id) {
    const g = this.garment;
    if (id === 'design') return !g || g.pieces.every(p => p.status !== 'cut');
    if (id === 'cut') return !!g && g.pieces.length > 0 && !g.sewn;
    if (id === 'finish') return !!g && g.allCut();
    if (id === 'dye') return !!g && g.pieces.some(p => p.status === 'cut');
    return true;
  }

  spend(minutes) { this.game.advance(minutes); this.updateClock(); }

  busy(label, fn) {
    const o = h('div', { class: 'modal-wrap', style: { background: 'rgba(0,0,0,0.25)' } }, h('div', { class: 'panel' }, label));
    document.body.appendChild(o);
    setTimeout(() => { try { fn(); } catch (e) { console.error(e); toast('Something went wrong: ' + e.message, 'bad'); } o.remove(); }, 30);
  }

  raycastGarment(e) {
    if (!this.garment) return null;
    const r = this.engine.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.engine.camera);
    const hits = this.raycaster.intersectObject(this.garment.mesh, false);
    return hits[0] || null;
  }

  async abandon() {
    const ok = await new Promise(res => modal('Give up?', h('p', {}, `Tell ${this.customer.name} you can't make it? You keep the down payment, but they'll leave unhappy and the materials used are lost.`), {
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
    // export textures and masks
    let where = null;
    try {
      const safe = s => s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_');
      const folder = `Day${game.state.day}_${safe(this.customer.name)}_${safe(g.designName || g.template.displayName || 'garment')}`;
      where = await exportPNGs(folder, [
        { name: 'albedo.png', canvas: g.maps.albedo }, { name: 'normal.png', canvas: g.maps.normal },
        { name: 'roughness_metal.png', canvas: g.maps.orm }, { name: 'sheen.png', canvas: g.maps.sheen }, { name: 'mask.png', canvas: g.maskCanvas },
      ]);
    } catch (e) { console.warn('export failed', e); }
    // the customer gets dressed: own clothes + the new item
    await fade(true);
    if (this.current) this.current.exit();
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
    // spin slowly to show off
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
      const body = h('div', { class: 'col' },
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
    if (this.current) { this.current.exit(); this.current = null; }
    if (delivered) {
      game.state.money += res.pay + res.tip;
      game.state.stats.earned += res.pay + res.tip;
    }
    game.state.stats.customers++;
    game.state.stats.ratings.push(res.score);
    game.state.log.push({ day: game.state.day, name: c.name, category: this.request.category, score: res.score, paid: this.request.down + res.pay + res.tip, design: this.garment?.designName || null });
    if (!delivered && this.garment) { this.garment.dispose(); this.garment = null; }
    else if (this.garment) { /* the garment stays on the customer until they leave */ }
    this.engine.controls.enabled = false;
    await fade(true);
    if (!delivered) c.dress('none');
    await game.customerLeaves(c, res);
  }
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
