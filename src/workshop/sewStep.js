import * as THREE from 'three';
import { h, toast } from '../util/dom.js';
import { seamLengthM } from '../garment/patterns.js';
import { threadById, fabricById } from '../game/data.js';
import { threadLabel } from '../game/state.js';

// ---------------------------------------------------------------------------------------------
// The sewing machine. Your thread spools stand on a rack beside it: click one to put it on the
// machine's spool pin. With every piece cut, the stack waits under the needle. Press and hold the
// machine to sew (let go to pause). The seam ripper unpicks everything if you hold it.
// ---------------------------------------------------------------------------------------------
export class SewStep {
  constructor(ws) { this.ws = ws; this.threadId = null; this.progress = 0; this.ripProgress = 0; }
  get g() { return this.ws.garment; }
  get st() { return this.ws.game.state; }

  currentThread() {
    const ts = this.st.threads;
    return ts.find(t => t.id === this.threadId) || ts[0] || null;
  }

  build() {
    const ws = this.ws, lib = ws.game.shop.lib;
    // spool rack
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.3), lib.M_WoodLight);
    rack.position.set(3.3, 0.785, -4.45);
    rack.castShadow = rack.receiveShadow = true;
    ws.props.add(rack);
    this.spools = new THREE.Group();
    ws.props.add(this.spools);
    // the spool on the machine + its thread to the needle
    this.pinSpool = makeSpool(0xffffff);
    this.pinSpool.position.set(2.76, 1.205, -4.4);
    ws.props.add(this.pinSpool);
    this.threadLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(2.76, 1.23, -4.4), new THREE.Vector3(3.02, 1.16, -4.33), new THREE.Vector3(3.06, 0.95, -4.33)]), new THREE.LineBasicMaterial({ color: 0xffffff }));
    ws.props.add(this.threadLine);
    // needle bar + handwheel that move while sewing
    const steel = new THREE.MeshPhysicalMaterial({ color: 0xd0d4d8, metalness: 1, roughness: 0.25 });
    this.needle = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.002, 0.09, 8), steel);
    this.needle.position.set(3.06, 0.885, -4.4);
    ws.props.add(this.needle);
    this.wheel = new THREE.Group();
    const wheelMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.035, 28), lib.M_Brass);
    wheelMesh.rotation.z = Math.PI / 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.012), lib.M_Iron);
    spoke.position.x = -0.02;
    this.wheel.add(wheelMesh, spoke);
    this.wheel.position.set(2.5, 1.08, -4.4);
    ws.props.add(this.wheel);
    // cloth stack under the presser foot
    this.stack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.2), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.85, sheen: 0.5, sheenColor: new THREE.Color(0xffffff) }));
    this.stack.position.set(3.0, 0.795, -4.33);
    this.stack.castShadow = true;
    ws.props.add(this.stack);
    // grab area over the whole machine
    const grab = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.46, 0.3), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    grab.position.set(2.8, 1.0, -4.38);
    ws.props.add(grab);
    ws.ia.add(grab, {
      scope: 'workroom', glow: false, cursor: 'pointer', enabled: () => ws.station === 'machine',
      label: () => this.g && this.g.sewn ? 'Sewn ✓' : 'Sewing machine', sub: () => this.machineSub(),
      onDown: (hit, e) => this.startSew(e), onHold: dt => this.holdSew(dt), onUp: () => this.stopSew(),
    });
    // seam ripper
    const rip = new THREE.Group();
    const hnd = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.08, 10), new THREE.MeshPhysicalMaterial({ color: 0xc02a3a, roughness: 0.35, clearcoat: 0.8 }));
    hnd.rotation.z = Math.PI / 2;
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.003, 0.05, 6), steel);
    tip.rotation.z = Math.PI / 2; tip.position.x = 0.065;
    rip.add(hnd, tip);
    rip.position.set(2.25, 0.785, -4.22); rip.rotation.y = 0.4;
    ws.props.add(rip);
    ws.ia.add(rip, {
      scope: 'workroom', enabled: () => ws.station === 'machine', label: 'Seam ripper',
      sub: () => this.g && this.g.sewn ? 'Hold to unpick every seam (the thread is lost, pieces and dyes are kept)' : 'Nothing is sewn yet',
      onDown: () => { this.ripProgress = 0; }, onHold: dt => this.holdRip(dt), onUp: () => { this.ripProgress = 0; this.ring(null); },
    });
    this._anim = dt => this.animate(dt);
    ws.engine.updaters.add(this._anim);
  }

  dispose() { this.ws.engine.updaters.delete(this._anim); this.stopHum(); this.ring(null); }

  enter() {
    this.ws.customer.anim.play('pose');
    this.refresh();
  }
  exit() { this.stopSew(); }

  machineSub() {
    const g = this.g, t = this.currentThread();
    if (!g || !g.allCut()) return 'Cut every piece first.';
    if (g.sewn) return 'Go back to the dais to decorate, or ring the bell to hand it over.';
    if (!t) return 'No thread — order a spool from the catalog.';
    const need = this.need();
    if (t.length < need) return `Not enough ${threadLabel(t)}: needs ${need.toFixed(0)} m, spool has ${t.length.toFixed(0)} m.`;
    return `Hold to sew with ${threadLabel(t)} (${need.toFixed(0)} m)`;
  }

  need() { return seamLengthM(this.g.template, this.g.pieces, this.g.cutLines) * 2.2 + 1; }

  refresh() {
    const ws = this.ws, st = this.st;
    for (const s of [...this.spools.children]) { ws.ia.remove(s); this.spools.remove(s); }
    const cur = this.currentThread();
    this.threadId = cur ? cur.id : null;
    st.threads.slice(0, 12).forEach((t, i) => {
      const sp = makeSpool(new THREE.Color(t.color).getHex(), Math.min(1, t.length / threadById(t.type).len));
      sp.position.set(3.18 + (i % 4) * 0.08, 0.795, -4.33 - Math.floor(i / 4) * 0.09);
      if (t === cur) sp.visible = false;
      this.spools.add(sp);
      ws.ia.add(sp, {
        scope: 'workroom', enabled: () => ws.station === 'machine',
        label: threadLabel(t), sub: `${t.length.toFixed(0)} m left · ${threadById(t.type).dye > 0.6 ? 'takes dye well' : threadById(t.type).dye > 0.1 ? 'takes dye poorly' : 'won’t take dye'} · click to put it on the machine`,
        onClick: () => { if (this.g?.sewn) { toast('Rip the seams first to change thread.'); } this.threadId = t.id; this.refresh(); toast(`${threadLabel(t)} on the spool pin.`); },
      });
    });
    this.pinSpool.visible = !!cur;
    if (cur) { this.pinSpool.children[1].material.color.set(cur.color); this.threadLine.material.color.set(cur.color); }
    this.threadLine.visible = !!cur;
    const g = this.g;
    this.stack.visible = !!g && g.allCut() && !g.sewn;
    if (this.stack.visible) {
      const p = g.pieces.find(p => p.place) || g.pieces[0];
      this.stack.material.color.set(p.place ? p.place.color : '#ffffff');
      this.stack.scale.y = 0.4 + Math.min(2, g.pieces.length * 0.25);
    }
    // belt: what's threaded + status
    const belt = ws.belt;
    belt.innerHTML = '';
    belt.style.display = '';
    belt.append(
      h('div', { class: 'belt-note' }, cur ? h('span', {}, h('span', { class: 'swatch', style: { background: cur.color } }), ` ${threadLabel(cur)} · ${cur.length.toFixed(0)} m`) : 'No thread on the machine'),
      h('div', { class: 'belt-note' }, g && g.sewn ? '✓ Sewn' : g && g.allCut() ? `Hold the machine to sew · ${this.need().toFixed(0)} m needed` : 'Waiting for cut pieces'));
    ws.hint(this.machineSub());
  }

  // ------------------------------------------------------------------ hold to sew
  startSew(e) {
    this.mouse = e;
    const g = this.g, t = this.currentThread();
    this.sewing = false;
    if (!g || !g.allCut() || g.sewn) { toast(this.machineSub()); return; }
    if (!t) { toast('No thread on the machine.', 'bad'); return; }
    if (t.length < this.need()) { toast(this.machineSub(), 'bad'); return; }
    this.sewing = true;
    this.duration = Math.min(5, Math.max(1.6, this.need() / 12));
    this.startHum();
  }

  holdSew(dt) {
    if (!this.sewing) return;
    this.progress += dt / this.duration;
    this.ring(this.progress, 'Sewing…');
    if (this.progress >= 1) { this.sewing = false; this.stopHum(); this.ring(null); this.progress = 0; this.sew(); }
  }

  stopSew() { if (this.sewing) toast('Paused — hold again to keep sewing.'); this.sewing = false; this.stopHum(); this.ring(null); }

  sew() {
    const t = this.currentThread();
    const need = this.need();
    t.length -= need;
    if (t.length <= 0.5) this.st.threads.splice(this.st.threads.indexOf(t), 1);
    const g = this.g;
    g.sewn = true; g.thread = { type: t.type, color: t.color }; g.stitchDyes = [];
    this.ws.spend(20 + need * 1.5);
    this.ws.busy('Pressing seams…', () => {
      g.refreshMaterial();
      toast('Sewn together! Decorate it on the dais, dye it, or ring the bell.', 'good');
      this.refresh(); this.ws.drawDock();
    });
  }

  holdRip(dt) {
    const g = this.g;
    if (!g || !g.sewn) return;
    this.ripProgress += dt / 1.4;
    this.ring(this.ripProgress, 'Unpicking…');
    if (this.ripProgress >= 1) {
      this.ripProgress = 0; this.ring(null);
      g.sewn = false; g.thread = null; g.stitchDyes = [];
      this.ws.spend(15);
      this.ws.busy('Unpicking…', () => { g.refreshMaterial(); this.refresh(); this.ws.drawDock(); toast('Seams ripped. The pieces are ready to sew again.'); });
    }
  }

  ring(p, label) {
    if (p === null) { this.ringEl?.remove(); this.ringEl = null; return; }
    if (!this.ringEl) { this.ringEl = h('div', { class: 'holdring' }, h('span')); document.body.appendChild(this.ringEl); }
    const e = this.ws.ia.lastEvent;
    if (e) { this.ringEl.style.left = e.clientX + 'px'; this.ringEl.style.top = e.clientY + 'px'; }
    this.ringEl.style.setProperty('--p', Math.min(1, p));
    this.ringEl.firstChild.textContent = label;
  }

  animate(dt) {
    if (this.sewing) {
      this.t = (this.t || 0) + dt;
      this.needle.position.y = 0.885 + Math.sin(this.t * 40) * 0.012;
      this.wheel.rotation.x -= dt * 25;
      this.stack.position.x = 3.0 - (this.progress % 0.25) * 0.2;
    }
  }

  // ------------------------------------------------------------------ hum
  startHum() {
    try {
      this.actx = this.actx || new AudioContext();
      const a = this.actx, o = a.createOscillator(), lfo = a.createOscillator(), lg = a.createGain(), g = a.createGain(), f = a.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = 70; lfo.frequency.value = 20; lg.gain.value = 0.06;
      f.type = 'lowpass'; f.frequency.value = 600; g.gain.value = 0.05;
      lfo.connect(lg).connect(g.gain);
      o.connect(f).connect(g).connect(a.destination);
      o.start(); lfo.start();
      this.hum = [o, lfo];
    } catch (e) { /* no audio */ }
  }
  stopHum() { if (this.hum) { for (const o of this.hum) try { o.stop(); } catch (e) { /* */ } this.hum = null; } }
}

function makeSpool(color, fill = 1) {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xc9a46a, roughness: 0.7 });
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.006, 16), wood);
  top.position.y = 0.052;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.012 + 0.009 * fill, 0.012 + 0.009 * fill, 0.046, 16), new THREE.MeshPhysicalMaterial({ color, roughness: 0.6, sheen: 1, sheenColor: new THREE.Color(0xffffff) }));
  body.position.y = 0.027;
  const bot = top.clone(); bot.position.y = 0.003;
  g.add(top, body, bot);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export { fabricById };
