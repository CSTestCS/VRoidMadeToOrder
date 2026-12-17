import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

// ---------------------------------------------------------------------------------------------
// Procedural animation library. Clips are generated per avatar on the VRM normalized humanoid
// rig (T-pose rest, model facing +Z). Mixamo FBX clips imported by the player are retargeted
// onto the same rig and mixed into the random pool.
// ---------------------------------------------------------------------------------------------

const TAU = Math.PI * 2;
const e = (x = 0, y = 0, z = 0) => new THREE.Euler(x, y, z, 'XYZ');

export const WALK_STYLES = [
  { id: 'walk_casual', label: 'Casual walk', A: 0.42, period: 1.05, arm: 0.32, bob: 0.018, twist: 0.07, sway: 0.03, lean: 0.03, elbow: 0.25 },
  { id: 'walk_brisk', label: 'Brisk walk', A: 0.5, period: 0.9, arm: 0.45, bob: 0.022, twist: 0.09, sway: 0.02, lean: 0.07, elbow: 0.45 },
  { id: 'walk_model', label: 'Runway walk', A: 0.4, period: 1.1, arm: 0.2, bob: 0.012, twist: 0.12, sway: 0.07, lean: -0.02, elbow: 0.15, cross: 0.06 },
  { id: 'walk_shy', label: 'Shy walk', A: 0.32, period: 1.15, arm: 0.12, bob: 0.01, twist: 0.04, sway: 0.02, lean: 0.1, elbow: 0.5, headDown: 0.2 },
  { id: 'walk_bouncy', label: 'Bouncy walk', A: 0.45, period: 0.85, arm: 0.5, bob: 0.035, twist: 0.06, sway: 0.04, lean: 0.0, elbow: 0.6 },
  { id: 'walk_tired', label: 'Tired walk', A: 0.34, period: 1.3, arm: 0.15, bob: 0.014, twist: 0.05, sway: 0.05, lean: 0.12, elbow: 0.1, headDown: 0.25 },
];

export const IDLE_STYLES = [
  { id: 'idle_relaxed', label: 'Relaxed', arms: 'down', breathe: 1, shift: 0.3, look: 0.2 },
  { id: 'idle_shift', label: 'Weight shift', arms: 'down', breathe: 1, shift: 1, look: 0.4 },
  { id: 'idle_proper', label: 'Hands clasped', arms: 'clasp', breathe: 0.8, shift: 0.2, look: 0.15 },
  { id: 'idle_fidget', label: 'Fidgety', arms: 'down', breathe: 1.3, shift: 0.7, look: 1, tap: 1 },
  { id: 'idle_hips', label: 'Hands on hips', arms: 'hips', breathe: 1, shift: 0.5, look: 0.3 },
  { id: 'idle_behind', label: 'Hands behind back', arms: 'behind', breathe: 0.9, shift: 0.3, look: 0.5 },
];

// Arm poses as bone directions (left side, VRM normalized rig: T-pose, arms along ±X, facing +Z).
const ARM_DIRS = {
  down: { upper: [0.34, -0.94, -0.05], lower: [0.3, -0.94, 0.16] },
  apose: { upper: [0.71, -0.71, 0], lower: [0.68, -0.72, 0.1] },
  tpose: { upper: [1, -0.02, 0], lower: [1, -0.02, 0.02] },
  clasp: { upper: [0.26, -0.88, 0.4], lower: [-0.62, -0.3, 0.72] },
  hips: { upper: [0.62, -0.7, -0.33], lower: [-0.52, -0.84, 0.18] },
  behind: { upper: [0.24, -0.86, -0.45], lower: [-0.78, -0.18, -0.6] },
};
const _X = new THREE.Vector3(1, 0, 0);
function armPose(kind, side) {
  const d = ARM_DIRS[kind] || ARM_DIRS.down;
  const s = side === 'L' ? 1 : -1;
  const v = a => new THREE.Vector3(a[0] * s, a[1], a[2]).normalize();
  const base = _X.clone().multiplyScalar(s);
  const upper = new THREE.Quaternion().setFromUnitVectors(base, v(d.upper));
  const lowerWorld = new THREE.Quaternion().setFromUnitVectors(base, v(d.lower));
  const lower = upper.clone().invert().multiply(lowerWorld);
  return { upper, lower, hand: new THREE.Quaternion() };
}

