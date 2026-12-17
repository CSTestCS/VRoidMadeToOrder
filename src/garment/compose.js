import * as THREE from 'three';
import { MASK_RES } from './bake.js';
import { getFabricTile, heightToNormal } from './fabricTex.js';
import { distanceInside, contours, seamRaster, pieceAt, islandMap } from './patterns.js';
import { fabricById, threadById, ribbonById, buttonById } from '../game/data.js';
import { fromHex, hex } from '../util/color.js';

// =============================================================================================
// Builds the finished garment textures in UV space:
//   albedo (RGBA, alpha = cut-out shape), normal (fabric weave + seams + raised decals),
//   orm (G roughness / B metalness), sheen colour map.
// =============================================================================================

export const OUT = 2048;
const S = OUT / MASK_RES;
const TILE = 512;

const cv = (w, hh) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(hh)); return c; };

export function applyDyes(rgb, dyes, affinity) {
  let c = rgb.slice();
  for (const d of dyes || []) for (let k = 0; k < 3; k++) c[k] *= Math.pow(d.rgb[k], affinity);
  return c;
}
const dyeTint = (dyes, affinity) => applyDyes([1, 1, 1], dyes, affinity);

export function threadColor(thread, extraDyes = []) {
  const t = threadById(thread.type);
  return applyDyes(fromHex(thread.color), extraDyes, t.dye);
}

// Piece-local canvas pixel -> fabric texture pixel transform.
function fabricMatrix(piece) {
  const pl = piece.place, f = fabricById(pl.type);
  const k = TILE / f.tileM;
  const a = piece.su / (MASK_RES * S), b = piece.sv / (MASK_RES * S);
  const W = piece.widthM, H = piece.heightM, X = pl.x, Y = pl.y;
  switch (pl.rot | 0) {
    case 1: return new DOMMatrix([0, k * a, -k * b, 0, k * (X + H), k * Y]);
    case 2: return new DOMMatrix([-k * a, 0, 0, -k * b, k * (X + W), k * (Y + H)]);
    case 3: return new DOMMatrix([0, -k * a, k * b, 0, k * X, k * (Y + W)]);
    default: return new DOMMatrix([k * a, 0, 0, k * b, k * X, k * Y]);
  }
}

function pieceMaskCanvas(piece) {
  if (piece._maskC) return piece._maskC;
  const small = cv(piece.w, piece.h), sctx = small.getContext('2d');
  const id = sctx.createImageData(piece.w, piece.h);
  for (let i = 0; i < piece.bitmap.length; i++) if (piece.bitmap[i]) { id.data[i * 4 + 3] = 255; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = 255; }
  sctx.putImageData(id, 0, 0);
  const big = cv(piece.w * S, piece.h * S), bctx = big.getContext('2d');
  bctx.imageSmoothingEnabled = true; bctx.imageSmoothingQuality = 'high';
  bctx.drawImage(small, 0, 0, big.width, big.height);
  // harden the soft upscale a bit
  const d = bctx.getImageData(0, 0, big.width, big.height);
  for (let i = 3; i < d.data.length; i += 4) d.data[i] = Math.max(0, Math.min(255, (d.data[i] - 128) * 2.5 + 128));
  bctx.putImageData(d, 0, 0);
  piece._maskC = big;
  return big;
}

function fillPatterned(ctx, img, matrix, w, hh) {
  const pat = ctx.createPattern(img, 'repeat');
  pat.setTransform(matrix.inverse());
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, w, hh);
}

function clipTo(ctx, maskC, x = 0, y = 0) {
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(maskC, x, y);
  ctx.globalCompositeOperation = 'source-over';
}

const rgbCss = (c, a = 1) => `rgba(${Math.round(Math.min(1, c[0]) * 255)},${Math.round(Math.min(1, c[1]) * 255)},${Math.round(Math.min(1, c[2]) * 255)},${a})`;

// Physical metres -> output pixels at a mask position (uses local piece scale)
function mToPx(pieces, x, y, m) {
  const p = pieceAt(pieces, x, y) || pieces[0];
  const su = p ? p.su : 1.5, sv = p ? p.sv : 1.5;
  return { x: m / su * MASK_RES * S, y: m / sv * MASK_RES * S, piece: p };
}

