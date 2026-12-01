import * as THREE from 'three';
import { D2R, KPU, R, vec } from './geo';
import { cityVector, HIT_KM, type Sim, type SimEvent } from './sim';
import { EarthTiles } from './tiles';
import { PoiOverlay } from './poi';

const base = import.meta.env.BASE_URL;

function glowTex(r: number, g: number, b: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.2, `rgba(${r},${g},${b},0.9)`);
  gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = gr;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const M = (c: number, o: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.05, ...o });

interface Deer { g: THREE.Group; legs: THREE.Group[]; phase: number; pair: number; baseX: number }
interface Gift { b: THREE.Group; vel: THREE.Vector3 }

const UPY = new THREE.Vector3(0, 1, 0);

/**
 * The 3D window: a moonlit Earth, the sleigh seen from behind, the target beacon and falling gifts.
 *
 * It is drawn in two layers with the same camera, so HTML can sit between them:
 * the globe (Earth, stars, drop zone, gifts) at the bottom, then the OpenBridge POI layer,
 * then the sleigh, reindeer and snow on a transparent canvas on top.
 */
export class SkyScene {
  private renderer: THREE.WebGLRenderer;
  private topRenderer: THREE.WebGLRenderer;
  /** The globe: Earth, stars, drop zone and falling gifts. */
  private scene = new THREE.Scene();
  /** Drawn above the POIs: the sleigh, the team and the snow around the camera. */
  private top = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(52, 1, 0.005, 9000);
  private sleigh = new THREE.Group();
  private inner = new THREE.Group();
  private team = new THREE.Group();
  private deer: Deer[] = [];
  private reinGeo = new THREE.BufferGeometry();
  private beacon = new THREE.Group();
  private snowGeo = new THREE.BufferGeometry();
  private gifts: Gift[] = [];
  private pois: PoiOverlay | null;
  /** Corners of the box around the sleigh and team, in the frame of the inner (banking) group. */
  private sleighBox: THREE.Vector3[] = [];
  private tmp = new THREE.Vector3();
  private camUp = new THREE.Vector3();
  private camInit = false;
  private camLag = 0;
  private goldGlow = glowTex(255, 200, 90);
  private ro: ResizeObserver;
  private tiles: EarthTiles | null = null;
  private reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  static readonly SNOW = 900;

  constructor(canvas: HTMLCanvasElement, topCanvas: HTMLCanvasElement, private host: HTMLElement, poiLayers?: [HTMLElement, HTMLElement, HTMLElement]) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
    this.topRenderer = new THREE.WebGLRenderer({ canvas: topCanvas, antialias: true, alpha: true, premultipliedAlpha: true });
    this.topRenderer.setClearColor(0x000000, 0);
    for (const r of [this.renderer, this.topRenderer]) {
      r.setPixelRatio(Math.min(devicePixelRatio, 2));
      r.outputColorSpace = THREE.SRGBColorSpace;
    }
    this.pois = poiLayers ? new PoiOverlay(...poiLayers) : null;
    const { scene, top } = this;
    scene.background = new THREE.Color(0x02050d);
    scene.fog = new THREE.FogExp2(0x2c4a80, 0.0075);
    top.fog = new THREE.FogExp2(0x2c4a80, 0.0075);
    top.add(this.camera); // the snow hangs on the camera
    // the same moonlight in both layers
    for (const sc of [scene, top]) {
      sc.add(new THREE.HemisphereLight(0x9fb7ff, 0x0c1426, 0.9));
      const moon = new THREE.DirectionalLight(0xc8d8ff, 1.4);
      moon.position.copy(vec(20, -40).multiplyScalar(5000));
      sc.add(moon);
    }

