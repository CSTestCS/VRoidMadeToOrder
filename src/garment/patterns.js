import { MASK_RES } from './bake.js';
import * as THREE from 'three';
import { uid } from '../util/rand.js';

// =============================================================================================
// Pattern pieces: the visible part of each UV island (mask ∩ island), split into connected
// components; every component is a piece of fabric to cut. Pieces remember their island so their
// physical size is known (metres per UV unit, measured on the shaped 3D garment).
// =============================================================================================

const R = MASK_RES;

// Rasterise triangles into an island-id map (id + 1, 0 = empty).
export function islandMap(template) {
  if (template._islandMap) return template._islandMap;
  const map = new Int16Array(R * R);
  const U = template.uvs, I = template.indices;
  for (let t = 0; t < I.length; t += 3) {
    const id = template.triIsland[t / 3] + 1;
    const ax = U[I[t] * 2] * R, ay = U[I[t] * 2 + 1] * R;
    const bx = U[I[t + 1] * 2] * R, by = U[I[t + 1] * 2 + 1] * R;
    const cx = U[I[t + 2] * 2] * R, cy = U[I[t + 2] * 2 + 1] * R;
    fillTri(map, ax, ay, bx, by, cx, cy, id);
  }
  template._islandMap = map;
  return map;
}

// Left/right mirror of the pattern paper: for every texel on an island, the texel at the mirrored
// spot on the body (or -1). Built once per template. Each vertex is reflected across the body's
// centre plane (x = 0) and located on the surface; texels inside a triangle interpolate the
// mirrored UVs of its corners.
export function mirrorMap(template) {
  if (template._mirrorMap) return template._mirrorMap;
  const P = template.positions, U = template.uvs, I = template.indices, n = template.count;
  const islands = islandMap(template);
  // vertex -> incident triangles, and a spatial hash of vertices
  const inc = Array.from({ length: n }, () => []);
  for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) inc[I[t + k]].push(t);
  const cell = 0.03, hash = new Map();
  const hk = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  for (let i = 0; i < n; i++) { const k = hk(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); if (!hash.has(k)) hash.set(k, []); hash.get(k).push(i); }
  const tri = new THREE.Triangle(), q = new THREE.Vector3(), cp = new THREE.Vector3(), bc = new THREE.Vector3(), best = new THREE.Vector3();
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
  const mUV = new Float32Array(n * 2).fill(-1);
  for (let i = 0; i < n; i++) {
    q.set(-P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    // nearest vertices around the reflected point
    let cand = [];
    for (let r = 1; r <= 3 && !cand.length; r++) {
      const cx = Math.floor(q.x / cell), cy = Math.floor(q.y / cell), cz = Math.floor(q.z / cell);
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) { const l = hash.get(`${cx + dx},${cy + dy},${cz + dz}`); if (l) cand.push(...l); }
    }
    if (!cand.length) continue;
    cand.sort((a, b) => ((P[a * 3] - q.x) ** 2 + (P[a * 3 + 1] - q.y) ** 2 + (P[a * 3 + 2] - q.z) ** 2) - ((P[b * 3] - q.x) ** 2 + (P[b * 3 + 1] - q.y) ** 2 + (P[b * 3 + 2] - q.z) ** 2));
    let bestD = Infinity, bt = -1;
    for (const v of cand.slice(0, 4)) for (const t of inc[v]) {
      vA.fromArray(P, I[t] * 3); vB.fromArray(P, I[t + 1] * 3); vC.fromArray(P, I[t + 2] * 3);
      tri.set(vA, vB, vC); tri.closestPointToPoint(q, cp);
      const d = cp.distanceToSquared(q);
      if (d < bestD) { bestD = d; bt = t; best.copy(cp); }
    }
    if (bt < 0 || bestD > 0.0009) continue;
    vA.fromArray(P, I[bt] * 3); vB.fromArray(P, I[bt + 1] * 3); vC.fromArray(P, I[bt + 2] * 3);
    THREE.Triangle.getBarycoord(best, vA, vB, vC, bc);
    for (let c = 0; c < 2; c++) mUV[i * 2 + c] = bc.x * U[I[bt] * 2 + c] + bc.y * U[I[bt + 1] * 2 + c] + bc.z * U[I[bt + 2] * 2 + c];
  }
  const map = new Int32Array(R * R).fill(-1);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (mUV[a * 2] < 0 || mUV[b * 2] < 0 || mUV[c * 2] < 0) continue;
    // the mirrored corners must land on one island, or interpolating between them is meaningless
    const isl = k => islands[Math.min(R - 1, Math.floor(mUV[k * 2 + 1] * R)) * R + Math.min(R - 1, Math.floor(mUV[k * 2] * R))];
    const ia = isl(a); if (!ia || ia !== isl(b) || ia !== isl(c)) continue;
    const ax = U[a * 2] * R, ay = U[a * 2 + 1] * R, bx = U[b * 2] * R, by = U[b * 2 + 1] * R, cx = U[c * 2] * R, cy = U[c * 2 + 1] * R;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx))), maxX = Math.min(R - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy))), maxY = Math.min(R - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
      const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
      const mu = w0 * mUV[a * 2] + w1 * mUV[b * 2] + w2 * mUV[c * 2], mv = w0 * mUV[a * 2 + 1] + w1 * mUV[b * 2 + 1] + w2 * mUV[c * 2 + 1];
      const mx = Math.floor(mu * R), my = Math.floor(mv * R);
      if (mx >= 0 && my >= 0 && mx < R && my < R) map[y * R + x] = my * R + mx;
    }
  }
  template._mirrorMap = map;
  return map;
}