// ------------------------------------------------------------------ embroidery motifs (unit space)
export function motifPath(id) {
  const p = new Path2D();
  switch (id) {
    case 'star': for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.42 : 1, a = -Math.PI / 2 + i * Math.PI / 5; i ? p.lineTo(Math.cos(a) * r, Math.sin(a) * r) : p.moveTo(Math.cos(a) * r, Math.sin(a) * r); } p.closePath(); break;
    case 'heart': p.moveTo(0, 0.9); p.bezierCurveTo(-1.3, -0.1, -0.6, -1.1, 0, -0.45); p.bezierCurveTo(0.6, -1.1, 1.3, -0.1, 0, 0.9); break;
    case 'diamond': p.moveTo(0, -1); p.lineTo(0.7, 0); p.lineTo(0, 1); p.lineTo(-0.7, 0); p.closePath(); p.moveTo(0, -0.5); p.lineTo(-0.35, 0); p.lineTo(0, 0.5); p.lineTo(0.35, 0); p.closePath(); break;
    case 'leaf': p.moveTo(0, 1); p.quadraticCurveTo(0.05, 0, -0.1, -1); p.quadraticCurveTo(0.9, -0.4, 0.05, 0.6);
      p.moveTo(0, 0.2); p.quadraticCurveTo(-0.8, -0.1, -0.6, -0.7); p.quadraticCurveTo(-0.1, -0.4, 0, 0.2); break;
    case 'swirl': { for (let t = 0; t <= 1; t += 0.02) { const a = t * Math.PI * 4, r = 0.15 + t * 0.85; const x = Math.cos(a) * r, y = Math.sin(a) * r; t ? p.lineTo(x, y) : p.moveTo(x, y); }
      for (let t = 1; t >= 0; t -= 0.02) { const a = t * Math.PI * 4, r = 0.15 + t * 0.85 - 0.16; p.lineTo(Math.cos(a) * r, Math.sin(a) * r); } p.closePath(); break; }
    default: { // flower
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; p.ellipse(Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.42, 0.26, a, 0, Math.PI * 2); }
      p.moveTo(0.28, 0); p.arc(0, 0, 0.28, 0, Math.PI * 2);
    }
  }
  return p;
}

function drawMotif(ctx, hctx, d, pieces, colorRGB, metal, ormCtx) {
  const sz = mToPx(pieces, d.x, d.y, d.sizeM / 2);
  ctx.save(); hctx.save(); ormCtx.save();
  for (const c of [ctx, hctx, ormCtx]) { c.translate(d.x * S, d.y * S); c.rotate(d.rot || 0); c.scale(sz.x, sz.y); }
  const path = motifPath(d.motif);
  // satin fill
  ctx.fillStyle = rgbCss(colorRGB); ctx.fill(path, 'nonzero');
  ctx.save(); ctx.clip(path, 'nonzero');
  ctx.lineWidth = 1.2 / sz.x;
  for (let i = -1.5; i < 1.5; i += 2.2 / sz.x) {
    ctx.strokeStyle = (Math.round(i * sz.x) % 2) ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.14)';
    ctx.beginPath(); ctx.moveTo(i, -1.5); ctx.lineTo(i + 0.9, 1.5); ctx.stroke();
  }
  ctx.restore();
  ctx.lineWidth = 2.2 / sz.x; ctx.strokeStyle = rgbCss(colorRGB.map(v => v * 0.6)); ctx.stroke(path);
  hctx.fillStyle = 'rgba(255,255,255,0.55)'; hctx.fill(path, 'nonzero');
  ormCtx.fillStyle = metal ? 'rgb(255,70,255)' : 'rgb(255,150,0)'; ormCtx.fill(path, 'nonzero');
  ctx.restore(); hctx.restore(); ormCtx.restore();
}

