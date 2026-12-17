import * as THREE from 'three';
import { pick } from '../util/rand.js';

// ---------------------------------------------------------------------------------------------
// Underwear: hand-painted VRoid body-UV overlays (assets/underwear/*.png, all drawn in one navy base
// colour with darker seams and lighter lace). They are recoloured per customer by luminance ratio
// against the base colour and composited onto the tinted body texture.
// ---------------------------------------------------------------------------------------------

export const BRAS = ['AdhesiveBraLegoBlack', 'BalconetteBraLegoBlack', 'BalconetteBraLegoBlackLaced', 'BikiniBraBlack', 'BikiniBraLegoBlack',
  'BraLegoBlack', 'EorzeanBraLegoBlack', 'FullCupBraLegoBlack', 'HalfCupBraLegoBlack', 'HalterTopBraLegoBlack', 'LaceBraLegoBlack',
  'PlungeBraLegoBlack', 'RacerbackBraLegoBlack', 'SportsBraLegoBlack', 'SportsBraTrimmedLegoBlack', 'StraplessBraLegoBlack',
  'TShirtBraLegoBlack', 'TriangleBraLegoBlack', 'TrimmedBikiniBraLegoBlack', 'WirelessBraLegoBlack'];

// full-coverage cuts that read as men's briefs / trunks / boxer-briefs
export const MALE_BOTTOMS = ['BoyshortLegoBlack', 'BoyshortLegoBlack-edited', 'BriefsLegoBlack', 'BriefsWTrim&Seams', 'FullCoverageBriefs',
  'HighRiseLegoBlack', 'HighRiseTrimLegoBlack', 'EriHighBriefsLegoBlack', 'ShapingBriefsLegoBlack', 'TrimmedBriefsLegoBlack',
  'TrimmedFullBriefLegoBlack', 'HighRiseHipsters', 'HipstersLegoBlack', 'HipstersMidRise'];

export const FEMALE_BOTTOMS = ['BandThongLegoBlack', 'BikiniBriefLegoBlack', 'BikiniHipstersLegoBlack', 'BoyshortLegoBlack', 'BrazilianBriefsLegoBlack',
  'BriefsLegoBlack', 'BriefsWTrim&Seams', 'CheekyHighRiseLegoBlack', 'CheekyHipstersLegoBlack', 'CuteCheekyBriefsLegoBlack', 'EorzeanBriefsLegoBlack',
  'EriHighBriefsLegoBlack', 'FrenchCutLegoBlack', 'FrenchCutSharp', 'FrenchCutThongLegoBlack', 'FullCoverageBriefs', 'FullThongLegoBlack',
  'HalfThongBriefLegoBlack', 'HalfThongLegoBlack', 'HalfTycoonsLegoBlack', 'HighCutThongLegoBlack', 'HighRiseHipsters', 'HighRiseLegoBlack',
  'HighRiseTrimLegoBlack', 'HipstersLegoBlack', 'HipstersMidRise', 'LowRiseCheekyLegoBlack', 'LowRiseCheekyTrimmedLegoBlack', 'LowRiseTangaLegoBlack',
  'MidRiseThongLegoBlack', 'NierThongLegoBlack', 'ShapingBriefsLegoBlack', 'SimpleBikiniBriefLegoBlack', 'StringBikiniLegoBlack', 'StringTangaLegoBlack',
  'StringThongLegoBlack', 'TangaLegoBlack', 'TangaLegoBlackTrimmed', 'ThongBriefLegoBlack', 'ThongLegoBlack', 'TrimmedBriefsLegoBlack',
  'TrimmedFullBriefLegoBlack', 'TycoonsLegoBlack', 'TycoonsLegoBlack-edited'];

const BASE = [27, 42, 52];
const BASE_L = lum(...BASE);
function lum(r, g, b) { return 0.2126 * r + 0.7152 * g + 0.0722 * b; }

const imgCache = new Map();
function loadImage(name) {
  if (!imgCache.has(name)) imgCache.set(name, new Promise(res => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => { console.warn('underwear missing', name); res(null); };
    im.src = `assets/underwear/${encodeURIComponent(name)}.png`;
  }));
  return imgCache.get(name);
}

// source pixels cropped to their alpha bounds, cached once per file
const dataCache = new Map();
async function sourceData(name) {
  if (dataCache.has(name)) return dataCache.get(name);
  const im = await loadImage(name);
  if (!im) { dataCache.set(name, null); return null; }
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(im, 0, 0);
  const all = ctx.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (all[(y * c.width + x) * 4 + 3] > 8) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const res = x1 < 0 ? null : { W: c.width, H: c.height, x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1, data: ctx.getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1) };
  dataCache.set(name, res);
  return res;
}

