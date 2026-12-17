import { fabricById, threadById, ribbonById } from './data.js';
import { rgb2hsl, hueDist, describeColor } from '../util/color.js';
import { clamp } from '../util/rand.js';
import { fabricHasTag, UNDERWEAR_FROM } from './requests.js';

// Measure the finished garment and compare it with the customer's request.
export function measureGarment(g, refAreaByCat) {
  const cov = g.coverage();
  const cut = g.pieces.filter(p => p.status === 'cut' && p.place);
  const area = cut.reduce((s, p) => s + p.areaM2, 0) || 1;
  // exposure: share of the body region this kind of garment is meant to cover that stays bare, plus sheer fabric
  let bare = bodyExposure(g);
  if (bare === null) { const ref = refAreaByCat[g.template.category] || cov.full; bare = 1 - cov.visible / ref; }
  const exposure = clamp(bare * 1.15 + (g.sheerFrac || 0) * 0.35);
  // decoration
  let decoScore = 0;
  for (const d of g.decals) {
    if (d.kind === 'motif') decoScore += 0.1 + d.sizeM * 1.5;
    else if (d.kind === 'border') decoScore += d.seed ? 0.14 : 0.3;
    else if (d.kind === 'trim') decoScore += (d.seed ? 0.12 : 0.25) * (1 + (ribbonById(d.ribbon.type)?.deco || 0.2));
    else if (d.kind === 'pocket') decoScore += 0.07;
    else if (d.kind === 'button') decoScore += 0.035;
  }
  const patternFab = cut.reduce((s, p) => s + fabricById(p.place.type).pattern * p.areaM2, 0) / area;
  decoScore += patternFab * 0.45;
  const deco = clamp(1 - Math.exp(-decoScore * 1.6));
  // colour analysis on the albedo
  const col = colourStats(g.maps.albedo);
  // luxury
  const fabQ = cut.reduce((s, p) => s + fabricById(p.place.type).quality * p.areaM2, 0) / area;
  const thrQ = g.thread ? threadById(g.thread.type).quality : 0;
  const decQ = g.decals.length ? g.decals.reduce((s, d) => s + (d.quality || 0.3), 0) / g.decals.length : fabQ;
  const lux = clamp(fabQ * 0.72 + thrQ * 0.13 + decQ * 0.15);
  const fabrics = [...new Set(cut.map(p => p.place.type))];
  return { exposure, deco, colorful: col.colorful, dominant: col.dominant, lightness: col.lightness, lux, fabrics, area, coverage: cov, sewn: g.sewn };
}

function colourStats(canvas) {
  const N = 96, c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d'); ctx.drawImage(canvas, 0, 0, N, N);
  const d = ctx.getImageData(0, 0, N, N).data;
  const bins = new Float64Array(12);
  let sx = 0, sy = 0, sw = 0, satSum = 0, lSum = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const [hh, s, l] = rgb2hsl([d[i] / 255, d[i + 1] / 255, d[i + 2] / 255]);
    const w = s * (1 - Math.abs(2 * l - 1));
    bins[Math.floor(hh * 12) % 12] += w;
    sx += Math.cos(hh * Math.PI * 2) * w; sy += Math.sin(hh * Math.PI * 2) * w; sw += w;
    satSum += w; lSum += l; n++;
  }
  if (!n) return { colorful: 0, dominant: null, lightness: 0.5 };
  const tot = bins.reduce((a, b) => a + b, 0) || 1;
  let ent = 0; for (const b of bins) if (b > 0) { const p = b / tot; ent -= p * Math.log(p); }
  const entropy = ent / Math.log(12);
  const sat = satSum / n;
  const colorful = clamp(sat * 1.6 * 0.6 + entropy * sat * 3 * 0.4);
  const hue = sw > 0.01 ? ((Math.atan2(sy, sx) / (Math.PI * 2)) + 1) % 1 : null;
  return { colorful, dominant: hue, saturation: sat, lightness: lSum / n };
}