function drawButton(ctx, hctx, ormCtx, d, pieces, threadRGB) {
  const sz = mToPx(pieces, d.x, d.y, d.sizeM / 2);
  const b = buttonById(d.button.type);
  const col = applyDyes(fromHex(d.button.color), [], 0);
  const r = Math.min(sz.x, sz.y);
  const cx = d.x * S, cy = d.y * S;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(sz.x / r, sz.y / r);
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  const light = col.map(v => Math.min(1, v * 1.4 + 0.1)), dark = col.map(v => v * 0.55);
  g.addColorStop(0, rgbCss(light)); g.addColorStop(0.7, rgbCss(col)); g.addColorStop(1, rgbCss(dark));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  if (b.mat === 'pearl') { const ig = ctx.createLinearGradient(-r, -r, r, r); ig.addColorStop(0, 'rgba(255,200,230,0.25)'); ig.addColorStop(0.5, 'rgba(180,255,240,0.2)'); ig.addColorStop(1, 'rgba(200,200,255,0.25)'); ctx.fillStyle = ig; ctx.fill(); }
  if (b.mat === 'wood') { ctx.strokeStyle = 'rgba(60,30,10,0.35)'; ctx.lineWidth = r * 0.06; for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.ellipse(i * r * 0.18, 0, r * 0.05, r, 0, 0, Math.PI * 2); ctx.stroke(); } }
  ctx.strokeStyle = rgbCss(dark); ctx.lineWidth = r * 0.12; ctx.beginPath(); ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2); ctx.stroke();
  const holes = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [x * r * 0.25, y * r * 0.25]);
  ctx.strokeStyle = rgbCss(threadRGB); ctx.lineWidth = r * 0.12;
  ctx.beginPath(); ctx.moveTo(...holes[0]); ctx.lineTo(...holes[2]); ctx.moveTo(...holes[1]); ctx.lineTo(...holes[3]); ctx.stroke();
  ctx.fillStyle = 'rgba(20,10,5,0.8)'; for (const h of holes) { ctx.beginPath(); ctx.arc(h[0], h[1], r * 0.09, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  // height dome + material
  hctx.save(); hctx.translate(cx, cy); hctx.scale(sz.x / r, sz.y / r);
  const hg = hctx.createRadialGradient(0, 0, 0, 0, 0, r); hg.addColorStop(0, 'rgba(255,255,255,1)'); hg.addColorStop(0.8, 'rgba(255,255,255,0.8)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
  hctx.fillStyle = hg; hctx.beginPath(); hctx.arc(0, 0, r, 0, Math.PI * 2); hctx.fill(); hctx.restore();
  ormCtx.save(); ormCtx.translate(cx, cy); ormCtx.scale(sz.x / r, sz.y / r);
  ormCtx.fillStyle = b.mat === 'metal' ? 'rgb(255,60,255)' : b.mat === 'pearl' ? 'rgb(255,40,0)' : b.mat === 'plastic' ? 'rgb(255,70,0)' : 'rgb(255,130,0)';
  ormCtx.beginPath(); ormCtx.arc(0, 0, r, 0, Math.PI * 2); ormCtx.fill(); ormCtx.restore();
}

function drawPocket(ctx, hctx, d, pieces, threadRGB, fabricOf) {
  const sz = mToPx(pieces, d.x, d.y, d.sizeM / 2);
  const host = sz.piece;
  const w = sz.x * 2, hh = sz.y * 2 * (d.shape === 'square' ? 1 : 1.15);
  const x0 = d.x * S - w / 2, y0 = d.y * S - hh / 2;
  const path = new Path2D();
  const r = Math.min(w, hh) * (d.shape === 'round' ? 0.35 : 0.08);
  path.moveTo(x0, y0); path.lineTo(x0 + w, y0); path.lineTo(x0 + w, y0 + hh - r); path.quadraticCurveTo(x0 + w, y0 + hh, x0 + w - r, y0 + hh);
  path.lineTo(x0 + r, y0 + hh); path.quadraticCurveTo(x0, y0 + hh, x0, y0 + hh - r); path.closePath();
  ctx.save();
  // soft drop shadow
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
  if (host && host.place) {
    const tile = fabricOf(host);
    const m = fabricMatrix(host).translate(-(host.x * S), -(host.y * S));
    const pat = ctx.createPattern(tile.albedo, 'repeat');
    pat.setTransform(m.translate(0.37 * TILE, 0.21 * TILE).inverse());
    ctx.fillStyle = pat;
  } else ctx.fillStyle = '#ccc';
  ctx.fill(path);
  ctx.restore();
  if (host) { ctx.save(); ctx.clip(path); ctx.fillStyle = rgbCss(dyeTint(host.dyes, fabricById(host.place?.type || 'muslin').dye)); ctx.globalCompositeOperation = 'multiply'; ctx.fillRect(x0, y0, w, hh); ctx.restore(); }
  // hem line + stitches
  const dash = Math.max(3, w / 30);
  ctx.save(); ctx.strokeStyle = rgbCss(threadRGB); ctx.lineWidth = Math.max(1.2, w / 140); ctx.setLineDash([dash, dash * 0.6]);
  const inset = Math.max(3, w * 0.04);
  ctx.beginPath(); ctx.moveTo(x0 + inset, y0 + inset * 3); ctx.lineTo(x0 + w - inset, y0 + inset * 3); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x0 + inset, y0); ctx.lineTo(x0 + inset, y0 + hh - inset - r * 0.5); ctx.quadraticCurveTo(x0 + inset, y0 + hh - inset, x0 + inset + r * 0.6, y0 + hh - inset);
  ctx.lineTo(x0 + w - inset - r * 0.6, y0 + hh - inset); ctx.quadraticCurveTo(x0 + w - inset, y0 + hh - inset, x0 + w - inset, y0 + hh - inset - r * 0.5); ctx.lineTo(x0 + w - inset, y0); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1.5; ctx.stroke(path);
  hctx.fillStyle = 'rgba(255,255,255,0.35)'; hctx.fill(path);
  hctx.strokeStyle = 'rgba(0,0,0,0.5)'; hctx.lineWidth = 3; hctx.stroke(path);
}

// Ribbon / trim tile textures (small repeating canvases)
function ribbonTile(style, rgb) {
  const c = cv(32, 32), g = c.getContext('2d');
  g.fillStyle = rgbCss(rgb); g.fillRect(0, 0, 32, 32);
  const lt = rgbCss(rgb.map(v => Math.min(1, v * 1.35 + 0.08))), dk = rgbCss(rgb.map(v => v * 0.6));
  switch (style) {
    case 'rib': g.fillStyle = dk; for (let i = 0; i < 32; i += 4) g.fillRect(i, 0, 1.5, 32); break;
    case 'satin': { const gr = g.createLinearGradient(0, 0, 32, 32); gr.addColorStop(0, lt); gr.addColorStop(0.5, rgbCss(rgb)); gr.addColorStop(1, lt); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); break; }
    case 'velvet': g.fillStyle = dk; g.globalAlpha = 0.3; g.fillRect(0, 0, 32, 32); break;
    case 'lace': g.clearRect(0, 0, 32, 32); g.fillStyle = rgbCss(rgb); g.strokeStyle = rgbCss(rgb); g.lineWidth = 2;
      for (const [x, y] of [[8, 8], [24, 24]]) { g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(x, y, 2, 0, Math.PI * 2); g.fill(); }
      g.lineWidth = 1; g.beginPath(); g.moveTo(0, 16); g.lineTo(32, 16); g.moveTo(16, 0); g.lineTo(16, 32); g.stroke(); break;
    case 'braid': g.strokeStyle = dk; g.lineWidth = 3; for (let i = -32; i < 64; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 32); g.stroke(); }
      g.strokeStyle = lt; g.lineWidth = 1; for (let i = -32; i < 64; i += 8) { g.beginPath(); g.moveTo(i + 2, 0); g.lineTo(i + 18, 32); g.stroke(); } break;
    default: g.fillStyle = dk; g.globalAlpha = 0.15; for (let i = 0; i < 32; i += 3) g.fillRect(0, i, 32, 1);
  }
  return c;
}

