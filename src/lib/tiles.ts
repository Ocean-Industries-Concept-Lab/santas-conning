import * as THREE from 'three';
import { D2R, R, vec } from './geo';

/**
 * Sharp ground under the sleigh: NASA Blue Marble at up to ~600 m per pixel, cut into tiles by
 * scripts/earth-texture/tiles.py and loaded only where the camera is.
 *
 * The tiles form an equirectangular quadtree (level z: 2^(z+1) x 2^z tiles of 180/2^z degrees). Each
 * frame we walk the tree from the top and split tiles that are close to the camera compared with their
 * size, so the ground right below is sharpest and the horizon coarser. A tile is drawn as its own small
 * patch of sphere a few metres above the globe. Finer levels sit a little higher, so a fine tile always
 * covers a coarse one that is still showing while its children load. Where no tile is loaded (open sea,
 * the poles, or before anything has arrived) the globe texture underneath shows through.
 *
 * Colour and city lights come from the tile (uv1). Relief and roughness come from the globe's own
 * textures, read through the patch's global UVs (uv), so patches are lit exactly like the globe around them.
 */

interface Index { size: number; levels: number[]; maxLat: number; tiles: Record<string, string[]>; lights?: Record<string, string[]> }

interface Tile {
  key: string; z: number; x: number; y: number;
  state: 'loading' | 'ready' | 'failed';
  mesh?: THREE.Mesh; mat?: THREE.MeshStandardMaterial; tex?: THREE.Texture;
  /** City lights: 'own' = this tile has a lights tile, 'none' = dark, 'globe' = use the globe's lights map. */
  lights: 'own' | 'none' | 'globe'; light?: THREE.Texture;
  used: number;
}

const SPLIT = 2.2;       // split a tile while the camera is closer than this many tile-heights
const MAX_LOADS = 6;     // requests in flight
const POLAR_LAT = 72;    // near the poles tiles are thin slivers; stop one level early there

export class EarthTiles {
  private index: Index | null = null;
  private exists = new Map<number, Set<string>>();
  private lit: Map<number, Set<string>> | null = null;
  private minZ = 4;
  private maxZ = 6;
  private tiles = new Map<string, Tile>();
  private group = new THREE.Group();
  private loader = new THREE.TextureLoader();
  private loads = 0;
  private frame = 0;
  private cam = new THREE.Vector3();
  private frustum = new THREE.Frustum();
  private horizon = 0;
  private sphere = new THREE.Sphere();
  private m4 = new THREE.Matrix4();
  private readonly cacheMax: number;

  constructor(scene: THREE.Scene, private base: THREE.MeshStandardMaterial, private url: string, private aniso: number, small: boolean) {
    this.cacheMax = small ? 60 : 110;
    scene.add(this.group);
    fetch(url + 'index.json')
      .then(r => (r.ok ? r.json() : null))
      .then((ix: Index | null) => {
        if (!ix?.tiles) return;
        this.index = ix;
        this.minZ = Math.min(...ix.levels);
        this.maxZ = Math.max(...ix.levels);
        for (const z of ix.levels) this.exists.set(z, new Set(ix.tiles[String(z)] ?? []));
        if (ix.lights) this.lit = new Map(ix.levels.map(z => [z, new Set(ix.lights![String(z)] ?? [])]));
      })
      .catch(() => { /* no tiles here (e.g. local dev): the globe texture alone is used */ });
  }

  update(camera: THREE.Camera) {
    if (!this.index) return;
    this.frame++;
    if (this.frame % 6) { this.syncMaterials(); return; }
    camera.updateMatrixWorld();
    this.cam.setFromMatrixPosition(camera.matrixWorld);
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const h = Math.max(0.1, this.cam.length() - R);
    this.horizon = Math.sqrt(2 * R * h + h * h);

    // 1. which tiles we want, nearest first
    const want: { z: number; x: number; y: number; d: number }[] = [];
    for (let x = 0; x < 4; x++) for (let y = 0; y < 2; y++) this.visit(1, x, y, want);
    want.sort((a, b) => a.d - b.d);

    // 2. show what is loaded; while a tile loads, show its nearest loaded ancestor
    const show = new Set<Tile>();
    for (const w of want) {
      const t = this.tiles.get(key(w.z, w.x, w.y));
      if (t?.state === 'ready') { show.add(t); continue; }
      if (!t) this.request(w.z, w.x, w.y);
      for (let z = w.z - 1, x = w.x >> 1, y = w.y >> 1; z >= this.minZ; z--, x >>= 1, y >>= 1) {
        const a = this.tiles.get(key(z, x, y));
        if (a?.state === 'ready') { show.add(a); break; }
        if (!a && this.has(z, x, y)) this.request(z, x, y);
      }
    }
    for (const t of this.tiles.values()) {
      if (!t.mesh) continue;
      t.mesh.visible = show.has(t);
      if (t.mesh.visible) t.used = this.frame;
    }
    this.syncMaterials();
    this.evict(show);
  }

