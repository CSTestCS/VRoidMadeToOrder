import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

// Central renderer: physically based lighting (HDRI image-based light + shadowed key lights),
// AgX tone mapping, ground-truth ambient occlusion and a soft bloom on lamps.
export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    // overall brightness: Settings → Brightness (0.5–1.5 × this)
    this.renderer.toneMappingExposure = 0.85 * +(localStorage.getItem('vmto.brightness') || 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1a1410);
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.05, 200);
    this.camera.position.set(0, 1.6, -2);
    this.clock = new THREE.Clock();
    this.updaters = new Set();
    this.quality = localStorage.getItem('vmto.quality') || 'high';
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enabled = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this._setupComposer();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.paused = false;
    const loop = () => {
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, this.clock.getDelta());
      for (const u of this.updaters) u(dt);
      if (this.controls.enabled) this.controls.update();
      if (!this.paused) this.render();
    };
    loop();
  }

  _setupComposer() {
    const r = this.renderer;
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(r, rt);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.gtao = new GTAOPass(this.scene, this.camera, size.x, size.y);
    this.gtao.blendIntensity = 0.85;
    this.gtao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1.0, scale: 1.0, samples: 12 });
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    this.composer.addPass(this.gtao);
    // tame stray hot pixels (and NaNs) before bloom can spread them into a glare
    this.composer.addPass(new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main() { vec4 c = texture2D(tDiffuse, vUv); if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0); gl_FragColor = vec4(min(c.rgb, vec3(4.0)), c.a); }',
    }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.1, 0.4, 2.6);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.applyQuality();
  }

  applyQuality() {
    const q = this.quality;
    this.gtao.enabled = q !== 'low';
    const b = localStorage.getItem('vmto.bloom') || 'subtle';
    this.bloom.enabled = q !== 'low' && b !== 'off';
    this.bloom.strength = b === 'normal' ? 0.2 : 0.08;
    this.bloom.threshold = b === 'normal' ? 1.6 : 2.6;
    this.renderer.shadowMap.enabled = true;
    this.renderer.setPixelRatio(q === 'high' ? Math.min(window.devicePixelRatio, 2) : 1);
    this.resize();
  }

  setBrightness(v) { localStorage.setItem('vmto.brightness', String(v)); this.renderer.toneMappingExposure = 0.85 * v; }
  setBloom(b) { localStorage.setItem('vmto.bloom', b); this.applyQuality(); }

  setQuality(q) { this.quality = q; localStorage.setItem('vmto.quality', q); this.applyQuality(); }

  resize() {
    const w = window.innerWidth, hh = window.innerHeight;
    this.renderer.setSize(w, hh, false);
    this.camera.aspect = w / hh;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, hh);
    }
  }

  async loadEnvironment(url) {
    const tex = await new HDRLoader().loadAsync(url);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromEquirectangular(tex).texture;
    tex.dispose(); pmrem.dispose();
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.38;
  }

  render() {
    if (this.quality === 'low') this.renderer.render(this.scene, this.camera);
    else this.composer.render();
  }

  // Smoothly move the camera to a pose.
  flyTo(pos, target, dur = 1.0) {
    const p0 = this.camera.position.clone();
    const t0 = this.controls.target.clone();
    const p1 = pos.clone(), t1 = target.clone();
    return new Promise(res => {
      let t = 0;
      const u = dt => {
        t += dt / dur;
        const k = t >= 1 ? 1 : 1 - Math.pow(1 - t, 3);
        this.camera.position.lerpVectors(p0, p1, k);
        this.controls.target.lerpVectors(t0, t1, k);
        this.camera.lookAt(this.controls.target);
        if (t >= 1) { this.updaters.delete(u); res(); }
      };
      this.updaters.add(u);
    });
  }

  setView(pos, target) {
    this.camera.position.copy(pos);
    this.controls.target.copy(target);
    this.camera.lookAt(target);
  }
}