function fillTri(map, ax, ay, bx, by, cx, cy, val) {
  const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 1)), maxX = Math.min(R - 1, Math.ceil(Math.max(ax, bx, cx) + 1));
  const minY = Math.max(0, Math.floor(Math.min(ay, by, cy) - 1)), maxY = Math.min(R - 1, Math.ceil(Math.max(ay, by, cy) + 1));
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (Math.abs(area) < 1e-9) return;
  const s = area > 0 ? 1 : -1;
  // edge lengths for a ~0.6px tolerance so neighbouring triangles leave no cracks
  const la = Math.hypot(cx - bx, cy - by), lb = Math.hypot(ax - cx, ay - cy), lc = Math.hypot(bx - ax, by - ay);
  const tol = 0.6;
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    const px = x + 0.5, py = y + 0.5;
    const w0 = s * ((cx - bx) * (py - by) - (cy - by) * (px - bx));
    const w1 = s * ((ax - cx) * (py - cy) - (ay - cy) * (px - cx));
    const w2 = s * ((bx - ax) * (py - ay) - (by - ay) * (px - ax));
    if (w0 >= -tol * la && w1 >= -tol * lb && w2 >= -tol * lc) { const i = y * R + x; if (!map[i]) map[i] = val; }
  }
}

export function maskData(maskCanvas) {
  const d = maskCanvas.getContext('2d').getImageData(0, 0, R, R).data;
  const m = new Uint8Array(R * R);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4] > 127 ? 1 : 0;
  return m;
}

// Visible area of the garment (m²) and of each island, given mask + scales.
export function visibleArea(template, mask, scales) {
  const map = islandMap(template);
  const cnt = new Float64Array(template.islandCount), tot = new Float64Array(template.islandCount);
  for (let i = 0; i < map.length; i++) { const id = map[i] - 1; if (id < 0) continue; tot[id]++; if (mask[i]) cnt[id]++; }
  let vis = 0, full = 0;
  for (let k = 0; k < template.islandCount; k++) { const a = scales[k].area; full += a; vis += tot[k] ? a * cnt[k] / tot[k] : 0; }
  return { visible: vis, full };
}

