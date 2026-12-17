import * as THREE from 'three';
import { h, toast, promptBox } from '../util/dom.js';
import { INGREDIENTS, ingredientById, fabricById } from '../game/data.js';
import { hex, describeColor, fromHex } from '../util/color.js';
import { applyDyes } from '../garment/compose.js';
import { uid } from '../util/rand.js';

// Dye colour from pot contents (Beer–Lambert): transmittance per channel for a white cloth.
// opts (all optional, the pot's own settings): water in litres (more water = paler, more dips),
// heat 0 low / 1 medium / 2 high (hotter extracts more but dulls a little), simmer 0..1 (stirring on
// after steeping deepens the colour). Mordants brighten, iron and rust sadden, chalk pales, and
// vinegar or washing soda shift the pH-sensitive dyes (cabbage, berries, logwood, hibiscus...).
export function mixDye(contents, opts = {}) {
  let A = [0, 0, 0], units = 0, bright = 0, sad = 0, chalk = 0, ph = 0, fix = 0;
  for (const [id, n] of Object.entries(contents)) {
    if (!n) continue;
    const ing = ingredientById(id);
    if (!ing) continue;
    if (ing.effect === 'acid') ph -= n;
    if (ing.effect === 'alkali') ph += n;
  }
  const phK = Math.min(1, Math.abs(ph) * 0.5);
  for (const [id, n] of Object.entries(contents)) {
    if (!n) continue;
    const ing = ingredientById(id);
    if (!ing) continue;
    const pw = ing.power ?? 1;
    if (ing.effect === 'brighten') bright += n * pw;
    if (ing.effect === 'sadden') sad += n * pw;
    if (ing.effect === 'dilute') chalk += n;
    if (ing.effect === 'fix') fix += n;
    if (!ing.effect || ing.effect === 'sadden') units += n;
    let ab = ing.absorb;
    const shifted = ph < 0 ? ing.absorbAcid : ph > 0 ? ing.absorbBase : null;
    if (shifted) ab = ab.map((v, k) => v + (shifted[k] - v) * phK);
    for (let k = 0; k < 3; k++) A[k] += ab[k] * n;
  }
  const water = opts.water || 4, heat = opts.heat ?? 1, simmer = opts.simmer || 0;
  const strength = 0.55 * Math.pow(4 / water, 0.8) * [0.7, 1, 1.3][heat] * (1 + 0.5 * simmer);
  A = A.map(a => a * strength);
  const mean = (A[0] + A[1] + A[2]) / 3;
  if (bright) A = A.map(a => Math.max(0, a + (a - mean) * Math.min(1.2, bright * 0.25)));
  if (heat === 2) { const m = (A[0] + A[1] + A[2]) / 3; A = A.map(a => a + (m - a) * 0.12); }
  if (sad) { const m2 = (A[0] + A[1] + A[2]) / 3; A = A.map(a => a + (m2 - a) * Math.min(0.8, sad * 0.2) + 0.05 * sad); }
  if (chalk) A = A.map(a => a * Math.pow(0.72, chalk));
  const T = A.map(a => Math.exp(-a));
  return { rgb: T, units, fast: bright > 0 || fix > 0, ph };
}

export const HEAT_NAMES = ['low', 'medium', 'high'];
const freshPot = () => ({ contents: {}, stir: 0, dips: 0, name: null, water: 4, heat: 1, simmer: 0 });

const POT = new THREE.Vector3(-3.0, 1.02, -8.3);   // base of the copper pot (see blender/build_shop.py)
const WATER = [0.62, 0.7, 0.68];
const potRadiusAt = hgt => 0.232 + (Math.max(0.06, hgt) - 0.06) / 0.295 * 0.03;