// Recolour: the shade of each pixel relative to the base navy is kept (seams darker, lace lighter);
// stray saturated red paint in the sources is dropped. `accent` recolours the lighter lace / trim.
export async function recolor(name, color, accent) {
  const src = await sourceData(name);
  if (!src) return null;
  const c = new THREE.Color(color), a = accent ? new THREE.Color(accent) : null;
  const T = [c.r * 255, c.g * 255, c.b * 255], Ac = a ? [a.r * 255, a.g * 255, a.b * 255] : T;
  const out = new ImageData(src.w, src.h), s = src.data.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    const al = s[i + 3];
    if (al < 4) continue;
    const r = s[i], g = s[i + 1], b = s[i + 2];
    if (r > g + 60 && r > b + 60) continue; // red stray marks
    const ratio = lum(r, g, b) / BASE_L;
    let col, k;
    if (ratio < 1) { col = T; k = 0.42 + 0.58 * ratio; }           // seams / shadows: darker, never black
    else if (ratio > 1.08) { col = Ac; k = Math.min(1.35, ratio); } // lace / trim
    else { col = T; k = ratio; }
    d[i] = Math.min(255, col[0] * k); d[i + 1] = Math.min(255, col[1] * k); d[i + 2] = Math.min(255, col[2] * k); d[i + 3] = al;
  }
  const cv = document.createElement('canvas'); cv.width = src.w; cv.height = src.h;
  cv.getContext('2d').putImageData(out, 0, 0);
  return { canvas: cv, ...src };
}

const PALETTE = ['#f4f1ea', '#1d1d22', '#c9d6e8', '#e8c9cf', '#d9cbb2', '#7a1f2b', '#1f3a5f', '#3f5f3a', '#b98fd0', '#f2b5a8', '#8a8f99', '#e9d36c', '#2f2f4f', '#c05a3a'];
const MALE_PALETTE = ['#f4f1ea', '#1d1d22', '#1f3a5f', '#8a8f99', '#3f5f3a', '#7a1f2b', '#2f2f4f', '#6f7f95', '#d9cbb2'];

// Pick a set for a customer. Men never get a bra; women get one 80% of the time.
export function chooseUnderwear(gender, skin) {
  const male = gender === 'male';
  // keep the set readable against the customer's skin
  let pal = male ? MALE_PALETTE : PALETTE;
  if (skin) {
    const sk = new THREE.Color(skin);
    const far = pal.filter(x => { const c = new THREE.Color(x); return Math.hypot(c.r - sk.r, c.g - sk.g, c.b - sk.b) > 0.38; });
    if (far.length) pal = far;
  }
  const color = pick(pal);
  const accent = Math.random() < 0.35 ? pick(PALETTE) : null;
  const set = { gender, color, accent, bottom: pick(male ? MALE_BOTTOMS : FEMALE_BOTTOMS), bra: null };
  if (!male && Math.random() < 0.8) set.bra = pick(BRAS);
  return set;
}

// Composite the chosen pieces onto the body texture canvas (scaled to its resolution).
export async function paintUnderwearSet(canvas, set) {
  const ctx = canvas.getContext('2d');
  for (const name of [set.bottom, set.bra].filter(Boolean)) {
    const r = await recolor(name, set.color, set.accent);
    if (!r) continue;
    const sx = canvas.width / r.W, sy = canvas.height / r.H;
    ctx.drawImage(r.canvas, r.x0 * sx, r.y0 * sy, r.w * sx, r.h * sy);
  }
}

// Bust heuristic on the rest pose: how far the front of the chest band sticks out compared with the waist.
export function detectGender(avatar, mesh) {
  const L = avatar.landmarks;
  if (!L || !L.hips) return 'female';
  const g = mesh.geometry, P = g.attributes.position;
  const idx = g.index ? g.index.array : null;
  if (!idx) return 'female';
  const bm = mesh.bindMatrix, flip = avatar.isV0 ? -1 : 1, v = new THREE.Vector3();
  const chest = (L.chest || L.spine).y, upper = (L.upperChest || L.chest).y, chestZ = (L.chest || L.spine).z, hips = L.hips.y;
  let frontChest = -1, frontWaist = -1;
  for (const i of new Set(idx)) {
    v.fromBufferAttribute(P, i).applyMatrix4(bm);
    const x = v.x * flip, y = v.y, z = v.z * flip;
    if (Math.abs(x) > 0.12) continue;
    if (y > chest - 0.02 && y < upper + 0.05) frontChest = Math.max(frontChest, z - chestZ);
    if (Math.abs(y - (hips + 0.12)) < 0.03) frontWaist = Math.max(frontWaist, z - chestZ);
  }
  return frontChest - frontWaist > 0.015 ? 'female' : 'male';
}