  private visit(z: number, x: number, y: number, out: { z: number; x: number; y: number; d: number }[]) {
    const deg = 180 / 2 ** z;
    const north = 90 - y * deg, west = -180 + x * deg;
    const c = vec(north - deg / 2, west + deg / 2).multiplyScalar(R);
    const d = c.distanceTo(this.cam);
    const size = deg * D2R * R;
    // skip what is past the horizon or outside the view (the tile is inside a sphere of radius ~0.75 size)
    const rad = size * 0.75;
    if (d - rad > this.horizon) return;
    if (!this.frustum.intersectsSphere(this.sphere.set(c, rad))) return;
    const polar = Math.min(Math.abs(north), Math.abs(north - deg)) > POLAR_LAT;
    const deepest = polar ? this.maxZ - 1 : this.maxZ;
    if (z < deepest && d < SPLIT * size) {
      const kids: [number, number][] = [[2 * x, 2 * y], [2 * x + 1, 2 * y], [2 * x, 2 * y + 1], [2 * x + 1, 2 * y + 1]];
      const any = z + 1 < this.minZ || kids.some(([kx, ky]) => this.has(z + 1, kx, ky));
      if (any) { for (const [kx, ky] of kids) this.visit(z + 1, kx, ky, out); return; }
    }
    if (z >= this.minZ && this.has(z, x, y)) out.push({ z, x, y, d });
  }

  private has(z: number, x: number, y: number) {
    return this.exists.get(z)?.has(`${x}_${y}`) ?? false;
  }

  private request(z: number, x: number, y: number) {
    if (this.loads >= MAX_LOADS) return;
    const k = key(z, x, y);
    const lights = !this.lit ? 'globe' : this.lit.get(z)?.has(`${x}_${y}`) ? 'own' : 'none';
    const t: Tile = { key: k, z, x, y, state: 'loading', lights, used: this.frame };
    this.tiles.set(k, t);
    this.loads++;
    this.loader.load(`${this.url}${z}/${x}_${y}.jpg`, tex => {
      this.loads--;
      if (this.tiles.get(k) !== t) { tex.dispose(); return; }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.aniso;
      tex.channel = 1;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      t.tex = tex;
      t.mat = this.makeMaterial(tex);
      t.mesh = new THREE.Mesh(patch(z, x, y), t.mat);
      t.mesh.visible = false;
      t.mesh.renderOrder = 1;
      this.group.add(t.mesh);
      t.state = 'ready';
      if (t.lights === 'own') {
        this.loader.load(`${this.url}l/${z}/${x}_${y}.jpg`, lt => {
          if (this.tiles.get(k) !== t) { lt.dispose(); return; }
          lt.colorSpace = THREE.SRGBColorSpace;
          lt.channel = 1;
          lt.wrapS = lt.wrapT = THREE.ClampToEdgeWrapping;
          t.light = lt;
        }, undefined, () => { t.lights = 'globe'; });
      }
    }, undefined, () => { this.loads--; t.state = 'failed'; });
  }

  private makeMaterial(map: THREE.Texture) {
    const b = this.base;
    return new THREE.MeshStandardMaterial({
      map, normalMap: b.normalMap, normalScale: b.normalScale, roughnessMap: b.roughnessMap,
      roughness: b.roughness, metalness: b.metalness,
      emissiveMap: b.emissiveMap, emissive: b.emissive, emissiveIntensity: b.emissiveIntensity
    });
  }

  /** The globe swaps in sharper relief and lights as they arrive, and a tile's own lights come after
   *  its colour; keep the patches in step. Until a tile's lights arrive it borrows the globe's. */
  private syncMaterials() {
    const b = this.base;
    for (const t of this.tiles.values()) {
      const m = t.mat;
      if (!m || !t.mesh?.visible) continue;
      const lights = t.light ?? (t.lights === 'none' ? null : b.emissiveMap);
      const glow = lights && b.emissiveMap ? b.emissive : BLACK;
      if (!m.emissive.equals(glow)) m.emissive.copy(glow);
      m.emissiveIntensity = b.emissiveIntensity;
      if (m.normalMap !== b.normalMap || m.roughnessMap !== b.roughnessMap || m.emissiveMap !== lights) {
        m.normalMap = b.normalMap; m.roughnessMap = b.roughnessMap; m.emissiveMap = lights;
        m.needsUpdate = true;
      }
    }
  }

  private evict(show: Set<Tile>) {
    if (this.tiles.size <= this.cacheMax) return;
    const old = [...this.tiles.values()]
      .filter(t => t.state !== 'loading' && !show.has(t))
      .sort((a, b) => a.used - b.used);
    for (const t of old.slice(0, this.tiles.size - this.cacheMax)) {
      if (t.mesh) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); }
      t.mat?.dispose();
      t.tex?.dispose();
      t.light?.dispose();
      this.tiles.delete(t.key);
    }
  }
}

const key = (z: number, x: number, y: number) => `${z}/${x}_${y}`;
const BLACK = new THREE.Color(0x000000);

/** A patch of sphere for one tile. uv: global (like the globe), uv1: across the tile. */
function patch(z: number, x: number, y: number) {
  const deg = 180 / 2 ** z;
  const north = 90 - y * deg, west = -180 + x * deg;
  const seg = Math.max(6, Math.ceil(deg / 0.25));
  const r = R + 0.012 + 0.004 * z;   // just above the globe's flat facets; finer levels on top
  const n = (seg + 1) * (seg + 1);
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), uv1 = new Float32Array(n * 2);
  let i = 0;
  for (let j = 0; j <= seg; j++) {
    const lat = north - (j / seg) * deg;
    for (let k = 0; k <= seg; k++, i++) {
      const lon = west + (k / seg) * deg;
      const v = vec(lat, lon);
      nrm.set([v.x, v.y, v.z], i * 3);
      pos.set([v.x * r, v.y * r, v.z * r], i * 3);
      uv.set([(lon + 180) / 360, (lat + 90) / 180], i * 2);
      uv1.set([k / seg, 1 - j / seg], i * 2);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < seg; j++) for (let k = 0; k < seg; k++) {
    const a = j * (seg + 1) + k, b = a + 1, c = a + seg + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}
