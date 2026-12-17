import { OCCASIONS, URGENCY, FABRICS, SCENARIOS, JOBS, MISHAPS } from './data.js';
import { pick, rand, weighted, clamp, chance } from '../util/rand.js';
import { NAMED_HUES } from '../util/color.js';

export const CATEGORY_NOUN = { top: ['top', 'blouse', 'shirt'], bottom: ['skirt', 'pair of trousers', 'pair of shorts'], dress: ['dress', 'gown', 'one-piece'], outer: ['jacket', 'coat', 'overshirt'] };
// underwear is cut from a top (bras, undershirts) or a bottom (briefs, boxers) pattern
export const UNDERWEAR_NOUN = {
  female: { upper: ['bra', 'bralette', 'camisole'], lower: ['pair of knickers', 'pair of briefs', 'pair of boyshorts'] },
  male: { upper: ['undershirt', 'vest'], lower: ['pair of briefs', 'pair of boxers', 'pair of trunks'] },
};
const BASE_PRICE = { top: 55, bottom: 50, dress: 100, outer: 85, underwear: 35 };
// which pattern categories can make a piece of underwear
export const UNDERWEAR_FROM = { upper: ['top', 'outer', 'dress'], lower: ['bottom', 'legwear', 'dress'] };

// urgency weights per scenario (by URGENCY id); missing on the list = the default weight
const URGENCY_BIAS = {
  missing: { none: 0, today: 1, soon: 3, rush: 4 },
  soiled: { none: 0, today: 0.5, soon: 2, rush: 5 },
  bored: { none: 4, today: 3, soon: 1, rush: 0.2 },
  newjob: { none: 4, today: 3, soon: 1.5, rush: 0.5 },
};
// what a desperate or embarrassed customer will pay over the odds
const PAY_BIAS = { event: 1, missing: 1.25, bored: 1.05, newjob: 1, soiled: 1.3 };

// A commission request with style targets the result is judged against.
export function generateRequest(customer, availableCats, minutesNow) {
  const worn = customer.wornCategories();
  const main = ['top', 'bottom', 'dress', 'outer'];
  let cats = availableCats.filter(c => main.includes(c));
  if (worn.includes('dress') && !worn.includes('top')) cats = cats.filter(c => c === 'dress' || c === 'outer').concat(cats.length ? [] : ['dress']);
  if (!cats.length) cats = availableCats.length ? availableCats : ['top'];
  const underKinds = ['upper', 'lower'].filter(k => availableCats.some(c => UNDERWEAR_FROM[k].includes(c)));
  // a missing item has to be something they normally wear and that we have a pattern for
  const missable = availableCats.filter(c => main.includes(c) && worn.includes(c));

  const possible = SCENARIOS.filter(s =>
    s.id === 'missing' ? missable.length > 0 :
    s.id === 'soiled' ? underKinds.includes('lower') : true);
  // (globalThis.__forceScenario lets a test pick one)
  const scenario = possible.find(s => s.id === globalThis.__forceScenario)?.id || weighted(possible, s => s.w).id;

  let category = pick(cats), underKind = null, occ, mishap = null, job = null;
  const jitter = () => rand(-0.15, 0.15);
  if (scenario === 'missing') {
    category = pick(missable);
    mishap = pick(MISHAPS[category]);
    // "something like what I had": an everyday look, leaning modest
    occ = { id: 'replacement', text: 'everyday wear', formal: rand(0.2, 0.6), deco: rand(0.15, 0.45), lux: rand(0.3, 0.55), modest: rand(0.6, 0.9) };
  } else if (scenario === 'soiled') {
    category = 'underwear'; underKind = 'lower';
    occ = { id: 'accident', text: 'everyday wear', formal: 0, deco: 0.08, lux: 0.3, modest: 0.85, mono: chance(0.5), tags: ['soft'] };
  } else if (scenario === 'bored') {
    occ = { id: 'unique', text: 'something unique', formal: rand(0, 0.5), deco: rand(0.75, 0.95), lux: rand(0.4, 0.75), modest: rand(0.3, 0.8), colorful: chance(0.65), tags: chance(0.4) ? ['edgy'] : [] };
  } else if (scenario === 'newjob') {
    job = pick(JOBS);
    occ = { id: 'job', ...job };
  } else {
    occ = pick(OCCASIONS);
  }
  // now and then someone wants underwear made (from a top or bottom pattern cut right down)
  if (!underKind && (scenario === 'event' || scenario === 'bored') && underKinds.length && chance(0.16)) { underKind = pick(underKinds); category = 'underwear'; }

  const bias = URGENCY_BIAS[scenario];
  const urg = weighted(URGENCY.filter(u => !bias || bias[u.id] > 0), u => bias ? bias[u.id] : u.w);
  const targets = {
    exposure: clamp(1 - occ.modest + jitter()),
    deco: clamp(occ.deco + jitter()),
    colorful: clamp((occ.colorful ? 0.8 : occ.mono ? 0.1 : rand(0.2, 0.7)) + jitter() * 0.5),
    lux: clamp(occ.lux + jitter()),
  };
  let color = null;
  if (occ.color === 'black') color = { name: 'black', hue: 0, dark: true };
  else if (chance(scenario === 'bored' ? 0.3 : 0.6)) { const hh = pick(NAMED_HUES); color = { name: hh.name, hue: hh.h }; }
  const tags = occ.tags || [];
  const budget = Math.round(BASE_PRICE[category] * (0.55 + targets.lux * 0.9) * urg.mult * PAY_BIAS[scenario] * rand(0.85, 1.2));
  const down = Math.round(budget * rand(0.25, 0.35));
  // underwear: "modest" means full coverage, "daring" means skimpy — judged on the underwear zone
  if (underKind) targets.exposure = clamp(0.08 + (1 - occ.modest) * 0.5 + jitter() * 0.5);
  const r = { scenario, category, underKind, occasion: occ, urgency: urg, deadline: minutesNow + urg.hours * 60, targets, color, tags, budget, down, mishap, job: job?.text || null };
  r.mood = { event: 'happy', missing: 'sad', bored: 'relaxed', newjob: 'happy', soiled: 'sad' }[scenario];
  r.noun = underKind ? pick(UNDERWEAR_NOUN[customer.gender === 'male' ? 'male' : 'female'][underKind]) : pick(CATEGORY_NOUN[category]);
  if (r.mishap) r.mishap = r.mishap.replace('{n}', r.noun.replace(/^pair of /, ''));
  r.text = requestText(r);
  return r;
}

