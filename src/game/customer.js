import * as THREE from 'three';
import { createAvatar, applyShading, tintTexture, REPLACES, disposeAvatar } from '../engine/vrm.js';
import { Animator, makeWalkClip, makeIdleClip, makePoseClip, WALK_STYLES, IDLE_STYLES, parseFBX, retargetMixamo } from '../engine/anim.js';
import { captureRest } from '../garment/template.js';
import { rand, pick, randi, shuffle, withSeed } from '../util/rand.js';
import { FEMALE_NAMES, MALE_NAMES, LAST_NAMES } from './data.js';
import { chooseUnderwear, paintUnderwearSet, detectGender } from './underwear.js';
import { builtinFor, builtinAnimBuffer, moodAnim } from './anims.js';

// the replacement skin texture (a neutral VRoid body layout, tinted per customer)
let skinImg = null;
export function loadSkinTexture() {
  if (!skinImg) skinImg = new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = 'assets/skin/body_skin.png'; });
  return skinImg;
}
function tintSkin(img, oldImg) {
  const S = 64;
  const sample = src => { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.drawImage(src, 0, 0, S, S); return g.getImageData(0, 0, S, S).data; };
  let tone = [1, 0.86, 0.78];
  try {
    const a = sample(img), b = sample(oldImg);
    const sum = [0, 0, 0], ref = [0, 0, 0]; let n = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i] < 215 || b[i + 3] < 200) continue; // skin region of the new map, opaque in the old one
      for (let k = 0; k < 3; k++) { sum[k] += b[i + k]; ref[k] += a[i + k]; }
      n++;
    }
    if (n > 20) tone = sum.map((v, k) => Math.min(1, v / ref[k]));
  } catch (e) { console.warn('skin tone sample failed', e); }
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = `rgb(${tone.map(v => Math.round(v * 255)).join(',')})`;
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(img, 0, 0);
  return c;
}
export async function overrideSkin(avatar) {
  const img = await loadSkinTexture();
  const body = avatar.parts.find(p => p.cat === 'body');
  if (!img || !body) return;
  const old = body.mesh.material.map;
  if (!old) return;
  // the supplied skin is a near-white greyscale map; tint it with the tone of the model's own skin
  // (averaged where the new map is skin, not background) so every customer keeps their complexion
  const tinted = tintSkin(img, old.image);
  const t = old.clone(); t.image = tinted; t.source = new THREE.TextureSource(tinted); t.needsUpdate = true;
  for (const m of new Set([body.mesh.material, body.mesh.userData.toonMat, body.mesh.userData.pbrMat].filter(Boolean))) {
    if (m.map !== old && m.userData.__srcMap !== old) continue;
    m.map = t; delete m.userData.__srcMap;
    if (m.uniforms && m.uniforms.map) m.uniforms.map.value = t;
    if (m.uniforms && m.uniforms.shadeMultiplyTexture && m.uniforms.shadeMultiplyTexture.value === old) m.uniforms.shadeMultiplyTexture.value = t;
    m.needsUpdate = true;
  }
}

const _lv = new THREE.Vector3(), _lp = new THREE.Vector3(), _lp2 = new THREE.Vector3(), _ld = new THREE.Vector3(), _cf = new THREE.Vector3();
const _inv = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _fwd1 = new THREE.Vector3(0, 0, 1), _fwd0 = new THREE.Vector3(0, 0, -1);

