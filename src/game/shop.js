import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { fabricMaterial } from '../garment/fabricTex.js';
import { FABRICS } from './data.js';
import { pick } from '../util/rand.js';

// The shop environment: geometry modelled in Blender (blender/build_shop.py) with a baked AO
// lightmap; surfaces get PBR materials from Poly Haven scans at runtime.

const texLoader = new THREE.TextureLoader();
function pbrSet(folder, tileM, { color = 0xffffff, rough = 1, normalScale = 1, srgbTint } = {}) {
  const load = (k, srgb) => {
    const t = texLoader.load(`assets/textures/${folder}/${k}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / tileM, 1 / tileM);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return new THREE.MeshPhysicalMaterial({
    map: load('diff', true), normalMap: load('nor'), roughnessMap: load('rough'), roughness: rough,
    color: new THREE.Color(color), normalScale: new THREE.Vector2(normalScale, normalScale),
  });
}

export class Shop {
  constructor(engine) {
    this.engine = engine;
    this.root = new THREE.Group();
    this.points = {};
    this.interactive = [];
    this.lights = [];
  }

  async load() {
    const gltf = await new GLTFLoader().loadAsync('assets/models/shop.glb');
    const ao = await texLoader.loadAsync('assets/models/shop_ao.png');
    ao.channel = 1; ao.flipY = false;
    this.root.add(gltf.scene);
    const lib = {
      M_Floor: pbrSet('rectangular_parquet', 1.6, { rough: 1 }),
      M_Wall: pbrSet('plastered_wall_04', 2.2, { color: 0xf3e6d0, normalScale: 0.6 }),
      M_WallBack: pbrSet('plastered_wall_04', 2.2, { color: 0xd8e2d8, normalScale: 0.6 }),
      M_WoodDark: pbrSet('dark_wood', 1.2, { rough: 0.9 }),
      M_WoodLight: pbrSet('wood_table_001', 1.2, { rough: 0.9 }),
      M_Ceiling: pbrSet('plastered_wall_04', 2.5, { color: 0xfffaf0, normalScale: 0.3 }),
      M_Street: pbrSet('rectangular_parquet', 3, { color: 0x6a6660 }),
      M_Facade: pbrSet('plastered_wall_04', 3, { color: 0xb9a08a }),
      M_Curtain: pbrSet('velour_velvet', 0.4, { color: 0x8a1a28 }),
      M_Rug: pbrSet('wool_boucle', 0.5, { color: 0x9a3a2e }),
      M_Brass: new THREE.MeshPhysicalMaterial({ color: 0xc8a050, metalness: 1, roughness: 0.32 }),
      M_Iron: new THREE.MeshPhysicalMaterial({ color: 0x26262a, metalness: 0.8, roughness: 0.45, clearcoat: 0.6 }),
      M_Copper: new THREE.MeshPhysicalMaterial({ color: 0xc87a55, metalness: 1, roughness: 0.3 }),
      M_Glass: new THREE.MeshPhysicalMaterial({ color: 0xe8f4ff, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.12, envMapIntensity: 2 }),
      M_JarGlass: new THREE.MeshPhysicalMaterial({ color: 0xa8d0b8, roughness: 0.08, transparent: true, opacity: 0.45, clearcoat: 1 }),
      M_LampGlow: new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffc070, emissiveIntensity: 6 }),
      M_Mannequin: new THREE.MeshPhysicalMaterial({ color: 0xe8dccb, roughness: 0.45, clearcoat: 0.3 }),
      M_Paper: new THREE.MeshPhysicalMaterial({ color: 0x7a2630, roughness: 0.6, sheen: 0.4 }),
      M_CutMat: new THREE.MeshPhysicalMaterial({ color: 0x2f5a46, roughness: 0.75 }),
      M_Stone: new THREE.MeshPhysicalMaterial({ color: 0x8a8580, roughness: 0.6 }),
      M_DyeLiquid: new THREE.MeshPhysicalMaterial({ color: 0x5a2a6a, roughness: 0.12, clearcoat: 0.25, clearcoatRoughness: 0.05, envMapIntensity: 0.5, side: THREE.DoubleSide }),
      M_Mirror: null,
    };
    // fabric rolls on the shelves: real fabric scans in random colours
    for (let i = 0; i < 8; i++) {
      const f = pick(FABRICS.filter(x => !x.tex.startsWith('proc:') || x.id === 'silk' || x.id === 'satin'));
      lib['M_Roll' + i] = fabricMaterial(f.id, pick(f.colors), 3);
    }
    this.lib = lib;
    const toReplace = [];
    gltf.scene.traverse(o => {
      if (!o.isMesh && !o.isObject3D) return;
      if (o.name.startsWith('Light_') || o.name.startsWith('Path_') || o.name.startsWith('Cam_') || o.name.startsWith('Spawn') || o.name.endsWith('_Center') || o.name === 'SignAnchor')
        this.points[o.name] = o;
      if (!o.isMesh) return;
      const isStatic = !!o.geometry.attributes.uv1;
      const swap = m => {
        const base = lib[m.name];
        if (!base) return m;
        if (!isStatic) return base;
        const c = base.clone();
        c.aoMap = ao; c.aoMapIntensity = 1.0;
        return c;
      };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
      o.castShadow = !/Glass|Lamp|Street|Facade/.test(o.name);
      o.receiveShadow = true;
      if (o.name === 'Mirror') toReplace.push(o);
    });
    gltf.scene.updateMatrixWorld(true);
    // a real mirror in the workroom
    for (const m of toReplace) {
      const geo = new THREE.PlaneGeometry(1.05, 2.05);
      const mirror = new Reflector(geo, { textureWidth: 1024, textureHeight: 2048, color: 0xb8b8b8, clipBias: 0.003 });
      mirror.position.copy(m.getWorldPosition(new THREE.Vector3()));
      mirror.position.z += 0.01;
      this.root.add(mirror);
      m.visible = false;
      this.mirror = mirror;
    }
    this.static = gltf.scene.getObjectByName('ShopStatic');
    this._setupLights();
    this._setupSign();
    this._setupDoor(gltf.scene);
    this.catalog = gltf.scene.getObjectByName('Catalog');
    this.curtains = [];
    gltf.scene.traverse(o => { if (/^Curtain\d/.test(o.name)) { o.userData.x0 = o.position.x; this.curtains.push(o); } });
    this.dyeLiquid = gltf.scene.getObjectByName('DyeLiquid');
    // the liquid is a unit disc inside the hollow pot: the dye station moves / scales it with the fill level
    if (this.dyeLiquid) { this.dyeLiquid.position.y = 1.24; this.dyeLiquid.scale.set(0.252, 1, 0.252); this.dyeLiquid.receiveShadow = true; }
    this.dyePot = gltf.scene.getObjectByName('DyePot');
    this.interactive = [this.sign, this.catalog, ...this.curtains].filter(Boolean);
    this.catalog.userData.action = 'catalog';
    this.sign.userData.action = 'sign';
    for (const c of this.curtains) c.userData.action = 'workroom';
    // sky/backdrop seen through the window
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(80, 30), new THREE.MeshBasicMaterial({ color: 0xbcd4e8 }));
    sky.position.set(0, 10, 15);
    sky.rotation.y = Math.PI;
    this.root.add(sky);
    this.engine.scene.add(this.root);
    return this;
  }

  pt(name) { const o = this.points[name]; return o ? o.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(); }

  _setupLights() {
    const S = this.engine.scene;
    // warm practical bulbs
    for (let i = 0; i < 6; i++) {
      const p = this.pt('Light_' + i);
      const l = new THREE.PointLight(0xffc98a, 5, 0, 2);
      l.position.copy(p);
      S.add(l); this.lights.push(l);
    }
    // key light (ceiling spot) for the shop with soft shadows
    const key = new THREE.SpotLight(0xfff1dd, 32, 0, Math.PI / 3, 0.7, 2);
    key.position.set(0.2, 3.05, 0.4);
    key.target.position.set(0, 0, 0.6);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0002; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
    S.add(key, key.target); this.lights.push(key);
    // workroom key light over the dais
    const wk = new THREE.SpotLight(0xfff4e6, 34, 0, Math.PI / 3.2, 0.6, 2);
    wk.position.set(0.6, 3.05, -5.4);
    wk.target.position.set(0, 0.8, -6.3);
    wk.castShadow = true; wk.shadow.mapSize.set(2048, 2048); wk.shadow.bias = -0.0002; wk.shadow.normalBias = 0.02; wk.shadow.radius = 4;
    S.add(wk, wk.target); this.lights.push(wk);
    // daylight through the shop window
    const sun = new THREE.DirectionalLight(0xfff0d8, 1.5);
    sun.position.set(-3.5, 6.5, 10);
    sun.target.position.set(-0.5, 0, 0);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 25 });
    sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
    S.add(sun, sun.target); this.lights.push(sun);
  }

  _signTexture(open) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#f7efe0'; g.fillRect(0, 0, 512, 256);
    g.strokeStyle = '#4a3020'; g.lineWidth = 14; g.strokeRect(10, 10, 492, 236);
    g.fillStyle = open ? '#2d6a3a' : '#8c2f39';
    g.font = 'bold 120px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(open ? 'OPEN' : 'CLOSED', 256, 118);
    g.font = 'italic 30px Georgia'; g.fillStyle = '#4a3020';
    g.fillText(open ? 'come in!' : 'please call again', 256, 205);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  }

  _setupSign() {
    const g = new THREE.Group();
    const geo = new THREE.PlaneGeometry(0.6, 0.3);
    const mOpen = new THREE.MeshPhysicalMaterial({ map: this._signTexture(true), roughness: 0.6, clearcoat: 0.4 });
    const mClosed = new THREE.MeshPhysicalMaterial({ map: this._signTexture(false), roughness: 0.6, clearcoat: 0.4 });
    const a = new THREE.Mesh(geo, mClosed); // faces the player (-z) when not flipped
    a.rotation.y = Math.PI;
    const b = new THREE.Mesh(geo, mOpen);
    a.position.z = -0.004; b.position.z = 0.004;
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.32, 0.006), this.lib.M_WoodDark);
    const flip = new THREE.Group(); flip.add(a, b, board);
    for (const s of [-1, 1]) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.4), this.lib.M_Brass);
      chain.position.set(0.25 * s, 0.32, 0); flip.add(chain);
    }
    g.add(flip);
    g.position.copy(this.pt('SignAnchor'));
    flip.traverse(o => { if (o.isMesh) { o.castShadow = true; o.userData.action = 'sign'; } });
    this.root.add(g);
    this.sign = flip;
    this.signGroup = g;
  }

  setSign(open, animate = true) {
    // when open, the player (inside) sees the OPEN face
    const target = open ? Math.PI : 0;
    if (!animate) { this.sign.rotation.y = target; return; }
    const r0 = this.sign.rotation.y;
    let t = 0;
    const u = dt => {
      t += dt * 1.6;
      const k = Math.min(1, t);
      this.sign.rotation.y = r0 + (target - r0) * (1 - Math.cos(k * Math.PI)) / 2;
      this.sign.rotation.x = Math.sin(k * Math.PI) * 0.15;
      if (k >= 1) this.engine.updaters.delete(u);
    };
    this.engine.updaters.add(u);
  }

  _setupDoor(scene) {
    const door = scene.getObjectByName('Door');
    if (!door) return;
    const pivot = new THREE.Group();
    const wp = door.getWorldPosition(new THREE.Vector3());
    pivot.position.set(wp.x - 0.59, wp.y, wp.z);
    door.parent.add(pivot);
    door.position.set(0.59, 0, 0);
    pivot.add(door);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), this.lib.M_Brass);
    knob.position.set(1.0, 0, -0.05); pivot.add(knob);
    const k2 = knob.clone(); k2.position.z = 0.05; pivot.add(k2);
    this.doorPivot = pivot;
  }

  // A door on a closer: it is pushed open with a short shove, coasts to a stop, then the closer
  // pulls it back slowly and it settles against the frame with a small bump.
  swingDoor(open) {
    if (!this.doorPivot) return;
    const d = this.doorPivot;
    if (this._doorU) this.engine.updaters.delete(this._doorU);
    let v = d.userData.vel || 0, t = 0;
    const target = open ? 1.25 : 0;
    const k = open ? 9 : 5, c = open ? 6.5 : 3.2;
    const u = dt => {
      dt = Math.min(dt, 1 / 30);
      t += dt;
      // a push takes a moment to start; the closer is gentle
      const f = open && t < 0.12 ? 0.4 : 1;
      const a = (target - d.rotation.y) * k * f - v * c;
      v += a * dt;
      d.rotation.y += v * dt;
      if (!open && d.rotation.y < 0) { d.rotation.y = 0; v = -v * 0.25; if (Math.abs(v) < 0.05) v = 0; }
      d.userData.vel = v;
      if (Math.abs(target - d.rotation.y) < 0.002 && Math.abs(v) < 0.01) { d.rotation.y = target; d.userData.vel = 0; this.engine.updaters.delete(u); this._doorU = null; }
    };
    this._doorU = u;
    this.engine.updaters.add(u);
  }

  openCurtain(open) {
    let t = 0;
    const u = dt => {
      t += dt * 1.5; const k = Math.min(1, t);
      for (const [i, c] of this.curtains.entries()) {
        const off = open ? (i < 3 ? -0.45 + i * 0.05 : 0.45 - (5 - i) * 0.05) : 0;
        c.position.x += (c.userData.x0 + off - c.position.x) * k;
      }
      if (k >= 1) this.engine.updaters.delete(u);
    };
    this.engine.updaters.add(u);
  }

  setDyeColor(rgb) {
    if (this.dyeLiquid) this.dyeLiquid.material.color.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
  }

  views() {
    return {
      shop: { pos: this.pt('Cam_Shop'), target: this.pt('Cam_ShopTarget') },
      workroom: { pos: new THREE.Vector3(0.0, 1.45, -3.6), target: new THREE.Vector3(0, 1.0, -6.3) },
      dye: { pos: new THREE.Vector3(-2.6, 2.3, -6.85), target: new THREE.Vector3(-2.75, 0.95, -8.35) },
    };
  }
}
