import * as THREE from 'three';
import { createAvatar, applyShading, tintTexture, REPLACES, disposeAvatar } from '../engine/vrm.js';
import { Animator, makeWalkClip, makeIdleClip, makePoseClip, WALK_STYLES, IDLE_STYLES, parseFBX, retargetMixamo } from '../engine/anim.js';
import { captureRest } from '../garment/template.js';
import { rand, pick, randi } from '../util/rand.js';
import { FEMALE_NAMES, MALE_NAMES, LAST_NAMES } from './data.js';
import { chooseUnderwear, paintUnderwearSet, detectGender } from './underwear.js';

// A customer: a randomised VRM avatar with walk/idle animations and simple path following.
export class Customer {
  static async create(engine, entry, buffer, { shading = 'pbr', mixamo = [] } = {}) {
    const c = new Customer();
    c.engine = engine;
    c.entry = entry;
    c.avatar = await createAvatar(buffer, entry.config || {});
    captureRest(c.avatar);
    const body = c.avatar.parts.find(p => p.cat === 'body');
    const cfgG = (entry.config || {}).gender;
    c.gender = cfgG === 'male' || cfgG === 'female' ? cfgG : (body ? detectGender(c.avatar, body.mesh) : 'female');
    c.name = `${pick(c.gender === 'male' ? MALE_NAMES : FEMALE_NAMES)} ${pick(LAST_NAMES)}`;
    c.shading = shading;
    c.randomize();
    await c.dressUnderwear();
    // animations: procedural styles plus any imported Mixamo clips
    const vrm = c.avatar.vrm;
    c.anim = new Animator(vrm);
    const walks = WALK_STYLES.map(s => () => makeWalkClip(vrm, s));
    const idles = IDLE_STYLES.map(s => () => makeIdleClip(vrm, s));
    for (const m of mixamo) {
      const make = () => retargetMixamo(parseFBX(m.key, m.buffer), vrm, m.kind);
      (m.kind === 'walk' ? walks : idles).push(make);
    }
    const tryMake = list => { for (let i = 0; i < 4; i++) { try { return pick(list)(); } catch (e) { console.warn('animation failed', e); } } return null; };
    c.walkClip = tryMake(walks) || makeWalkClip(vrm, WALK_STYLES[0]);
    c.idleClip = tryMake(idles) || makeIdleClip(vrm, IDLE_STYLES[0]);
    c.anim.add('walk', c.walkClip);
    c.anim.add('idle', c.idleClip);
    c.anim.add('pose', makePoseClip(vrm, 'apose'));
    c.anim.play('idle', 0);
    c.root = c.avatar.root;
    c.root.scale.setScalar(c.heightScale);
    engine.scene.add(c.root);
    c.expr = {};
    c._u = dt => c.update(dt);
    engine.updaters.add(c._u);
    return c;
  }

  randomize() {
    const A = this.avatar;
    this.heightScale = rand(0.94, 1.05);
    const hsl = (hh, ss, ll) => `hsl(${Math.round(hh)}, ${Math.round(ss)}%, ${Math.round(ll)}%)`;
    const skin = 'saturate(0.7) brightness(1.04)';
    // natural skin tones from fair to deep
    const tone = Math.pow(Math.random(), 1.6);
    const skinCol = hsl(rand(18, 32), rand(35, 55) + tone * 10, 92 - tone * 52);
    this.skinCol = skinCol;
    // hair: mostly natural shades, sometimes fantasy colours
    const hairCol = Math.random() < 0.65
      ? pick([hsl(30, 35, 18), hsl(28, 45, 30), hsl(35, 55, 45), hsl(45, 65, 70), hsl(15, 65, 38), hsl(0, 0, 12), hsl(30, 10, 75)])
      : hsl(randi(0, 359), rand(40, 80), rand(45, 75));
    const eyeCol = hsl(randi(0, 359), rand(45, 85), rand(40, 65));
    const outfitHue = randi(0, 359);
    const outfit = cat => hsl((outfitHue + randi(-30, 30) + (cat === 'bottom' ? 150 : cat === 'shoes' ? 200 : 0)) % 360, rand(15, 70), rand(cat === 'shoes' ? 15 : 35, 85));
    applyShading(A, this.shading);
    this.filters = {};
    for (const p of A.parts) {
      let f = null, mul = null;
      if (p.cat === 'body' || /Face_00_SKIN/.test(p.material)) { f = skin; mul = skinCol; }
      else if (p.cat === 'hair' || /Brow|Lash/.test(p.material)) { f = 'grayscale(1) brightness(1.15)'; mul = hairCol; }
      else if (/EyeIris/.test(p.material)) { f = 'grayscale(1) brightness(1.2)'; mul = eyeCol; }
      else if (['top', 'bottom', 'dress', 'outer', 'shoes', 'legwear', 'accessory'].includes(p.cat)) { f = 'grayscale(1) brightness(1.05)'; mul = outfit(p.cat); }
      if (!f) continue;
      this.filters[p.id] = [f, mul];
      for (const m of new Set([p.mesh.material, p.mesh.userData.toonMat, p.mesh.userData.pbrMat].filter(Boolean))) {
        if (!m.map) continue;
        const src = m.userData.__srcMap || (m.userData.__srcMap = m.map);
        const t = tintTexture(src, f, mul);
        m.map = t;
        if (m.emissiveMap) m.emissiveMap = t;
        if (m.uniforms && m.uniforms.map) m.uniforms.map.value = t;
        m.needsUpdate = true;
      }
    }
  }