function buildClip(vrm, name, duration, fps, sampler) {
  const hum = vrm.humanoid;
  const frames = Math.round(duration * fps);
  const times = new Float32Array(frames + 1);
  const data = new Map();
  const hipsNode = hum.getNormalizedBoneNode('hips');
  const hipsRest = hipsNode.position.clone();
  const posVals = new Float32Array((frames + 1) * 3);
  const q = new THREE.Quaternion();
  for (let f = 0; f <= frames; f++) {
    const t = f / frames;
    times[f] = t * duration;
    const pose = sampler(t);
    for (const [bone, eul] of Object.entries(pose.bones)) {
      if (!hum.getNormalizedBoneNode(bone)) continue;
      if (!data.has(bone)) data.set(bone, new Float32Array((frames + 1) * 4));
      if (eul.isQuaternion) q.copy(eul); else q.setFromEuler(eul);
      q.toArray(data.get(bone), f * 4);
    }
    const off = pose.hips || new THREE.Vector3();
    posVals[f * 3] = hipsRest.x + off.x; posVals[f * 3 + 1] = hipsRest.y + off.y; posVals[f * 3 + 2] = hipsRest.z + off.z;
  }
  const tracks = [];
  for (const [bone, vals] of data) tracks.push(new THREE.QuaternionKeyframeTrack(hum.getNormalizedBoneNode(bone).name + '.quaternion', times, vals));
  tracks.push(new THREE.VectorKeyframeTrack(hipsNode.name + '.position', times, posVals));
  return new THREE.AnimationClip(name, duration, tracks);
}

function legLength(vrm) {
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  vrm.humanoid.getNormalizedBoneNode('leftUpperLeg').getWorldPosition(a);
  vrm.humanoid.getNormalizedBoneNode('leftFoot').getWorldPosition(b);
  return Math.max(0.4, a.distanceTo(b));
}

export function makeWalkClip(vrm, style) {
  const L = legLength(vrm);
  const clip = buildClip(vrm, style.id, style.period, 30, t => {
    const ph = t * TAU;
    const b = {};
    const thighL = -style.A * Math.sin(ph), thighR = style.A * Math.sin(ph);
    const kneeL = 0.12 + 0.9 * Math.pow(Math.max(0, Math.cos(ph - 0.35)), 2) * (style.A / 0.42);
    const kneeR = 0.12 + 0.9 * Math.pow(Math.max(0, Math.cos(ph + Math.PI - 0.35)), 2) * (style.A / 0.42);
    const cross = style.cross || 0;
    b.leftUpperLeg = e(thighL, 0, -cross);
    b.rightUpperLeg = e(thighR, 0, cross);
    b.leftLowerLeg = e(kneeL, 0, 0);
    b.rightLowerLeg = e(kneeR, 0, 0);
    b.leftFoot = e(-thighL * 0.35 - kneeL * 0.45 + 0.05, 0, 0);
    b.rightFoot = e(-thighR * 0.35 - kneeR * 0.45 + 0.05, 0, 0);
    b.hips = e(style.lean * 0.3, style.twist * Math.sin(ph), style.sway * Math.cos(ph));
    b.spine = e(style.lean * 0.5, -style.twist * 0.6 * Math.sin(ph), -style.sway * 0.5 * Math.cos(ph));
    b.chest = e(style.lean * 0.3, -style.twist * 0.6 * Math.sin(ph), 0);
    b.neck = e((style.headDown || 0) * 0.5, 0, 0);
    b.head = e((style.headDown || 0) * 0.5 - style.lean * 0.5, style.twist * 0.4 * Math.sin(ph), 0);
    const swingL = -style.arm * Math.sin(ph + Math.PI), swingR = -style.arm * Math.sin(ph);
    b.leftUpperArm = e(swingL, 0, -1.17);
    b.rightUpperArm = e(swingR, 0, 1.17);
    b.leftLowerArm = e(0, -(style.elbow + 0.25 * Math.max(0, -swingL)), 0);
    b.rightLowerArm = e(0, (style.elbow + 0.25 * Math.max(0, -swingR)), 0);
    return { bones: b, hips: new THREE.Vector3(0, style.bob * Math.cos(2 * ph) - style.bob, 0) };
  });
  clip.userData = { speed: (4 * L * Math.sin(style.A) * 0.82) / style.period, kind: 'walk', label: style.label };
  return clip;
}

