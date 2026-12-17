import * as THREE from 'three';

// =============================================================================================
// UV-space baking on the GPU. The garment (skinned + morphed, as currently posed on the customer)
// is rasterised into its own UV layout; every texel learns its posed world position and screen
// position, so 3D tools (brush, screen lasso, cut plane, bone regions) can be turned into edits
// of the 2D mask that drives both the hologram and the pattern pieces.
// =============================================================================================

export const MASK_RES = 1024;

const VERT_COMMON = /* glsl */`
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>
  attribute float aSel;
  uniform mat4 uCamView;
  uniform mat4 uCamProj;
  varying vec3 vWorld;
  varying vec4 vClip;
  varying float vViewZ;
  varying float vSel;
  void skinnedWorld() {
    #include <morphinstance_vertex>
    #include <skinbase_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    vec4 wp = modelMatrix * vec4(transformed, 1.0);
    vWorld = wp.xyz;
    vec4 vp = uCamView * wp;
    vViewZ = -vp.z;
    vClip = uCamProj * vp;
    vSel = aSel;
  }
`;

const BAKE_VERT = VERT_COMMON + /* glsl */`
  void main() {
    skinnedWorld();
    gl_Position = vec4(uv.x * 2.0 - 1.0, uv.y * 2.0 - 1.0, 0.0, 1.0);
  }
`;

const DEPTH_VERT = VERT_COMMON + /* glsl */`
  void main() {
    skinnedWorld();
    gl_Position = vClip;
  }
`;
const DEPTH_FRAG = /* glsl */`
  varying float vViewZ;
  void main() { gl_FragColor = vec4(vViewZ, 0.0, 0.0, 1.0); }
`;

const BAKE_FRAG = /* glsl */`
  uniform int uMode;          // 0 sphere, 1 lasso, 2 plane, 3 selection attribute, 4 plane ∩ selection
  uniform vec3 uCenter; uniform float uRadius; uniform float uSoft;
  uniform vec3 uPlaneP; uniform vec3 uPlaneN;
  uniform sampler2D uLasso; uniform sampler2D uDepth; uniform int uFrontOnly;
  uniform float uSelThreshold;
  varying vec3 vWorld; varying vec4 vClip; varying float vViewZ; varying float vSel;
  void main() {
    float c = 0.0;
    if (uMode == 0) {
      float d = distance(vWorld, uCenter);
      c = 1.0 - smoothstep(uRadius * (1.0 - uSoft), uRadius, d);
    } else if (uMode == 1) {
      vec2 s = vClip.xy / vClip.w * 0.5 + 0.5;
      if (vClip.w > 0.0 && s.x >= 0.0 && s.x <= 1.0 && s.y >= 0.0 && s.y <= 1.0) {
        c = texture2D(uLasso, s).r;
        if (uFrontOnly == 1) {
          float front = texture2D(uDepth, s).r;
          if (vViewZ > front + 0.025) c = 0.0;
        }
      }
    } else if (uMode == 2) {
      c = dot(vWorld - uPlaneP, uPlaneN) > 0.0 ? 1.0 : 0.0;
    } else if (uMode == 3) {
      c = vSel > uSelThreshold ? 1.0 : 0.0;
    } else {
      // plane restricted to a vertex selection (e.g. sleeves shortened perpendicular to the arm)
      c = (dot(vWorld - uPlaneP, uPlaneN) > 0.0 && vSel > uSelThreshold) ? 1.0 : 0.0;
    }
    gl_FragColor = vec4(c, c, c, 1.0);
  }
`;