// open-edge distance field for a piece, optionally limited to the edge component nearest a seed
function openEdgeField(piece, seams, seed) {
  const w = piece.w, hh = piece.h;
  const isSeam = (x, y) => seams[(y + piece.y) * MASK_RES + x + piece.x];
  let allowed = null;
  if (seed) {
    // boundary pixels that are open (not seams)
    const bnd = new Uint8Array(w * hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!piece.bitmap[i]) continue;
      const e = x === 0 || y === 0 || x === w - 1 || y === hh - 1 || !piece.bitmap[i - 1] || !piece.bitmap[i + 1] || !piece.bitmap[i - w] || !piece.bitmap[i + w];
      if (e && !isSeam(x, y)) bnd[i] = 1;
    }
    // nearest boundary pixel to seed
    let best = -1, bd = 1e12;
    const sx = seed[0] - piece.x, sy = seed[1] - piece.y;
    for (let i = 0; i < bnd.length; i++) if (bnd[i]) { const x = i % w, y = (i - x) / w; const d = (x - sx) ** 2 + (y - sy) ** 2; if (d < bd) { bd = d; best = i; } }
    if (best < 0) return null;
    allowed = new Uint8Array(w * hh);
    const st = [best]; allowed[best] = 1;
    while (st.length) {
      const c = st.pop(); const cx = c % w, cy = (c - cx) / w;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= hh) continue;
        const ni = ny * w + nx; if (bnd[ni] && !allowed[ni]) { allowed[ni] = 1; st.push(ni); }
      }
    }
  }
  return distanceInside(piece.bitmap, w, hh, (x, y) => !isSeam(x, y) && (!allowed || allowed[y * w + x]));
}