// Connected components with 4-connectivity, restricted to equal island ids; barrier pixels excluded.
function components(valid, map, barrier, x0, y0, w, hh) {
  const labels = new Int32Array(w * hh).fill(-1);
  const comps = [];
  const stack = [];
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const li = y * w + x;
    if (labels[li] >= 0 || !valid(x + x0, y + y0) || (barrier && barrier[(y + y0) * R + x + x0])) continue;
    const isl = map ? map[(y + y0) * R + x + x0] : 1;
    const id = comps.length;
    const comp = { id, island: isl - 1, minX: x, minY: y, maxX: x, maxY: y, n: 0 };
    labels[li] = id; stack.push(li);
    while (stack.length) {
      const c = stack.pop(); const cx = c % w, cy = (c - cx) / w;
      comp.n++;
      if (cx < comp.minX) comp.minX = cx; if (cx > comp.maxX) comp.maxX = cx;
      if (cy < comp.minY) comp.minY = cy; if (cy > comp.maxY) comp.maxY = cy;
      const nb = [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]];
      for (const [nx, ny] of nb) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= hh) continue;
        const ni = ny * w + nx;
        if (labels[ni] >= 0) continue;
        const gx = nx + x0, gy = ny + y0;
        if (!valid(gx, gy) || (barrier && barrier[gy * R + gx])) continue;
        if (map && map[gy * R + gx] !== isl) continue;
        labels[ni] = id; stack.push(ni);
      }
    }
    comps.push(comp);
  }
  return { labels, comps };
}

function rasterLine(arr, x1, y1, x2, y2, val = 1) {
  const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 2) + 1;
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x1 + (x2 - x1) * i / n), y = Math.round(y1 + (y2 - y1) * i / n);
    if (x >= 0 && y >= 0 && x < R && y < R) arr[y * R + x] = val;
  }
}

function makePiece(comp, labels, w, x0, y0, scales, parent) {
  const bw = comp.maxX - comp.minX + 1, bh = comp.maxY - comp.minY + 1;
  const bitmap = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++)
    if (labels[(y + comp.minY) * w + x + comp.minX] === comp.id) bitmap[y * bw + x] = 1;
  const sc = scales[comp.island] || { su: 1, sv: 1 };
  return {
    id: uid(), island: comp.island, x: comp.minX + x0, y: comp.minY + y0, w: bw, h: bh, bitmap, n: comp.n,
    su: sc.su, sv: sc.sv, widthM: bw / R * sc.su, heightM: bh / R * sc.sv, areaM2: comp.n / (R * R) * sc.su * sc.sv,
    status: 'pending', dyes: [], parent: parent || null, name: '',
  };
}

// Extract all pattern pieces from a garment design.
export function extractPieces(template, mask, scales, minPx = 40) {
  const map = islandMap(template);
  const { labels, comps } = components((x, y) => map[y * R + x] > 0 && mask[y * R + x], map, null, 0, 0, R, R);
  const pieces = [];
  for (const c of comps) {
    if (c.n < minPx) continue; // crumbs from the mask edge
    pieces.push(makePiece(c, labels, R, 0, 0, scales));
  }
  pieces.sort((a, b) => b.n - a.n);
  pieces.forEach((p, i) => { p.name = String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : ''); });
  return pieces;
}

// Split a piece along a line given in mask pixel coordinates. Returns the new pieces (or null).
export function splitPiece(piece, x1, y1, x2, y2) {
  const barrier = new Uint8Array(R * R);
  rasterLine(barrier, x1, y1, x2, y2);
  // thicken by one so 4-connectivity can't leak diagonally
  rasterLine(barrier, x1 + 1, y1, x2 + 1, y2);
  const valid = (x, y) => { const lx = x - piece.x, ly = y - piece.y; return lx >= 0 && ly >= 0 && lx < piece.w && ly < piece.h && piece.bitmap[ly * piece.w + lx]; };
  const { labels, comps } = components(valid, null, barrier, piece.x, piece.y, piece.w, piece.h);
  const big = comps.filter(c => c.n > 25);
  if (big.length < 2) return null;
  // give barrier pixels back to a neighbouring component so no fabric is lost
  for (let y = 0; y < piece.h; y++) for (let x = 0; x < piece.w; x++) {
    const li = y * piece.w + x;
    if (labels[li] >= 0 || !piece.bitmap[li]) continue;
    for (const [nx, ny] of [[x - 1, y], [x, y - 1], [x + 1, y], [x, y + 1], [x - 2, y], [x, y - 2]]) {
      if (nx < 0 || ny < 0 || nx >= piece.w || ny >= piece.h) continue;
      const l = labels[ny * piece.w + nx];
      if (l >= 0 && big.includes(comps[l])) { labels[li] = l; break; }
    }
  }
  // recompute bboxes
  for (const c of big) { c.minX = 1e9; c.minY = 1e9; c.maxX = -1; c.maxY = -1; c.n = 0; c.island = piece.island + 1; }
  for (let y = 0; y < piece.h; y++) for (let x = 0; x < piece.w; x++) {
    const l = labels[y * piece.w + x]; if (l < 0) continue; const c = comps[l]; if (!big.includes(c)) continue;
    c.n++; c.minX = Math.min(c.minX, x); c.maxX = Math.max(c.maxX, x); c.minY = Math.min(c.minY, y); c.maxY = Math.max(c.maxY, y);
  }
  const scales = []; scales[piece.island] = { su: piece.su, sv: piece.sv };
  return big.map((c, i) => {
    const p = makePiece(c, labels, piece.w, piece.x, piece.y, scales, piece.id);
    p.name = piece.name + (i + 1);
    p.dyes = piece.dyes.slice();
    return p;
  });
}