export class UVBaker {
  constructor(renderer) {
    this.renderer = renderer;
    this.rt = new THREE.WebGLRenderTarget(MASK_RES, MASK_RES, { type: THREE.UnsignedByteType, depthBuffer: false });
    this.depthRT = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const uniforms = {
      uMode: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uRadius: { value: 0.05 }, uSoft: { value: 0.3 },
      uPlaneP: { value: new THREE.Vector3() }, uPlaneN: { value: new THREE.Vector3(0, 1, 0) },
      uLasso: { value: null }, uDepth: { value: this.depthRT.texture }, uFrontOnly: { value: 1 }, uSelThreshold: { value: 0.5 },
      uCamView: { value: new THREE.Matrix4() }, uCamProj: { value: new THREE.Matrix4() },
    };
    this.uniforms = uniforms;
    this.mat = new THREE.ShaderMaterial({
      uniforms, vertexShader: BAKE_VERT, fragmentShader: BAKE_FRAG, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.depthMat = new THREE.ShaderMaterial({ uniforms, vertexShader: DEPTH_VERT, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide });
    this.pixels = new Uint8Array(MASK_RES * MASK_RES * 4);
  }

  // Render just this mesh (in place: keeps its world matrix, skeleton and morphs) into a target.
  _withMesh(mesh, material, rt, clearColor) {
    const r = this.renderer;
    const prevMat = mesh.material, prevVis = mesh.visible, prevRT = r.getRenderTarget();
    const prevClear = r.getClearColor(new THREE.Color()), prevAlpha = r.getClearAlpha(), prevAuto = r.autoClear;
    mesh.material = material; mesh.visible = true;
    r.setRenderTarget(rt); r.setClearColor(clearColor, 1); r.autoClear = true;
    const s = this.scene;
    s.matrixWorldAutoUpdate = false;
    s.children = [mesh];
    r.render(s, this._camFor(rt));
    s.children = [];
    mesh.material = prevMat; mesh.visible = prevVis;
    r.setRenderTarget(prevRT); r.setClearColor(prevClear, prevAlpha); r.autoClear = prevAuto;
  }

  _camFor(rt) { return rt === this.depthRT ? this.viewCam : this.cam; }

  // Render the front-most depth of the garment from the given camera (for "front surface only").
  renderDepth(mesh, camera) {
    this.viewCam = camera;
    this.uniforms.uCamView.value.copy(camera.matrixWorldInverse);
    this.uniforms.uCamProj.value.copy(camera.projectionMatrix);
    this._withMesh(mesh, this.depthMat, this.depthRT, new THREE.Color(1e4, 0, 0));
  }

  // Returns Uint8Array coverage (MASK_RES²), 0..255, dilated by `dilate` texels.
  bake(mesh, mode, params, camera) {
    const u = this.uniforms;
    u.uMode.value = { sphere: 0, lasso: 1, plane: 2, select: 3, planeSel: 4 }[mode];
    if (camera) { camera.updateMatrixWorld(); u.uCamView.value.copy(camera.matrixWorldInverse); u.uCamProj.value.copy(camera.projectionMatrix); }
    if (mode === 'sphere') { u.uCenter.value.copy(params.center); u.uRadius.value = params.radius; u.uSoft.value = params.soft ?? 0.3; }
    if (mode === 'plane' || mode === 'planeSel') { u.uPlaneP.value.copy(params.point); u.uPlaneN.value.copy(params.normal).normalize(); }
    if (mode === 'lasso') {
      u.uLasso.value = params.texture; u.uFrontOnly.value = params.frontOnly ? 1 : 0;
      if (params.frontOnly) this.renderDepth(mesh, camera);
    }
    if (mode === 'select' || mode === 'planeSel') {
      mesh.geometry.setAttribute('aSel', new THREE.BufferAttribute(params.values, 1));
      u.uSelThreshold.value = params.threshold ?? 0.5;
    } else if (!mesh.geometry.attributes.aSel) {
      mesh.geometry.setAttribute('aSel', new THREE.BufferAttribute(new Float32Array(mesh.geometry.attributes.position.count), 1));
    }
    this._withMesh(mesh, this.mat, this.rt, new THREE.Color(0, 0, 0));
    this.renderer.readRenderTargetPixels(this.rt, 0, 0, MASK_RES, MASK_RES, this.pixels);
    const out = new Uint8Array(MASK_RES * MASK_RES);
    for (let i = 0; i < out.length; i++) out[i] = this.pixels[i * 4];
    return dilate(out, MASK_RES, params.dilate ?? 2);
  }
}

export function dilate(a, res, n) {
  let cur = a;
  for (let k = 0; k < n; k++) {
    const nx = new Uint8Array(cur);
    for (let y = 1; y < res - 1; y++) for (let x = 1; x < res - 1; x++) {
      const i = y * res + x;
      if (cur[i]) continue;
      const m = Math.max(cur[i - 1], cur[i + 1], cur[i - res], cur[i + res]);
      if (m) nx[i] = m;
    }
    cur = nx;
  }
  return cur;
}

// ------------------------------------------------------------------ hologram material
export function hologramMaterial(maskTexture) {
  return new THREE.ShaderMaterial({
    uniforms: { uMask: { value: maskTexture }, uTime: { value: 0 }, uColor: { value: new THREE.Color(0x5ee7ff) }, uShowCut: { value: 1 }, uOpacity: { value: +(localStorage.getItem('vmto.holo') || 1) } },
    vertexShader: /* glsl */`
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      varying vec2 vUv; varying vec3 vN; varying vec3 vView; varying float vY;
      void main() {
        vUv = uv;
        #include <morphinstance_vertex>
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
        vN = normalize(normalMatrix * objectNormal);
        vView = -mv.xyz;
        vY = (modelMatrix * vec4(transformed, 1.0)).y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uMask; uniform float uTime; uniform vec3 uColor; uniform float uShowCut; uniform float uOpacity;
      varying vec2 vUv; varying vec3 vN; varying vec3 vView; varying float vY;
      void main() {
        float m = texture2D(uMask, vUv).r;
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vView))), 2.0);
        float scan = 0.5 + 0.5 * sin(vY * 220.0 - uTime * 4.0);
        float grid = step(0.96, fract(vUv.x * 64.0)) + step(0.96, fract(vUv.y * 64.0));
        if (m < 0.5) {
          if (uShowCut < 0.5) discard;
          gl_FragColor = vec4(1.0, 0.25, 0.3, 0.06 + 0.05 * grid);
          return;
        }
        float a = 0.14 + 0.42 * fres + 0.05 * scan + 0.12 * min(grid, 1.0);
        gl_FragColor = vec4(uColor * (0.45 + 0.35 * fres) + vec3(0.08) * scan, clamp(a * uOpacity, 0.0, 0.97));
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
  });
}