function bandCanvas(piece, field, from, to) {
  const c = cv(piece.w, piece.h), g = c.getContext('2d'); const id = g.createImageData(piece.w, piece.h);
  for (let i = 0; i < field.length; i++) if (piece.bitmap[i] && field[i] >= from && field[i] < to) { id.data[i * 4 + 3] = 255; id.data[i * 4] = 255; }
  g.putImageData(id, 0, 0);
  const big = cv(piece.w * S, piece.h * S), bg = big.getContext('2d');
  bg.imageSmoothingEnabled = true; bg.drawImage(c, 0, 0, big.width, big.height);
  return big;
}

function strokePolylines(ctx, lines, scale, ox, oy) {
  for (const pts of lines) {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 2) { const x = (pts[i] + ox) * scale, y = (pts[i + 1] + oy) * scale; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
  }
}

// Walk along polylines placing marks every `step` px (for border embroidery)
function along(lines, step, fn) {
  for (const pts of lines) {
    let acc = 0;
    for (let i = 2; i < pts.length; i += 2) {
      const x0 = pts[i - 2], y0 = pts[i - 1], x1 = pts[i], y1 = pts[i + 1];
      const L = Math.hypot(x1 - x0, y1 - y0); if (!L) continue;
      while (acc <= L) { const t = acc / L; fn(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, (x1 - x0) / L, (y1 - y0) / L); acc += step; }
      acc -= L;
    }
  }
}

