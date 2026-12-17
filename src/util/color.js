// Colour helpers: everything is linear-ish 0..1 RGB arrays unless noted.
export const hex = rgb => '#' + rgb.map(c => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0')).join('');
export const css = rgb => hex(rgb);
export function fromHex(s) {
  s = s.replace('#', '');
  return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
}
export function rgb2hsl([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let hh = 0, s = 0; const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) hh = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) hh = (b - r) / d + 2;
    else hh = (r - g) / d + 4;
    hh /= 6;
  }
  return [hh, s, l];
}
export function hsl2rgb([hh, s, l]) {
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => { t = (t + 1) % 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
  return [f(hh + 1 / 3), f(hh), f(hh - 1 / 3)];
}
export const hueDist = (a, b) => { const d = Math.abs(a - b) % 1; return Math.min(d, 1 - d); };
export const mul = (a, b) => a.map((v, i) => v * b[i]);
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export const NAMED_HUES = [
  { name: 'red', h: 0.0 }, { name: 'orange', h: 0.07 }, { name: 'golden', h: 0.12 }, { name: 'yellow', h: 0.16 },
  { name: 'green', h: 0.33 }, { name: 'teal', h: 0.47 }, { name: 'blue', h: 0.6 }, { name: 'purple', h: 0.75 }, { name: 'pink', h: 0.9 },
];
export function hueName(hh) {
  let best = NAMED_HUES[0], bd = 9;
  for (const n of NAMED_HUES) { const d = hueDist(n.h, hh); if (d < bd) { bd = d; best = n; } }
  return best.name;
}
export function describeColor(rgb) {
  const [hh, s, l] = rgb2hsl(rgb);
  if (s < 0.12) return l > 0.8 ? 'white' : l < 0.2 ? 'black' : 'grey';
  const tone = l < 0.3 ? 'deep ' : l > 0.72 ? 'pale ' : '';
  return tone + hueName(hh);
}
