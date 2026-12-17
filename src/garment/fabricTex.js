import * as THREE from 'three';
import { FABRICS, fabricById } from '../game/data.js';
import { fromHex } from '../util/color.js';

// Fabric texture tiles: Poly Haven fabric scans (CC0) tinted to the bought colour, or generated
// procedurally for weaves that have no scan (gingham, silk, satin, chiffon, lace).

const TILE = 512;
const images = new Map(); // folder -> {diff, nor, rough, meanL}
const tiles = new Map();

function loadImg(url) {
  return new Promise(res => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = url;
  });
}

export async function loadFabricAssets(onProgress) {
  const folders = [...new Set(FABRICS.filter(f => !f.tex.startsWith('proc:')).map(f => f.tex))];
  let done = 0;
  await Promise.all(folders.map(async f => {
    const [diff, nor, rough] = await Promise.all(['diff', 'nor', 'rough'].map(k => loadImg(`assets/textures/${f}/${k}.jpg`)));
    let meanL = 0.5;
    if (diff) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const ctx = c.getContext('2d'); ctx.drawImage(diff, 0, 0, 64, 64);
      const d = ctx.getImageData(0, 0, 64, 64).data; let s = 0;
      for (let i = 0; i < d.length; i += 4) s += (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) / 255;
      meanL = s / (d.length / 4);
    }
    images.set(f, { diff, nor, rough, meanL });
    onProgress && onProgress(++done / folders.length);
  }));
}

function canvas(w = TILE, hh = TILE) { const c = document.createElement('canvas'); c.width = w; c.height = hh; return c; }