// ------------------------------------------------------------------ main compose
export function composeGarment(g) {
  const T = g.template;
  const albedo = cv(OUT, OUT), normal = cv(OUT, OUT), orm = cv(OUT, OUT), sheen = cv(OUT, OUT), height = cv(OUT, OUT), decal = cv(OUT, OUT);
  const actx = albedo.getContext('2d'), nctx = normal.getContext('2d'), octx = orm.getContext('2d'), sctx = sheen.getContext('2d'), hctx = height.getContext('2d'), dctx = decal.getContext('2d');
  nctx.fillStyle = 'rgb(128,128,255)'; nctx.fillRect(0, 0, OUT, OUT);
  octx.fillStyle = 'rgb(255,220,0)'; octx.fillRect(0, 0, OUT, OUT);
  hctx.fillStyle = 'rgb(128,128,128)'; hctx.fillRect(0, 0, OUT, OUT);
  const pieces = g.pieces.filter(p => p.place && p.status === 'cut');
  const tiles = new Map();
  const fabricOf = p => { const k = p.place.type + p.place.color; if (!tiles.has(k)) tiles.set(k, getFabricTile(p.place.type, p.place.color)); return tiles.get(k); };
  let sheerFrac = 0, totalA = 0;
  for (const p of pieces) {
    const f = fabricById(p.place.type), tile = fabricOf(p);
    const mk = pieceMaskCanvas(p);
    const w = mk.width, hh = mk.height;
    const M = fabricMatrix(p);
    const tmp = cv(w, hh), t = tmp.getContext('2d');
    fillPatterned(t, tile.albedo, M, w, hh);
    const tint = dyeTint(p.dyes, f.dye);
    if (tint.some(v => v < 0.999)) { t.globalCompositeOperation = 'multiply'; t.fillStyle = rgbCss(tint); t.fillRect(0, 0, w, hh); }
    if (f.opacity < 1) { t.globalCompositeOperation = 'destination-in'; t.fillStyle = `rgba(0,0,0,${f.opacity})`; t.fillRect(0, 0, w, hh); sheerFrac += p.areaM2; }
    totalA += p.areaM2;
    clipTo(t, mk);
    actx.drawImage(tmp, p.x * S, p.y * S);
    if (tile.normal) {
      const tn = cv(w, hh).getContext('2d');
      fillPatterned(tn, tile.normal, M, w, hh); clipTo(tn, mk);
      nctx.drawImage(tn.canvas, p.x * S, p.y * S);
    }
    const to = cv(w, hh).getContext('2d');
    to.fillStyle = `rgb(255,${Math.round(f.rough * 255)},0)`; to.fillRect(0, 0, w, hh); clipTo(to, mk);
    octx.drawImage(to.canvas, p.x * S, p.y * S);
    const ts = cv(w, hh).getContext('2d');
    const sh = Math.round(f.sheen * 255);
    ts.fillStyle = `rgb(${sh},${sh},${sh})`; ts.fillRect(0, 0, w, hh); clipTo(ts, mk);
    sctx.drawImage(ts.canvas, p.x * S, p.y * S);
  }
  g.sheerFrac = totalA ? sheerFrac / totalA : 0;

  // --- sewing: seams, cut lines and topstitching
  const seams = seamRaster(T, g.cutLines || [], 2);
  if (g.sewn && g.thread) {
    const thr = threadColor(g.thread, g.stitchDyes);
    const tdef = threadById(g.thread.type);
    // seam grooves where pieces meet
    const drawSeg = (x1, y1, x2, y2) => {
      if (!pieceAt(pieces, (x1 + x2) / 2, (y1 + y2) / 2)) return;
      actx.beginPath(); actx.moveTo(x1 * S, y1 * S); actx.lineTo(x2 * S, y2 * S); actx.stroke();
      hctx.beginPath(); hctx.moveTo(x1 * S, y1 * S); hctx.lineTo(x2 * S, y2 * S); hctx.stroke();
    };
    actx.strokeStyle = 'rgba(0,0,0,0.28)'; actx.lineWidth = 2.2; actx.lineCap = 'round';
    hctx.strokeStyle = 'rgba(0,0,0,0.85)'; hctx.lineWidth = 3; hctx.lineCap = 'round';
    for (const s of T.seams) for (const seg of [s.a, s.b]) drawSeg(seg[0] * MASK_RES, seg[1] * MASK_RES, seg[2] * MASK_RES, seg[3] * MASK_RES);
    for (const c of g.cutLines || []) drawSeg(c[0], c[1], c[2], c[3]);
    // topstitching: a dashed line a few mm inside every piece outline
    for (const p of pieces) {
      const field = distanceInside(p.bitmap, p.w, p.h);
      const pxPerM = MASK_RES / p.su;
      const inset = Math.max(2, Math.min(6, 0.005 * pxPerM));
      const lines = contours(field, p.w, p.h, inset);
      const dash = Math.max(2.5, 0.003 * pxPerM * S);
      for (const [ctx, col, lw] of [[actx, rgbCss(thr.map(v => v * 0.55), 0.5), 2.2], [actx, rgbCss(thr), 1.4]]) {
        ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.setLineDash([dash, dash * 0.7]); ctx.lineCap = 'round';
        strokePolylines(ctx, lines, S, p.x, p.y); ctx.restore();
      }
      hctx.save(); hctx.strokeStyle = 'rgba(255,255,255,0.5)'; hctx.lineWidth = 1.6; hctx.setLineDash([dash, dash * 0.7]); strokePolylines(hctx, lines, S, p.x, p.y); hctx.restore();
      octx.save(); octx.strokeStyle = tdef.metal ? 'rgb(255,60,255)' : `rgb(255,${Math.round(tdef.rough * 255)},0)`; octx.lineWidth = 1.6; octx.setLineDash([dash, dash * 0.7]); strokePolylines(octx, lines, S, p.x, p.y); octx.restore();
    }
  }

  // --- decorations
  for (const d of g.decals || []) {
    if (d.kind === 'trim' || d.kind === 'border') {
      const targets = d.seed ? [pieceAt(pieces, d.seed[0], d.seed[1]) || nearestPiece(pieces, d.seed)] : pieces;
      for (const p of targets) {
        if (!p) continue;
        const field = openEdgeField(p, seams, d.seed);
        if (!field) continue;
        const pxPerM = MASK_RES / p.su;
        if (d.kind === 'trim') {
          const r = ribbonById(d.ribbon.type);
          const col = applyDyes(fromHex(d.ribbon.color), d.dyes, 0.8);
          const band = bandCanvas(p, field, 0, Math.max(2, d.widthM * pxPerM));
          const tmp = cv(band.width, band.height).getContext('2d');
          const pat = tmp.createPattern(ribbonTile(r.style, col), 'repeat');
          tmp.fillStyle = pat; tmp.fillRect(0, 0, band.width, band.height);
          clipTo(tmp, band);
          dctx.drawImage(tmp.canvas, p.x * S, p.y * S);
          hctx.save(); hctx.globalAlpha = 0.45; hctx.drawImage(tintCanvas(band, '#ffffff'), p.x * S, p.y * S); hctx.restore();
          if (r.style === 'braid') octx.drawImage(tintCanvas(band, 'rgb(255,70,255)'), p.x * S, p.y * S);
          else if (r.style === 'satin') octx.drawImage(tintCanvas(band, 'rgb(255,90,0)'), p.x * S, p.y * S);
        } else {
          const col = threadColor(d.thread, d.dyes);
          const metal = threadById(d.thread.type).metal;
          const off = Math.max(3, (d.offsetM || 0.012) * pxPerM);
          const lines = contours(field, p.w, p.h, off);
          const step = Math.max(3, (d.sizeM || 0.012) * pxPerM);
          dctx.save(); dctx.translate(p.x * S, p.y * S); dctx.scale(S, S);
          dctx.strokeStyle = rgbCss(col); dctx.fillStyle = rgbCss(col); dctx.lineWidth = 1.1; dctx.lineCap = 'round';
          hctx.save(); hctx.translate(p.x * S, p.y * S); hctx.scale(S, S); hctx.strokeStyle = 'rgba(255,255,255,0.6)'; hctx.lineWidth = 1.2;
          octx.save(); octx.translate(p.x * S, p.y * S); octx.scale(S, S); octx.strokeStyle = metal ? 'rgb(255,60,255)' : 'rgb(255,140,0)'; octx.lineWidth = 1.2;
          const both = (fn) => { for (const c of [dctx, hctx, octx]) { c.beginPath(); fn(c); c.stroke(); } };
          if (d.style === 'running') for (const c of [dctx, hctx, octx]) { c.setLineDash([step * 0.6, step * 0.4]); strokePolylines(c, lines, 1, 0, 0); c.setLineDash([]); }
          else along(lines, step, (x, y, tx, ty) => {
            const nx = -ty, ny = tx, a = step * 0.45;
            if (d.style === 'zigzag') both(c => { c.moveTo(x - tx * a + nx * a, y - ty * a + ny * a); c.lineTo(x, y - 0); c.lineTo(x + tx * a + nx * a, y + ty * a + ny * a); });
            else if (d.style === 'scallop') both(c => { c.arc(x, y, a, Math.atan2(ny, nx) - Math.PI / 2, Math.atan2(ny, nx) + Math.PI / 2); });
            else if (d.style === 'cross') both(c => { c.moveTo(x - a * 0.6, y - a * 0.6); c.lineTo(x + a * 0.6, y + a * 0.6); c.moveTo(x + a * 0.6, y - a * 0.6); c.lineTo(x - a * 0.6, y + a * 0.6); });
            else both(c => { c.ellipse(x, y, a * 0.7, a * 0.35, Math.atan2(ty, tx), 0, Math.PI * 2); });
          });
          dctx.restore(); hctx.restore(); octx.restore();
        }
      }
    } else if (d.kind === 'motif') {
      drawMotif(dctx, hctx, d, pieces, threadColor(d.thread, d.dyes), threadById(d.thread.type).metal, octx);
    } else if (d.kind === 'pocket') {
      drawPocket(dctx, hctx, d, pieces, g.thread ? threadColor(g.thread, g.stitchDyes) : [0.9, 0.9, 0.9], fabricOf);
    } else if (d.kind === 'button') {
      drawButton(dctx, hctx, octx, d, pieces, g.thread ? threadColor(g.thread, g.stitchDyes) : [0.9, 0.9, 0.9]);
    }
  }
  // decals only exist where there is garment
  dctx.globalCompositeOperation = 'destination-in';
  dctx.drawImage(albedo, 0, 0);
  dctx.globalCompositeOperation = 'source-over';
  actx.drawImage(decal, 0, 0);
  padIslands(albedo, islandMap(T));

  // --- normal = fabric weave normal ⊕ height-field detail
  const hd = hctx.getImageData(0, 0, OUT, OUT).data;
  const hf = new Float32Array(OUT * OUT);
  for (let i = 0; i < hf.length; i++) hf[i] = (hd[i * 4] - 128) / 128;
  const det = new Uint8ClampedArray(OUT * OUT * 4);
  heightToNormal(hf, OUT, OUT, det, 3.0, false);
  const nd = nctx.getImageData(0, 0, OUT, OUT);
  const n = nd.data;
  for (let i = 0; i < n.length; i += 4) {
    const x1 = n[i] / 127.5 - 1, y1 = n[i + 1] / 127.5 - 1, z1 = n[i + 2] / 127.5 - 1;
    const x2 = det[i] / 127.5 - 1, y2 = det[i + 1] / 127.5 - 1;
    const x = x1 + x2, y = y1 + y2, z = z1;
    const l = Math.hypot(x, y, z) || 1;
    n[i] = (x / l * 0.5 + 0.5) * 255; n[i + 1] = (y / l * 0.5 + 0.5) * 255; n[i + 2] = (z / l * 0.5 + 0.5) * 255; n[i + 3] = 255;
  }
  nctx.putImageData(nd, 0, 0);
  return { albedo, normal, orm, sheen, seams };
}

