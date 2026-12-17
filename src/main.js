import * as THREE from 'three';
import { Engine } from './engine/renderer.js';
import { h, ui, clearUI, mount, toast, modal, confirmBox, fade, fmtMoney, promptBox } from './util/dom.js';
import { getFile, putFile, delFile, getKV, putKV, pickFiles } from './engine/storage.js';
import { createAvatar, disposeAvatar, CATEGORIES, applyShading, tintTexture, itemKey } from './engine/vrm.js';
import { captureRest, extractTemplate, applyShapeKeyFile, isTemplateCategory } from './garment/template.js';
import { loadFabricAssets } from './garment/fabricTex.js';
import { UVBaker } from './garment/bake.js';
import { Shop } from './game/shop.js';
import { detectGender } from './game/underwear.js';
import { Customer, overrideSkin } from './game/customer.js';
import { BUILTIN_ANIMS } from './game/anims.js';
import { generateRequest } from './game/requests.js';
import { newGame, saveGame, loadGame, hasSave, clockText } from './game/state.js';
import { Workshop, requestMeters } from './workshop/workshop.js';
import { openCatalog, openLedger } from './ui/shopUI.js';
import { Interactor } from './engine/interact.js';
import { Animator, makePoseClip, makeIdleClip, IDLE_STYLES } from './engine/anim.js';
import { pick, rand } from './util/rand.js';

const BUILTIN_AVATARS = [
  { id: 'builtin:mika', name: 'Mika (office)', url: 'assets/vrm/MikaOffice1.vrm', builtin: true, enabled: true },
  { id: 'builtin:manager', name: 'Manager (suit)', url: 'assets/vrm/ManagerYensenSuit.vrm', builtin: true, enabled: true },
  { id: 'builtin:modelclothes', name: 'Model (all clothes)', url: 'assets/vrm/ModelClothes.vrm', builtin: true, enabled: false },
];
const TEMPLATE_SOURCE = 'assets/vrm/ModelClothes.vrm';
const BUNDLED_SHAPEKEYS = 'assets/shapekeys/MikaModel-shapekeys.json';
const OPEN_AT = 9 * 60, CLOSE_AT = 18 * 60, RENT = 15;

class Game {
  constructor() {
    this.engine = new Engine(document.getElementById('view'));
    this.baker = new UVBaker(this.engine.renderer);
    this.templates = { list: [], byId: id => this.templates.list.find(t => t.id === id) };
    this.buffers = new Map();
    this.mode = 'loading';
    this.customer = null;
    this.raycaster = new THREE.Raycaster();
    this.interactor = new Interactor(this.engine);
    this.shading = localStorage.getItem('vmto.shading') || 'pbr';
    window.game = this;
    window.THREE = THREE; // handy from the devtools console
  }

  // ================================================================== loading
  async boot() {
    // closing the window: save first (the shop, and any commission in progress)
    window.vmto?.onSaveBeforeQuit?.(async () => { if (this.state && this.mode !== 'menu') await this.save(); });
    const bar = h('div');
    const label = h('div', { class: 'muted' }, 'Starting…');
    mount(h('div', { class: 'screen menu-bg' }, h('div', { class: 'panel title-card' }, h('h1', {}, 'Made To Order'), h('div', { class: 'sub' }, 'a tailor’s shop for VRoid folk'), h('div', { class: 'progress' }, bar), label)));
    const step = (p, t) => { bar.style.width = (p * 100) + '%'; label.textContent = t; };
    try {
      step(0.02, 'Lighting the lamps…');
      await this.engine.loadEnvironment('assets/hdri/shop.hdr');
      step(0.1, 'Building the shop…');
      this.shop = await new Shop(this.engine).load();
      { const v = this.shop.views().shop; this.engine.setView(v.pos, v.target); }
      step(0.3, 'Unrolling fabric…');
      await loadFabricAssets(p => step(0.3 + p * 0.25, 'Unrolling fabric…'));
      step(0.55, 'Reading avatars…');
      this.avatars = await this.loadAvatarLibrary();
      this.mixamo = (await getKV('mixamo')) || [];
      step(0.6, 'Extracting clothing templates…');
      await this.loadTemplates(p => step(0.6 + p * 0.38, 'Extracting clothing templates…'));
      step(1, 'Ready');
    } catch (e) {
      console.error(e);
      label.textContent = 'Failed to load: ' + e.message;
      return;
    }
    this.setupInput();
    this.shop.setSign(false, false);
    this.mainMenu();
    window.__done = true;
  }

  async buffer(entry) {
    const key = entry.url || entry.fileKey;
    if (this.buffers.has(key)) return this.buffers.get(key);
    let buf;
    if (entry.url) buf = await (await fetch(entry.url)).arrayBuffer();
    else buf = await getFile(entry.fileKey);
    if (!buf) throw new Error('Missing file for ' + entry.name);
    this.buffers.set(key, buf);
    return buf;
  }

  async loadAvatarLibrary() {
    const saved = (await getKV('avatars')) || [];
    const list = [];
    for (const b of BUILTIN_AVATARS) {
      const s = saved.find(x => x.id === b.id);
      list.push({ ...b, enabled: s ? s.enabled : b.enabled, config: s?.config || {} });
    }
    for (const s of saved) if (!s.builtin) list.push(s);
    return list;
  }
  saveAvatarLibrary() { return putKV('avatars', this.avatars.map(a => ({ id: a.id, name: a.name, builtin: !!a.builtin, fileKey: a.fileKey, enabled: a.enabled, config: a.config }))); }