export function rateCommission(req, m, minutesDone) {
  const notes = [];
  let score = 100;
  const t = req.targets;
  // category
  const cat = m.category;
  if (req.category === 'underwear') {
    if (!(UNDERWEAR_FROM[req.underKind] || []).includes(cat)) { score -= 35; notes.push({ w: 35, bad: true, text: `This isn't the ${req.noun} I asked for…` }); }
  } else if (cat !== req.category) {
    const near = (cat === 'outer' && req.category === 'top') || (cat === 'top' && req.category === 'outer');
    score -= near ? 12 : 35;
    notes.push({ w: near ? 12 : 35, bad: true, text: near ? `I asked for a ${req.noun}, but this works.` : `This isn't the ${req.noun} I asked for…` });
  }
  if (!m.sewn) { score -= 40; notes.push({ w: 40, bad: true, text: "It isn't even sewn together!" }); }
  const dE = m.exposure - t.exposure;
  const pE = Math.abs(dE) * 50;
  score -= pE;
  if (Math.abs(dE) > 0.15) notes.push({ w: pE, bad: true, text: dE > 0 ? "It's more revealing than I'm comfortable with." : 'It covers more than I wanted — I hoped to show a bit more.' });
  else notes.push({ w: 8, bad: false, text: 'The cut is exactly as modest as I wanted.' });
  const dD = m.deco - t.deco;
  const pD = Math.abs(dD) * 32;
  score -= pD;
  if (Math.abs(dD) > 0.18) notes.push({ w: pD, bad: true, text: dD > 0 ? "It's a bit too busy for my taste." : 'It feels too plain — I hoped for more detail.' });
  else notes.push({ w: 7, bad: false, text: m.deco > 0.5 ? 'I love the decorations!' : 'Nice and clean, just how I like it.' });
  if (req.color) {
    let pc;
    if (req.color.name === 'black') pc = clamp((m.lightness - 0.2) * 2) * 30;
    else pc = m.dominant === null ? 26 : Math.min(30, hueDist(m.dominant, req.color.hue) * 120);
    score -= pc;
    if (pc > 10) notes.push({ w: pc, bad: true, text: `I really wanted something ${req.color.name}.` });
    else notes.push({ w: 9, bad: false, text: `The ${req.color.name} is perfect!` });
  } else {
    const dC = m.colorful - t.colorful;
    const pC = Math.abs(dC) * 26;
    score -= pC;
    if (Math.abs(dC) > 0.22) notes.push({ w: pC, bad: true, text: dC > 0 ? 'The colours are louder than I wanted.' : 'It looks a little drab to me.' });
  }
  const lx = t.lux - m.lux;
  if (lx > 0) { const p = lx * 42; score -= p; if (lx > 0.15) notes.push({ w: p, bad: true, text: 'The materials feel cheaper than I hoped.' }); }
  else if (m.lux > 0.6) notes.push({ w: 6, bad: false, text: 'Such fine materials!' });
  if (req.tags.length) {
    const hit = req.tags.filter(tag => m.fabrics.some(f => fabricHasTag(f, tag))).length / req.tags.length;
    const p = (1 - hit) * 12; score -= p;
    if (hit < 1) notes.push({ w: p, bad: true, text: `I wanted it to feel ${req.tags.join(' and ')}.` });
  }
  const late = Math.max(0, minutesDone - req.deadline);
  if (late > 0) { const p = Math.min(40, late / 60 * 15); score -= p; notes.push({ w: p, bad: true, text: `It's ${Math.round(late)} minutes late.` }); }
  else notes.push({ w: 3, bad: false, text: 'And right on time!' });
  score = Math.round(clamp(score, 0, 100));
  const remaining = req.budget - req.down;
  let pay = remaining * Math.pow(clamp((score - 20) / 75), 1.2);
  let tip = score >= 92 ? Math.round(req.budget * 0.12) : 0;
  pay = Math.round(pay);
  notes.sort((a, b) => b.w - a.w);
  const stars = Math.max(1, Math.round(score / 20));
  const mood = score >= 80 ? 'happy' : score >= 55 ? 'relaxed' : score >= 35 ? 'sad' : 'angry';
  return { score, stars, pay, tip, notes, mood, colourDesc: m.dominant !== null ? describeColor([1, 1, 1]) : '' };
}

export function refAreas(templates) {
  const out = {};
  for (const t of templates) {
    const a = t.islandScales({}).reduce((s, x) => s + x.area, 0);
    out[t.category] = Math.max(out[t.category] || 0, a);
  }
  return out;
}

// Fraction of the body skin in the garment's region (torso+arms for tops, hips+legs for bottoms…)
// left uncovered by the visible part of the garment (rest pose, canonical space).
const MASK_N = 1024;
export function bodyExposure(g) {
  const av = g.customer && g.customer.avatar;
  const B = av && av.bodyRef, L = av && av.landmarks;
  if (!B || !L || !L.hips || !g.mesh) return null;
  const cat = g.template.category;
  const neck = (L.neck || L.head).y, hips = L.hips.y;
  const foot = L.leftFoot ? L.leftFoot.y : 0.08;
  let wristX = L.leftHand ? Math.abs(L.leftHand.x) - 0.02 : 0.6;
  let lo, hi;
  // underwear is judged on the zone it is meant to cover: chest, or hips and seat
  if (g.underKind === 'upper') { lo = hips + (neck - hips) * 0.42; hi = hips + (neck - hips) * 0.78; wristX = 0.17; }
  else if (g.underKind === 'lower') { lo = hips - 0.16; hi = hips + 0.06; wristX = 0.2; }
  else if (cat === 'bottom') { lo = foot + 0.06; hi = hips + 0.06; }
  else if (cat === 'dress') { lo = foot + 0.06; hi = neck - 0.02; }
  else if (cat === 'top' || cat === 'outer') { lo = hips - 0.06; hi = neck - 0.02; }
  else return null;
  // visible garment vertices into a 3 cm hash grid
  const P = g.mesh.geometry.attributes.position, U = g.mesh.geometry.attributes.uv;
  const mask = g.mask;
  const flip = av.isV0 ? -1 : 1;
  const cell = 0.03, grid = new Set();
  const key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  for (let i = 0; i < P.count; i++) {
    const u = U.getX(i), v = U.getY(i);
    const mx = Math.min(MASK_N - 1, Math.max(0, Math.floor(u * MASK_N))), my = Math.min(MASK_N - 1, Math.max(0, Math.floor(v * MASK_N)));
    if (mask && !mask[my * MASK_N + mx]) continue;
    grid.add(key(P.getX(i) * flip, P.getY(i), P.getZ(i) * flip));
  }
  let total = 0, covered = 0;
  const bp = B.positions;
  for (let i = 0; i < B.count; i++) {
    const x = bp[i * 3], y = bp[i * 3 + 1], z = bp[i * 3 + 2];
    if (y < lo || y > hi || Math.abs(x) > wristX) continue;
    total++;
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
    let hit = false;
    for (let dx = -2; dx <= 2 && !hit; dx++) for (let dy = -1; dy <= 1 && !hit; dy++) for (let dz = -2; dz <= 2 && !hit; dz++)
      if (grid.has(`${cx + dx},${cy + dy},${cz + dz}`)) hit = true;
    if (hit) covered++;
  }
  return total ? 1 - covered / total : null;
}