// Bleed colour (and full opacity) outward past the UV islands' edges, as painted textures have.
// Without it, texture filtering at a UV seam mixes in the transparent outside and the alpha test
// opens a crack along the seam. Only texels outside every island are touched, so cuts the player
// made inside an island stay exactly where they are.
function padIslands(canvas, map, passes = 8) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height, sc = MASK_RES / W;
  const img = ctx.getImageData(0, 0, W, H), d = img.data;
  const outside = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) { const my = Math.floor(y * sc) * MASK_RES; for (let x = 0; x < W; x++) outside[y * W + x] = map[my + Math.floor(x * sc)] ? 0 : 1; }
  // texels on an island's rim: fully opaque if they have any fabric
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (outside[i] || !d[i * 4 + 3]) continue;
    if (outside[i - 1] || outside[i + 1] || outside[i - W] || outside[i + W]) d[i * 4 + 3] = 255;
  }
  for (let i = 0; i < W * H; i++) if (outside[i] && d[i * 4 + 3]) d[i * 4 + 3] = 255;
  let front = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (outside[i] && !d[i * 4 + 3] && (d[(i - 1) * 4 + 3] || d[(i + 1) * 4 + 3] || d[(i - W) * 4 + 3] || d[(i + W) * 4 + 3])) front.push(i); }
  for (let k = 0; k < passes && front.length; k++) {
    const filled = [];
    for (const i of front) {
      if (d[i * 4 + 3]) continue;
      for (const j of [i - 1, i + 1, i - W, i + W]) {
        if (j < 0 || j >= W * H || d[j * 4 + 3] !== 255) continue;
        d[i * 4] = d[j * 4]; d[i * 4 + 1] = d[j * 4 + 1]; d[i * 4 + 2] = d[j * 4 + 2];
        filled.push(i);
        break;
      }
    }
    for (const i of filled) d[i * 4 + 3] = 255;
    const next = [];
    for (const i of filled) for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < W * H && outside[j] && !d[j * 4 + 3]) next.push(j);
    front = next;
  }
  ctx.putImageData(img, 0, 0);
}

