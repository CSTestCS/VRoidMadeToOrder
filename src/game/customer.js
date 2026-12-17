import * as THREE from 'three';
import { createAvatar, applyShading, tintTexture, REPLACES, disposeAvatar } from '../engine/vrm.js';
import { Animator, makeWalkClip, makeIdleClip, makePoseClip, WALK_STYLES, IDLE_STYLES, parseFBX, retargetMixamo } from '../engine/anim.js';
import { captureRest } from '../garment/template.js';
import { rand, pick, randi } from '../util/rand.js';
import { FIRST_NAMES, LAST_NAMES } from './data.js';

// A customer: a randomised VRM avatar with walk/idle animations and simple path following.
export class Customer {
  static async create(engine, entry, buffer, { shading = 'pbr', mixamo = [] } = {}) {
    const c = new Customer();
    c.engine = engine;
    c.entry = entry;
    c.avatar = await createAvatar(buffer, entry.config || {});
    captureRest(c.avatar);
    c.name = `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
    c.shading = shading;
    c.randomize();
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
    // modest underwear painted onto the skin, worn during fittings
    const body = A.parts.find(p => p.cat === 'body');
    const tex = body && body.mesh.material.map;
    if (tex && tex.image && tex.image.getContext) {
      paintUnderwear(A, body.mesh, tex.image, pick(['#f4f1ea', '#2a2a2e', '#c9d6e8', '#e8c9cf', '#d9cbb2']));
      tex.needsUpdate = true;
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

// Rasterise briefs (and a bralette on bodies with a bust) into the body's UV texture, choosing the
// triangles by their rest-pose position relative to the skeleton landmarks.
function paintUnderwear(avatar, mesh, canvas, color) {
  const L = avatar.landmarks;
  if (!L || !L.hips || !L.leftUpperLeg) return;
  const g = mesh.geometry, P = g.attributes.position, U = g.attributes.uv;
  const idx = g.index ? g.index.array : null;
  if (!idx || !U) return;
  const bm = mesh.bindMatrix, flip = avatar.isV0 ? -1 : 1;
  const v = new THREE.Vector3();
  const n = P.count, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n);
  const used = new Set(idx);
  for (const i of used) { v.fromBufferAttribute(P, i).applyMatrix4(bm); X[i] = v.x * flip; Y[i] = v.y; Z[i] = v.z * flip; }
  const legTop = L.leftUpperLeg.y, hips = L.hips.y;
  const chest = (L.chest || L.spine).y, upper = (L.upperChest || L.chest).y, shoulder = L.leftUpperArm ? L.leftUpperArm.y : upper + 0.1;
  const chestZ = (L.chest || L.spine).z;
  // bust: how far the front of the chest band sticks out compared with the waist
  let frontChest = -1, frontWaist = -1;
  for (const i of used) {
    if (Math.abs(X[i]) > 0.12) continue;
    if (Y[i] > chest - 0.02 && Y[i] < upper + 0.05) frontChest = Math.max(frontChest, Z[i] - chestZ);
    if (Math.abs(Y[i] - (hips + 0.12)) < 0.03) frontWaist = Math.max(frontWaist, Z[i] - chestZ);
  }
  const bust = frontChest - frontWaist > 0.015;
  if (window.__debugUnderwear) console.log('bust', frontChest.toFixed(3), frontWaist.toFixed(3), legTop.toFixed(3), hips.toFixed(3), chest.toFixed(3), upper.toFixed(3), shoulder.toFixed(3), chestZ.toFixed(3));
  const inBriefs = (x, y) => {
    const ax = Math.abs(x);
    const bottom = legTop - 0.075 + Math.max(0, ax - 0.03) * 0.55;
    return y >= bottom && y <= hips + 0.035 && ax < 0.25;
  };
  const inTop = (x, y) => bust && y >= chest - 0.035 && y <= Math.min(shoulder - 0.035, upper + 0.08) && Math.abs(x) < 0.15;
  const W = canvas.width, H = canvas.height;
  const ctx = canvas.getContext('2d');
  const inside = (x, y) => inBriefs(x, y) || inTop(x, y);
  ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
  ctx.beginPath();
  const partial = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const n = inside(X[a], Y[a]) + inside(X[b], Y[b]) + inside(X[c], Y[c]);
    if (n === 0) continue;
    if (n < 3) { partial.push(a, b, c); continue; }
    ctx.moveTo(U.getX(a) * W, U.getY(a) * H); ctx.lineTo(U.getX(b) * W, U.getY(b) * H); ctx.lineTo(U.getX(c) * W, U.getY(c) * H); ctx.closePath();
  }
  ctx.fill(); ctx.stroke();
  // triangles straddling the edge: per-pixel test on the interpolated rest position
  const rgb = new THREE.Color(color);
  const cr = Math.round(rgb.r * 255), cg = Math.round(rgb.g * 255), cb = Math.round(rgb.b * 255);
  for (let t = 0; t < partial.length; t += 3) {
    const [a, b, c] = [partial[t], partial[t + 1], partial[t + 2]];
    const ax = U.getX(a) * W, ay = U.getY(a) * H, bx = U.getX(b) * W, by = U.getY(b) * H, cx = U.getX(c) * W, cy = U.getY(c) * H;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)) - 1), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)) + 1);
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)) - 1), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)) + 1);
    const w = x1 - x0 + 1, hh = y1 - y0 + 1;
    if (w <= 0 || hh <= 0 || w * hh > 40000) continue;
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-9) continue;
    const img = ctx.getImageData(x0, y0, w, hh), d = img.data;
    for (let py = 0; py < hh; py++) for (let px = 0; px < w; px++) {
      const X0 = x0 + px + 0.5, Y0 = y0 + py + 0.5;
      const l1 = ((by - cy) * (X0 - cx) + (cx - bx) * (Y0 - cy)) / den;
      const l2 = ((cy - ay) * (X0 - cx) + (ax - cx) * (Y0 - cy)) / den;
      const l3 = 1 - l1 - l2;
      if (l1 < -0.08 || l2 < -0.08 || l3 < -0.08) continue;
      if (!inside(l1 * X[a] + l2 * X[b] + l3 * X[c], l1 * Y[a] + l2 * Y[b] + l3 * Y[c])) continue;
      const k = (py * w + px) * 4;
      d[k] = cr; d[k + 1] = cg; d[k + 2] = cb;
    }
    ctx.putImageData(img, x0, y0);
  }
}
