import * as THREE from 'three';
import { CLOTHING_CATS } from '../engine/vrm.js';

// =============================================================================================
// Garment templates
//  - extracted from a VRM's clothing primitive (shared VRoid vertex buffer compacted per part)
//  - keep skin weights by bone *name* (+ humanoid name + ancestor chain) so they can be re-bound
//    to any VRoid / VRM skeleton
//  - keep the source avatar's body (positions + UVs) so the garment can be fitted to another
//    body: VRoid bodies share one UV layout, so body vertices are matched by UV and the
//    resulting displacement field is carried onto the garment.
//  - procedural shape keys (morph targets) + VRoid shape keys imported from JSON
// =============================================================================================

const tmpV = new THREE.Vector3();

export function extractBodyRef(avatar) {
  const pos = [], uv = [], nrm = [];
  for (const p of avatar.parts) {
    if (p.cat !== 'body' || /Face/i.test(p.material)) continue;
    const g = p.mesh.geometry;
    const used = usedVertices(g);
    const P = g.attributes.position, U = g.attributes.uv, N = g.attributes.normal;
    const bm = p.mesh.bindMatrix;
    const nm = new THREE.Matrix3().getNormalMatrix(bm);
    for (const i of used) {
      tmpV.fromBufferAttribute(P, i).applyMatrix4(bm);
      if (avatar.isV0) { tmpV.x = -tmpV.x; tmpV.z = -tmpV.z; }
      pos.push(tmpV.x, tmpV.y, tmpV.z);
      uv.push(U.getX(i), U.getY(i));
      if (N) { tmpV.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); if (avatar.isV0) { tmpV.x = -tmpV.x; tmpV.z = -tmpV.z; } nrm.push(tmpV.x, tmpV.y, tmpV.z); }
    }
  }
  return { positions: new Float32Array(pos), uvs: new Float32Array(uv), normals: new Float32Array(nrm), count: pos.length / 3 };
}

function usedVertices(g) {
  if (!g.index) return [...Array(g.attributes.position.count).keys()];
  const s = new Set(g.index.array);
  return [...s].sort((a, b) => a - b);
}

// Rest-pose bone landmarks in canonical (VRM1, +Z forward) root space.
export function landmarks(avatar) {
  const hum = avatar.vrm.humanoid;
  const L = {};
  const inv = new THREE.Matrix4().copy(avatar.vrm.scene.matrixWorld).invert();
  for (const b of ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head', 'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm', 'leftHand', 'rightHand', 'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftFoot', 'rightFoot']) {
    const n = hum.getRawBoneNode(b);
    if (!n) continue;
    const v = n.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    if (avatar.isV0) { v.x = -v.x; v.z = -v.z; }
    L[b] = v;
  }
  if (!L.upperChest) L.upperChest = L.chest;
  return L;
}

// Called once per avatar instance right after loading (rest pose): bone rest inverses relative to vrm.scene.
export function captureRest(avatar) {
  const scene = avatar.vrm.scene;
  scene.updateMatrixWorld(true);
  const invScene = new THREE.Matrix4().copy(scene.matrixWorld).invert();
  avatar.boneByName = new Map();
  avatar.restInverse = new Map();
  scene.traverse(o => {
    if (o.isBone || /^J_|Root|Hips/.test(o.name)) {
      if (!avatar.boneByName.has(o.name)) avatar.boneByName.set(o.name, o);
      const m = new THREE.Matrix4().multiplyMatrices(invScene, o.matrixWorld).invert();
      avatar.restInverse.set(o, m);
    }
  });
  avatar.humanoidNameOf = new Map();
  const hb = avatar.vrm.humanoid.humanBones;
  for (const [hn, b] of Object.entries(hb)) if (b && b.node) avatar.humanoidNameOf.set(b.node.name, hn);
  avatar.isV0 = avatar.vrm.meta && avatar.vrm.meta.metaVersion === '0';
  avatar.bodyRef = extractBodyRef(avatar);
  avatar.landmarks = landmarks(avatar);
}