function nearestPiece(pieces, [x, y]) {
  let best = null, bd = 1e12;
  for (const p of pieces) { const d = (p.x + p.w / 2 - x) ** 2 + (p.y + p.h / 2 - y) ** 2; if (d < bd) { bd = d; best = p; } }
  return best;
}

function tintCanvas(src, color) {
  const c = cv(src.width, src.height), g = c.getContext('2d');
  g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  return c;
}

// ------------------------------------------------------------------ material
export function garmentMaterial(maps, opts = {}) {
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; return t; };
  const m = new THREE.MeshPhysicalMaterial({
    map: tex(maps.albedo, true), normalMap: tex(maps.normal), roughnessMap: tex(maps.orm), metalnessMap: tex(maps.orm),
    roughness: 1, metalness: 1, sheen: 1, sheenRoughness: 0.45, sheenColorMap: tex(maps.sheen, true), sheenColor: new THREE.Color(1, 1, 1),
    side: THREE.DoubleSide, alphaTest: opts.sheer ? 0.05 : 0.5, transparent: !!opts.sheer,
  });
  m.normalScale.set(1, -1); // flipY=false textures: flip green to keep bumps outward
  return m;
}

export function disposeMaterial(m) {
  if (!m) return;
  for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'sheenColorMap']) if (m[k] && m[k].dispose) m[k].dispose();
  m.dispose();
}

export { hex as _hex };