  async loadTemplates(onProgress) {
    this.templates.list = [];
    const sources = [{ key: 'builtin', name: 'VRoid base clothes', url: TEMPLATE_SOURCE }, ...((await getKV('tplSources')) || [])];
    let i = 0;
    for (const s of sources) {
      try { await this.extractFrom(s); } catch (e) { console.warn('template source failed', s.name, e); toast(`Couldn't read templates from ${s.name}`, 'bad'); }
      onProgress && onProgress(++i / (sources.length + 1));
      await new Promise(r => setTimeout(r, 0));
    }
    // shape keys: bundled file + any imported ones
    const files = [];
    try { files.push({ name: 'bundled', json: await (await fetch(BUNDLED_SHAPEKEYS)).json() }); } catch (e) { /* optional */ }
    for (const f of (await getKV('shapeKeyFiles')) || []) files.push({ name: f.name, json: JSON.parse(f.text) });
    this.shapeKeyReports = files.map(f => ({ name: f.name, report: applyShapeKeyFile(f.json, this.templates.list) }));
    onProgress && onProgress(1);
  }

  async extractFrom(s) {
    const buf = s.url ? await (await fetch(s.url)).arrayBuffer() : await getFile(s.fileKey);
    const avatar = await createAvatar(buf, s.config || {});
    captureRest(avatar);
    const names = new Map();
    const made = [];
    for (const p of avatar.parts) {
      if (!isTemplateCategory(p.cat)) continue;
      const t = extractTemplate(avatar, p, { id: `${s.key}:${p.material}`, source: s.key === 'builtin' ? 'builtin' : 'imported', category: p.cat });
      let nm = p.cat === 'accessory' ? (/Tie/i.test(p.material) ? 'Neck tie / ribbon' : 'Accessory') : (t.autoLabel || t.name);
      const n = (names.get(nm) || 0) + 1; names.set(nm, n);
      t.displayName = n > 1 ? `${nm} ${n}` : nm;
      if (s.key !== 'builtin') t.displayName += ` (${s.name})`;
      this.templates.list.push(t);
      made.push(t);
    }
    disposeAvatar(avatar);
    return made;
  }

  // imported from the design step and the templates screen
  async importTemplatesFlow() {
    const files = await pickFiles('.vrm', true);
    if (!files.length) return;
    const sources = (await getKV('tplSources')) || [];
    for (const f of files) {
      const key = 'tpl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const buf = await f.arrayBuffer();
      await putFile(key, buf);
      const s = { key, name: f.name.replace(/\.vrm$/i, ''), fileKey: key };
      try {
        const made = await this.extractFrom(s);
        if (!made.length) { toast(`${f.name} has no clothing parts.`, 'bad'); await delFile(key); continue; }
        sources.push(s);
        toast(`Imported ${made.length} templates from ${f.name}`, 'good');
      } catch (e) { console.error(e); toast(`${f.name}: ${e.message}`, 'bad'); await delFile(key); }
    }
    await putKV('tplSources', sources);
  }

  async importShapeKeysFlow() {
    const files = await pickFiles('.json', true);
    if (!files.length) return;
    const stored = (await getKV('shapeKeyFiles')) || [];
    for (const f of files) {
      const text = await f.text();
      let json; try { json = JSON.parse(text); } catch (e) { toast(`${f.name} is not JSON`, 'bad'); continue; }
      const report = applyShapeKeyFile(json, this.templates.list);
      const matched = report.filter(r => r.matched);
      if (matched.length) { stored.push({ name: f.name, text }); toast(`${f.name}: added ${matched.reduce((a, r) => a + r.keys, 0)} shape keys to ${matched.map(r => r.matched).join(', ')}`, 'good'); }
      else toast(`${f.name}: no clothing in it matched a template (parts: ${report.map(r => r.part).join(', ')})`, 'bad');
    }
    await putKV('shapeKeyFiles', stored);
  }