// A customer: a randomised VRM avatar with walk/idle animations and simple path following.
export class Customer {
  static async create(engine, entry, buffer, { shading = 'pbr', mixamo = [], seed = Math.floor(Math.random() * 2 ** 31) } = {}) {
    const c = new Customer();
    c.seed = seed; // everything random about this customer follows from it (saved with a commission)
    c.engine = engine;
    c.entry = entry;
    c.avatar = await createAvatar(buffer, entry.config || {});
    captureRest(c.avatar);
    const body = c.avatar.parts.find(p => p.cat === 'body');
    const cfgG = (entry.config || {}).gender;
    c.gender = cfgG === 'male' || cfgG === 'female' ? cfgG : (body ? detectGender(c.avatar, body.mesh) : 'female');
    c.name = withSeed(seed, () => `${pick(c.gender === 'male' ? MALE_NAMES : FEMALE_NAMES)} ${pick(LAST_NAMES)}`);
    c.shading = shading;
    if (!(entry.config || {}).keepSkin) await overrideSkin(c.avatar);
    withSeed(seed + 1, () => c.randomize());
    await c.dressUnderwear();
    // animations: the built-in Mixamo set (by gender) plus any clips imported from the main menu;
    // the procedural walk/idle only if none of those load
    const vrm = c.avatar.vrm;
    c.anim = new Animator(vrm);
    const fromBuiltin = a => async () => { const b = await builtinAnimBuffer(a.file); if (!b) throw new Error('missing ' + a.file); return retargetMixamo(parseFBX('builtin:' + a.file, b), vrm, a.kind); };
    const fromUser = m => async () => retargetMixamo(parseFBX(m.key, m.buffer), vrm, m.kind);
    const walks = [...builtinFor(c.gender, 'walk').map(fromBuiltin), ...mixamo.filter(m => m.kind === 'walk').map(m => fromUser(m))];
    const idles = [...builtinFor(c.gender, 'idle').map(fromBuiltin), ...mixamo.filter(m => m.kind !== 'walk').map(m => fromUser(m))];
    const tryMake = async list => { for (const f of list.slice(0, 4)) { try { return await f(); } catch (e) { console.warn('animation failed', e); } } return null; };
    const [walkOrder, idleOrder, walkStyle, idleStyle] = withSeed(seed + 3, () => [shuffle(walks.slice()), shuffle(idles.slice()), pick(WALK_STYLES), pick(IDLE_STYLES)]);
    c.walkClip = (await tryMake(walkOrder)) || makeWalkClip(vrm, walkStyle);
    c.idleClip = (await tryMake(idleOrder)) || makeIdleClip(vrm, idleStyle);
    c.anim.add('walk', c.walkClip);
    c.anim.add('idle', c.idleClip);
    c.anim.add('pose', makePoseClip(vrm, 'apose'));
    c.anim.add('tpose', makePoseClip(vrm, 'tpose'));
    c.anim.play('idle', 0);
    c.anim.afterMix = dt => c.headLook(dt);
    c.lookAt(engine.camera); // customers keep an eye on you
    c.root = c.avatar.root;
    c.root.scale.setScalar(c.heightScale);
    engine.scene.add(c.root);
    c.expr = {};
    c._u = dt => c.update(dt);
    engine.updaters.add(c._u);
    return c;
  }