function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// Procedural weave: returns {albedo, normal, rough} canvases
function procedural(kind, rgb) {
  const A = canvas(), Nn = canvas(), R = canvas();
  const a = A.getContext('2d').createImageData(TILE, TILE), n = Nn.getContext('2d').createImageData(TILE, TILE), r = R.getContext('2d').createImageData(TILE, TILE);
  const height = new Float32Array(TILE * TILE);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const i = y * TILE + x;
    let l = 1, al = 1, rough = 0.5, h = 0;
    const fine = Math.sin(x * Math.PI / 2) * Math.sin(y * Math.PI / 2);
    switch (kind) {
      case 'gingham': {
        const bx = Math.floor(x / 64) % 2, by = Math.floor(y / 64) % 2;
        const tone = bx && by ? 0.0 : bx || by ? 0.55 : 1;
        const weave = 0.92 + 0.08 * fine;
        l = weave; rough = 0.85; h = fine * 0.5;
        const c = [1 + (rgb[0] - 1) * (1 - tone), 1 + (rgb[1] - 1) * (1 - tone), 1 + (rgb[2] - 1) * (1 - tone)];
        a.data[i * 4] = c[0] * l * 245; a.data[i * 4 + 1] = c[1] * l * 245; a.data[i * 4 + 2] = c[2] * l * 245; a.data[i * 4 + 3] = 255;
        height[i] = h; r.data[i * 4] = r.data[i * 4 + 1] = r.data[i * 4 + 2] = rough * 255; r.data[i * 4 + 3] = 255;
        continue;
      }
      case 'stripe': case 'seersucker': case 'polka': case 'pinstripe': case 'tartan': {
        // two-tone weaves: `tone` 0 = the bought colour, 1 = white (or dark for tartan lines)
        let tone = 0, dark = 0;
        const weave = 0.92 + 0.08 * fine;
        if (kind === 'stripe') tone = Math.floor(y / 32) % 2;
        else if (kind === 'seersucker') { tone = Math.floor(y / 24) % 2; h = tone ? 0.2 + 0.5 * vnoise(x / 6, y / 3) : fine * 0.3; }
        else if (kind === 'polka') { const cx = (x % 64) - 32, cy = (y % 64) - 32, ox = ((x + 32) % 64) - 32, oy = ((y + 32) % 64) - 32; tone = Math.min(Math.hypot(cx, cy), Math.hypot(ox, oy)) < 9 ? 1 : 0; }
        else if (kind === 'pinstripe') tone = (x % 32) < 2 ? 0.8 : 0;
        else { const bx = (x % 128), by = (y % 128); const band = (bx > 40 && bx < 72 ? 1 : 0) + (by > 40 && by < 72 ? 1 : 0); dark = band * 0.32 * (((x + y) % 4) < 2 ? 1 : 0.7); tone = (bx % 64 < 3 || by % 64 < 3) ? 0.7 : 0; }
        l = weave * (1 - dark); rough = 0.85; if (kind !== 'seersucker') h = fine * 0.5;
        const c = [rgb[0] + (1 - rgb[0]) * tone, rgb[1] + (1 - rgb[1]) * tone, rgb[2] + (1 - rgb[2]) * tone];
        a.data[i * 4] = c[0] * l * 245; a.data[i * 4 + 1] = c[1] * l * 245; a.data[i * 4 + 2] = c[2] * l * 245; a.data[i * 4 + 3] = 255;
        height[i] = h; r.data[i * 4] = r.data[i * 4 + 1] = r.data[i * 4 + 2] = rough * 255; r.data[i * 4 + 3] = 255;
        continue;
      }
      case 'twill': {
        const d = Math.sin((x + y) * Math.PI / 4);
        l = 0.88 + 0.08 * d + vnoise(x / 20, y / 20) * 0.04; rough = 0.8; h = d * 0.5 + 0.5; break;
      }
      case 'jersey': {
        const col = Math.abs(Math.sin(x * Math.PI / 6)), row = 0.6 + 0.4 * Math.abs(Math.sin((y + (Math.floor(x / 6) % 2) * 2) * Math.PI / 4));
        l = 0.86 + 0.12 * col * row; rough = 0.9; h = col * row; break;
      }
      case 'mesh': {
        const hx = (x % 10) - 5, hy = (y % 10) - 5 + ((Math.floor(x / 10) % 2) * 5);
        const hole = Math.hypot(hx, ((hy % 10) + 10) % 10 - 5) < 3.2;
        al = hole ? 0.05 : 1; l = 0.92; rough = 0.7; h = hole ? 0 : 0.6; break;
      }
      case 'crepe': {
        const n1 = vnoise(x / 2.5, y / 2.5), n2 = vnoise(x / 7, y / 7);
        l = 0.9 + (n1 - 0.5) * 0.08 + (n2 - 0.5) * 0.05; rough = 0.55 + n1 * 0.1; h = n1 * 0.7 + n2 * 0.3; break;
      }
      case 'tweed': {
        const n = vnoise(x / 3, y / 3), fleck = hash(Math.floor(x / 2), Math.floor(y / 2));
        l = 0.75 + n * 0.25 + (fleck > 0.97 ? 0.4 : fleck < 0.03 ? -0.35 : 0); rough = 0.98; h = n + fine * 0.3; break;
      }
      case 'organza': {
        const w = Math.abs(Math.sin(x * Math.PI / 2)) * Math.abs(Math.sin(y * Math.PI / 2));
        l = 0.95 + w * 0.05; al = 0.4 + 0.25 * w; rough = 0.3; h = w * 0.2; break;
      }
      case 'tulle': {
        // diamond net
        const edge = Math.abs(Math.sin((x + y) * Math.PI / 8)) < 0.3 || Math.abs(Math.sin((x - y) * Math.PI / 8)) < 0.3;
        al = edge ? 1 : 0; l = 0.95; rough = 0.6; h = edge ? 0.5 : 0; break;
      }
      case 'silk': {
        const slub = vnoise(x / 40, y / 3) * 0.06 + vnoise(x / 9, y / 140) * 0.05;
        l = 0.94 + slub; rough = 0.25 + slub; h = slub * 2; break;
      }
      case 'satin': {
        const line = Math.sin(y * 0.9) * 0.5 + 0.5;
        l = 0.92 + line * 0.06 + vnoise(x / 60, y / 4) * 0.04; rough = 0.28 + line * 0.05; h = line * 0.3; break;
      }
      case 'chiffon': {
        const w = Math.abs(Math.sin(x * Math.PI / 3)) * Math.abs(Math.sin(y * Math.PI / 3));
        l = 0.9 + w * 0.1; al = 0.55 + 0.4 * w + vnoise(x / 30, y / 30) * 0.05; rough = 0.6; h = w * 0.4; break;
      }
      case 'lace': {
        // floral lace: repeating rosettes with holes in a fine net
        const cx = ((x % 128) - 64) / 64, cy = ((y % 128) - 64) / 64;
        const rr = Math.hypot(cx, cy), ang = Math.atan2(cy, cx);
        const petals = 0.55 + 0.25 * Math.cos(ang * 6);
        const rosette = rr < petals && rr > 0.18 ? 1 : 0;
        const ring = Math.abs(rr - 0.9) < 0.06 ? 1 : 0;
        const ox = (((x + 64) % 128) - 64) / 64, oy = (((y + 64) % 128) - 64) / 64;
        const dot = Math.hypot(ox, oy) < 0.22 ? 1 : 0;
        const net = (x % 8 < 1 || y % 8 < 1 || (x + y) % 11 < 1) ? 1 : 0;
        const solid = Math.max(rosette, ring, dot);
        al = solid ? 1 : net ? 0.9 : 0;
        l = solid ? 0.95 - (rosette ? 0.08 * Math.abs(Math.sin(ang * 12)) : 0) : 0.85;
        rough = 0.7; h = solid ? 0.8 : net ? 0.3 : 0; break;
      }
    }
    a.data[i * 4] = Math.min(255, rgb[0] * l * 255); a.data[i * 4 + 1] = Math.min(255, rgb[1] * l * 255); a.data[i * 4 + 2] = Math.min(255, rgb[2] * l * 255); a.data[i * 4 + 3] = al * 255;
    height[i] = h;
    r.data[i * 4] = r.data[i * 4 + 1] = r.data[i * 4 + 2] = Math.min(255, rough * 255); r.data[i * 4 + 3] = 255;
  }
  heightToNormal(height, TILE, TILE, n.data, 2.0, true);
  A.getContext('2d').putImageData(a, 0, 0); Nn.getContext('2d').putImageData(n, 0, 0); R.getContext('2d').putImageData(r, 0, 0);
  return { albedo: A, normal: Nn, rough: R };
}