// ------------------------------------------------------------------------------ extraction
export function extractTemplate(avatar, part, meta = {}) {
  const mesh = part.mesh;
  const g = mesh.geometry;
  const used = usedVertices(g);
  const remap = new Map(used.map((v, i) => [v, i]));
  const n = used.length;
  const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
  const SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
  const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), uvs = new Float32Array(n * 2);
  const bm = mesh.bindMatrix;
  const nm = new THREE.Matrix3().getNormalMatrix(bm);
  const bones = mesh.skeleton.bones;
  const boneNames = [], boneIdx = new Map();
  const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4);
  used.forEach((vi, i) => {
    tmpV.fromBufferAttribute(P, vi).applyMatrix4(bm);
    if (avatar.isV0) { tmpV.x = -tmpV.x; tmpV.z = -tmpV.z; }
    tmpV.toArray(positions, i * 3);
    tmpV.fromBufferAttribute(N, vi).applyMatrix3(nm).normalize();
    if (avatar.isV0) { tmpV.x = -tmpV.x; tmpV.z = -tmpV.z; }
    tmpV.toArray(normals, i * 3);
    uvs[i * 2] = U.getX(vi); uvs[i * 2 + 1] = U.getY(vi);
    for (let k = 0; k < 4; k++) {
      const w = SW.getComponent(vi, k);
      const b = bones[SI.getComponent(vi, k)];
      const name = b ? b.name : 'J_Bip_C_Hips';
      if (!boneIdx.has(name)) { boneIdx.set(name, boneNames.length); boneNames.push(name); }
      skinIndex[i * 4 + k] = boneIdx.get(name);
      skinWeight[i * 4 + k] = w;
    }
  });
  const idx = g.index.array;
  const indices = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) indices[i] = remap.get(idx[i]);
  // bone ancestry + humanoid names so we can map onto other skeletons
  const boneInfo = boneNames.map(name => {
    const node = avatar.boneByName.get(name);
    const chain = [];
    let o = node && node.parent;
    while (o && o !== avatar.vrm.scene) { chain.push(o.name); o = o.parent; }
    return { name, humanoid: avatar.humanoidNameOf.get(name) || null, ancestors: chain };
  });
  // reference image of the original texture for the UV editor
  let refImage = null;
  const map = (mesh.userData.toonMat || mesh.material).map;
  if (map && map.image) {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    c.getContext('2d').drawImage(map.image, 0, 0, 512, 512);
    refImage = c;
  }
  const t = new GarmentTemplate({
    id: meta.id || `${meta.source || 'tpl'}:${part.material}`,
    name: meta.name || part.material,
    category: meta.category || part.cat,
    source: meta.source || 'builtin',
    material: part.material,
    positions, normals, uvs, indices, boneInfo, skinIndex, skinWeight, refImage,
    bodyRef: avatar.bodyRef, landmarks: avatar.landmarks,
  });
  return t;
}

export function autoName(t) {
  const L = t.landmarks;
  const ymin = t.bbox.min.y, ymax = t.bbox.max.y;
  const armW = t.regionWeights(/UpperArm|LowerArm|Hand|Elbow/);
  const lowerArmW = t.regionWeights(/LowerArm|Hand/);
  let hasLong = 0, hasShort = 0;
  for (let i = 0; i < t.count; i++) { if (lowerArmW[i] > 0.5) hasLong++; else if (armW[i] > 0.5) hasShort++; }
  const sleeves = hasLong > 20 ? 'long-sleeve' : hasShort > 20 ? 'short-sleeve' : 'sleeveless';
  const knee = L.leftLowerLeg ? L.leftLowerLeg.y : 0.45;
  const hip = L.hips ? L.hips.y : 0.9;
  if (t.category === 'bottom') {
    // pants are skinned to the leg bones below the crotch; skirts to hips / skirt bones
    const legW = t.regionWeights(/UpperLeg|LowerLeg|Foot|Knee/);
    let sum = 0, cnt = 0;
    for (let i = 0; i < t.count; i++) if (t.positions[i * 3 + 1] < hip - 0.18) { sum += legW[i]; cnt++; }
    const between = cnt && sum / cnt > 0.55 ? 0 : 10;
    const len = ymin < 0.25 ? 'long' : ymin < knee + 0.05 ? 'knee-length' : ymin < hip - 0.2 ? 'mid-thigh' : 'short';
    return between > 3 ? `${cap(len)} skirt` : (len === 'long' ? 'Long pants' : len === 'short' ? 'Shorts' : `${cap(len)} pants`);
  }
  if (t.category === 'dress') return `${ymin < 0.3 ? 'Long' : ymin < knee ? 'Midi' : 'Short'} ${sleeves} dress`;
  if (t.category === 'top' || t.category === 'outer') {
    const len = ymin < knee ? 'long coat' : ymin < hip - 0.15 ? 'tunic' : ymin < hip + 0.05 ? 'shirt' : 'crop top';
    return `${cap(sleeves)} ${len}`;
  }
  return t.name;
}
const cap = s => s[0].toUpperCase() + s.slice(1);