export function makeIdleClip(vrm, style, seed = Math.random()) {
  const dur = 8;
  const clip = buildClip(vrm, style.id, dur, 20, t => {
    const ph = t * TAU;
    const br = Math.sin(ph * 4) * 0.025 * style.breathe; // 4 breaths per loop
    const sh = Math.sin(ph + seed * 6) * 0.06 * style.shift;
    const look = Math.sin(ph * 2 + seed * 3) * 0.35 * style.look + Math.sin(ph * 3 + 1) * 0.08 * style.look;
    const b = {};
    b.hips = e(0, sh * 0.5, sh * 0.6);
    b.spine = e(br * 0.4, 0, -sh * 0.5);
    b.chest = e(-br, 0, -sh * 0.3);
    b.upperChest = e(-br * 0.6, 0, 0);
    b.neck = e(br * 0.5, look * 0.4, sh * 0.2);
    b.head = e(0.03 + Math.sin(ph * 5 + seed) * 0.02, look * 0.6, sh * 0.25);
    b.leftUpperLeg = e(0, 0, 0.03 - sh * 0.4);
    b.rightUpperLeg = e(0, 0, -0.03 - sh * 0.4);
    b.leftLowerLeg = e(Math.max(0, -sh) * 1.2, 0, 0);
    b.rightLowerLeg = e(Math.max(0, sh) * 1.2, 0, 0);
    b.leftFoot = e(-Math.max(0, -sh) * 0.6, 0, -0.03 + sh * 0.4);
    b.rightFoot = e(-Math.max(0, sh) * 0.6, 0, 0.03 + sh * 0.4);
    if (style.tap) b.rightFoot.x += Math.max(0, Math.sin(ph * 16)) * 0.15 * (Math.sin(ph) > 0.3 ? 1 : 0);
    for (const side of ['L', 'R']) {
      const p = armPose(style.arms, side);
      const n = side === 'L' ? 'left' : 'right';
      const sw = br * 0.4 * (side === 'L' ? 1 : -1);
      b[n + 'UpperArm'] = new THREE.Quaternion().setFromEuler(e(br * 0.2, 0, sw)).multiply(p.upper);
      b[n + 'LowerArm'] = p.lower.clone();
      b[n + 'Hand'] = p.hand.clone();
    }
    return { bones: b, hips: new THREE.Vector3(sh * 0.15, -Math.abs(sh) * 0.05, 0) };
  });
  clip.userData = { kind: 'idle', label: style.label };
  return clip;
}

export function makePoseClip(vrm, kind = 'apose') {
  const clip = buildClip(vrm, 'pose_' + kind, 6, 10, t => {
    const ph = t * TAU;
    const br = Math.sin(ph * 3) * 0.015;
    const b = {};
    for (const side of ['L', 'R']) {
      const p = armPose(kind, side);
      const n = side === 'L' ? 'left' : 'right';
      b[n + 'UpperArm'] = p.upper.clone(); b[n + 'LowerArm'] = p.lower.clone(); b[n + 'Hand'] = p.hand.clone();
    }
    b.leftUpperLeg = e(0, 0, 0.07); b.rightUpperLeg = e(0, 0, -0.07);
    b.leftFoot = e(0, 0, -0.07); b.rightFoot = e(0, 0, 0.07);
    b.chest = e(-br, 0, 0); b.head = e(0.04, 0, 0);
    return { bones: b, hips: new THREE.Vector3(0, -0.005, 0) };
  });
  clip.userData = { kind: 'pose' };
  return clip;
}

