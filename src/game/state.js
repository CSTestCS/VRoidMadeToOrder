import { STARTING_STATE, fabricById, threadById, ribbonById, buttonById } from './data.js';
import { uid } from '../util/rand.js';
import { getKV, putKV } from '../engine/storage.js';

export const CELL = 0.01; // fabric occupancy grid: 1 cm cells

export function newRoll(type, color, length) {
  const f = fabricById(type);
  const cols = Math.round(f.width / CELL), rows = Math.round(length / CELL);
  return { id: uid(), type, color, width: f.width, length, cols, rows, holes: new Uint8Array(cols * rows) };
}

export function newGame() {
  const s = {
    version: 1, day: 1, minutes: 9 * 60, money: STARTING_STATE.money, open: false,
    fabrics: STARTING_STATE.fabrics.map(f => newRoll(f.type, f.color, f.length)),
    threads: STARTING_STATE.threads.map(t => ({ id: uid(), ...t })),
    ingredients: { ...STARTING_STATE.ingredients },
    dyes: [],
    ribbons: STARTING_STATE.ribbons.map(r => ({ id: uid(), ...r })),
    buttons: STARTING_STATE.buttons.map(b => ({ id: uid(), ...b })),
    designs: [],
    stats: { customers: 0, earned: 0, spent: 0, ratings: [] },
    log: [],
  };
  return s;
}

// ---------------------------------------------------------------- serialisation
export function packBits(u8) {
  const out = new Uint8Array(Math.ceil(u8.length / 8));
  for (let i = 0; i < u8.length; i++) if (u8[i]) out[i >> 3] |= 1 << (i & 7);
  let s = ''; for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unpackBits(b64, n) {
  const s = atob(b64); const u8 = new Uint8Array(n);
  for (let i = 0; i < n; i++) u8[i] = (s.charCodeAt(i >> 3) >> (i & 7)) & 1;
  return u8;
}

export async function saveGame(state, slot = 'save1') {
  const copy = { ...state, fabrics: state.fabrics.map(f => ({ ...f, holes: packBits(f.holes) })) };
  await putKV(slot, JSON.stringify(copy));
  await putKV('lastSlot', slot);
}

export async function loadGame(slot = 'save1') {
  const raw = await getKV(slot);
  if (!raw) return null;
  const s = JSON.parse(raw);
  s.fabrics = s.fabrics.map(f => ({ ...f, holes: unpackBits(f.holes, f.cols * f.rows) }));
  return s;
}

export async function hasSave(slot = 'save1') { return !!(await getKV(slot)); }

// ---------------------------------------------------------------- helpers
export const clockText = m => {
  const hh = Math.floor(m / 60), mm = Math.floor(m % 60);
  const ap = hh >= 12 ? 'pm' : 'am';
  return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${ap}`;
};

export function fabricLabel(r) { return `${fabricById(r.type).name}`; }
export function threadLabel(t) { return `${threadById(t.type).name}`; }
export function ribbonLabel(r) { return `${ribbonById(r.type).name}`; }
export function buttonLabel(b) { return `${buttonById(b.type).name}`; }

// Remaining usable area estimate of a roll in m²
export function rollFreeArea(r) {
  let free = 0; for (let i = 0; i < r.holes.length; i++) if (!r.holes[i]) free++;
  return free * CELL * CELL;
}

// Cut `rows` rows off the start of a roll (discard the used part), keeping the rest.
export function trimRoll(r, rows) {
  rows = Math.max(0, Math.min(r.rows, rows));
  r.holes = r.holes.slice(rows * r.cols);
  r.rows -= rows;
  r.length = r.rows * CELL;
}