  // the body texture gets its own canvas copy (tints are cached and shared), then the underwear set on top
  async dressUnderwear() {
    const body = this.avatar.parts.find(p => p.cat === 'body');
    const tex = body && body.mesh.material.map;
    if (!tex || !tex.image || !tex.image.getContext) return;
    const c = document.createElement('canvas'); c.width = tex.image.width; c.height = tex.image.height;
    c.getContext('2d').drawImage(tex.image, 0, 0);
    this.underwear = chooseUnderwear(this.gender, this.skinCol);
    await paintUnderwearSet(c, this.underwear);
    const t = tex.clone(); t.image = c; t.source = new THREE.TextureSource(c); t.needsUpdate = true;
    for (const m of new Set([body.mesh.material, body.mesh.userData.toonMat, body.mesh.userData.pbrMat].filter(Boolean))) {
      if (m.map !== tex) continue;
      m.map = t;
      if (m.emissiveMap === tex) m.emissiveMap = t;
      if (m.uniforms && m.uniforms.map) m.uniforms.map.value = t;
      m.needsUpdate = true;
    }
  }

  get position() { return this.root.position; }

  faceTo(target, instant = false) {
    const d = new THREE.Vector3().subVectors(target, this.root.position);
    const yaw = Math.atan2(d.x, d.z);
    if (instant) this.root.rotation.y = yaw; else this.targetYaw = yaw;
  }

  // follow a list of points; resolves on arrival
  walkPath(points) {
    this.path = points.map(p => p.clone());
    this.anim.play('walk');
    return new Promise(res => { this._arrive = res; });
  }

  update(dt) {
    if (this.path && this.path.length) {
      const target = this.path[0];
      const pos = this.root.position;
      const d = new THREE.Vector3(target.x - pos.x, 0, target.z - pos.z);
      const dist = d.length();
      const speed = this.anim.speedOf('walk') * this.heightScale;
      if (dist < 0.05) {
        this.path.shift();
        if (!this.path.length) { this.anim.play('idle'); const r = this._arrive; this._arrive = null; r && r(); }
      } else {
        const step = Math.min(dist, speed * dt);
        pos.addScaledVector(d.normalize(), step);
        this.targetYaw = Math.atan2(d.x, d.z);
      }
    }
    if (this.targetYaw !== undefined) {
      let diff = this.targetYaw - this.root.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.root.rotation.y += diff * Math.min(1, dt * 6);
    }
    // expressions ease
    const em = this.avatar.vrm.expressionManager;
    if (em) for (const [k, v] of Object.entries(this.expr)) {
      const cur = em.getValue(k) || 0;
      em.setValue(k, cur + (v - cur) * Math.min(1, dt * 4));
    }
    this.anim.update(dt);
  }

  setExpression(name, w = 1) {
    for (const k of Object.keys(this.expr)) this.expr[k] = 0;
    if (name) this.expr[name] = w;
  }

  lookAt(obj) { if (this.avatar.vrm.lookAt) this.avatar.vrm.lookAt.target = obj; }

  // ---------------------------------------------------------------- clothing state
  clothingParts() { return this.avatar.parts.filter(p => ['top', 'outer', 'bottom', 'dress', 'legwear', 'shoes', 'accessory'].includes(p.cat)); }
  wornCategories() { return [...new Set(this.clothingParts().map(p => p.cat))]; }

  // fittings: everything comes off except glasses-type accessories
  strip() { for (const p of this.clothingParts()) p.mesh.visible = p.cat === 'accessory' && /Glass|Lens|Ear/i.test(p.material); }

  dress(newCategory) {
    const hide = REPLACES[newCategory] || [];
    for (const p of this.clothingParts()) p.mesh.visible = !hide.includes(p.cat);
  }

  dispose() {
    this.engine.updaters.delete(this._u);
    if (this.garmentMesh) this.garmentMesh.removeFromParent();
    disposeAvatar(this.avatar);
  }
}