// ---------------------------------------------------------------- Mixamo retargeting
const MIXAMO_MAP = {
  mixamorigHips: 'hips', mixamorigSpine: 'spine', mixamorigSpine1: 'chest', mixamorigSpine2: 'upperChest',
  mixamorigNeck: 'neck', mixamorigHead: 'head',
  mixamorigLeftShoulder: 'leftShoulder', mixamorigLeftArm: 'leftUpperArm', mixamorigLeftForeArm: 'leftLowerArm', mixamorigLeftHand: 'leftHand',
  mixamorigRightShoulder: 'rightShoulder', mixamorigRightArm: 'rightUpperArm', mixamorigRightForeArm: 'rightLowerArm', mixamorigRightHand: 'rightHand',
  mixamorigLeftUpLeg: 'leftUpperLeg', mixamorigLeftLeg: 'leftLowerLeg', mixamorigLeftFoot: 'leftFoot', mixamorigLeftToeBase: 'leftToes',
  mixamorigRightUpLeg: 'rightUpperLeg', mixamorigRightLeg: 'rightLowerLeg', mixamorigRightFoot: 'rightFoot', mixamorigRightToeBase: 'rightToes',
};
for (const s of ['Left', 'Right']) {
  const lc = s.toLowerCase();
  for (const [mx, vr] of [['Thumb', 'Thumb'], ['Index', 'Index'], ['Middle', 'Middle'], ['Ring', 'Ring'], ['Pinky', 'Little']]) {
    const seg = vr === 'Thumb' ? ['Metacarpal', 'Proximal', 'Distal'] : ['Proximal', 'Intermediate', 'Distal'];
    for (let i = 1; i <= 3; i++) MIXAMO_MAP[`mixamorig${s}Hand${mx}${i}`] = `${lc}${vr}${seg[i - 1]}`;
  }
}

// clips made on a VRoid character uploaded to Mixamo keep VRoid's own bone names
const VROID_MAP = {
  J_Bip_C_Hips: 'hips', J_Bip_C_Spine: 'spine', J_Bip_C_Chest: 'chest', J_Bip_C_UpperChest: 'upperChest', J_Bip_C_Neck: 'neck', J_Bip_C_Head: 'head',
};
for (const [s, side] of [['L', 'left'], ['R', 'right']]) {
  Object.assign(VROID_MAP, {
    [`J_Bip_${s}_Shoulder`]: `${side}Shoulder`, [`J_Bip_${s}_UpperArm`]: `${side}UpperArm`, [`J_Bip_${s}_LowerArm`]: `${side}LowerArm`, [`J_Bip_${s}_Hand`]: `${side}Hand`,
    [`J_Bip_${s}_UpperLeg`]: `${side}UpperLeg`, [`J_Bip_${s}_LowerLeg`]: `${side}LowerLeg`, [`J_Bip_${s}_Foot`]: `${side}Foot`, [`J_Bip_${s}_ToeBase`]: `${side}Toes`,
  });
  for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Little']) {
    const seg = f === 'Thumb' ? ['Metacarpal', 'Proximal', 'Distal'] : ['Proximal', 'Intermediate', 'Distal'];
    for (let i = 1; i <= 3; i++) VROID_MAP[`J_Bip_${s}_${f}${i}`] = `${side}${f}${seg[i - 1]}`;
  }
}
Object.assign(MIXAMO_MAP, VROID_MAP);

const fbxCache = new Map();
export function parseFBX(key, buffer) {
  if (!fbxCache.has(key)) fbxCache.set(key, new FBXLoader().parse(buffer, ''));
  return fbxCache.get(key);
}