// ---------------------------------------------------------------------------------------------
// The dye station. Jars of everything you own line the bench: click one to drop a handful into the
// pot. Stir by dragging the paddle round the pot until the colour has steeped. Bottle a batch for
// later with the empty bottles on the cart, or pour a saved bottle back in. Drag cut pieces (or the
// sewn garment) from the front of the bench into the pot to dye them. Hold the pot to tip it out.
// ---------------------------------------------------------------------------------------------
export class DyeStep {
  constructor(ws) { this.ws = ws; }
  get st() { return this.ws.game.state; }
  get g() { return this.ws.garment; }
  get pot() {
    const st = this.st;
    if (!st.pot) st.pot = freshPot();
    const p = st.pot;
    if (p.water == null) { p.water = 4; p.heat = 1; p.simmer = 0; }
    return p;
  }

  build() {
    const ws = this.ws, lib = ws.game.shop.lib, shop = ws.game.shop;
    this.liquid = shop.dyeLiquid;
    this.potMesh = shop.dyePot;
    // side cart for bottles
    const cart = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.92, 0.9), lib.M_WoodDark);
    cart.position.set(-1.55, 0.46, -8.4);
    cart.castShadow = cart.receiveShadow = true;
    ws.props.add(cart);
    const crate = new THREE.Group();
    const cbox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.16), lib.M_WoodLight);
    cbox.position.y = 0.04;
    crate.add(cbox);
    for (let i = 0; i < 6; i++) {
      const b = makeBottle(null);
      b.position.set(-0.07 + (i % 3) * 0.07, 0.03, -0.035 + Math.floor(i / 3) * 0.07);
      b.scale.setScalar(0.9);
      crate.add(b);
    }
    crate.position.set(-1.55, 0.92, -8.0);
    ws.props.add(crate);
    ws.ia.add(crate, { scope: 'workroom', enabled: () => ws.station === 'pot', label: 'Empty bottles', sub: () => this.pot.stir >= 1 && units(this.pot) ? `Click to bottle “${this.potName()}” for later` : 'Brew and stir a dye first, then bottle it here', onClick: () => this.bottle() });
    // water jug: each pour adds a litre (paler dye, five more dips)
    const jug = new THREE.Group();
    const jpts = [[0.0, 0], [0.06, 0], [0.068, 0.04], [0.07, 0.12], [0.055, 0.19], [0.04, 0.22], [0.046, 0.24]].map(([r, y]) => new THREE.Vector2(r, y));
    const jbody = new THREE.Mesh(new THREE.LatheGeometry(jpts, 24), new THREE.MeshPhysicalMaterial({ color: 0xd9d4c8, roughness: 0.35, clearcoat: 0.6, emissive: 0x000000 }));
    const jhandle = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.009, 8, 16, Math.PI), jbody.material);
    jhandle.position.set(0.065, 0.13, 0); jhandle.rotation.z = -Math.PI / 2;
    jug.add(jbody, jhandle);
    jug.traverse(o => { if (o.isMesh) o.castShadow = true; });
    jug.position.set(-1.42, 0.92, -8.3);
    ws.props.add(jug);
    ws.ia.add(jug, {
      scope: 'workroom', enabled: () => ws.station === 'pot', label: 'Water jug',
      sub: () => this.pot.water >= 8 ? 'The pot is full (8 L)' : `Pour in a litre (now ${this.pot.water} L): paler dye, five more dips`,
      onClick: () => this.addWater(),
    });
    // burner dial on the front of the bench
    const dial = new THREE.Group();
    const dbase = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.012, 24), lib.M_Iron);
    dbase.rotation.x = Math.PI / 2;
    const dknob = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.03, 16), new THREE.MeshPhysicalMaterial({ color: 0x1a1a1a, roughness: 0.4, clearcoat: 0.5, emissive: 0x000000 }));
    dknob.rotation.x = Math.PI / 2; dknob.position.z = 0.02;
    const dmark = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.024, 0.004), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    dmark.position.set(0, 0.012, 0.036);
    this.dialKnob = new THREE.Group(); this.dialKnob.add(dknob, dmark);
    dial.add(dbase, this.dialKnob);
    dial.position.set(-3.0, 0.78, -7.94);
    ws.props.add(dial);
    ws.ia.add(dial, {
      scope: 'workroom', enabled: () => ws.station === 'pot', label: () => `Burner: ${HEAT_NAMES[this.pot.heat]}`,
      sub: 'Click to turn: low heat gives gentle colours, high heat strong but slightly duller ones',
      onClick: () => { const p = this.pot; p.heat = (p.heat + 1) % 3; this.renderBelt(); this.ws.ia.refreshTip(); },
    });
    this.bottles = new THREE.Group();
    ws.props.add(this.bottles);
    this.jars = new THREE.Group();
    ws.props.add(this.jars);
    this.cloths = new THREE.Group();
    ws.props.add(this.cloths);
    // paddle
    const paddle = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 10), lib.M_WoodLight);
    stick.position.y = 0.2;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.012), lib.M_WoodLight);
    blade.position.y = -0.1;
    paddle.add(stick, blade);
    paddle.traverse(o => { if (o.isMesh) o.castShadow = true; });
    ws.props.add(paddle);
    this.paddle = paddle;
    this.paddleAngle = 0.6;
    // stirring collider over the pot mouth
    const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.05, 32), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    mouth.position.set(POT.x, POT.y + 0.36, POT.z);
    ws.props.add(mouth);
    ws.ia.add(mouth, {
      scope: 'workroom', glow: false, cursor: 'grab', enabled: () => ws.station === 'pot' && !this.carry,
      label: () => units(this.pot) ? `${this.potName()}` : 'Clear water', sub: () => this.potSub(),
      onDown: (hit, e) => { this.stirring = { last: this.angleAt(e) }; },
      onDrag: e => this.stirDrag(e),
      onUp: () => { this.stirring = null; },
    });
    // tipping the pot out (hold the copper body)
    if (this.potMesh) ws.ia.add(this.potMesh, {
      scope: 'workroom', enabled: () => ws.station === 'pot', label: 'Copper dye pot', sub: 'Hold to tip it out and start with clean water',
      onDown: () => { this.tip = 0; }, onHold: dt => this.holdTip(dt), onUp: () => { this.tip = 0; this.ws.steps.machine.ring(null); },
    });
    // steam
    this.steam = [];
    const stex = steamTexture();
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: stex, transparent: true, depthWrite: false, opacity: 0 }));
      s.userData.t = i / 8;
      ws.props.add(s);
      this.steam.push(s);
    }
    this.shown = this.potColor().slice();
    this._anim = dt => this.animate(dt);
    ws.engine.updaters.add(this._anim);
    this.refreshJars();
    this.refreshBottles();
    this.applyPotLook(true);
  }

  dispose() {
    this.ws.engine.updaters.delete(this._anim);
    if (this.potMesh) this.ws.ia.remove(this.potMesh);
  }

  async enter() {
    this.refreshJars(); this.refreshBottles(); this.refreshCloths();
    this.renderBelt();
  }
  async exit() { this.carry = null; }
  escape() { return false; }

  // ------------------------------------------------------------------ state helpers
  mix() { return mixDye(this.pot.contents, this.pot); }
  potName() { const p = this.pot; return p.name || (describeColor(this.mix().rgb).replace(/^./, c => c.toUpperCase()) + ' dye'); }
  potColor() {
    const p = this.pot;
    if (!units(p)) return WATER;
    const m = this.mix().rgb.map(v => Math.pow(v, 1.6));
    const k = 0.35 + 0.65 * Math.min(1, p.stir);
    return WATER.map((w, i) => w + (m[i] - w) * k);
  }
  potSub() {
    const p = this.pot;
    if (!units(p)) return 'Click the jars to add herbs and minerals';
    if (p.stir < 1) return `Drag round and round over the pot to stir · ${Math.round(p.stir * 100)}% steeped`;
    return `Steeped${p.simmer > 0.02 ? ` · simmered ${Math.round(p.simmer * 100)}%` : ''} · ${p.dips} dip${p.dips === 1 ? '' : 's'} left · on white cloth: ${describeColor(this.mix().rgb)} · keep stirring to deepen`;
  }
  level() { return Math.min(0.32, 0.08 + this.pot.water * 0.035); }
  steepedDips() { return Math.round(this.pot.water * 5); }

  renderBelt() {
    const p = this.pot, belt = this.ws.belt;
    belt.innerHTML = ''; belt.style.display = '';
    const c = units(p) ? hex(this.mix().rgb) : '#cfe0dc';
    belt.append(...[
      h('div', { class: 'belt-note' }, h('span', { class: 'swatch', style: { background: c } }), units(p) ? ` ${this.potName()}` : ' Clear water'),
      h('div', { class: 'belt-note' }, units(p) ? (p.stir >= 1 ? `steeped · ${p.dips} dip(s)` : `stirred ${Math.round(p.stir * 100)}%`) : 'add ingredients'),
      h('div', { class: 'belt-note' }, `💧 ${p.water} L · 🔥 ${HEAT_NAMES[p.heat]}${p.simmer > 0.02 ? ` · simmered ${Math.round(p.simmer * 100)}%` : ''}`),
      units(p) ? h('div', { class: 'belt-note muted' }, Object.entries(p.contents).filter(([, n]) => n).map(([id, n]) => `${ingredientById(id).name} ×${n}`).join(', ')) : null,
      this.ownedIngredients().length > JARS_PER_PAGE ? h('div', { class: 'row' },
        h('button', { class: 'tool', title: 'Previous jars', onclick: () => { this.jarPage = Math.max(0, (this.jarPage || 0) - 1); this.refreshJars(); } }, h('span', { class: 'ico' }, '◀'), h('span', { class: 'lbl' }, 'Jars')),
        h('button', { class: 'tool', title: 'More jars', onclick: () => { this.jarPage = Math.min(Math.ceil(this.ownedIngredients().length / JARS_PER_PAGE) - 1, (this.jarPage || 0) + 1); this.refreshJars(); } }, h('span', { class: 'ico' }, '▶'), h('span', { class: 'lbl' }, 'Jars'))) : null].filter(Boolean));
    const ws = this.ws;
    if (ws.station !== 'pot') return;
    if (!units(p)) ws.hint(Object.keys(this.st.ingredients).length ? 'Click jars to drop ingredients into the pot.' : 'No dye ingredients — order herbs and minerals from the catalog.');
    else if (p.stir < 1) ws.hint('Stir: drag in circles over the pot.');
    else if (this.g && this.g.pieces.some(x => x.status === 'cut')) ws.hint(this.g.sewn ? 'Drag the garment into the pot to dye it (2 dips).' : 'Drag cut pieces from the front of the bench into the pot (1 dip each).');
    else ws.hint('Bottle this dye in the crate on the cart, or keep it in the pot.');
  }

  // ------------------------------------------------------------------ jars
  ownedIngredients() { return INGREDIENTS.filter(i => (this.st.ingredients[i.id] || 0) > 0); }

  refreshJars() {
    const ws = this.ws, st = this.st;
    for (const j of [...this.jars.children]) { ws.ia.remove(j); this.jars.remove(j); }
    const owned = this.ownedIngredients();
    const pages = Math.max(1, Math.ceil(owned.length / JARS_PER_PAGE));
    this.jarPage = Math.min(this.jarPage || 0, pages - 1);
    owned.slice(this.jarPage * JARS_PER_PAGE, (this.jarPage + 1) * JARS_PER_PAGE).forEach((ing, i) => {
      const left = i < JARS_PER_PAGE / 2;
      const k = left ? i : i - JARS_PER_PAGE / 2;
      const x = (left ? -3.94 : -2.4) + (k % 3) * 0.17, z = -8.8 + Math.floor(k / 3) * 0.17;
      const n = st.ingredients[ing.id];
      const jar = makeJar(ing.icon, Math.min(1, 0.25 + n / 12), ing.kind === 'mineral');
      jar.scale.setScalar(0.85);
      jar.position.set(x, 0.945, z);
      this.jars.add(jar);
      const eff = { brighten: 'mordant: brightens and fixes', sadden: 'darkens and greys', dilute: 'paler, softer', acid: 'acid: turns berry, cabbage and logwood dyes redder', alkali: 'alkali: turns berry, cabbage and logwood dyes bluer or greener', fix: 'makes the colour wash-fast' }[ing.effect];
      ws.ia.add(jar, {
        scope: 'workroom', enabled: () => ws.station === 'pot',
        label: `${ing.name} ×${n}`, sub: `${ing.kind}${eff ? ' · ' + eff : ing.absorbAcid ? ' · changes colour with vinegar or soda' : ''} · click to drop a handful in`,
        onClick: () => this.addIngredient(ing, jar),
      });
    });
  }

  addIngredient(ing, jar) {
    const st = this.st, p = this.pot;
    if (!(st.ingredients[ing.id] > 0)) return;
    st.ingredients[ing.id]--;
    if (st.ingredients[ing.id] <= 0) delete st.ingredients[ing.id];
    p.contents[ing.id] = (p.contents[ing.id] || 0) + 1;
    p.name = null;
    if (p.stir >= 1) p.stir = 0.6; else p.stir = Math.min(p.stir, 0.6);
    this.ws.spend(1);
    // a handful flies from the jar into the pot
    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.025, 1), new THREE.MeshStandardMaterial({ color: ing.icon, roughness: 0.9 }));
    const from = jar.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.2, 0));
    const to = new THREE.Vector3(POT.x + (Math.random() - 0.5) * 0.1, POT.y + this.level(), POT.z + (Math.random() - 0.5) * 0.1);
    blob.position.copy(from);
    this.ws.props.add(blob);
    let t = 0;
    const u = dt => {
      t += dt * 2.2;
      const k = Math.min(1, t);
      blob.position.lerpVectors(from, to, k);
      blob.position.y += Math.sin(k * Math.PI) * 0.25;
      blob.rotation.x += dt * 8;
      if (k >= 1) { this.ws.engine.updaters.delete(u); blob.removeFromParent(); blob.geometry.dispose(); this.splash = 1; plop(); this.refreshJars(); this.renderBelt(); }
    };
    this.ws.engine.updaters.add(u);
    this.renderBelt();
  }

  addWater() {
    const p = this.pot;
    if (p.water >= 8) { toast('The pot is full.'); return; }
    p.water += 1;
    if (p.stir >= 1) { p.dips += 5; p.stir = 0.7; }
    this.splash = 1; plop();
    this.ws.spend(1);
    this.renderBelt();
    this.ws.ia.refreshTip();
  }

  // ------------------------------------------------------------------ stirring
  angleAt(e) {
    const c = new THREE.Vector3(POT.x, POT.y + this.level(), POT.z).project(this.ws.engine.camera);
    const r = this.ws.engine.canvas.getBoundingClientRect();
    const cx = r.left + (c.x * 0.5 + 0.5) * r.width, cy = r.top + (-c.y * 0.5 + 0.5) * r.height;
    return Math.atan2(e.clientY - cy, e.clientX - cx);
  }

  stirDrag(e) {
    if (!this.stirring) return;
    const a = this.angleAt(e);
    let d = a - this.stirring.last;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.stirring.last = a;
    this.paddleAngle += d;
    this.swirl = Math.min(3, (this.swirl || 0) + Math.abs(d) * 2);
    const p = this.pot;
    if (!units(p)) return;
    if (p.stir >= 1) {
      // stirring on: the dye simmers deeper (up to +50% strength over three more turns)
      if (p.simmer >= 1) return;
      const before = Math.floor(p.simmer * 4);
      p.simmer = Math.min(1, p.simmer + Math.abs(d) / (Math.PI * 2 * 3));
      if (Math.floor(p.simmer * 4) !== before) { this.ws.spend(4); this.renderBelt(); }
      return;
    }
    p.stir = Math.min(1, p.stir + Math.abs(d) / (Math.PI * 2 * 3));
    if (p.stir >= 1) {
      if (!p.dips) p.dips = this.steepedDips();
      this.ws.spend(10);
      toast(`Steeped: ${this.potName()} (${p.dips} dips). Keep stirring to simmer it deeper.`, 'good');
    }
    this.renderBelt();
  }

  holdTip(dt) {
    if (!units(this.pot)) return;
    this.tip = (this.tip || 0) + dt / 1.2;
    this.ws.steps.machine.ring(this.tip, 'Tipping out…');
    if (this.tip >= 1) {
      this.tip = 0; this.ws.steps.machine.ring(null);
      this.st.pot = freshPot();
      toast('Tipped out. Fresh water in the pot.');
      this.renderBelt();
    }
  }

  // ------------------------------------------------------------------ bottles
  async bottle() {
    const p = this.pot;
    if (!units(p)) { toast('The pot only has water in it.'); return; }
    if (p.stir < 1) { toast('Stir it until it has steeped first.'); return; }
    const name = await promptBox('Bottle this dye', 'Name it', this.potName());
    if (name === null) return;
    const dye = { id: uid(), name: name.trim() || this.potName(), rgb: this.mix().rgb, dips: p.dips, recipe: { ...p.contents }, water: p.water, heat: p.heat, simmer: p.simmer };
    this.st.dyes.push(dye);
    this.st.pot = freshPot();
    this.ws.spend(5);
    toast(`Bottled “${dye.name}” (${dye.dips} dips).`, 'good');
    this.refreshBottles(); this.renderBelt();
  }

  refreshBottles() {
    const ws = this.ws;
    for (const b of [...this.bottles.children]) { ws.ia.remove(b); this.bottles.remove(b); }
    this.st.dyes.slice(0, 14).forEach((d, i) => {
      const b = makeBottle(hex(d.rgb.map(v => Math.pow(v, 1.4))));
      b.position.set(-1.75 + (i % 5) * 0.1, 0.92, -8.75 + Math.floor(i / 5) * 0.13);
      this.bottles.add(b);
      ws.ia.add(b, {
        scope: 'workroom', enabled: () => ws.station === 'pot',
        label: d.name, sub: `${d.dips} dip(s) · click to pour it into the pot`,
        onClick: () => {
          if (units(this.pot)) { toast('Tip out or bottle what’s in the pot first (hold the pot to tip it).'); return; }
          this.st.pot = { contents: { ...d.recipe }, stir: 1, dips: d.dips, name: d.name, water: d.water || 4, heat: d.heat ?? 1, simmer: d.simmer || 0 };
          this.st.dyes.splice(this.st.dyes.indexOf(d), 1);
          this.splash = 1; plop();
          this.refreshBottles(); this.renderBelt();
        },
      });
    });
  }

  // ------------------------------------------------------------------ cloth to dip
  refreshCloths() {
    const ws = this.ws, g = this.g;
    for (const c of [...this.cloths.children]) { ws.ia.remove(c); this.cloths.remove(c); }
    if (!g) return;
    const items = g.sewn ? [{ all: true, label: g.designName || 'Garment', color: clothColor(g.pieces[0]), size: 0.2 }]
      : g.pieces.filter(p => p.status === 'cut').map(p => ({ piece: p, label: `Piece ${p.name}`, color: clothColor(p), size: 0.07 + Math.min(0.07, Math.sqrt(p.areaM2) * 0.12) }));
    const n = items.length;
    items.forEach((it, i) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(it.size, 0.012 + (it.all ? 0.03 : 0), it.size * 0.8), new THREE.MeshPhysicalMaterial({ color: it.color, roughness: 0.85, sheen: 0.6, sheenColor: new THREE.Color(0xffffff), emissive: 0x000000 }));
      const x = n === 1 ? -3.6 : -3.95 + (i / Math.max(1, n - 1)) * Math.min(1.75, n * 0.16);
      m.position.set(x, 0.95 + (it.all ? 0.02 : 0.006), -8.02);
      m.rotation.y = (Math.random() - 0.5) * 0.4;
      m.castShadow = true;
      m.userData.home = m.position.clone();
      this.cloths.add(m);
      ws.ia.add(m, {
        scope: 'workroom', enabled: () => ws.station === 'pot' && !this.dipping, cursor: 'grab',
        label: it.label, sub: () => `Drag into the pot to dye it (${it.all ? 2 : 1} dip${it.all ? 's' : ''})`,
        onDown: () => { this.carry = m; },
        onDrag: e => this.dragCloth(m, e),
        onUp: () => this.dropCloth(m, it),
      });
    });
  }

  dragCloth(m, e) {
    const ray = this.ws.ray(e);
    // over the mouth the cloth hangs just above the dye; elsewhere it is held up high
    const mouthY = POT.y + 0.36;
    const q = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -mouthY), new THREE.Vector3());
    if (q && Math.hypot(q.x - POT.x, q.z - POT.z) < 0.26) { m.position.set(q.x, mouthY + 0.05, q.z); return; }
    const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(POT.y + 0.5)), new THREE.Vector3());
    if (p) m.position.copy(p);
  }

  dropCloth(m, it) {
    this.carry = null;
    const d = Math.hypot(m.position.x - POT.x, m.position.z - POT.z);
    if (d > 0.3) { m.position.copy(m.userData.home); return; }
    const p = this.pot, cost = it.all ? 2 : 1;
    if (!units(p)) { toast('There is only water in the pot.'); m.position.copy(m.userData.home); return; }
    if (p.stir < 1) { toast('Stir the dye until it has steeped first.'); m.position.copy(m.userData.home); return; }
    if (p.dips < cost) { toast(`Not enough dye left (${p.dips} dip${p.dips === 1 ? '' : 's'}).`, 'bad'); m.position.copy(m.userData.home); return; }
    // dunk: sink, soak, lift out recoloured
    this.dipping = true;
    const from = m.position.clone(), low = new THREE.Vector3(POT.x, POT.y + this.level() - 0.04, POT.z);
    let t = 0;
    const u = dt => {
      t += dt;
      if (t < 0.4) m.position.lerpVectors(from, low, t / 0.4);
      else if (t < 1.3) { m.position.copy(low); if (!m.userData.dyed) { m.userData.dyed = true; this.splash = 1; plop(); } }
      else if (t < 1.8) m.position.lerpVectors(low, m.userData.home, (t - 1.3) / 0.5);
      else { this.ws.engine.updaters.delete(u); m.position.copy(m.userData.home); this.dipping = false; m.userData.dyed = false; this.dip(it); }
    };
    this.ws.engine.updaters.add(u);
  }

  dip(it) {
    const g = this.g, p = this.pot;
    const entry = { rgb: this.mix().rgb.slice(), name: this.potName() };
    if (it.all) {
      p.dips -= 2;
      for (const pc of g.pieces) pc.dyes.push(entry);
      g.stitchDyes.push(entry);
      for (const dec of g.decals) (dec.dyes = dec.dyes || []).push(entry);
    } else {
      p.dips -= 1;
      it.piece.dyes.push(entry);
    }
    if (p.dips <= 0) { this.st.pot = freshPot(); toast('The dye is spent.'); }
    this.ws.spend(15);
    this.ws.busy('Wringing out…', () => { g.refreshMaterial(); this.refreshCloths(); this.renderBelt(); });
  }

  // ------------------------------------------------------------------ look of the pot
  applyPotLook(instant) {
    if (instant) this.shown = this.potColor().slice();
    this.ws.game.shop.setDyeColor(this.shown);
    const lv = this.level();
    if (this.liquid) {
      this.liquid.position.y = POT.y + lv;
      const r = potRadiusAt(lv) - 0.004;
      this.liquid.scale.set(r, 1, r);
    }
  }

  animate(dt) {
    const target = this.potColor();
    for (let i = 0; i < 3; i++) this.shown[i] += (target[i] - this.shown[i]) * Math.min(1, dt * 2);
    this.applyPotLook();
    // the paddle leans against the rim and orbits as you stir
    const lv = this.level(), r = potRadiusAt(lv) * 0.6;
    const a = this.paddleAngle;
    this.paddle.position.set(POT.x + Math.cos(a) * r, POT.y + lv + 0.02, POT.z + Math.sin(a) * r);
    this.paddle.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
    this.swirl = Math.max(0, (this.swirl || 0) - dt * 1.5);
    if (this.dialKnob) this.dialKnob.rotation.z += ((-this.pot.heat * 1.2 + 1.2) - this.dialKnob.rotation.z) * Math.min(1, dt * 8);
    if (this.liquid) {
      this.liquid.rotation.y += dt * this.swirl;
      this.liquid.position.y += Math.sin(performance.now() / 300) * 0.0015 * (1 + this.swirl) + (this.splash || 0) * 0.004;
    }
    this.splash = Math.max(0, (this.splash || 0) - dt * 2);
    for (const s of this.steam) {
      s.userData.t = (s.userData.t + dt * 0.22) % 1;
      const t = s.userData.t;
      s.position.set(POT.x + Math.sin(t * 9 + s.id) * 0.08, POT.y + lv + 0.05 + t * 0.7, POT.z + Math.cos(t * 7 + s.id) * 0.08);
      s.scale.setScalar(0.12 + t * 0.3);
      s.material.opacity = Math.sin(t * Math.PI) * [0.08, 0.22, 0.38][this.pot.heat];
    }
  }
}