// ------------------------------------------------------------------------------ the template
export class GarmentTemplate {
  constructor(o) {
    Object.assign(this, o);
    this.count = this.positions.length / 3;
    this.morphs = [];
    this.bbox = new THREE.Box3().setFromArray(this.positions);
    this._fitCache = new WeakMap();
    this._computeIslands();
    this._computeSeams();
    this._computeNN();
    this.autoLabel = autoName(this);
    this._buildProceduralMorphs();
  }

  regionWeights(re) {
    const out = new Float32Array(this.count);
    const match = this.boneInfo.map(b => re.test(b.name) || (b.humanoid && re.test(b.humanoid)));
    for (let i = 0; i < this.count; i++)
      for (let k = 0; k < 4; k++) if (match[this.skinIndex[i * 4 + k]]) out[i] += this.skinWeight[i * 4 + k];
    return out;
  }

  // UV islands: union-find over triangles sharing a vertex index (VRoid splits vertices at UV seams),
  // plus vertices that share both UV and position (normal splits).
  _computeIslands() {
    const n = this.count, parent = new Int32Array(n).map((_, i) => i);
    const find = a => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
    const I = this.indices;
    for (let t = 0; t < I.length; t += 3) { union(I[t], I[t + 1]); union(I[t + 1], I[t + 2]); }
    const key = new Map();
    for (let i = 0; i < n; i++) {
      const k = `${Math.round(this.uvs[i * 2] * 1e5)}_${Math.round(this.uvs[i * 2 + 1] * 1e5)}_${Math.round(this.positions[i * 3] * 1e4)}_${Math.round(this.positions[i * 3 + 1] * 1e4)}`;
      if (key.has(k)) union(i, key.get(k)); else key.set(k, i);
    }
    const ids = new Map();
    this.island = new Int32Array(n);
    for (let i = 0; i < n; i++) { const r = find(i); if (!ids.has(r)) ids.set(r, ids.size); this.island[i] = ids.get(r); }
    this.islandCount = ids.size;
    this.triIsland = new Int32Array(I.length / 3);
    for (let t = 0; t < I.length; t += 3) this.triIsland[t / 3] = this.island[I[t]];
  }