    this.buildEarth();
    this.buildStars();
    this.buildBeacon();
    this.buildSleigh();
    this.buildSnow();
    this.measureSleigh();

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
  }

  dispose() {
    this.ro.disconnect();
    this.pois?.dispose();
    this.renderer.dispose();
    this.topRenderer.dispose();
  }

  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.topRenderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private buildEarth() {
    const loader = new THREE.TextureLoader();
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    const prep = (t: THREE.Texture, color: boolean) => {
      t.anisotropy = aniso;
      if (color) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const tex = (url: string, color = true, onLoad?: (t: THREE.Texture) => void) =>
      prep(loader.load(base + url, onLoad), color);
    // NASA Blue Marble (December, with snow). A small 2k image comes first so the globe shows at once,
    // then the sharp one replaces it: 8k where the GPU and memory allow it, 4k elsewhere.
    const gl = this.renderer.capabilities;
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const big = gl.maxTextureSize >= 16384 && !coarse;
    const mat = new THREE.MeshStandardMaterial({
      normalScale: new THREE.Vector2(1.4, 1.4), roughness: 1, metalness: 0,
      emissive: 0x000000, emissiveIntensity: 1.5   // white once the lights map is there
    });
    const upgrade = (key: 'map' | 'emissiveMap', url: string) =>
      loader.load(base + url, t => {
        const old = mat[key];
        mat[key] = prep(t, true);
        old?.dispose();
      });
    mat.map = tex('tex/earth-2k.jpg', true, () => {
      mat.emissiveMap = tex('tex/lights.jpg', true, () => {
        mat.emissive.set(0xffffff);
        mat.normalMap = tex('tex/normal.jpg', false);
        mat.roughnessMap = tex('tex/rough.jpg', false);
        mat.needsUpdate = true;
        upgrade('map', big ? 'tex/earth-8k.jpg' : 'tex/earth.jpg');
        if (big) upgrade('emissiveMap', 'tex/lights-8k.jpg');
      });
      mat.needsUpdate = true;
    });
    const earth = new THREE.Mesh(new THREE.SphereGeometry(R, 384, 192), mat);
    this.scene.add(earth);
    this.tiles = new EarthTiles(this.scene, mat, base + 'tiles/', aniso, coarse);
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(R * 1.03, 96, 48),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
        vertexShader: 'varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vP = mv.xyz; gl_Position = projectionMatrix*mv; }',
        fragmentShader: 'varying vec3 vN; varying vec3 vP; void main(){ float f = pow(clamp(1.0 - abs(dot(normalize(-vP), vN)), 0.0, 1.0), 3.0); gl_FragColor = vec4(0.35,0.55,1.0,1.0)*f*0.9; }'
      })
    );
    this.scene.add(atmo);
  }

  private buildStars() {
    const n = 5000, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(7000);
      pos.set([v.x, v.y, v.z], i * 3);
      const b = 0.5 + Math.random() * 0.5;
      col.set([b, b, b * (0.9 + Math.random() * 0.2)], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, fog: false })));
  }

  private buildBeacon() {
    const b = this.beacon, ringR = HIT_KM / KPU;
    const ring = new THREE.Mesh(new THREE.RingGeometry(ringR * 0.93, ringR, 96),
      new THREE.MeshBasicMaterial({ color: 0xffc85a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    ring.position.y = 0.3; ring.rotation.x = -Math.PI / 2; b.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(ringR * 0.93, 96),
      new THREE.MeshBasicMaterial({ color: 0xffc85a, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    disc.position.y = 0.28; disc.rotation.x = -Math.PI / 2; b.add(disc);
    this.scene.add(b);
  }

  private measureSleigh() {
    this.sleigh.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(this.sleigh);
    b.expandByScalar(0.03); // room for the gallop and the swing of the team
    // kept in the frame of the inner group, so the box banks and pitches with the sleigh
    const toInner = this.inner.matrixWorld.clone().invert();
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z])
      this.sleighBox.push(new THREE.Vector3(x, y, z).applyMatrix4(toInner));
  }

  /** Top of the sleigh and team on screen, in px from the top of the view. */
  private sleighTop(h: number) {
    let top = Infinity;
    for (const c of this.sleighBox) {
      const v = this.tmp.copy(c).applyMatrix4(this.inner.matrixWorld).project(this.camera);
      if (v.z < 1) top = Math.min(top, (1 - v.y) / 2 * h);
    }
    return top;
  }

  private buildSleigh() {
    const red = M(0xc21a26, { roughness: 0.4 }), gold = M(0xe0b04a, { metalness: 0.8, roughness: 0.3 }), white = M(0xf3f3f3, { roughness: 0.9 }),
      skin = M(0xf0c4a0), black = M(0x151515);
    const { sleigh, inner } = this;
    sleigh.add(inner);
    this.top.add(sleigh);
    inner.scale.setScalar(0.2);

    const sh = new THREE.Shape();
    sh.moveTo(-1.0, 0.35); sh.lineTo(1.0, 0.35); sh.quadraticCurveTo(1.3, 0.35, 1.22, 1.15);
    sh.quadraticCurveTo(1.18, 1.5, 0.88, 1.35); sh.lineTo(0.75, 0.92); sh.lineTo(-0.55, 0.82);
    sh.quadraticCurveTo(-0.95, 0.82, -1.05, 1.08); sh.quadraticCurveTo(-1.2, 1.25, -1.3, 0.98); sh.quadraticCurveTo(-1.25, 0.35, -1.0, 0.35);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 1.1, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 3, curveSegments: 20 });
    g.rotateY(-Math.PI / 2); g.translate(0.55, 0, 0);
    inner.add(new THREE.Mesh(g, red));
    for (const x of [-0.6, 0.6]) {
      const rim = new THREE.CatmullRomCurve3([[-1.3, 0.98], [-1.05, 1.1], [-0.55, 0.84], [0.75, 0.94], [0.9, 1.36], [1.2, 1.18]].map(([z, y]) => new THREE.Vector3(x, y, z)));
      inner.add(new THREE.Mesh(new THREE.TubeGeometry(rim, 40, 0.035, 8), gold));
      const run = new THREE.CatmullRomCurve3([[1.2, 0.05], [0.4, 0.0], [-1.1, 0.0], [-1.55, 0.12], [-1.75, 0.45], [-1.55, 0.62]].map(([z, y]) => new THREE.Vector3(x * 0.85, y, z)));
      inner.add(new THREE.Mesh(new THREE.TubeGeometry(run, 40, 0.05, 8), gold));
      for (const z of [-0.7, 0.0, 0.7]) {
        const s = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.36), gold);
        s.position.set(x * 0.85, 0.18, z); inner.add(s);
      }
    }
    // Santa
    const santa = new THREE.Group(); santa.position.set(0, 0.9, 0.25); inner.add(santa);
    const add = (m: THREE.Mesh, p: [number, number, number], parent: THREE.Object3D = santa) => { m.position.set(...p); parent.add(m); return m; };
    add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), red), [0, 0.42, 0]).scale.set(0.95, 1.05, 0.85);
    add(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 10, 28), white), [0, 0.05, 0]).rotation.x = Math.PI / 2;
    add(new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.05, 8, 28), black), [0, 0.38, 0]).rotation.x = Math.PI / 2;
    add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 14), skin), [0, 1.02, 0]);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), white), [0, 0.88, -0.1]).scale.set(1, 1.1, 0.8);
    add(new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 20), red), [0, 1.36, 0.06]).rotation.x = 0.45;
    add(new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.06, 8, 24), white), [0, 1.15, 0]).rotation.x = Math.PI / 2;
    add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), white), [0, 1.55, 0.24]);
    for (const x of [-0.42, 0.42]) {
      const arm = add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.6, 10), red), [x, 0.55, -0.25]);
      arm.rotation.x = 1.1; arm.rotation.z = -x * 0.4;
      add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), black), [x * 0.8, 0.42, -0.5]);
    }
    // sack with gifts
    add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), M(0x8a6a44, { roughness: 1 })), [0, 1.35, 0.95], inner).scale.set(1, 1.1, 0.9);
    const gc = [0x2f9e5b, 0x2f6ad1, 0xe0b04a, 0xc21a26, 0xf3f3f3];
    ([[-0.2, 1.85, 0.9, 0.28], [0.18, 1.9, 1.0, 0.24], [0.0, 1.95, 0.75, 0.2], [0.3, 1.7, 0.7, 0.22], [-0.32, 1.68, 1.1, 0.2]] as const).forEach(([x, y, z, s], i) => {
      add(new THREE.Mesh(new THREE.BoxGeometry(s, s, s), M(gc[i])), [x, y, z], inner).rotation.set(i, i * 0.7, 0.3 * i);
    });
    const lamp = new THREE.PointLight(0xffd59a, 3, 2.5, 1.2); lamp.position.set(0, 0.6, -0.2); sleigh.add(lamp);
    const fill = new THREE.PointLight(0xbfd0ff, 1.5, 3, 1.2); fill.position.set(0, 0.5, 0.9); sleigh.add(fill);

    // reindeer: four pairs and Rudolf in front
    this.team.position.set(0, 1.25, -2.3);
    this.team.scale.setScalar(1.15);
    inner.add(this.team);
    let idx = 0;
    for (let pair = 0; pair < 4; pair++) {
      for (const x of [-0.48, 0.48]) {
        const d = this.makeDeer(false);
        d.g.position.set(x, 0, -pair * 1.05);
        Object.assign(d, { phase: idx++ * 0.7, pair: pair + 1, baseX: x });
        this.team.add(d.g); this.deer.push(d);
      }
    }
    const r = this.makeDeer(true);
    r.g.position.set(0, 0.1, -4.25);
    Object.assign(r, { phase: 3.3, pair: 0, baseX: 0 });
    this.team.add(r.g); this.deer.push(r);
    this.reinGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.deer.length * 2 * 6), 3));
    inner.add(new THREE.LineSegments(this.reinGeo, new THREE.LineBasicMaterial({ color: 0xe0b04a })));
  }

  private makeDeer(isRudolf: boolean): Deer {
    const brown = M(0x8a5a33), tan = M(0xcfa77a), dark = M(0x2a1a10), white = M(0xf3f3f3), black = M(0x151515);
    const g = new THREE.Group(), legs: THREE.Group[] = [];
    const add = (m: THREE.Mesh, p: [number, number, number], parent: THREE.Object3D = g) => { m.position.set(...p); parent.add(m); return m; };
    add(new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.45, 6, 12), brown), [0, 0.55, 0]).rotation.x = Math.PI / 2;
    add(new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.3, 4, 10), tan), [0, 0.47, 0]).rotation.x = Math.PI / 2;
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.38, 10), brown), [0, 0.78, -0.33]).rotation.x = -0.6;
    add(new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), brown), [0, 0.95, -0.5]).scale.set(0.9, 0.9, 1.5);
    const nose = add(new THREE.Mesh(new THREE.SphereGeometry(isRudolf ? 0.06 : 0.035, 12, 8),
      isRudolf ? M(0xff2a1a, { emissive: 0xff2010, emissiveIntensity: 3 }) : black), [0, 0.93, -0.66]);
    for (const s of [-1, 1]) {
      const a = new THREE.Group(); a.position.set(0.06 * s, 1.03, -0.45); a.rotation.z = -0.5 * s; a.rotation.x = 0.3; g.add(a);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.3, 6), tan), [0, 0.15, 0], a);
      for (const [y, r] of [[0.12, 0.9], [0.22, 0.7]]) {
        const t = add(new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.013, 0.13, 5), tan), [0.04 * s, y, -0.03], a);
        t.rotation.z = r * s; t.rotation.x = -0.3;
      }
      add(new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 6), brown), [0.09 * s, 1.0, -0.42]).rotation.z = -1.2 * s;
    }
    add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), white), [0, 0.62, 0.36]);
    for (const [x, z] of [[-0.09, -0.18], [0.09, -0.18], [-0.09, 0.2], [0.09, 0.2]]) {
      const hip = new THREE.Group(); hip.position.set(x, 0.5, z); g.add(hip);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.022, 0.42, 6), brown), [0, -0.21, 0], hip);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 6), dark), [0, -0.43, 0], hip);
      legs.push(hip);
    }
    if (isRudolf) {
      const l = new THREE.PointLight(0xff3020, 1.5, 2.5, 1.5); l.position.set(0, 0.93, -0.8); g.add(l);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(255, 60, 40), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      glow.position.copy(nose.position); glow.scale.set(0.5, 0.5, 1); g.add(glow);
    }
    return { g, legs, phase: 0, pair: 0, baseX: 0 };
  }

  private buildSnow() {
    const n = SkyScene.SNOW, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set([(Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4, -Math.random() * 12], i * 3);
    this.snowGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.camera.add(new THREE.Points(this.snowGeo, new THREE.PointsMaterial({
      color: 0xffffff, size: 0.018, map: glowTex(255, 255, 255), transparent: true, opacity: 0.8, depthWrite: false
    })));
  }

  /** Visual for events from the simulation. */
  handle(ev: SimEvent) {
    if (ev.type !== 'gift') return;
    const p = new THREE.Vector3().fromArray(ev.p), f = new THREE.Vector3().fromArray(ev.f);
    const b = new THREE.Group();
    b.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), M(ev.color, { emissive: 0x331100, emissiveIntensity: 0.4 })));
    b.add(new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.065, 0.014), M(0xe0b04a, { metalness: 0.8, roughness: 0.3 })));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.goldGlow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 }));
    glow.scale.set(0.35, 0.35, 1); b.add(glow);
    b.position.copy(p).multiplyScalar(R + ev.alt / KPU + 0.05);
    this.scene.add(b);
    this.gifts.push({ b, vel: f.multiplyScalar(Math.min(ev.v / KPU, 12)).addScaledVector(p, 0.4) });
  }

  render(sim: Sim, dt: number) {
    const up = sim.p, fwd = sim.f;
    const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
    const { sleigh, inner } = this;

    sleigh.position.copy(up).multiplyScalar(R + sim.alt / KPU);
    sleigh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, fwd.clone().negate()));
    const bank = -sim.roll * D2R;
    inner.rotation.set(sim.pitch * D2R, 0, bank);
    inner.position.y = this.reduce ? 0 : Math.sin(sim.t * 2.2) * 0.012;

    // reindeer gallop and swing toward the steering direction
    const gal = 6 + (sim.thrust / 100) * 8;
    for (const d of this.deer) {
      const k = (5 - d.pair) / 5;
      const dz = -d.g.position.z + 2;
      d.g.position.x = d.baseX + Math.sin(sim.rud * D2R) * dz * 0.5;
      d.g.rotation.y = -sim.rud * D2R * (0.6 + k * 0.4);
      d.g.position.y = this.reduce ? (d.pair === 0 ? 0.1 : 0) : (d.pair === 0 ? 0.1 : 0) + Math.sin(sim.t * gal + d.phase) * 0.06;
      d.legs.forEach((l, i) => { l.rotation.x = Math.sin(sim.t * gal + d.phase + (i < 2 ? 0 : Math.PI)) * (0.25 + (sim.thrust / 100) * 0.6); });
    }
    const arr = this.reinGeo.attributes.position.array as Float32Array;
    const hands = [new THREE.Vector3(-0.34, 1.32, -0.25), new THREE.Vector3(0.34, 1.32, -0.25)];
    let o = 0;
    for (const d of this.deer) {
      const tgt = new THREE.Vector3(0, 0.85, -0.45).applyEuler(d.g.rotation).add(d.g.position).multiplyScalar(this.team.scale.x).add(this.team.position);
      for (const h of hands) { arr.set([h.x, h.y, h.z, tgt.x, tgt.y, tgt.z], o); o += 6; }
    }
    this.reinGeo.attributes.position.needsUpdate = true;

    // camera rigidly behind and above; only the roll and a little yaw lag are smoothed
    const k = 1 - Math.exp(-dt * 4);
    this.camLag += ((sim.rot / 40) * 0.07 - this.camLag) * k;
    const wantUp = up.clone().addScaledVector(right, -bank * 0.45).normalize();
    if (!this.camInit) { this.camUp.copy(wantUp); this.camInit = true; }
    this.camUp.lerp(wantUp, k).normalize();
    const cam = this.camera;
    cam.position.copy(sleigh.position).addScaledVector(fwd, -1.2).addScaledVector(up, 0.62).addScaledVector(right, this.camLag);
    cam.up.copy(this.camUp);
    cam.lookAt(sleigh.position.clone().addScaledVector(fwd, 2.2).addScaledVector(up, 0.12));

    // drop-zone ring on the current target; OpenBridge AR POIs mark the target and delivered cities
    const tv = cityVector(sim.target);
    this.beacon.position.copy(tv).multiplyScalar(R);
    this.beacon.quaternion.setFromUnitVectors(UPY, tv);

    // snow streaks toward the camera
    const sp = this.snowGeo.attributes.position.array as Float32Array, sv = (2 + sim.v * 0.12) * dt;
    for (let i = 0; i < SkyScene.SNOW; i++) {
      sp[i * 3 + 2] += sv; sp[i * 3 + 1] -= 0.25 * dt; sp[i * 3] += (sim.rud / 35) * 0.4 * dt;
      if (sp[i * 3 + 2] > 0.2 || sp[i * 3 + 1] < -2) {
        sp[i * 3] = (Math.random() - 0.5) * 6; sp[i * 3 + 1] = (Math.random() - 0.5) * 4; sp[i * 3 + 2] = -12 + Math.random() * 2;
      }
    }
    this.snowGeo.attributes.position.needsUpdate = true;

    // falling gifts
    for (let i = this.gifts.length - 1; i >= 0; i--) {
      const g = this.gifts[i], n = g.b.position.clone().normalize();
      g.vel.addScaledVector(n, -9 * dt).multiplyScalar(1 - 0.6 * dt);
      g.b.position.addScaledVector(g.vel, dt);
      g.b.rotation.x += 3 * dt; g.b.rotation.y += 2 * dt;
      if (g.b.position.length() < R + 0.05) { this.scene.remove(g.b); this.gifts.splice(i, 1); }
    }

    // the camera lives in the top scene, so bring its matrices up to date before the globe is drawn
    this.camera.updateMatrixWorld();
    this.tiles?.update(this.camera);
    this.renderer.render(this.scene, this.camera);
    this.topRenderer.render(this.top, this.camera);
    const h = this.host.clientHeight;
    this.pois?.update(sim, this.camera, this.host.clientWidth, h, this.sleighTop(h));
  }
}