// ---------------------------------------------------------------- occupancy on fabric
// Piece footprint on the 1 cm fabric grid for a rotation (0..3 quarter turns).
export function footprint(piece, rot, cell) {
  const key = rot + '_' + cell;
  piece._fp = piece._fp || {};
  if (piece._fp[key]) return piece._fp[key];
  const pxM_x = piece.su / R, pxM_y = piece.sv / R;
  const W = Math.ceil(piece.w * pxM_x / cell), H = Math.ceil(piece.h * pxM_y / cell);
  const g = new Uint8Array(W * H);
  for (let y = 0; y < piece.h; y++) for (let x = 0; x < piece.w; x++) {
    if (!piece.bitmap[y * piece.w + x]) continue;
    const cx = Math.min(W - 1, Math.floor(x * pxM_x / cell)), cy = Math.min(H - 1, Math.floor(y * pxM_y / cell));
    g[cy * W + cx] = 1;
  }
  let out = { w: W, h: H, g };
  for (let r = 0; r < rot; r++) out = rot90(out);
  piece._fp[key] = out;
  return out;
}
function rot90({ w, h, g }) {
  // clockwise: new (x', y') = (h - 1 - y, x)
  const o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (g[y * w + x]) o[x * h + (h - 1 - y)] = 1;
  return { w: h, h: w, g: o };
}

// ---------------------------------------------------------------- distance fields + contours
// Chamfer distance (in px) from the outside of a binary bitmap; seeds optional.
export function distanceInside(bitmap, w, hh, seedFn) {
  const INF = 1e6, d = new Float32Array(w * hh);
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!bitmap[i]) { d[i] = 0; continue; }
    let edge = x === 0 || y === 0 || x === w - 1 || y === hh - 1 || !bitmap[i - 1] || !bitmap[i + 1] || !bitmap[i - w] || !bitmap[i + w];
    if (edge && seedFn && !seedFn(x, y)) edge = false;
    d[i] = edge ? 0.5 : INF;
  }
  if (seedFn) for (let i = 0; i < d.length; i++) if (!bitmap[i]) d[i] = INF; // outside isn't a seed when seeds are restricted
  const a = 1, b = 1.4142;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + a);
    if (y > 0) { v = Math.min(v, d[i - w] + a); if (x > 0) v = Math.min(v, d[i - w - 1] + b); if (x < w - 1) v = Math.min(v, d[i - w + 1] + b); }
    d[i] = v;
  }
  for (let y = hh - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x; let v = d[i];
    if (x < w - 1) v = Math.min(v, d[i + 1] + a);
    if (y < hh - 1) { v = Math.min(v, d[i + w] + a); if (x < w - 1) v = Math.min(v, d[i + w + 1] + b); if (x > 0) v = Math.min(v, d[i + w - 1] + b); }
    d[i] = v;
  }
  if (seedFn) for (let i = 0; i < d.length; i++) if (!bitmap[i]) d[i] = 0;
  return d;
}