// Convert a height field to an OpenGL-convention tangent normal map (RGBA bytes)
export function heightToNormal(height, w, hh, out, strength = 2, wrap = false) {
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const xl = wrap ? (x - 1 + w) % w : Math.max(0, x - 1), xr = wrap ? (x + 1) % w : Math.min(w - 1, x + 1);
    const yu = wrap ? (y - 1 + hh) % hh : Math.max(0, y - 1), yd = wrap ? (y + 1) % hh : Math.min(hh - 1, y + 1);
    const dx = (height[y * w + xr] - height[y * w + xl]) * strength;
    const dy = (height[yd * w + x] - height[yu * w + x]) * strength;
    const l = Math.hypot(dx, dy, 1);
    const i = (y * w + x) * 4;
    out[i] = (-dx / l * 0.5 + 0.5) * 255; out[i + 1] = (dy / l * 0.5 + 0.5) * 255; out[i + 2] = (1 / l * 0.5 + 0.5) * 255; out[i + 3] = 255;
  }
}

function tintScan(img, rgb, meanL, mode) {
  const c = canvas(); const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, TILE, TILE);
  if (mode === 'orig') return c;
  const d = ctx.getImageData(0, 0, TILE, TILE);
  const k = 0.82 / Math.max(0.05, meanL);
  for (let i = 0; i < d.data.length; i += 4) {
    const l = (0.3 * d.data[i] + 0.59 * d.data[i + 1] + 0.11 * d.data[i + 2]) / 255 * k;
    const ll = Math.min(1.25, l);
    d.data[i] = Math.min(255, rgb[0] * ll * 255); d.data[i + 1] = Math.min(255, rgb[1] * ll * 255); d.data[i + 2] = Math.min(255, rgb[2] * ll * 255);
  }
  ctx.putImageData(d, 0, 0);
  return c;
}

function scaled(img) { const c = canvas(); c.getContext('2d').drawImage(img, 0, 0, TILE, TILE); return c; }

export function getFabricTile(typeId, colorHex) {
  const key = typeId + colorHex;
  if (tiles.has(key)) return tiles.get(key);
  const f = fabricById(typeId);
  const rgb = fromHex(colorHex);
  let t;
  if (f.tex.startsWith('proc:')) t = procedural(f.tex.slice(5), rgb);
  else {
    const im = images.get(f.tex);
    if (!im || !im.diff) t = procedural('silk', rgb);
    else t = { albedo: tintScan(im.diff, rgb, im.meanL, f.mode), normal: im.nor ? scaled(im.nor) : null, rough: im.rough ? scaled(im.rough) : null };
  }
  t.tileM = f.tileM; t.fabric = f;
  tiles.set(key, t);
  return t;
}

const texCache = new Map();
export function fabricMaterial(typeId, colorHex, repeat = 4) {
  const key = typeId + colorHex + repeat;
  if (texCache.has(key)) return texCache.get(key);
  const f = fabricById(typeId), t = getFabricTile(typeId, colorHex);
  const mk = (c, srgb) => { if (!c) return null; const x = new THREE.CanvasTexture(c); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.repeat.set(repeat, repeat); if (srgb) x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; return x; };
  const m = new THREE.MeshPhysicalMaterial({
    map: mk(t.albedo, true), normalMap: mk(t.normal), roughnessMap: mk(t.rough), roughness: f.rough, metalness: 0,
    sheen: f.sheen, sheenRoughness: f.sheenRough || 0.5, sheenColor: new THREE.Color(1, 1, 1),
    transparent: f.opacity < 1, opacity: f.opacity, alphaTest: f.cutout ? 0.4 : 0, side: THREE.DoubleSide,
  });
  texCache.set(key, m);
  return m;
}

const swCache = new Map();
export function swatchURL(typeId, colorHex, size = 64) {
  const key = typeId + colorHex + size;
  if (swCache.has(key)) return swCache.get(key);
  const t = getFabricTile(typeId, colorHex);
  const c = canvas(size, size); const ctx = c.getContext('2d');
  ctx.fillStyle = '#3a2d22'; ctx.fillRect(0, 0, size, size);
  ctx.drawImage(t.albedo, 0, 0, TILE / 2, TILE / 2, 0, 0, size, size);
  const url = `url(${c.toDataURL()})`;
  swCache.set(key, url);
  return url;
}