const JARS_PER_PAGE = 24;
const units = p => Object.values(p.contents || {}).reduce((a, b) => a + b, 0);

function clothColor(p) {
  if (!p || !p.place) return '#dddddd';
  const f = fabricById(p.place.type);
  return hex(applyDyes(fromHex(p.place.color), p.dyes, f.dye));
}

function makeJar(color, fill, powder) {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.16, 20, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xdaf0e4, roughness: 0.05, transparent: true, opacity: 0.3, side: THREE.DoubleSide, emissive: 0x000000 }));
  glass.position.y = 0.08;
  const fillH = 0.15 * fill;
  const stuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, fillH, 16), new THREE.MeshStandardMaterial({ color, roughness: powder ? 0.95 : 0.8, emissive: 0x000000 }));
  stuff.position.y = fillH / 2 + 0.004;
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.02, 20), new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.7, emissive: 0x000000 }));
  lid.position.y = 0.17;
  g.add(glass, stuff, lid);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function makeBottle(color) {
  const g = new THREE.Group();
  const pts = [[0, 0], [0.028, 0], [0.03, 0.01], [0.03, 0.08], [0.012, 0.11], [0.011, 0.135], [0, 0.135]].map(([x, y]) => new THREE.Vector2(x, y));
  const glass = new THREE.Mesh(new THREE.LatheGeometry(pts, 18), new THREE.MeshPhysicalMaterial({ color: 0xe8f4f0, roughness: 0.05, transparent: true, opacity: color ? 0.35 : 0.25, emissive: 0x000000 }));
  g.add(glass);
  if (color) {
    const liq = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.07, 16), new THREE.MeshPhysicalMaterial({ color, roughness: 0.1, clearcoat: 1, emissive: 0x000000 }));
    liq.position.y = 0.042;
    const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.01, 0.022, 10), new THREE.MeshStandardMaterial({ color: 0xb08850, roughness: 0.9 }));
    cork.position.y = 0.14;
    g.add(liq, cork);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function steamTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const grd = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

let actx = null;
function plop() {
  try {
    actx = actx || new AudioContext();
    const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
    o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.12);
    g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.2);
  } catch (e) { /* no audio */ }
}