  // Seam edges: mesh edges that are welded in 3D but split in UV space. Each seam appears on both
  // sides; we store both UV segments plus the 3D length so sewing can stitch them.
  _computeSeams() {
    const P = this.positions, U = this.uvs, I = this.indices;
    const weld = new Map(), wid = new Int32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      const k = `${Math.round(P[i * 3] * 2e4)}_${Math.round(P[i * 3 + 1] * 2e4)}_${Math.round(P[i * 3 + 2] * 2e4)}`;
      if (!weld.has(k)) weld.set(k, weld.size);
      wid[i] = weld.get(k);
    }
    const edges = new Map();
    for (let t = 0; t < I.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        let a = I[t + e], b = I[t + (e + 1) % 3];
        if (wid[a] > wid[b]) [a, b] = [b, a];
        const k = wid[a] + '_' + wid[b];
        if (!edges.has(k)) edges.set(k, []);
        edges.get(k).push([a, b]);
      }
    }
    const seams = [];
    let open = 0;
    for (const list of edges.values()) {
      if (list.length === 1) { open++; continue; }
      const [a1, b1] = list[0], [a2, b2] = list[1];
      const same = Math.abs(U[a1 * 2] - U[a2 * 2]) < 1e-5 && Math.abs(U[a1 * 2 + 1] - U[a2 * 2 + 1]) < 1e-5 && Math.abs(U[b1 * 2] - U[b2 * 2]) < 1e-5 && Math.abs(U[b1 * 2 + 1] - U[b2 * 2 + 1]) < 1e-5;
      if (same) continue;
      const len = Math.hypot(P[a1 * 3] - P[b1 * 3], P[a1 * 3 + 1] - P[b1 * 3 + 1], P[a1 * 3 + 2] - P[b1 * 3 + 2]);
      seams.push({ a: [U[a1 * 2], U[a1 * 2 + 1], U[b1 * 2], U[b1 * 2 + 1]], b: [U[a2 * 2], U[a2 * 2 + 1], U[b2 * 2], U[b2 * 2 + 1]], len });
    }
    this.seams = seams;
    this.openEdges = open;
  }

  // K nearest source-body vertices for every garment vertex (for fitting onto other bodies).
  _computeNN() {
    const K = 6, B = this.bodyRef, n = this.count;
    this.nnIdx = new Int32Array(n * K).fill(-1);
    this.nnW = new Float32Array(n * K);
    if (!B || !B.count) return;
    const cell = 0.06, grid = new Map();
    const key = (x, y, z) => `${Math.floor(x / cell)}_${Math.floor(y / cell)}_${Math.floor(z / cell)}`;
    for (let i = 0; i < B.count; i++) {
      const k = key(B.positions[i * 3], B.positions[i * 3 + 1], B.positions[i * 3 + 2]);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    }
    const best = [];
    for (let i = 0; i < n; i++) {
      const x = this.positions[i * 3], y = this.positions[i * 3 + 1], z = this.positions[i * 3 + 2];
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
      best.length = 0;
      for (let r = 1; r <= 6 && best.length < K; r++) {
        best.length = 0;
        for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) {
          const list = grid.get(`${cx + dx}_${cy + dy}_${cz + dz}`);
          if (!list) continue;
          for (const j of list) {
            const d = (B.positions[j * 3] - x) ** 2 + (B.positions[j * 3 + 1] - y) ** 2 + (B.positions[j * 3 + 2] - z) ** 2;
            best.push([d, j]);
          }
        }
      }
      best.sort((a, b) => a[0] - b[0]);
      let ws = 0;
      for (let k = 0; k < K && k < best.length; k++) {
        const w = 1 / (best[k][0] + 1e-5);
        this.nnIdx[i * K + k] = best[k][1]; this.nnW[i * K + k] = w; ws += w;
      }
      for (let k = 0; k < K; k++) this.nnW[i * K + k] /= ws || 1;
    }
    this.K = K;
  }

  // ---------------------------------------------------------------- shape keys
  addMorph(name, deltas, opts = {}) {
    const ex = this.morphs.findIndex(m => m.name === name);
    const m = { name, deltas, builtin: !!opts.builtin, def: opts.def || 0, imported: !!opts.imported };
    if (ex >= 0) this.morphs[ex] = m; else this.morphs.push(m);
    return m;
  }

  _buildProceduralMorphs() {
    const n = this.count, P = this.positions, Nn = this.normals, L = this.landmarks || {};
    const mk = () => new Float32Array(n * 3);
    const yTop = this.bbox.max.y, yBot = this.bbox.min.y, H = Math.max(0.05, yTop - yBot);
    const waistY = L.spine ? L.spine.y : (L.hips ? L.hips.y + 0.1 : 1.0);
    const hipsY = L.hips ? L.hips.y : 0.95;
    const neckY = L.neck ? L.neck.y : 1.45;
    const shoulderX = L.leftUpperArm ? Math.abs(L.leftUpperArm.x) : 0.17;
    const shoulderY = L.leftUpperArm ? L.leftUpperArm.y : 1.4;
    const shoulderZ = L.leftUpperArm ? L.leftUpperArm.z : 0;
    const legX = L.leftUpperLeg ? Math.abs(L.leftUpperLeg.x) : 0.08;
    const cz = L.hips ? L.hips.z : 0;
    const arm = this.regionWeights(/UpperArm|LowerArm|Hand|Elbow|Shoulder/);
    const leg = this.regionWeights(/UpperLeg|LowerLeg|Foot|Knee/);
    const bust = this.regionWeights(/Bust/);
    const isPants = this.category === 'bottom' && /pants|shorts/i.test(this.autoLabel);
    const g = (x, s) => Math.exp(-(x * x) / (2 * s * s));

    const loose = mk(), length = mk(), flare = mk(), cinch = mk(), slvLen = mk(), slvW = mk(), puff = mk(), collar = mk(), bustM = mk(), asym = mk(), hipRoom = mk(), hemCurve = mk();
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      const nx = Nn[i * 3], ny = Nn[i * 3 + 1], nz = Nn[i * 3 + 2];
      const a = Math.min(1, arm[i]), body = 1 - a;
      loose[i * 3] = nx * 0.025; loose[i * 3 + 1] = ny * 0.025; loose[i * 3 + 2] = nz * 0.025;
      // length: stretch downward from the top of the garment (torso part only)
      const down = (yTop - y) / H;
      length[i * 3 + 1] = -down * H * 0.35 * body;
      // flare: radial outward below the waist, around the body axis or each leg for pants
      const ax = isPants && leg[i] > 0.4 ? Math.sign(x) * legX : 0;
      let rx = x - ax, rz = z - cz; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
      const below = Math.max(0, waistY - y);
      const fk = isPants ? 0.18 : 0.55;
      flare[i * 3] = rx * below * fk * body; flare[i * 3 + 2] = rz * below * fk * body;
      // waist cinch
      const wc = g(y - waistY, 0.07) * body;
      let cx0 = x, cz0 = z - cz; const cl = Math.hypot(cx0, cz0) || 1;
      cinch[i * 3] = -cx0 / cl * 0.03 * wc; cinch[i * 3 + 2] = -cz0 / cl * 0.03 * wc;
      // hip room
      const hr = g(y - hipsY + 0.05, 0.09) * body;
      hipRoom[i * 3] = cx0 / cl * 0.03 * hr; hipRoom[i * 3 + 2] = cz0 / cl * 0.03 * hr;
      // sleeves (arms point along ±X in the rest T-pose)
      const ext = Math.max(0, Math.abs(x) - shoulderX);
      slvLen[i * 3] = Math.sign(x) * ext * 0.45 * a;
      let sy = y - shoulderY, sz = z - shoulderZ; const sl = Math.hypot(sy, sz) || 1;
      slvW[i * 3 + 1] = sy / sl * 0.025 * a * Math.min(1, ext * 8); slvW[i * 3 + 2] = sz / sl * 0.025 * a * Math.min(1, ext * 8);
      const ds = Math.hypot(Math.abs(x) - shoulderX - 0.04, y - shoulderY, z - shoulderZ);
      const pf = g(ds, 0.06);
      puff[i * 3] = nx * 0.045 * pf; puff[i * 3 + 1] = ny * 0.045 * pf + 0.01 * pf; puff[i * 3 + 2] = nz * 0.045 * pf;
      // collar / neckline height
      const c = Math.max(0, Math.min(1, (y - (neckY - 0.12)) / 0.1)) * body;
      collar[i * 3 + 1] = 0.05 * c; collar[i * 3] = -x * 0.15 * c; collar[i * 3 + 2] = -(z - cz) * 0.15 * c;
      const bw = Math.min(1, bust[i] * 1.5);
      bustM[i * 3] = nx * 0.02 * bw; bustM[i * 3 + 1] = ny * 0.02 * bw; bustM[i * 3 + 2] = nz * 0.02 * bw;
      asym[i * 3 + 1] = -(x / 0.25) * down * H * 0.2 * body;
      // curved hem: longer at the back than the front
      hemCurve[i * 3 + 1] = (z - cz) / 0.15 * down * H * 0.12 * body;
    }
    const add = (nm, d) => this.addMorph(nm, d, { builtin: true });
    add('Loose fit', loose); add('Length', length); add('Flare', flare); add('Waist cinch', cinch); add('Hip room', hipRoom);
    if (arm.some(v => v > 0.3)) { add('Sleeve length', slvLen); add('Sleeve width', slvW); add('Shoulder puff', puff); }
    if (this.bbox.max.y > neckY - 0.15) add('Collar height', collar);
    if (bust.some(v => v > 0.1)) add('Bust room', bustM);
    add('Asymmetric hem', asym); add('High-low hem', hemCurve);
  }

  // positions with morph influences applied (CPU) – used for area / pattern sizing
  morphedPositions(influences = {}) {
    const out = new Float32Array(this.positions);
    for (const m of this.morphs) {
      const w = influences[m.name] || 0;
      if (!w) continue;
      for (let i = 0; i < out.length; i++) out[i] += m.deltas[i] * w;
    }
    return out;
  }

  // metres of fabric per UV unit (u and v separately) for each UV island
  islandScales(influences = {}) {
    const P = this.morphedPositions(influences), U = this.uvs, I = this.indices;
    const su = new Float64Array(this.islandCount), sv = new Float64Array(this.islandCount), wa = new Float64Array(this.islandCount), area3 = new Float64Array(this.islandCount);
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), dPdu = new THREE.Vector3(), dPdv = new THREE.Vector3();
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      e1.set(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]);
      e2.set(P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]);
      const du1 = U[b * 2] - U[a * 2], dv1 = U[b * 2 + 1] - U[a * 2 + 1], du2 = U[c * 2] - U[a * 2], dv2 = U[c * 2 + 1] - U[a * 2 + 1];
      const det = du1 * dv2 - du2 * dv1;
      const isl = this.triIsland[t / 3];
      area3[isl] += e1.clone().cross(e2).length() / 2;
      if (Math.abs(det) < 1e-12) continue;
      const r = 1 / det;
      dPdu.copy(e1).multiplyScalar(dv2 * r).addScaledVector(e2, -dv1 * r);
      dPdv.copy(e2).multiplyScalar(du1 * r).addScaledVector(e1, -du2 * r);
      const A = Math.abs(det) / 2;
      su[isl] += dPdu.length() * A; sv[isl] += dPdv.length() * A; wa[isl] += A;
    }
    const res = [];
    for (let k = 0; k < this.islandCount; k++) res.push({ su: wa[k] ? su[k] / wa[k] : 1, sv: wa[k] ? sv[k] / wa[k] : 1, area: area3[k] });
    return res;
  }

  // ---------------------------------------------------------------- fitting to an avatar
  bodyDisplacement(avatar) {
    const src = this.bodyRef, dst = avatar.bodyRef;
    const disp = new Float32Array(src.count * 3), valid = new Uint8Array(src.count);
    if (src === dst) { valid.fill(1); return { disp, valid }; }
    const G = 96, grid = new Map();
    const key = (u, v, side) => `${Math.floor(u * G)}_${Math.floor(v * G)}_${side}`;
    for (let i = 0; i < dst.count; i++) {
      const side = dst.positions[i * 3] >= 0 ? 1 : 0;
      const k = key(dst.uvs[i * 2], dst.uvs[i * 2 + 1], side);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    }
    for (let i = 0; i < src.count; i++) {
      const u = src.uvs[i * 2], v = src.uvs[i * 2 + 1];
      const x = src.positions[i * 3];
      const sides = Math.abs(x) < 0.01 ? [0, 1] : [x >= 0 ? 1 : 0];
      let best = -1, bd = 1e9;
      for (const side of sides)
        for (let du = -1; du <= 1; du++) for (let dv = -1; dv <= 1; dv++) {
          const list = grid.get(`${Math.floor(u * G) + du}_${Math.floor(v * G) + dv}_${side}`);
          if (!list) continue;
          for (const j of list) {
            const d = (dst.uvs[j * 2] - u) ** 2 + (dst.uvs[j * 2 + 1] - v) ** 2 + 0.05 * ((dst.positions[j * 3] - x) ** 2);
            if (d < bd) { bd = d; best = j; }
          }
        }
      if (best >= 0 && bd < 0.0004) {
        valid[i] = 1;
        for (let c = 0; c < 3; c++) disp[i * 3 + c] = dst.positions[best * 3 + c] - src.positions[i * 3 + c];
      }
    }
    // fill unmatched body vertices from matched neighbours (holes in the target body)
    const fallback = new THREE.Vector3();
    if (avatar.landmarks.hips && this.landmarks.hips) fallback.subVectors(avatar.landmarks.hips, this.landmarks.hips);
    for (let i = 0; i < src.count; i++) if (!valid[i]) { disp[i * 3] = fallback.x; disp[i * 3 + 1] = fallback.y; disp[i * 3 + 2] = fallback.z; }
    return { disp, valid };
  }

  // Build a SkinnedMesh of this garment fitted to and bound on the avatar's skeleton.
  // normals averaged over coincident vertices (UV seams split vertices; their normals can differ)
  weldedNormals() {
    if (this._weldN) return this._weldN;
    const P = this.positions, N = this.normals, n = this.count;
    const key = i => `${Math.round(P[i * 3] * 1e4)},${Math.round(P[i * 3 + 1] * 1e4)},${Math.round(P[i * 3 + 2] * 1e4)}`;
    const groups = new Map();
    for (let i = 0; i < n; i++) { const k = key(i); let g = groups.get(k); if (!g) groups.set(k, g = []); g.push(i); }
    const out = new Float32Array(N);
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      let x = 0, y = 0, z = 0;
      for (const i of g) { x += N[i * 3]; y += N[i * 3 + 1]; z += N[i * 3 + 2]; }
      const l = Math.hypot(x, y, z) || 1;
      for (const i of g) { out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l; }
    }
    return (this._weldN = out);
  }

  buildMesh(avatar, material) {
    let fit = this._fitCache.get(avatar);
    if (!fit) {
      const { disp, valid } = this.bodyDisplacement(avatar);
      const pos = new Float32Array(this.positions);
      const K = this.K || 0;
      const clearN = this.weldedNormals();
      for (let i = 0; i < this.count; i++) {
        let dx = 0, dy = 0, dz = 0, ws = 0;
        for (let k = 0; k < K; k++) {
          const j = this.nnIdx[i * K + k]; if (j < 0) continue;
          const w = this.nnW[i * K + k] * (valid[j] ? 1 : 0.2);
          dx += disp[j * 3] * w; dy += disp[j * 3 + 1] * w; dz += disp[j * 3 + 2] * w; ws += w;
        }
        if (ws > 0) { pos[i * 3] += dx / ws; pos[i * 3 + 1] += dy / ws; pos[i * 3 + 2] += dz / ws; }
        // a few mm of clearance so skin doesn't poke through while animating
        // (along the normal averaged over vertices at the same spot, so the two sides of a UV seam move together)
        pos[i * 3] += clearN[i * 3] * 0.004; pos[i * 3 + 1] += clearN[i * 3 + 1] * 0.004; pos[i * 3 + 2] += clearN[i * 3 + 2] * 0.004;
      }
      // bones
      const bones = [], boneMap = new Map(), remap = new Uint16Array(this.boneInfo.length);
      const humanoid = avatar.vrm.humanoid;
      this.boneInfo.forEach((b, i) => {
        let node = avatar.boneByName.get(b.name);
        if (!node && b.humanoid) node = humanoid.getRawBoneNode(b.humanoid);
        if (!node) for (const an of b.ancestors) { node = avatar.boneByName.get(an); if (node) break; const hi = this.boneInfo.find(x => x.name === an); if (hi && hi.humanoid) { node = humanoid.getRawBoneNode(hi.humanoid); if (node) break; } }
        if (!node) node = humanoid.getRawBoneNode('hips');
        if (!boneMap.has(node)) { boneMap.set(node, bones.length); bones.push(node); }
        remap[i] = boneMap.get(node);
      });
      const si = new Uint16Array(this.count * 4);
      for (let i = 0; i < si.length; i++) si[i] = remap[this.skinIndex[i]];
      if (avatar.isV0) for (let i = 0; i < this.count; i++) { pos[i * 3] = -pos[i * 3]; pos[i * 3 + 2] = -pos[i * 3 + 2]; }
      fit = { pos, bones, si };
      this._fitCache.set(avatar, fit);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(fit.pos.slice(), 3));
    const nrm = new Float32Array(this.normals);
    if (avatar.isV0) for (let i = 0; i < this.count; i++) { nrm[i * 3] = -nrm[i * 3]; nrm[i * 3 + 2] = -nrm[i * 3 + 2]; }
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uvs, 2));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(fit.si, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(this.skinWeight, 4));
    geo.setIndex(new THREE.BufferAttribute(this.indices, 1));
    // morph targets (relative)
    geo.morphTargetsRelative = true;
    geo.morphAttributes.position = this.morphs.map(m => {
      let d = m.deltas;
      if (avatar.isV0) { d = new Float32Array(d); for (let i = 0; i < this.count; i++) { d[i * 3] = -d[i * 3]; d[i * 3 + 2] = -d[i * 3 + 2]; } }
      const a = new THREE.BufferAttribute(d, 3); a.name = m.name; return a;
    });
    geo.computeBoundingSphere();
    const mesh = new THREE.SkinnedMesh(geo, material);
    mesh.morphTargetDictionary = {};
    this.morphs.forEach((m, i) => { mesh.morphTargetDictionary[m.name] = i; });
    mesh.morphTargetInfluences = this.morphs.map(() => 0);
    const inverses = fit.bones.map(b => avatar.restInverse.get(b) || new THREE.Matrix4());
    const skeleton = new THREE.Skeleton(fit.bones, inverses);
    avatar.vrm.scene.add(mesh);
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.template = this;
    return mesh;
  }
}


