import { OCCASIONS, URGENCY, FABRICS } from './data.js';
import { pick, rand, weighted, clamp, chance } from '../util/rand.js';
import { NAMED_HUES } from '../util/color.js';

export const CATEGORY_NOUN = { top: ['top', 'blouse', 'shirt'], bottom: ['skirt', 'pair of trousers', 'pair of shorts'], dress: ['dress', 'gown', 'one-piece'], outer: ['jacket', 'coat', 'overshirt'] };
const BASE_PRICE = { top: 55, bottom: 50, dress: 100, outer: 85 };

// A commission request with style targets the result is judged against.
export function generateRequest(customer, availableCats, minutesNow) {
  const worn = customer.wornCategories();
  let cats = availableCats.filter(c => ['top', 'bottom', 'dress', 'outer'].includes(c));
  if (worn.includes('dress') && !worn.includes('top')) cats = cats.filter(c => c === 'dress' || c === 'outer').concat(cats.length ? [] : ['dress']);
  if (!cats.length) cats = availableCats.length ? availableCats : ['top'];
  const category = pick(cats);
  const occ = pick(OCCASIONS);
  const urg = weighted(URGENCY, u => u.w);
  const jitter = () => rand(-0.15, 0.15);
  const targets = {
    exposure: clamp(1 - occ.modest + jitter()),
    deco: clamp(occ.deco + jitter()),
    colorful: clamp((occ.colorful ? 0.8 : occ.mono ? 0.1 : rand(0.2, 0.7)) + jitter() * 0.5),
    lux: clamp(occ.lux + jitter()),
  };
  let color = null;
  if (occ.color === 'black') color = { name: 'black', hue: 0, dark: true };
  else if (chance(0.6)) { const hh = pick(NAMED_HUES); color = { name: hh.name, hue: hh.h }; }
  const tags = occ.tags || [];
  const budget = Math.round(BASE_PRICE[category] * (0.55 + targets.lux * 0.9) * urg.mult * rand(0.85, 1.2));
  const down = Math.round(budget * rand(0.25, 0.35));
  const r = { category, occasion: occ, urgency: urg, deadline: minutesNow + urg.hours * 60, targets, color, tags, budget, down };
  r.noun = pick(CATEGORY_NOUN[category]);
  r.text = requestText(r);
  return r;
}

function adj(v, low, mid, high) { return v < 0.33 ? low : v < 0.66 ? mid : high; }

export function requestText(r) {
  const t = r.targets;
  const style = adj(t.deco, pick(['simple', 'clean', 'minimal']), pick(['tasteful', 'nicely detailed']), pick(['ornate', 'eye-catching', 'richly decorated']));
  const lines = [];
  lines.push(`Hello! I'd like a ${style} ${r.noun} for ${r.occasion.text}.`);
  if (r.color) lines.push(r.color.name === 'black' ? 'It should be black, please.' : `I'm hoping for something ${r.color.name}.`);
  else if (t.colorful > 0.6) lines.push('Make it colourful — I love bright colours!');
  else if (t.colorful < 0.25) lines.push('Please keep the colours plain and understated.');
  lines.push(adj(t.exposure, 'I prefer it modest — please keep me well covered.', 'Nothing too revealing, but it can show a little skin.', "I don't mind showing some skin — the more daring, the better!"));
  if (t.lux > 0.7) lines.push('Quality matters to me; I want fine materials.');
  else if (t.lux < 0.3) lines.push("It doesn't need to be fancy.");
  if (r.tags.length) lines.push(`It should feel ${r.tags.join(' and ')}.`);
  lines.push(r.urgency.text);
  return lines.join(' ');
}

export const fabricHasTag = (fabricId, tag) => (FABRICS.find(f => f.id === fabricId)?.tags || []).includes(tag);