  // a situational clip (impatient at the counter, leaving happy or sad), added as its own action
  async loadMood(mood) {
    if (this.anim.actions[mood]) return true;
    const a = moodAnim(mood);
    if (!a) return false;
    const b = await builtinAnimBuffer(a.file);
    if (!b) return false;
    try { this.anim.add(mood, retargetMixamo(parseFBX('builtin:' + a.file, b), this.avatar.vrm, a.kind)); return true; } catch (e) { console.warn(e); return false; }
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
    const itemCol = {};
    for (const p of A.parts) {
      let f = null, mul = null;
      if (p.cat === 'body' || /Face_00_SKIN/.test(p.material)) { f = skin; mul = skinCol; }
      else if (p.cat === 'hair' || /Brow|Lash/.test(p.material)) { f = 'grayscale(1) brightness(1.15)'; mul = hairCol; }
      else if (/EyeIris/.test(p.material)) { f = 'grayscale(1) brightness(1.2)'; mul = eyeCol; }
      else if (['top', 'bottom', 'dress', 'outer', 'shoes', 'legwear', 'accessory'].includes(p.cat)) { f = 'grayscale(1) brightness(1.05)'; mul = itemCol[p.item] || (itemCol[p.item] = outfit(p.cat)); }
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
    if (!tex || !tex.image || !tex.image.width) return;
    const c = document.createElement('canvas'); c.width = tex.image.width; c.height = tex.image.height;
    c.getContext('2d').drawImage(tex.image, 0, 0);
    this.underwear = withSeed(this.seed + 2, () => chooseUnderwear(this.gender, this.skinCol));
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
    this.anim.play(this.walkAnim || 'walk');
    return new Promise(res => { this._arrive = res; });
  }

  update(dt) {
    if (this.path && this.path.length) {
      const target = this.path[0];
      const pos = this.root.position;
      const d = new THREE.Vector3(target.x - pos.x, 0, target.z - pos.z);
      const dist = d.length();
      const speed = this.anim.speedOf(this.walkAnim || 'walk') * this.heightScale;
      if (dist < 0.05) {
        this.path.shift();
        if (!this.path.length) { this.anim.play(this.idleAnim || 'idle'); const r = this._arrive; this._arrive = null; r && r(); }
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

  // eyes follow the target; the neck and head also turn toward it (on top of the animation), within
  // a natural range and smoothly. null looks straight ahead.
  lookAt(obj) { this.lookTarget = obj; if (this.avatar.vrm.lookAt) this.avatar.vrm.lookAt.target = obj; }

  headLook(dt) {
    const vrm = this.avatar.vrm, hum = vrm.humanoid;
    const want = this.lookTarget && !this.path && !this.headLookOff ? 1 : 0;   // not while walking somewhere or holding a pose
    this._lookW = (this._lookW || 0) + (want - (this._lookW || 0)) * Math.min(1, dt * 3);
    if (this._lookW < 0.01 || !this.lookTarget) {
      for (const bone of ['neck', 'head']) { const n = hum.getNormalizedBoneNode(bone), u = n && n.userData; if (u && u._lookRes && n.quaternion.equals(u._lookRes)) { n.quaternion.copy(u._lookBase); u._lookRes = null; } }
      return;
    }
    const target = this.lookTarget.getWorldPosition ? this.lookTarget.getWorldPosition(_lv) : _lv.copy(this.lookTarget);
    const fwd = this.avatar.isV0 || (vrm.meta && vrm.meta.metaVersion === '0') ? _fwd0 : _fwd1;
    for (const [bone, share] of [['neck', 0.4], ['head', 0.6]]) {
      const n = hum.getNormalizedBoneNode(bone);
      if (!n || !n.parent) continue;
      // a clip that doesn't key this bone leaves last frame's turn in place: take it back off first
      const u = n.userData;
      if (u._lookRes && n.quaternion.equals(u._lookRes)) n.quaternion.copy(u._lookBase);
      (u._lookBase || (u._lookBase = new THREE.Quaternion())).copy(n.quaternion);
      n.parent.updateWorldMatrix(true, false);
      n.updateMatrixWorld();
      const from = n.getWorldPosition(_lp);
      _inv.copy(n.parent.matrixWorld).invert();
      const d = _ld.copy(target).applyMatrix4(_inv).sub(_lp2.copy(from).applyMatrix4(_inv)).normalize();
      const cur = _cf.copy(fwd).applyQuaternion(n.quaternion);
      _q.setFromUnitVectors(cur, d);
      // past ~100° the target is behind: don't try
      const ang = 2 * Math.acos(Math.min(1, Math.abs(_q.w)));
      if (ang > 1.75) continue;
      const max = 0.6; // ~35° in total
      const k = Math.min(1, max / Math.max(1e-4, ang)) * share * this._lookW;
      _q2.identity().slerp(_q, k);
      n.quaternion.premultiply(_q2);
      (u._lookRes || (u._lookRes = new THREE.Quaternion())).copy(n.quaternion);
    }
  }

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