export function setMorphs(mesh, values) {
  const dict = mesh.morphTargetDictionary;
  for (const k in dict) mesh.morphTargetInfluences[dict[k]] = values[k] || 0;
}

// ------------------------------------------------------------------------------ VRoid shape key JSON
// Format "VRoidPlus clothing shape keys 1": per clothing part, vertex positions (to find the same
// vertices in an exported VRM) and sparse deltas per shape key frame.
export function applyShapeKeyFile(json, templates) {
  const report = [];
  if (!json || !Array.isArray(json.meshes)) return [{ part: '?', matched: null, note: 'Not a shape key file' }];
  const convs = [p => [-p[0], p[1], p[2]], p => [p[0], p[1], -p[2]], p => p];
  for (const m of json.meshes) {
    const n = m.vertexCount || m.positions.length / 3;
    let best = null;
    for (const t of templates) {
      for (const conv of convs) {
        const hash = new Map();
        const q = v => Math.round(v * 2000);
        for (let i = 0; i < t.count; i++) {
          const k = `${q(t.positions[i * 3])}_${q(t.positions[i * 3 + 1])}_${q(t.positions[i * 3 + 2])}`;
          if (!hash.has(k)) hash.set(k, []);
          hash.get(k).push(i);
        }
        let hit = 0; const map = new Array(n);
        for (let i = 0; i < n; i++) {
          const p = conv([m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]]);
          let found = null;
          for (let dx = -1; dx <= 1 && !found; dx++) for (let dy = -1; dy <= 1 && !found; dy++) for (let dz = -1; dz <= 1 && !found; dz++)
            found = hash.get(`${q(p[0]) + dx}_${q(p[1]) + dy}_${q(p[2]) + dz}`) || null;
          if (found) { hit++; map[i] = found; }
        }
        const score = hit / Math.max(1, n);
        if (score > 0.6 && (!best || score > best.score)) best = { t, conv, map, score };
      }
    }
    if (!best) { report.push({ part: m.part, matched: null, keys: (m.shapeKeys || []).length }); continue; }
    const { t, conv, map } = best;
    let added = 0;
    for (const sk of m.shapeKeys || []) {
      const frame = (sk.frames || []).reduce((a, f) => (!a || Math.abs(f.weight) > Math.abs(a.weight) ? f : a), null);
      if (!frame) continue;
      const d = new Float32Array(t.count * 3);
      const scale = 100 / (frame.weight || 100);
      for (const [vi, dx, dy, dz] of frame.deltas) {
        const targets = map[vi]; if (!targets) continue;
        const dd = conv([dx, dy, dz]);
        for (const ti of targets) { d[ti * 3] = dd[0] * scale; d[ti * 3 + 1] = dd[1] * scale; d[ti * 3 + 2] = dd[2] * scale; }
      }
      const cur = (sk.current || 0) / 100;
      if (cur) for (let i = 0; i < d.length; i++) t.positions[i] -= d[i] * cur; // back to neutral
      t.addMorph(sk.name, d, { imported: true, def: cur });
      added++;
    }
    t._fitCache = new WeakMap();
    report.push({ part: m.part, matched: t.name, keys: added, score: best.score });
  }
  return report;
}

export const isTemplateCategory = c => ['top', 'outer', 'bottom', 'dress', 'accessory'].includes(c) && CLOTHING_CATS.includes(c);
