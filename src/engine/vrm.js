import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

// ------------------------------------------------------------------ part categories
export const CATEGORIES = [
  { id: 'body', label: 'Body (skin)' },
  { id: 'face', label: 'Face / eyes' },
  { id: 'hair', label: 'Hair' },
  { id: 'top', label: 'Top / shirt' },
  { id: 'outer', label: 'Outerwear / jacket' },
  { id: 'bottom', label: 'Pants / skirt / shorts' },
  { id: 'dress', label: 'Dress / one-piece' },
  { id: 'legwear', label: 'Socks / tights' },
  { id: 'shoes', label: 'Shoes' },
  { id: 'accessory', label: 'Accessory' },
  { id: 'other', label: 'Other (kept)' },
];
export const CLOTHING_CATS = ['top', 'outer', 'bottom', 'dress', 'legwear', 'shoes', 'accessory'];
// Which worn categories a newly made garment replaces. Dresses replace tops and bottoms.
export const REPLACES = {
  top: ['top'],
  outer: ['outer'],
  bottom: ['bottom'],
  dress: ['top', 'bottom', 'dress'],
  accessory: [],
};

export const cleanMatName = n => (n || '').replace(/ \(Instance\)/g, '').replace(/\(Outline\)/g, '').trim();

export function guessCategory(matName, meshName = '') {
  const n = matName + ' ' + meshName;
  if (/Face|_EYE|_FACE|Eye/i.test(matName) && !/CLOTH/.test(n)) return 'face';
  if (/_Body_|SKIN/i.test(n) && !/CLOTH/.test(n)) return 'body';
  if (/HairBack|_HAIR|Hair/i.test(n) && !/CLOTH/.test(n)) return 'hair';
  if (/Onepiece|Dress/i.test(n)) return 'dress';
  if (/Bottoms|Skirt|Pants|Shorts/i.test(n)) return 'bottom';
  if (/Tops/i.test(n)) return 'top';
  if (/Shoes|Boots/i.test(n)) return 'shoes';
  if (/Socks|Tights|Legwear|Inner/i.test(n)) return 'legwear';
  if (/Accessory|Tie|Glasses|Hat|Ribbon/i.test(n)) return 'accessory';
  return 'other';
}

const loader = new GLTFLoader();
loader.register(parser => new VRMLoaderPlugin(parser));

export async function parseVRM(arrayBuffer) {
  const gltf = await loader.parseAsync(arrayBuffer, '');
  const vrm = gltf.userData.vrm;
  if (!vrm) throw new Error('This file is not a VRM model.');
  if (vrm.meta && vrm.meta.metaVersion === '0') VRMUtils.rotateVRM0(vrm);
  try { VRMUtils.combineSkeletons(gltf.scene); } catch (e) { console.warn('combineSkeletons failed', e); }
  vrm.scene.traverse(o => {
    if (o.isMesh) {
      o.frustumCulled = false;
      // strip MToon outline duplicates
      if (Array.isArray(o.material)) {
        o.material = o.material.find(m => !m.isOutline && !/Outline/.test(m.name)) || o.material[0];
        o.geometry.clearGroups();
      }
    }
  });
  return { gltf, vrm };
}

// Which garment a part belongs to: parts of one item share colours. VRoid splits some clothes into
// several materials (e.g. a blazer body and its collar: ..._CLOTH_01 / _CLOTH_02); those are grouped
// automatically, and the avatar config can put any parts together ('Item 1'...) or keep one apart.
export function autoItemKey(p) { return p.material.replace(/\s*\(Instance\)$/, '').replace(/_(CLOTH|SKIN|HAIR|MATCAP)_\d+$/, '_$1'); }
export function itemKey(p, config = {}) {
  const g = config.items && config.items[p.id];
  if (!g || g === 'auto') return 'auto:' + autoItemKey(p);
  if (g === 'own') return 'own:' + p.id;
  return 'item:' + g;
}

// List every renderable part (one per glTF primitive / material).
export function listParts(vrm) {
  const parts = [];
  vrm.scene.traverse(o => {
    if (!o.isMesh) return;
    const mat = cleanMatName(o.material.name);
    const meshName = (o.parent && o.parent.isGroup ? o.parent.name : o.name) || o.name;
    const id = `${meshName}|${mat}`;
    let n = 2, uid = id;
    while (parts.find(p => p.id === uid)) uid = id + '#' + n++;
    parts.push({ id: uid, mesh: o, material: mat, meshName, guess: guessCategory(mat, meshName) });
  });
  return parts;
}

// ------------------------------------------------------------------ realistic materials
function roleOf(cat, matName) {
  if (cat === 'body') return 'skin';
  if (cat === 'hair') return 'hair';
  if (cat === 'face') {
    if (/Face_00_SKIN/.test(matName)) return 'faceSkin';
    if (/EyeWhite|EyeIris/.test(matName)) return 'eye';
    if (/Highlight/.test(matName)) return 'faceDetail';
    return 'faceDetail';
  }
  if (/Glasses.*Lens|Lens/i.test(matName)) return 'glass';
  if (/Glasses|Frame|Metal/i.test(matName)) return 'metal';
  if (cat === 'shoes') return 'leather';
  return 'cloth';
}

