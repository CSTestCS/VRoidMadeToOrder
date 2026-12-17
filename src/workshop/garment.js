import * as THREE from 'three';
import { MASK_RES, hologramMaterial } from '../garment/bake.js';
import { extractPieces, maskData, visibleArea, splitPiece } from '../garment/patterns.js';
import { composeGarment, garmentMaterial, disposeMaterial } from '../garment/compose.js';
import { setMorphs } from '../garment/template.js';

// The item being made for the current customer: template + shape keys + mask (design), then
// pattern pieces (cut from fabric), sewing, dyes and decorations.
export class Garment {
  constructor(template, customer) {
    this.template = template;
    this.customer = customer;
    this.morphs = {};
    for (const m of template.morphs) if (m.def) this.morphs[m.name] = m.def;
    this.maskCanvas = document.createElement('canvas');
    this.maskCanvas.width = this.maskCanvas.height = MASK_RES;
    this.mask = new Uint8Array(MASK_RES * MASK_RES).fill(1);
    this.maskTex = new THREE.CanvasTexture(this.maskCanvas);
    this.maskTex.flipY = false;
    this.maskTex.minFilter = THREE.LinearFilter; this.maskTex.generateMipmaps = false;
    this.undo = []; this.redo = [];
    this.pieces = [];
    this.cutLines = [];
    this.decals = [];
    this.stitchDyes = [];
    this.sewn = false;
    this.thread = null;
    this.stage = 'design';
    this.syncMask();
    this.holoMat = hologramMaterial(this.maskTex);
    this.mesh = template.buildMesh(customer.avatar, this.holoMat);
    this.mesh.castShadow = false;
    this.mesh.renderOrder = 10;
    setMorphs(this.mesh, this.morphs);
  }

  // ---------------------------------------------------------------- mask
  syncMask() {
    const ctx = this.maskCanvas.getContext('2d');
    const id = ctx.createImageData(MASK_RES, MASK_RES);
    for (let i = 0; i < this.mask.length; i++) { const v = this.mask[i] ? 255 : 0; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
    ctx.putImageData(id, 0, 0);
    this.maskTex.needsUpdate = true;
    this.onMaskChange && this.onMaskChange();
  }

  pushUndo() { this.undo.push(this.mask.slice()); if (this.undo.length > 40) this.undo.shift(); this.redo.length = 0; }
  doUndo() { if (!this.undo.length) return; this.redo.push(this.mask); this.mask = this.undo.pop(); this.syncMask(); }
  doRedo() { if (!this.redo.length) return; this.undo.push(this.mask); this.mask = this.redo.pop(); this.syncMask(); }

  // coverage: Uint8Array 0..255; op 'cut' | 'restore'
  applyCoverage(cov, op = 'cut', push = true) {
    if (push) this.pushUndo();
    const m = this.mask;
    if (op === 'cut') { for (let i = 0; i < m.length; i++) if (cov[i] > 110) m[i] = 0; }
    else for (let i = 0; i < m.length; i++) if (cov[i] > 110) m[i] = 1;
    this.syncMask();
  }

  resetMask() { this.pushUndo(); this.mask.fill(1); this.syncMask(); }

  loadMaskFromDataURL(url) {
    return new Promise(res => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = c.height = MASK_RES;
        const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, MASK_RES, MASK_RES);
        const d = ctx.getImageData(0, 0, MASK_RES, MASK_RES).data;
        for (let i = 0; i < this.mask.length; i++) this.mask[i] = d[i * 4] > 127 ? 1 : 0;
        this.syncMask(); res();
      };
      img.src = url;
    });
  }

  setMorph(name, v) { this.morphs[name] = v; setMorphs(this.mesh, this.morphs); }

  scales() { return this.template.islandScales(this.morphs); }

  coverage() {
    const s = this.scales();
    return visibleArea(this.template, maskData(this.maskCanvas), s);
  }

  // ---------------------------------------------------------------- pieces
  extractPieces() {
    this.pieces = extractPieces(this.template, this.mask, this.scales());
    this.cutLines = [];
    this.stage = 'cutting';
    return this.pieces;
  }

  split(piece, x1, y1, x2, y2) {
    const parts = splitPiece(piece, x1, y1, x2, y2);
    if (!parts) return null;
    const i = this.pieces.indexOf(piece);
    this.pieces.splice(i, 1, ...parts);
    this.cutLines.push([x1, y1, x2, y2]);
    return parts;
  }

  allCut() { return this.pieces.length > 0 && this.pieces.every(p => p.status === 'cut'); }

  // ---------------------------------------------------------------- appearance
  showHologram() {
    this.mesh.material = this.holoMat;
    this.mesh.castShadow = false;
  }

  refreshMaterial() {
    const anyCut = this.pieces.some(p => p.place && p.status === 'cut');
    if (!anyCut) { this.showHologram(); return null; }
    const maps = composeGarment(this);
    this.maps = maps;
    const old = this.finalMat;
    this.finalMat = garmentMaterial(maps, { sheer: this.sheerFrac > 0.05 });
    this.mesh.material = this.finalMat;
    this.mesh.castShadow = true;
    if (old) disposeMaterial(old);
    return maps;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    disposeMaterial(this.finalMat);
    this.holoMat.dispose();
    this.maskTex.dispose();
  }
}