function adj(v, low, mid, high) { return v < 0.33 ? low : v < 0.66 ? mid : high; }

function opener(r, style) {
  const n = r.noun;
  switch (r.scenario) {
    case 'missing':
      return pick([
        `Please, you have to help me! ${r.mishap}, and I don't have another ${n}.`,
        `I'm in a real bind. ${r.mishap} — I'm desperate for a replacement ${n}.`,
        `Oh thank goodness you're open. ${r.mishap}. Can you make me a new ${n}?`,
      ]) + ` Something ${style}, like the one I had.`;
    case 'soiled':
      return pick([
        `Um… this is really embarrassing. I had a little accident and I need a new ${n}, please. Could you be discreet about it?`,
        `Please don't laugh. I… didn't make it to the bathroom in time. I need a fresh ${n} — something ${style}.`,
        `I'm so embarrassed. I had an accident on the way here and I really need a clean ${n}. Plain and simple is fine.`,
      ]);
    case 'bored':
      return pick([
        `I'm so bored of everything in my wardrobe. I want a ${n} nobody else has — make it ${style}!`,
        `Everything I own looks the same as what everyone else wears. Make me a one-of-a-kind ${n}, something really ${style}.`,
        `I need a change! I want a ${n} that's truly unique — ${style}, unexpected, totally me.`,
      ]);
    case 'newjob':
      return pick([
        `Good news — I just got a job as ${r.job}! I need a ${style} ${n} for work.`,
        `I start my new job as ${r.job} soon and I have nothing suitable. Could you make me a ${style} ${n}?`,
        `I've been hired as ${r.job}, and I'd like a ${style} ${n} that looks the part.`,
      ]);
    default:
      if (r.underKind) return `Hello! This is a little personal, but I'd like a ${style} ${n} made — ${pick(['something comfortable to wear underneath', 'to go under my outfit for ' + r.occasion.text, 'for everyday wear'])}.`;
      if (!r.occasion.event) return `Hello! I'd like a ${style} ${n} for ${r.occasion.text}.`;
      return pick([
        `Hello! I'd like a ${style} ${n} for ${r.occasion.text}.`,
        `I'm going to ${r.occasion.text} and I need something suitable — a ${style} ${n}, please.`,
        `I've got ${r.occasion.text} coming up and nothing to wear! Could you make me a ${style} ${n}?`,
      ]);
  }
}

export function requestText(r) {
  const t = r.targets;
  const style = r.scenario === 'bored'
    ? pick(['striking', 'eye-catching', 'bold', 'one-of-a-kind', 'flamboyant'])
    : adj(t.deco, pick(['simple', 'clean', 'minimal']), pick(['tasteful', 'nicely detailed']), pick(['ornate', 'eye-catching', 'richly decorated']));
  const lines = [opener(r, style)];
  if (r.color) lines.push(r.color.name === 'black' ? 'It should be black, please.' : `I'm hoping for something ${r.color.name}.`);
  else if (t.colorful > 0.6) lines.push('Make it colourful — I love bright colours!');
  else if (t.colorful < 0.25) lines.push('Please keep the colours plain and understated.');
  if (r.underKind) lines.push(adj(t.exposure * 1.6, 'Full coverage, please — nothing skimpy.', 'A normal cut is fine.', 'Make it skimpy — the less fabric, the better!'));
  else lines.push(adj(t.exposure, 'I prefer it modest — please keep me well covered.', 'Nothing too revealing, but it can show a little skin.', "I don't mind showing some skin — the more daring, the better!"));
  if (t.lux > 0.7) lines.push('Quality matters to me; I want fine materials.');
  else if (t.lux < 0.3) lines.push("It doesn't need to be fancy.");
  if (r.tags.length) lines.push(`It should feel ${r.tags.join(' and ')}.`);
  if (r.scenario === 'missing' && r.urgency.id === 'rush') lines.push("I can't go around like this — I need it within four hours!");
  else if (r.scenario === 'soiled' && r.urgency.id === 'rush') lines.push('As quickly as you possibly can — four hours at most, please!');
  else lines.push(r.urgency.text);
  return lines.join(' ');
}

export const fabricHasTag = (fabricId, tag) => (FABRICS.find(f => f.id === fabricId)?.tags || []).includes(tag);