// Marching squares on a scalar field: iso-line at `level`, returns polylines [[x,y,...], ...].
export function contours(field, w, hh, level) {
  const segs = [];
  const v = (x, y) => (x < 0 || y < 0 || x >= w || y >= hh ? -1e9 : field[y * w + x] - level);
  const lerp = (a, b) => a / (a - b);
  for (let y = -1; y < hh; y++) for (let x = -1; x < w; x++) {
    const a = v(x, y), b = v(x + 1, y), c = v(x + 1, y + 1), d = v(x, y + 1);
    const idx = (a > 0 ? 8 : 0) | (b > 0 ? 4 : 0) | (c > 0 ? 2 : 0) | (d > 0 ? 1 : 0);
    if (idx === 0 || idx === 15) continue;
    const top = [x + lerp(a, b), y], right = [x + 1, y + lerp(b, c)], bottom = [x + lerp(d, c), y + 1], left = [x, y + lerp(a, d)];
    const add = (p, q) => segs.push([p[0] + 0.5, p[1] + 0.5, q[0] + 0.5, q[1] + 0.5]);
    switch (idx) {
      case 1: case 14: add(left, bottom); break;
      case 2: case 13: add(bottom, right); break;
      case 3: case 12: add(left, right); break;
      case 4: case 11: add(top, right); break;
      case 5: add(left, top); add(bottom, right); break;
      case 6: case 9: add(top, bottom); break;
      case 7: case 8: add(left, top); break;
      case 10: add(top, right); add(left, bottom); break;
    }
  }
  // link segments into polylines
  const key = (x, y) => `${Math.round(x * 64)}_${Math.round(y * 64)}`;
  const ends = new Map();
  const used = new Uint8Array(segs.length);
  segs.forEach((s, i) => {
    for (const k of [key(s[0], s[1]), key(s[2], s[3])]) { if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); }
  });
  const lines = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const pts = [segs[i][0], segs[i][1], segs[i][2], segs[i][3]];
    for (const dir of [1, 0]) {
      let guard = 0;
      while (guard++ < 100000) {
        const ex = dir ? pts[pts.length - 2] : pts[0], ey = dir ? pts[pts.length - 1] : pts[1];
        const cand = (ends.get(key(ex, ey)) || []).find(j => !used[j]);
        if (cand === undefined) break;
        used[cand] = 1;
        const s = segs[cand];
        const same = key(s[0], s[1]) === key(ex, ey);
        const nx = same ? s[2] : s[0], ny = same ? s[3] : s[1];
        if (dir) pts.push(nx, ny); else pts.unshift(nx, ny);
      }
    }
    if (pts.length >= 6) lines.push(pts);
  }
  return lines;
}

// Seam + cut-line raster (dilated) in mask pixels, used to tell sewn edges from open hems.
export function seamRaster(template, cutLines, width = 3) {
  const a = new Uint8Array(R * R);
  for (const s of template.seams) for (const seg of [s.a, s.b]) rasterLine(a, seg[0] * R, seg[1] * R, seg[2] * R, seg[3] * R);
  for (const c of cutLines) rasterLine(a, c[0], c[1], c[2], c[3]);
  let cur = a;
  for (let k = 0; k < width; k++) {
    const nx = new Uint8Array(cur);
    for (let i = R + 1; i < cur.length - R - 1; i++) if (!cur[i] && (cur[i - 1] || cur[i + 1] || cur[i - R] || cur[i + R])) nx[i] = 1;
    cur = nx;
  }
  return cur;
}

export function pieceAt(pieces, x, y) {
  x = Math.floor(x); y = Math.floor(y);
  for (const p of pieces) {
    const lx = x - p.x, ly = y - p.y;
    if (lx >= 0 && ly >= 0 && lx < p.w && ly < p.h && p.bitmap[ly * p.w + lx]) return p;
  }
  return null;
}

// Seam length (m) that will be stitched for these pieces (for thread usage).
export function seamLengthM(template, pieces, cutLines) {
  let L = 0;
  for (const s of template.seams) {
    const mx = (s.a[0] + s.a[2]) / 2 * R, my = (s.a[1] + s.a[3]) / 2 * R;
    if (pieceAt(pieces, mx, my)) L += s.len;
  }
  for (const c of cutLines) {
    const p = pieceAt(pieces, (c[0] + c[2]) / 2, (c[1] + c[3]) / 2) || pieces[0];
    if (p) L += Math.hypot((c[2] - c[0]) * p.su / R, (c[3] - c[1]) * p.sv / R);
  }
  // hems around open edges
  let perim = 0;
  for (const p of pieces) perim += 2 * (p.widthM + p.heightM) * 0.8;
  return L + perim * 0.5;
}