  // ================================================================== input
  setupInput() {
    const ia = this.interactor, shop = this.shop;
    ia.setScope('menu');
    const inShop = () => this.mode === 'shop';
    ia.add(shop.sign, { scope: 'shop', enabled: inShop, label: () => this.state.open ? 'Sign: OPEN' : 'Sign: CLOSED', sub: () => this.state.open ? 'Click to flip it to CLOSED' : this.state.minutes >= CLOSE_AT ? 'It’s past closing time' : 'Click to flip it to OPEN and let customers in', onClick: () => this.toggleSign() });
    ia.add(shop.catalog, { scope: 'shop', enabled: inShop, label: 'Supplier catalog', sub: 'Fabric, thread, dyes, trims and buttons — delivered to the back room', onClick: () => openCatalog(this) });
    for (const c of shop.curtains) ia.add(c, { scope: 'shop', enabled: inShop, label: () => this.workshop ? 'Back to the workroom' : 'Workroom',
      sub: () => this.workshop ? `${this.workshop.customer.name} is waiting on the dais` : this.customer ? 'Take the order ticket first' : 'Customers come back here for fittings',
      onClick: () => { if (this.workshop) { this.workshop.resume(); return; } toast(this.customer ? 'Stamp the order ticket first, then take them to the back room.' : 'The fitting room — customers go there once you accept a commission.'); } });
    // ledger book on the counter
    const book = new THREE.Group();
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.035, 0.34), new THREE.MeshPhysicalMaterial({ color: 0x2f4a3a, roughness: 0.6, clearcoat: 0.3 }));
    const pages = new THREE.Mesh(new THREE.BoxGeometry(0.245, 0.028, 0.325), new THREE.MeshStandardMaterial({ color: 0xf4ecd8, roughness: 0.9 }));
    pages.position.x = 0.006;
    book.add(cover, pages);
    book.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    book.position.set(-0.55, 1.013, -0.88); book.rotation.y = 0.25;
    this.engine.scene.add(book);
    ia.add(book, { scope: 'shop', enabled: inShop, label: 'Ledger', sub: 'Accounts, customers and stock', onClick: () => openLedger(this) });
    // a bell on the counter calls up the menu-free way to pause
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.mode === 'shop' && !document.querySelector('.modal-wrap')) this.pauseMenu();
    });
  }

  // ================================================================== main menu
  async mainMenu() {
    this.mode = 'menu';
    this.interactor.setScope('menu');
    clearUI();
    this.engine.controls.enabled = false;
    const v = this.shop.views().shop;
    this.engine.setView(v.pos, v.target);
    // slow drift around the shop
    let t = 0;
    if (this._drift) this.engine.updaters.delete(this._drift);
    this._drift = dt => { t += dt * 0.06; this.engine.camera.position.set(Math.sin(t) * 2.4, 1.75, -2.2 + Math.cos(t) * 0.6); this.engine.camera.lookAt(0, 1.1, 1.5); };
    this.engine.updaters.add(this._drift);
    const canContinue = await hasSave();
    mount(h('div', { class: 'screen menu-bg' }, h('div', { class: 'panel title-card' },
      h('h1', {}, 'Made To Order'), h('div', { class: 'sub' }, 'a tailor’s shop for VRoid folk'),
      canContinue ? h('button', { class: 'primary', onclick: () => this.startGame(false) }, 'Continue') : null,
      h('button', { class: canContinue ? '' : 'primary', onclick: async () => { if (canContinue && !(await confirmBox('New game', 'Start over? Your saved shop will be replaced.', 'Start over'))) return; this.startGame(true); } }, 'New shop'),
      h('button', { onclick: () => this.avatarLibrary() }, 'Customers (VRM models)'),
      h('button', { onclick: () => this.templateLibrary() }, 'Clothing templates'),
      h('button', { onclick: () => this.animationLibrary() }, 'Animations (Mixamo)'),
      h('button', { onclick: () => this.settings() }, 'Settings'),
      h('button', { onclick: () => (window.vmto?.quit ? window.vmto.quit() : window.close()) }, 'Quit'))));
  }

  settings() {
    const q = h('select', { onchange: e => this.engine.setQuality(e.target.value) }, ['low', 'medium', 'high'].map(v => h('option', { value: v, selected: this.engine.quality === v }, v)));
    const s = h('select', { onchange: e => { this.shading = e.target.value; localStorage.setItem('vmto.shading', this.shading); } },
      [['pbr', 'Realistic (PBR)'], ['toon', 'Original VRoid toon']].map(([v, l]) => h('option', { value: v, selected: this.shading === v }, l)));
    modal('Settings', h('div', { class: 'col' },
      h('label', {}, 'Graphics quality (low disables ambient occlusion and bloom) '), q,
      h('label', {}, 'Customer shading '), s,
      h('label', {}, h('input', { type: 'checkbox', checked: (localStorage.getItem('vmto.meters') || 'on') === 'on', onchange: e => { localStorage.setItem('vmto.meters', e.target.checked ? 'on' : 'off'); if (this.workshop) this.workshop.drawTicket(); } }), ' Order hints: mark how close your garment is on the order ticket’s scales'),
      h('label', {}, 'Brightness '),
      h('input', { type: 'range', min: 0.5, max: 1.5, step: 0.05, value: +(localStorage.getItem('vmto.brightness') || 1), oninput: e => this.engine.setBrightness(+e.target.value) }),
      h('label', {}, 'Lamp glow (bloom) '),
      h('select', { onchange: e => this.engine.setBloom(e.target.value) }, [['off', 'Off'], ['subtle', 'Subtle'], ['normal', 'Strong']].map(([v, l]) => h('option', { value: v, selected: (localStorage.getItem('vmto.bloom') || 'subtle') === v }, l))),
      h('div', { class: 'muted' }, 'Controls: left-drag orbits the camera in the back room, right-drag pans, wheel zooms. Esc opens the pause menu in the shop.')), { width: 420 });
  }

  // ------------------------------------------------------------------ avatar library
  avatarLibrary() {
    const body = h('div', { class: 'col' });
    const draw = () => {
      body.innerHTML = '';
      body.appendChild(h('p', { class: 'muted' }, 'Customers are generated from the enabled models, with random hair, skin, eye and outfit colours, height and animations. Configure which parts are clothing so the game knows what to take off and replace.'));
      for (const a of this.avatars) {
        body.appendChild(h('div', { class: 'card row' },
          h('input', { type: 'checkbox', checked: a.enabled, onchange: e => { a.enabled = e.target.checked; this.saveAvatarLibrary(); } }),
          h('div', { class: 'grow' }, h('b', {}, a.name), h('div', { class: 'muted' }, a.builtin ? 'built-in' : 'imported', ` · ${Object.keys(a.config.parts || {}).length} parts configured`)),
          h('button', { class: 'small', onclick: () => { m.close(); this.configureAvatar(a); } }, 'Configure parts'),
          a.builtin ? null : h('button', { class: 'small danger', onclick: async () => { if (!(await confirmBox('Remove', `Remove ${a.name}?`, 'Remove'))) return; this.avatars.splice(this.avatars.indexOf(a), 1); await delFile(a.fileKey); this.saveAvatarLibrary(); draw(); } }, 'Remove')));
      }
      body.appendChild(h('button', { class: 'primary', onclick: async () => {
        const files = await pickFiles('.vrm', true);
        for (const f of files) {
          const key = 'vrm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
          const buf = await f.arrayBuffer();
          try { const av = await createAvatar(buf.slice(0)); disposeAvatar(av); } catch (e) { toast(`${f.name}: ${e.message}`, 'bad'); continue; }
          await putFile(key, buf);
          this.avatars.push({ id: key, name: f.name.replace(/\.vrm$/i, ''), fileKey: key, enabled: true, config: {} });
          toast(`Added ${f.name}`, 'good');
        }
        await this.saveAvatarLibrary(); draw();
      } }, '+ Import .vrm files'));
    };
    draw();
    const m = modal('Customers', body, { width: 620 });
  }

  // make the surface under a point matte for a while; returns a function that puts it back
  matteUnder(pos) {
    const rc = new THREE.Raycaster(new THREE.Vector3(pos.x, pos.y + 1.5, pos.z), new THREE.Vector3(0, -1, 0), 0, 3);
    const hit = rc.intersectObject(this.shop.root || this.engine.scene, true).find(h => h.object.isMesh && h.object.material && !h.object.material.isShaderMaterial);
    if (!hit) return () => {};
    const m = hit.object.material, saved = { roughness: m.roughness, metalness: m.metalness, clearcoat: m.clearcoat, envMapIntensity: m.envMapIntensity };
    Object.assign(m, { roughness: Math.max(0.65, m.roughness ?? 0), metalness: Math.min(0.3, m.metalness ?? 0), envMapIntensity: 0.4 });
    if (m.clearcoat !== undefined) m.clearcoat = 0;
    return () => Object.assign(m, saved);
  }

  async configureAvatar(entry) {
    this.mode = 'config';
    clearUI();
    await fade(true);
    if (this._drift) this.engine.updaters.delete(this._drift);
    const avatar = await createAvatar((await this.buffer(entry)).slice(0), entry.config);
    if (!entry.config.keepSkin) await overrideSkin(avatar);
    captureRest(avatar);
    applyShading(avatar, this.shading);
    const vrm = avatar.vrm;
    const anim = new Animator(vrm); anim.add('i', makeIdleClip(vrm, IDLE_STYLES[0])); anim.play('i', 0);
    const u = dt => anim.update(dt);
    this.engine.updaters.add(u);
    // the preview stands on the fitting dais in the back room, in its underwear like a customer
    const bodyPart = avatar.parts.find(p => p.cat === 'body');
    const gender = entry.config.gender === 'male' || entry.config.gender === 'female' ? entry.config.gender : (bodyPart ? detectGender(avatar, bodyPart.mesh) : 'female');
    try { await Customer.prototype.dressUnderwear.call({ avatar, gender, skinCol: null, seed: 7 }); } catch (e) { console.warn('preview underwear failed', e); }
    const pos = this.shop.pt('Dais_Center');
    avatar.root.position.copy(pos);
    avatar.root.rotation.y = 0;
    this.engine.scene.add(avatar.root);
    // the polished brass dais would mirror the model right under its feet: matte it while previewing
    const restoreDais = this.matteUnder(pos);
    const target = new THREE.Vector3(pos.x + 0.35, pos.y + avatar.height * 0.5, pos.z);
    this.engine.setView(new THREE.Vector3(pos.x + 0.75, pos.y + avatar.height * 0.6, pos.z + 2.9), target);
    this.engine.controls.target.copy(target);
    this.engine.controls.enabled = true;
    this.engine.controls.minDistance = 0.5; this.engine.controls.maxDistance = 5;
    const cfg = entry.config.parts || (entry.config.parts = {});
    const items = entry.config.items || (entry.config.items = {});
    const tint = () => {
      // preview: every item gets its own colour so grouping is visible
      const cols = {};
      let n = 0;
      for (const p of avatar.parts) {
        p.item = itemKey(p, entry.config);
        if (!['top', 'bottom', 'dress', 'outer', 'shoes', 'legwear', 'accessory'].includes(p.cat)) continue;
        const col = cols[p.item] || (cols[p.item] = `hsl(${(n++ * 67) % 360}, 60%, 62%)`);
        for (const m of new Set([p.mesh.material, p.mesh.userData.toonMat, p.mesh.userData.pbrMat].filter(Boolean))) {
          if (!m.map) continue;
          const src = m.userData.__srcMap || (m.userData.__srcMap = m.map);
          m.map = tintTexture(src, 'grayscale(1) brightness(1.05)', col);
          if (m.uniforms && m.uniforms.map) m.uniforms.map.value = m.map;
          m.needsUpdate = true;
        }
      }
    };
    let solo = null;
    const refresh = () => { for (const p of avatar.parts) p.mesh.visible = !solo || solo === p || ['body', 'face', 'hair'].includes(p.cat) && solo.cat !== 'body'; };
    const rows = avatar.parts.map(p => {
      const sel = h('select', { onchange: e => { p.cat = e.target.value; cfg[p.id] = p.cat; tint(); } }, CATEGORIES.map(c => h('option', { value: c.id, selected: p.cat === c.id }, c.label)));
      const cur = items[p.id] || 'auto';
      const itemSel = h('select', { title: 'Parts set to the same item always get the same colour', onchange: e => { if (e.target.value === 'auto') delete items[p.id]; else items[p.id] = e.target.value; tint(); } },
        [['auto', 'Item: auto'], ['own', 'Item: on its own'], ...[1, 2, 3, 4, 5, 6, 7, 8].map(i => [String(i), `Item ${i}`])].map(([v, l]) => h('option', { value: v, selected: cur === v }, l)));
      const row = h('tr', { onmouseenter: () => { solo = p; refresh(); }, onmouseleave: () => { solo = null; refresh(); } },
        h('td', { style: { fontSize: '11px', wordBreak: 'break-all' } }, p.material), h('td', {}, sel), h('td', {}, itemSel));
      return row;
    });
    const close = async () => {
      await this.saveAvatarLibrary();
      await fade(true);
      this.engine.updaters.delete(u);
      disposeAvatar(avatar);
      restoreDais();
      this.engine.controls.enabled = false;
      await this.mainMenu();
      await fade(false);
    };
    mount(h('div', { class: 'panel col', style: { position: 'fixed', right: '10px', top: '10px', bottom: '10px', width: '440px' } },
      h('h2', {}, entry.name),
      h('div', { class: 'row' }, h('b', {}, 'Body type'),
        h('select', { onchange: e => { entry.config.gender = e.target.value; } },
          [['auto', 'Auto-detect'], ['female', 'Female (names, bras 80%)'], ['male', 'Male (names, no bras)']].map(([v, l]) => h('option', { value: v, selected: (entry.config.gender || 'auto') === v }, l))),
        h('span', { class: 'muted' }, `detected: ${(() => { const b = avatar.parts.find(p => p.cat === 'body'); return b ? detectGender(avatar, b.mesh) : '?'; })()}`)),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!entry.config.keepSkin, onchange: async e => {
        entry.config.keepSkin = e.target.checked;
        await this.saveAvatarLibrary();
        this.engine.updaters.delete(u); disposeAvatar(avatar); restoreDais();
        this.configureAvatar(entry);
      } }), ' Keep this model’s own skin texture (otherwise the shop’s standard skin is used, tinted per customer)'),
      h('div', { class: 'muted' }, 'Hover a part to show it alone. Set each part’s category: clothing parts are removed for fittings, and a finished garment replaces matching categories (dresses replace tops and bottoms). Parts set to the same item (e.g. a blazer and its collar) always share a colour; the preview colours each item differently.'),
      h('div', { class: 'scroll grow' }, h('table', { class: 'inv' }, rows)),
      h('div', { class: 'row' },
        h('button', { onclick: () => { for (const p of avatar.parts) { p.cat = p.guess; delete cfg[p.id]; delete items[p.id]; } close(); } }, 'Reset to guesses'),
        h('span', { class: 'grow' }),
        h('button', { class: 'primary', onclick: close }, 'Done'))));
    tint();
    await fade(false);
  }

  // ------------------------------------------------------------------ templates
  templateLibrary() {
    const body = h('div', { class: 'col' });
    const draw = () => {
      body.innerHTML = '';
      body.appendChild(h('p', { class: 'muted' }, 'Base templates come from the clothing in VRoid models and are fitted to each customer’s body. Import a .vrm wearing other clothes to add more. A VRoid shape key JSON export adds shape keys to matching clothing.'));
      const t = h('table', { class: 'inv' }, h('tr', {}, h('th', {}, 'Template'), h('th', {}, 'Category'), h('th', {}, 'Pieces'), h('th', {}, 'Shape keys')));
      for (const x of this.templates.list) t.appendChild(h('tr', {}, h('td', {}, x.displayName), h('td', {}, x.category), h('td', {}, x.islandCount), h('td', { class: 'muted' }, x.morphs.length)));
      body.appendChild(t);
      if (this.shapeKeyReports?.length) {
        body.appendChild(h('h3', {}, 'Shape key files'));
        for (const r of this.shapeKeyReports) body.appendChild(h('div', { class: 'muted' }, `${r.name}: ` + r.report.map(x => x.matched ? `${x.part} → ${x.matched} (+${x.keys})` : `${x.part}: no matching clothing`).join('; ')));
      }
      body.appendChild(h('div', { class: 'row' },
        h('button', { class: 'primary', onclick: () => this.importTemplatesFlow().then(draw) }, '+ Import templates (.vrm)'),
        h('button', { onclick: () => this.importShapeKeysFlow().then(draw) }, '+ Import shape keys (.json)')));
    };
    draw();
    modal('Clothing templates', body, { width: 700 });
  }

  // ------------------------------------------------------------------ animations
  animationLibrary() {
    const body = h('div', { class: 'col' });
    const draw = () => {
      body.innerHTML = '';
      body.appendChild(h('p', { class: 'muted' }, 'Customers pick a random walk and idle from the built-in Mixamo set (matched to their body type) plus any clips you add here. Download from mixamo.com as FBX (“With Skin” or “Without Skin”, 30 fps; root motion is removed). In the workroom customers stand with their idle; the 🧍 T-pose button on the dock holds them still.'));
      body.appendChild(h('div', { class: 'card col' }, h('b', {}, 'Built in'),
        h('div', { class: 'muted', style: { fontSize: '12px' } }, BUILTIN_ANIMS.map(a => `${a.file.replace(/([a-z])([A-Z])/g, '$1 $2')} (${a.kind}${a.gender !== 'any' ? ', ' + a.gender : ''}${a.mood ? ', ' + a.mood : ''})`).join(' · '))));
      for (const m of this.mixamo) body.appendChild(h('div', { class: 'card row' }, h('b', { class: 'grow' }, m.name), h('span', { class: 'tag' }, m.kind),
        h('button', { class: 'small danger', onclick: async () => { this.mixamo.splice(this.mixamo.indexOf(m), 1); await delFile(m.key); await putKV('mixamo', this.mixamo); draw(); } }, 'Remove')));
      const add = kind => async () => {
        for (const f of await pickFiles('.fbx', true)) {
          const key = 'fbx_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
          await putFile(key, await f.arrayBuffer());
          this.mixamo.push({ key, name: f.name.replace(/\.fbx$/i, ''), kind });
        }
        await putKV('mixamo', this.mixamo); draw();
      };
      body.appendChild(h('div', { class: 'row' }, h('button', { class: 'primary', onclick: add('walk') }, '+ Walk clips (.fbx)'), h('button', { class: 'primary', onclick: add('idle') }, '+ Idle clips (.fbx)')));
    };
    draw();
    modal('Animations', body, { width: 560 });
  }

  // ================================================================== game
  async startGame(fresh) {
    await fade(true);
    if (this._drift) { this.engine.updaters.delete(this._drift); this._drift = null; }
    this.state = (!fresh && await loadGame()) || newGame();
    if (fresh) await saveGame(this.state);
    this.state.open = false;
    this.shop.setSign(false, false);
    this.enterShop();
    await fade(false);
    if (!fresh && this.state.commission) await this.restoreCommission(this.state.commission);
    if (fresh) modal('Welcome to your shop', h('div', { class: 'col' },
      h('p', {}, 'You’ve just opened a small tailoring shop with a little cheap fabric and $120.'),
      h('p', {}, 'Flip the sign in the window to OPEN to let customers in. Each wants something made — accept, take them to the back room, design the garment on them, cut the pattern pieces from your fabric, sew, dye and decorate, then deliver.'),
      h('p', {}, 'Buy better fabric, thread, dyes and trims from the catalog on the counter. The shop closes at 6 pm; rent is $' + RENT + ' a day.')), { width: 520, buttons: [{ label: 'Let’s sew', class: 'primary' }] });
  }

  enterShop() {
    this.mode = 'shop';
    this.interactor.setScope('shop');
    this.engine.controls.enabled = false;
    const v = this.shop.views().shop;
    this.engine.setView(v.pos, v.target);
    this.buildHUD();
    if (!this._shopTick) {
      this._shopTick = dt => this.shopTick(dt);
      this.engine.updaters.add(this._shopTick);
    }
  }

  buildHUD() {
    clearUI();
    this.hud = {
      day: h('span', { class: 'stat' }), time: h('span', { class: 'stat' }), money: h('span', { class: 'stat money' }), sign: h('span', { class: 'stat' }),
    };
    mount(h('div', { class: 'panel hud-top' }, this.hud.day, this.hud.time, this.hud.money, this.hud.sign));
    mount(h('button', { class: 'menu-knob', title: 'Menu (Esc)', onclick: () => this.pauseMenu() }, '☰'));
    this.hint = mount(h('div', { class: 'panel hint' }, ''));
    // the curtained doorway isn't in view from the counter, so a waiting commission gets a button
    if (this.workshop) mount(h('button', { class: 'primary back-to-work', title: 'Go back to the commission in the back room', onclick: e => { e.currentTarget.remove(); this.workshop.resume(); } }, `🧵 Back to the workroom — ${this.workshop.customer.name} is waiting`));
    this.refreshHUD();
  }

  refreshHUD() {
    if (!this.hud || this.mode !== 'shop') return;
    const st = this.state;
    this.hud.day.textContent = `Day ${st.day}`;
    this.hud.time.textContent = '🕰 ' + clockText(st.minutes);
    this.hud.money.textContent = fmtMoney(st.money);
    this.hud.sign.textContent = st.open ? '● Open' : '○ Closed';
    this.hud.sign.style.color = st.open ? 'var(--good)' : 'var(--bad)';
    this.hint.textContent = this.workshop ? `${this.workshop.customer.name} is waiting in the back room — use the button below (or the curtain) to carry on with the commission.` : this.customer ? (this.reqCard ? `${this.customer.name} slides an order ticket across the counter.` : `${this.customer.name} is coming in…`) : st.open ? 'Waiting for customers… (the catalog and ledger are on the counter)' : st.minutes >= CLOSE_AT ? 'Closing time.' : 'Flip the sign in the window to OPEN to let customers in.';
  }

  toggleSign() {
    const st = this.state;
    if (!st.open && st.minutes >= CLOSE_AT) { toast('It’s past closing time.'); return; }
    st.open = !st.open;
    this.shop.setSign(st.open);
    this.nextCustomerIn = rand(2.5, 6);
    this.refreshHUD();
  }

  advance(minutes) {
    this.state.minutes += minutes;
    if (this.mode === 'shop') this.refreshHUD();
  }

  shopTick(dt) {
    if (this.mode !== 'shop' || !this.state) return;
    const st = this.state;
    // time passes faster while you wait with the sign open
    if (st.open || this.customer) this.advance(dt * (this.customer ? 0.5 : 2));
    if (st.open && st.minutes >= CLOSE_AT) {
      st.open = false; this.shop.setSign(false);
      toast('6 pm — you flip the sign to CLOSED.');
      this.refreshHUD();
    }
    if (!st.open && !this.customer && st.minutes >= CLOSE_AT && !this.dayEnding) this.endDay();
    if (st.open && !this.customer && !this.spawning) {
      this.nextCustomerIn -= dt;
      if (this.nextCustomerIn <= 0) this.spawnCustomer();
    }
    if (this.bubble && this.customer) this.placeBubble();
  }

  async spawnCustomer() {
    const pool = this.avatars.filter(a => a.enabled);
    if (!pool.length) { toast('No customer models are enabled (main menu → Customers).', 'bad'); this.nextCustomerIn = 30; return; }
    this.spawning = true;
    try {
      const entry = pick(pool);
      const mixamo = [];
      for (const m of this.mixamo) { const b = await getFile(m.key); if (b) mixamo.push({ key: m.key, buffer: b, kind: m.kind }); }
      const c = await Customer.create(this.engine, entry, (await this.buffer(entry)).slice(0), { shading: this.shading, mixamo });
      this.customer = c;
      // decide why they've come in now, so someone missing a piece of clothing walks in without it
      const cats = [...new Set(this.templates.list.map(t => t.category))];
      this.pendingRequest = generateRequest(c, cats, this.state.minutes);
      if (this.pendingRequest.scenario === 'missing') c.dress(this.pendingRequest.category);
      const P = n => this.shop.pt(n);
      c.root.position.copy(P('Spawn_Outside'));
      this.refreshHUD();
      await c.walkPath([P('Path_Door_Out')]);
      this.shop.swingDoor(true);
      await new Promise(r => setTimeout(r, 650));
      await c.walkPath([P('Path_Door_In'), P('Path_Counter')]);
      this.shop.swingDoor(false);
      c.faceTo(this.engine.camera.position);
      c.lookAt(this.engine.camera);
      c.setExpression(this.pendingRequest?.mood || 'happy', 0.5);
      this.showRequest();
    } catch (e) {
      console.error(e);
      toast('A customer couldn’t be created: ' + e.message, 'bad');
      if (this.customer) { this.customer.dispose(); this.customer = null; }
      this.nextCustomerIn = 10;
    }
    this.spawning = false;
  }

  showRequest() {
    const c = this.customer;
    const cats = [...new Set(this.templates.list.map(t => t.category))];
    const req = this.pendingRequest || generateRequest(c, cats, this.state.minutes);
    this.pendingRequest = null;
    req.deadline = Math.max(req.deadline, this.state.minutes + req.urgency.hours * 60);
    this.request = req;
    this.bubble = mount(h('div', { class: 'speech' }, h('div', { class: 'who' }, c.name), req.text));
    const stamp = (cls, label, fn) => h('button', { class: 'stamp ' + cls, onclick: e => {
      if (this.reqCard.classList.contains('stamped')) return;
      this.reqCard.classList.add('stamped', cls);
      this.reqCard.querySelector('.stamp-mark').textContent = label;
      setTimeout(fn, 650);
      e.stopPropagation();
    } }, label);
    this.reqCard = mount(h('div', { class: 'ticket order col' },
      h('div', { class: 'tk-head' }, h('b', {}, `Order No. ${String(this.state.stats.customers + 1).padStart(3, '0')}`), h('span', {}, `Day ${this.state.day}`)),
      h('div', { class: 'tk-what' }, `${c.name} — a ${req.noun}`),
      requestMeters(req),
      h('table', { class: 'inv' },
        h('tr', {}, h('td', {}, 'Budget'), h('td', { class: 'money' }, fmtMoney(req.budget))),
        h('tr', {}, h('td', {}, 'Down payment now'), h('td', { class: 'money' }, fmtMoney(req.down))),
        h('tr', {}, h('td', {}, 'Wanted by'), h('td', {}, `${clockText(req.deadline)} (${req.urgency.hours} h)`))),
      h('div', { class: 'stamps' }, stamp('accept', 'ACCEPTED', () => this.accept()), stamp('decline', 'DECLINED', () => this.decline())),
      h('div', { class: 'stamp-mark' })));
    this.placeBubble();
    this.refreshHUD();
    // a customer in a hurry fidgets impatiently at the counter
    if (req.urgency.id === 'rush') c.loadMood('impatient').then(ok => { if (ok && this.customer === c && !this.workshop) { c.idleAnim = 'impatient'; c.anim.play('impatient', 0.5); } });
  }

  placeBubble() {
    const c = this.customer;
    const head = c.avatar.vrm.humanoid.getRawBoneNode('head').getWorldPosition(new THREE.Vector3());
    head.y += 0.25;
    head.project(this.engine.camera);
    const x = (head.x * 0.5 + 0.5) * window.innerWidth, y = (-head.y * 0.5 + 0.5) * window.innerHeight;
    const b = this.bubble;
    // keep clear of the order ticket on the right
    const card = this.reqCard?.getBoundingClientRect();
    const right = card && card.width ? card.left - 12 : window.innerWidth - 10;
    const left = Math.max(10, Math.min(right - b.offsetWidth, x - 40));
    b.style.left = left + 'px';
    b.style.setProperty('--tail', Math.max(16, Math.min(b.offsetWidth - 30, x - left)) + 'px');
    b.style.top = Math.max(60, y - b.offsetHeight - 14) + 'px';
  }

  clearRequestUI() { this.bubble?.remove(); this.reqCard?.remove(); this.bubble = this.reqCard = null; }

  async accept() {
    const c = this.customer, req = this.request;
    this.clearRequestUI();
    this.state.money += req.down;
    this.state.stats.earned += req.down;
    toast(`${c.name} pays a ${fmtMoney(req.down)} down payment.`, 'good');
    this.mode = 'workshop';
    clearUI();
    c.idleAnim = null;
    c.setExpression('happy', 0.3);
    await this.walkToWorkroom(c);
    this.workshop = new Workshop(this, c, req);
    await this.workshop.enter();
  }

  async decline() {
    this.clearRequestUI();
    const c = this.customer;
    c.setExpression('sad', 0.6);
    toast(`${c.name} leaves disappointed.`);
    clearUI(); this.buildHUD();
    await this.walkOut(c);
  }

  // round the end of the counter, through the curtained doorway and up to the dais, with the
  // camera following along instead of waiting in the shop
  async walkToWorkroom(c) {
    const V = (x, z) => new THREE.Vector3(x, 0, z);
    this.shop.openCurtain(true);
    const walking = c.walkPath([V(1.3, -0.15), V(1.65, -1.7), V(3.1, -2.45), V(3.1, -3.55), V(1.75, -3.8), V(0.6, -5.45)]);
    const cam = this.engine.camera, ctl = this.engine.controls;
    const want = new THREE.Vector3(), look = new THREE.Vector3();
    const follow = dt => {
      const p = c.root.position;
      if (p.z > -2.0) want.set(2.45, 1.7, 1.0);
      else if (p.z > -3.3) want.set(3.1, 1.65, -1.35);
      else if (p.x > 1.5) want.set(3.1, 1.6, -3.1);
      else want.set(0.0, 1.45, -3.6);
      look.set(p.x, p.y + 1.1, p.z);
      cam.position.lerp(want, 1 - Math.exp(-dt * 1.8));
      ctl.target.lerp(look, 1 - Math.exp(-dt * 3.5));
      cam.lookAt(ctl.target);
    };
    this.engine.updaters.add(follow);
    await walking;
    this.engine.updaters.delete(follow);
  }

  async walkOut(c) {
    const P = n => this.shop.pt(n);
    await c.walkPath([P('Path_Door_In')]);
    this.shop.swingDoor(true);
    await new Promise(r => setTimeout(r, 650));
    await c.walkPath([P('Path_Door_Out')]);
    this.shop.swingDoor(false);
    await c.walkPath([P('Spawn_Outside')]);
    c.dispose();
    if (this.customer === c) this.customer = null;
    this.nextCustomerIn = rand(3, 8);
    this.refreshHUD();
  }

  // save the shop, with the commission in progress (if any) so Continue picks it up again
  async save() {
    if (!this.state) return;
    try { this.state.commission = this.workshop ? this.workshop.serialize() : null; } catch (e) { console.error('commission not saved', e); }
    await saveGame(this.state);
  }

  async restoreCommission(sc) {
    const entry = this.avatars.find(a => a.id === sc.entryId);
    if (!entry) { toast('The customer model for your saved commission is missing — the commission was dropped.', 'bad'); this.state.commission = null; return; }
    try {
      const mixamo = [];
      for (const m of this.mixamo) { const b = await getFile(m.key); if (b) mixamo.push({ key: m.key, buffer: b, kind: m.kind }); }
      const c = await Customer.create(this.engine, entry, (await this.buffer(entry)).slice(0), { shading: this.shading, mixamo, seed: sc.seed });
      c.name = sc.name || c.name;
      this.customer = c;
      this.request = sc.request;
      this.mode = 'workshop';
      clearUI();
      this.workshop = new Workshop(this, c, sc.request);
      await this.workshop.enter(sc);
      toast(`Back at work on ${c.name}’s commission.`, 'good');
    } catch (e) {
      console.error(e);
      toast('The saved commission couldn’t be restored: ' + e.message, 'bad');
    }
  }

  // save and go back to the title screen; an open commission is kept in the save
  async quitToMenu() {
    await this.save();
    if (this.workshop || this.customer) {
      // a commission or a customer at the counter: the simplest clean slate is a fresh page
      await fade(true);
      location.reload();
      return;
    }
    await fade(true);
    this.mode = 'menu';
    this.state.open = false; this.shop.setSign(false, false);
    await this.mainMenu();
    await fade(false);
  }

  // called by the workshop after delivery / giving up (the screen is faded to black)
  async customerLeaves(c, res) {
    const ws = this.workshop;
    this.workshop = null;
    this.mode = 'shop';
    c.root.rotation.y = Math.PI / 4;
    c.root.position.set(3.1, 0, -2.7);
    c.lookAt(null);
    c.anim.play('idle', 0);
    this.enterShop();
    await this.save();
    await fade(false);
    const mood = res.abandoned || res.stars <= 2 ? 'sad' : res.stars >= 4 ? 'happy' : null;
    if (mood && await c.loadMood(mood)) c.walkAnim = mood;
    const msg = res.abandoned ? `${c.name} leaves empty-handed.` : `${c.name} paid ${fmtMoney(res.pay + res.tip)} more (${res.stars}★).`;
    toast(msg, res.abandoned || res.stars <= 2 ? 'bad' : 'good');
    await c.walkPath([new THREE.Vector3(1.65, 0, -1.7), new THREE.Vector3(1.6, 0, 0.3)]);
    await this.walkOut(c);
    if (ws?.garment) { ws.garment.dispose(); ws.garment = null; }
  }

  async endDay() {
    this.dayEnding = true;
    const st = this.state;
    const today = st.log.filter(l => l.day === st.day);
    st.money -= RENT;
    st.stats.spent += RENT;
    await new Promise(res => modal(`End of day ${st.day}`, h('div', { class: 'col' },
      today.length ? h('table', { class: 'inv' }, today.map(l => h('tr', {}, h('td', {}, l.name), h('td', {}, l.category), h('td', {}, '★'.repeat(Math.max(1, Math.round(l.score / 20)))), h('td', { class: 'money' }, fmtMoney(l.paid))))) : h('p', {}, 'No commissions today.'),
      h('p', {}, `Rent paid: ${fmtMoney(RENT)}. Money: `, h('b', { class: 'money' }, fmtMoney(st.money))),
      st.money < 0 ? h('p', { style: { color: 'var(--bad)' } }, 'You’re in debt! The landlord is patient… for now.') : null),
      { width: 480, onClose: res, buttons: [{ label: 'Sleep — next day', class: 'primary' }] }));
    st.day++; st.minutes = OPEN_AT; st.open = false;
    this.shop.setSign(false, false);
    await this.save();
    toast(`Day ${st.day}. Saved.`, 'good');
    this.dayEnding = false;
    this.refreshHUD();
  }

  showLog() {
    const st = this.state;
    const avg = st.stats.ratings.length ? st.stats.ratings.reduce((a, b) => a + b, 0) / st.stats.ratings.length : 0;
    modal('Ledger', h('div', { class: 'col' },
      h('div', {}, `Customers served: ${st.stats.customers} · average rating ${avg.toFixed(0)}/100 · earned ${fmtMoney(st.stats.earned)} · spent ${fmtMoney(st.stats.spent)}`),
      st.log.length ? h('table', { class: 'inv' }, h('tr', {}, h('th', {}, 'Day'), h('th', {}, 'Customer'), h('th', {}, 'Item'), h('th', {}, 'Score'), h('th', {}, 'Paid')),
        st.log.slice().reverse().map(l => h('tr', {}, h('td', {}, l.day), h('td', {}, l.name), h('td', {}, l.design || l.category), h('td', {}, l.score), h('td', { class: 'money' }, fmtMoney(l.paid))))) : h('p', { class: 'muted' }, 'Nothing yet.')), { width: 620 });
  }

  pauseMenu() {
    const waiting = this.customer && !this.workshop;
    const m = modal('Paused', h('div', { class: 'col' },
      h('button', { onclick: async () => { await this.save(); toast(this.workshop ? 'Saved, with the commission in progress.' : 'Saved.', 'good'); m.close(); } }, 'Save'),
      h('button', { onclick: () => { m.close(); this.settings(); } }, 'Settings'),
      waiting ? h('p', { class: 'muted' }, `${this.customer.name} is at the counter; if you quit now they'll come back another time.`) : null,
      h('button', { onclick: async () => { m.close(); await this.quitToMenu(); } }, this.workshop ? 'Save & return to main menu (keeps the commission)' : 'Save & return to main menu'),
      h('button', { onclick: async () => { m.close(); await this.save(); if (window.vmto?.quit) window.vmto.quit(); else window.close(); } }, 'Save & quit the game')), { width: 340 });
  }
}

try {
  new Game().boot();
} catch (e) {
  console.error(e);
  document.getElementById('ui').innerHTML = '<div class="screen"><div class="panel title-card"><h2>Could not start 3D graphics</h2><p>' + String(e.message).replace(/</g, '&lt;') + '</p><p class="muted">Update your graphics driver, or make sure WebGL 2 is available.</p></div></div>';
}