export function makePBR(src, role) {
  const base = {
    name: src.name,
    map: src.map || null,
    color: src.color ? src.color.clone() : new THREE.Color(1, 1, 1),
    normalMap: src.normalMap || null,
    transparent: src.transparent,
    alphaTest: src.alphaTest || 0,
    opacity: src.opacity ?? 1,
    side: src.side,
    depthWrite: src.depthWrite,
  };
  if (base.normalMap && src.normalScale) base.normalScale = src.normalScale.clone();
  const m = new THREE.MeshPhysicalMaterial(base);
  switch (role) {
    case 'skin': Object.assign(m, { roughness: 0.6, metalness: 0, sheen: 0.18, sheenRoughness: 0.6 }); m.sheenColor.set(0xffb8a0); break;
    case 'faceSkin': Object.assign(m, { roughness: 0.6, sheen: 0.3, sheenRoughness: 0.6 }); m.sheenColor.set(0xffb8a0); break;
    // no anisotropy or sheen: VRoid hair has no tangents, and grazing hair cards turned both into fireflies
    case 'hair': Object.assign(m, { roughness: 0.75, specularIntensity: 0.3 }); break;
    case 'eye': Object.assign(m, { roughness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.2 }); break;
    case 'faceDetail': Object.assign(m, { roughness: 0.7 }); break;
    case 'glass': Object.assign(m, { roughness: 0.03, metalness: 0, transmission: 0.0, transparent: true, opacity: 0.25 }); break;
    case 'metal': Object.assign(m, { roughness: 0.3, metalness: 0.9 }); break;
    case 'leather': Object.assign(m, { roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.4 }); break;
    default: Object.assign(m, { roughness: 0.82, sheen: 0.45, sheenRoughness: 0.55 }); m.sheenColor.set(0xffffff);
  }
  // anime faces look harsh with hard self-shadowing: lift them a little with their own albedo
  if (role === 'faceSkin' || role === 'faceDetail' || role === 'eye') {
    m.emissiveMap = m.map; m.emissive = new THREE.Color(1, 1, 1); m.emissiveIntensity = role === 'eye' ? 0.15 : 0.08;
  }
  if (src.userData) m.userData = { ...src.userData };
  return m;
}

// Apply realistic (PBR) or original toon materials to an avatar instance.
export function applyShading(avatar, mode) {
  for (const p of avatar.parts) {
    const mesh = p.mesh;
    if (!mesh.userData.toonMat) mesh.userData.toonMat = mesh.material;
    if (mode === 'toon') { mesh.material = mesh.userData.tintedToon || mesh.userData.toonMat; continue; }
    if (!mesh.userData.pbrMat) mesh.userData.pbrMat = makePBR(mesh.userData.tintedToon || mesh.userData.toonMat, roleOf(p.cat, p.material));
    mesh.material = mesh.userData.pbrMat;
    mesh.castShadow = p.cat !== 'face';
    mesh.receiveShadow = p.cat !== 'face';
  }
}

// ------------------------------------------------------------------ recolouring
const tintCache = new Map();
export function tintTexture(tex, filter, mul = null) {
  if (!tex || !tex.image) return tex;
  const key = tex.uuid + filter + (mul || '');
  if (tintCache.has(key)) return tintCache.get(key);
  const img = tex.image;
  const w = img.width, hh = img.height;
  const c = document.createElement('canvas');
  // keep memory sane: customer recolours don't need more than 1024
  const s = Math.min(1, 1024 / Math.max(w, hh));
  c.width = Math.round(w * s); c.height = Math.round(hh * s);
  const ctx = c.getContext('2d');
  ctx.filter = filter;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  if (mul) {
    // multiply with a colour (works on white/grey textures where hue-rotate can't), keep alpha
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = mul; ctx.fillRect(0, 0, c.width, c.height);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    ctx.globalCompositeOperation = 'source-over';
  }
  const t = new THREE.CanvasTexture(c);
  t.flipY = tex.flipY; t.colorSpace = tex.colorSpace; t.wrapS = tex.wrapS; t.wrapT = tex.wrapT;
  t.channel = tex.channel; t.anisotropy = 4;
  if (tex.offset) { t.offset.copy(tex.offset); t.repeat.copy(tex.repeat); t.rotation = tex.rotation; t.center.copy(tex.center); }
  tintCache.set(key, t);
  return t;
}
export function clearTintCache() { for (const t of tintCache.values()) t.dispose(); tintCache.clear(); }

// ------------------------------------------------------------------ avatar instance
// An avatar instance = a parsed VRM + its part list with categories from the avatar's config.
export async function createAvatar(arrayBuffer, config = {}) {
  const { vrm, gltf } = await parseVRM(arrayBuffer);
  const parts = listParts(vrm);
  for (const p of parts) { p.cat = (config.parts && config.parts[p.id]) || p.guess; p.item = itemKey(p, config); }
  vrm.scene.traverse(o => { if (o.isMesh) o.material.userData.__orig = true; });
  const avatar = { vrm, gltf, parts, root: new THREE.Group(), config };
  avatar.root.add(vrm.scene);
  // remember the rest pose world matrices of all bones (bind pose) for garment fitting
  vrm.scene.updateMatrixWorld(true);
  avatar.bodyMesh = parts.find(p => p.cat === 'body')?.mesh || parts[0].mesh;
  avatar.height = measureHeight(vrm);
  return avatar;
}

export function measureHeight(vrm) {
  const head = vrm.humanoid.getRawBoneNode('head');
  const p = new THREE.Vector3();
  head.getWorldPosition(p);
  return p.y + 0.12;
}

export function setPartsVisible(avatar, predicate) {
  for (const p of avatar.parts) p.mesh.visible = predicate(p);
}

export function disposeAvatar(avatar) {
  if (!avatar) return;
  avatar.root.removeFromParent();
  VRMUtils.deepDispose(avatar.vrm.scene);
}
