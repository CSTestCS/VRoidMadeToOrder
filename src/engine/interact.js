import * as THREE from 'three';

// ---------------------------------------------------------------------------------------------
// Direct manipulation of things in the 3D world: hover glow + a little label that follows the
// cursor, click, press-and-hold, and drag. Objects register a handler; the interactor raycasts
// them every pointer move. Pointer-downs that land on an object never reach the orbit camera.
// ---------------------------------------------------------------------------------------------
export class Interactor {
  constructor(engine) {
    this.engine = engine;
    this.items = new Map(); // object -> handler
    this.ray = new THREE.Raycaster();
    this.hover = null;
    this.active = null;
    this.enabled = true;
    this.tip = document.createElement('div');
    this.tip.className = 'tip3d';
    document.body.appendChild(this.tip);
    const cv = engine.canvas;
    cv.addEventListener('pointerdown', e => this._down(e), true);
    window.addEventListener('pointermove', e => this._move(e));
    window.addEventListener('pointerup', e => this._up(e));
    cv.addEventListener('wheel', e => this._wheel(e), { capture: true, passive: false });
    cv.addEventListener('pointerleave', () => this._setHover(null));
  }

  // handler: { label, sub, scope, cursor, enabled(), onClick(hit,e), onDown(hit,e), onDrag(e,hit), onUp(e), onHold(dt), onWheel(e,hit), glow }
  add(obj, handler) {
    handler.scope = handler.scope || 'any';
    this.items.set(obj, handler);
    obj.traverse(o => { o.userData.__ia = obj; });
    return obj;
  }
  remove(obj) { if (this.hover === obj) this._setHover(null); this.items.delete(obj); }
  clearScope(scope) { for (const [o, h] of [...this.items]) if (h.scope === scope) this.remove(o); }
  setScope(s) { this.scope = s; this._setHover(null); }

  ndc(e) {
    const r = this.engine.canvas.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  pick(e) {
    if (!this.enabled) return null;
    const objs = [];
    for (const [o, h] of this.items) {
      if (h.scope !== 'any' && h.scope !== this.scope) continue;
      if (!o.visible || (h.enabled && !h.enabled())) continue;
      objs.push(o);
    }
    if (!objs.length) return null;
    this.ray.setFromCamera(this.ndc(e), this.engine.camera);
    const hits = this.ray.intersectObjects(objs, true);
    for (const hit of hits) {
      let o = hit.object;
      if (!isVisible(o)) continue;
      const root = o.userData.__ia;
      if (root && this.items.has(root)) return { obj: root, h: this.items.get(root), hit };
    }
    return null;
  }

  _down(e) {
    if (e.button !== 0 || document.querySelector('.modal-wrap')) return;
    const p = this.pick(e);
    if (!p) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    const { obj, h, hit } = p;
    this.active = { obj, h, x: e.clientX, y: e.clientY, moved: false, t0: performance.now() };
    if (h.onDown) h.onDown(hit, e);
    if (h.onHold) {
      let last = performance.now();
      const tick = () => {
        if (!this.active || this.active.obj !== obj) return;
        const now = performance.now();
        h.onHold((now - last) / 1000, e);
        last = now;
        this.active.raf = requestAnimationFrame(tick);
      };
      this.active.raf = requestAnimationFrame(tick);
    }
  }

  _move(e) {
    this.lastEvent = e;
    if (this.active) {
      const a = this.active;
      if (Math.hypot(e.clientX - a.x, e.clientY - a.y) > 4) a.moved = true;
      if (a.h.onDrag) { a.h.onDrag(e, this.pick(e)); }
      if (this.hover === a.obj && (typeof a.h.label === 'function' || typeof a.h.sub === 'function')) this._setHover(a.obj, null);
      this._tipAt(e);
      return;
    }
    if (e.target !== this.engine.canvas) { this._setHover(null); return; }
    const p = this.pick(e);
    this._setHover(p ? p.obj : null, p);
    if (p && p.h.onHover) p.h.onHover(p.hit, e);
    this._tipAt(e);
  }

  _up(e) {
    const a = this.active;
    if (!a) return;
    this.active = null;
    cancelAnimationFrame(a.raf);
    if (a.h.onUp) a.h.onUp(e);
    if (!a.moved && a.h.onClick) {
      const p = this.pick(e);
      if (p && p.obj === a.obj) a.h.onClick(p.hit, e);
    }
  }

  _wheel(e) {
    const p = this.pick(e);
    if (p && p.h.onWheel) { e.preventDefault(); e.stopImmediatePropagation(); p.h.onWheel(e, p.hit); }
  }

  _setHover(obj, p) {
    if (this.hover !== obj) {
      if (this.hover) glow(this.hover, false);
      this.hover = obj;
      if (obj && this.items.get(obj).glow !== false) glow(obj, true);
    }
    const h = obj && this.items.get(obj);
    this.engine.canvas.style.cursor = h ? (h.cursor || 'pointer') : (this.toolCursor || '');
    if (h) {
      const label = typeof h.label === 'function' ? h.label(p && p.hit) : h.label;
      const sub = typeof h.sub === 'function' ? h.sub(p && p.hit) : h.sub;
      if (label) {
        this.tip.innerHTML = '';
        const b = document.createElement('b'); b.textContent = label; this.tip.appendChild(b);
        if (sub) { const s = document.createElement('div'); s.textContent = sub; this.tip.appendChild(s); }
        this.tip.style.display = 'block';
      } else this.tip.style.display = 'none';
    } else this.tip.style.display = 'none';
  }

  clearHover() { this._setHover(null); }

  refreshTip() { if (this.hover && this.lastEvent) this._setHover(this.hover, this.pick(this.lastEvent)); }

  _tipAt(e) { this.tip.style.left = (e.clientX + 16) + 'px'; this.tip.style.top = (e.clientY + 14) + 'px'; }
}

function isVisible(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }

// hover glow: a warm emissive lift on (per-object cloned) materials
function glow(obj, on) {
  obj.traverse(o => {
    if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
    if (!o.material.emissive) return;
    if (!o.userData.__ownMat) { o.material = o.material.clone(); o.userData.__ownMat = true; }
    if (on) { o.userData.__em = o.material.emissive.getHex(); o.userData.__ei = o.material.emissiveIntensity; o.material.emissive.setHex(0x6a4a20); o.material.emissiveIntensity = 0.5; }
    else if (o.userData.__em !== undefined) { o.material.emissive.setHex(o.userData.__em); o.material.emissiveIntensity = o.userData.__ei; }
  });
}

// Small label sprite floating in 3D (canvas texture)
export function labelSprite(text, { size = 0.12, color = '#2b2118', bg = 'rgba(250,244,233,0.92)', font = 'bold 44px Georgia' } = {}) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 40;
  c.width = w; c.height = 72;
  ctx.font = font;
  ctx.fillStyle = bg; roundRect(ctx, 2, 2, w - 4, 68, 16); ctx.fill();
  ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  ctx.fillText(text, w / 2, 38);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true, transparent: true }));
  s.scale.set(size * w / 72, size, 1);
  return s;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
