// Built-in Mixamo animations (FBX files in assets/anims, bundled with the game but not in the
// repository). gender: who may use the clip ('any', 'female' or 'male'); mood marks clips the game
// picks for a situation (impatient customers, leaving happy or sad).
export const BUILTIN_ANIMS = [
  { file: 'GenericWalk', kind: 'walk', gender: 'any' },
  { file: 'StandardWalk', kind: 'walk', gender: 'any' },
  { file: 'StrutWalking', kind: 'walk', gender: 'any' },
  { file: 'SneakWalk', kind: 'walk', gender: 'any', rare: true },
  { file: 'OldWalk', kind: 'walk', gender: 'any', rare: true },
  { file: 'FemaleWalk', kind: 'walk', gender: 'female' },
  { file: 'Catwalk', kind: 'walk', gender: 'female' },
  { file: 'MaleWalk', kind: 'walk', gender: 'male' },
  { file: 'HappyWalk', kind: 'walk', gender: 'any', mood: 'happy' },
  { file: 'SadWalk', kind: 'walk', gender: 'any', mood: 'sad' },
  { file: 'BreathingIdle', kind: 'idle', gender: 'any' },
  { file: 'GenericIdle', kind: 'idle', gender: 'any' },
  { file: 'StandingIdle', kind: 'idle', gender: 'any' },
  { file: 'WeightShiftIdle', kind: 'idle', gender: 'any' },
  { file: 'LookingIdle', kind: 'idle', gender: 'any' },
  { file: 'BoredIdle', kind: 'idle', gender: 'any' },
  { file: 'ThinkingIdle', kind: 'idle', gender: 'any' },
  { file: 'HappyIdle', kind: 'idle', gender: 'any' },
  { file: 'ArmsCrossedIdle', kind: 'idle', gender: 'any' },
  { file: 'NervousIdle', kind: 'idle', gender: 'any', rare: true },
  { file: 'FemaleIdle', kind: 'idle', gender: 'female' },
  { file: 'ShyIdle', kind: 'idle', gender: 'female' },
  { file: 'MaleIdle', kind: 'idle', gender: 'male' },
  { file: 'HandsInPocketsIdle', kind: 'idle', gender: 'male' },
  { file: 'AngryIdle', kind: 'idle', gender: 'any', mood: 'impatient' },
];

const buffers = new Map();
// ArrayBuffer of a built-in clip, or null if the file is missing (e.g. a source checkout without them)
export async function builtinAnimBuffer(file) {
  if (buffers.has(file)) return buffers.get(file);
  const p = fetch(`assets/anims/${file}.fbx`).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  buffers.set(file, p);
  return p;
}

// clips a customer of this gender may use for walking / standing about (mood clips are kept for moments)
export function builtinFor(gender, kind) {
  const list = BUILTIN_ANIMS.filter(a => a.kind === kind && !a.mood && (a.gender === 'any' || a.gender === gender));
  // gendered clips are more likely, odd ones (sneaking, elderly, nervous) rarer
  const out = [];
  for (const a of list) {
    const w = a.rare ? 1 : a.gender === 'any' ? 2 : 4;
    for (let i = 0; i < w; i++) out.push(a);
  }
  return out;
}
export const moodAnim = mood => BUILTIN_ANIMS.find(a => a.mood === mood) || null;