// Retarget a parsed Mixamo FBX onto a VRM. Root motion is removed (the game moves the character)
// and its forward speed is stored on clip.userData.speed.
export function retargetMixamo(asset, vrm, kind) {
  const S = sampleRig(asset);
  const isV0 = vrm.meta && vrm.meta.metaVersion === '0';
  // the asset faces +Z; VRM 0.x normalized rigs face -Z (a 180° turn about Y)
  const flipQ = (q, out, o) => { out[o] = isV0 ? -q.x : q.x; out[o + 1] = q.y; out[o + 2] = isV0 ? -q.z : q.z; out[o + 3] = q.w; };
  const hum = vrm.humanoid;
  const v = new THREE.Vector3();
  const nodeOf = b => hum.getNormalizedBoneNode(b);
  // nearest ancestor of a normalized bone that is a humanoid bone the clip animates (VRM bones the
  // clip lacks, such as an upper chest, stay at rest, so skipping them keeps world rotations right)
  const boneOfNode = new Map();
  for (const bn of Object.keys(hum.humanBones)) { const n = hum.getNormalizedBoneNode(bn); if (n) boneOfNode.set(n, bn); }
  const parentBone = b => {
    for (let p = nodeOf(b).parent; p; p = p.parent) { const bn = boneOfNode.get(p); if (bn && S.deltas[bn]) return bn; }
    return null;
  };
  const tracks = [];
  const qa = new THREE.Quaternion(), qp = new THREE.Quaternion();
  for (const [bone, deltas] of Object.entries(S.deltas)) {
    const node = nodeOf(bone);
    if (!node) continue;
    const pb = bone === 'hips' ? null : parentBone(bone);
    const vals = new Float32Array(S.times.length * 4);
    for (let f = 0; f < S.times.length; f++) {
      qa.fromArray(deltas, f * 4);
      if (pb) qa.premultiply(qp.fromArray(S.deltas[pb], f * 4).invert());
      flipQ(qa, vals, f * 4);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${node.name}.quaternion`, S.times, vals));
  }
  // hips translation: the rig's hip movement scaled to this model's hip height, on top of its rest position
  const hipsNode = nodeOf('hips');
  const vrmHipsY = hipsNode.getWorldPosition(v).y - vrm.scene.getWorldPosition(new THREE.Vector3()).y;
  const scale = vrmHipsY / S.hipsRestY;
  const rest = hipsNode.position.clone();
  const n = S.times.length, hp = S.hipsPos;
  // remove the travel: in-place clips have none, root-motion clips lose their straight-line drift
  const dx = hp[(n - 1) * 3] - hp[0], dz = hp[(n - 1) * 3 + 2] - hp[2];
  const pos = new Float32Array(n * 3);
  for (let f = 0; f < n; f++) {
    const k = n > 1 ? f / (n - 1) : 0;
    let x = hp[f * 3] - hp[0] - dx * k, y = hp[f * 3 + 1] - S.hipsRestY, z = hp[f * 3 + 2] - hp[2] - dz * k;
    if (isV0) { x = -x; z = -z; }
    pos[f * 3] = rest.x + x * scale; pos[f * 3 + 1] = rest.y + y * scale; pos[f * 3 + 2] = rest.z + z * scale;
  }
  tracks.push(new THREE.VectorKeyframeTrack(`${hipsNode.name}.position`, S.times, pos));
  // walking speed: root motion if the clip travels, otherwise how fast the planted foot slides back
  const travel = Math.hypot(dx, dz) / Math.max(0.01, S.duration);
  const speed = (travel > 20 ? travel : S.footSpeed) * scale;
  const clip = new THREE.AnimationClip('mixamo_' + kind, S.duration, tracks);
  clip.userData = { kind, speed: kind === 'walk' && speed > 0.25 && speed < 3 ? speed : 1.1, label: 'Mixamo' };
  return clip;
}

// Play the clip on the source rig and record, per frame, each humanoid bone's world rotation
// relative to its rest (bind) pose, plus the hips' world position. Working in world space means it
// doesn't matter which bone in the source hierarchy carries the motion (VRoid rigs from Mixamo put
// the pelvis motion on a "Root" bone above J_Bip_C_Hips, for instance).
function sampleRig(asset) {
  if (asset.userData.__sampled) return asset.userData.__sampled;
  const src = asset.animations.find(a => a.name === 'mixamo.com') || asset.animations[0];
  if (!src) throw new Error('No animation in FBX');
  const bones = {};
  asset.traverse(o => { const b = MIXAMO_MAP[o.name]; if (b && !bones[b]) bones[b] = o; });
  if (!bones.hips) throw new Error('Not a Mixamo or VRoid rig (no hips bone)');
  asset.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(asset.matrixWorld).invert();
  const wq = o => { const m = new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld); const q = new THREE.Quaternion(); m.decompose(new THREE.Vector3(), q, new THREE.Vector3()); return q; };
  const wp = o => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld));
  const restInv = {};
  for (const [b, o] of Object.entries(bones)) restInv[b] = wq(o).invert();
  const hipsRestY = wp(bones.hips).y;
  // remember the bind pose so the shared, cached asset can be put back afterwards
  const saved = [];
  asset.traverse(o => saved.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
  const fps = 30, n = Math.max(2, Math.round(src.duration * fps) + 1);
  const times = new Float32Array(n);
  const deltas = {};
  for (const b of Object.keys(bones)) deltas[b] = new Float32Array(n * 4);
  const hipsPos = new Float32Array(n * 3);
  const feet = [bones.leftFoot, bones.rightFoot].filter(Boolean);
  const footP = feet.map(() => []);
  const mixer = new THREE.AnimationMixer(asset);
  const action = mixer.clipAction(src);
  action.play();
  for (let f = 0; f < n; f++) {
    const t = Math.min(src.duration, f / fps);
    times[f] = t;
    mixer.setTime(t);
    asset.updateMatrixWorld(true);
    for (const [b, o] of Object.entries(bones)) wq(o).multiply(restInv[b]).toArray(deltas[b], f * 4);
    wp(bones.hips).toArray(hipsPos, f * 3);
    feet.forEach((o, i) => footP[i].push(wp(o)));
  }
  mixer.stopAllAction(); mixer.uncacheRoot(asset);
  for (const [o, p, q, s] of saved) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s); }
  asset.updateMatrixWorld(true);
  // keep quaternion signs continuous so interpolation never takes the long way round
  for (const d of Object.values(deltas)) for (let f = 1; f < n; f++) {
    let dot = 0; for (let k = 0; k < 4; k++) dot += d[f * 4 + k] * d[(f - 1) * 4 + k];
    if (dot < 0) for (let k = 0; k < 4; k++) d[f * 4 + k] *= -1;
  }
  // planted-foot speed: each frame, the lower foot moves back under the body at walking speed
  let footSpeed = 0;
  if (feet.length === 2) {
    const sp = [];
    for (let f = 1; f < n; f++) {
      const i = footP[0][f].y < footP[1][f].y ? 0 : 1;
      const dz = footP[i][f].z - footP[i][f - 1].z, dt = times[f] - times[f - 1];
      if (dt > 0) sp.push(-dz / dt);
    }
    sp.sort((a, b) => a - b);
    footSpeed = Math.max(0, sp[Math.floor(sp.length / 2)] || 0);
  }
  return (asset.userData.__sampled = { times, deltas, hipsPos, hipsRestY, duration: src.duration, footSpeed });
}

// ---------------------------------------------------------------- per-avatar animator
export class Animator {
  constructor(vrm) {
    this.vrm = vrm;
    this.mixer = new THREE.AnimationMixer(vrm.scene);
    this.actions = {};
    this.current = null;
    this.blinkT = 2 + Math.random() * 3;
  }
  add(name, clip) { this.actions[name] = this.mixer.clipAction(clip); this.actions[name].clip = clip; return this.actions[name]; }
  play(name, fade = 0.35) {
    const a = this.actions[name];
    if (!a || a === this.current) return;
    a.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (this.current) this.current.fadeOut(fade);
    this.current = a;
  }
  speedOf(name) { return this.actions[name]?.clip.userData.speed || 1.2; }
  update(dt) {
    this.mixer.update(dt);
    if (this.afterMix) this.afterMix(dt); // layered on top of the clip (e.g. turning the head to look)
    // blinking
    const em = this.vrm.expressionManager;
    if (em) {
      this.blinkT -= dt;
      let b = 0;
      if (this.blinkT < 0.15) b = Math.sin(Math.max(0, this.blinkT) / 0.15 * Math.PI);
      if (this.blinkT <= 0) this.blinkT = 2 + Math.random() * 4;
      em.setValue('blink', b);
    }
    this.vrm.update(dt);
  }
}
