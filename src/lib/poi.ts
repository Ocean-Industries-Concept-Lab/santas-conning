import * as THREE from 'three';
import '@oicl/openbridge-webcomponents/dist/ar/poi-layer/poi-layer.js';
import '@oicl/openbridge-webcomponents/dist/ar/poi/poi-data.js';
import '@oicl/openbridge-webcomponents/dist/icons/icon-waypoint-active-filled.js';
import '@oicl/openbridge-webcomponents/dist/icons/icon-home.js';
import '@oicl/openbridge-webcomponents/dist/icons/icon-check-google.js';
import type { ObcPoiData } from '@oicl/openbridge-webcomponents/dist/ar/poi/poi-data.js';
import type { ObcPoiLayer } from '@oicl/openbridge-webcomponents/dist/ar/poi-layer/poi-layer.js';
import { CITIES, NORTH } from './cities';
import { R } from './geo';
import { cityVector, type Sim } from './sim';

/** Room above the anchor line for the POI buttons (header + data row), in px. */
const BUTTON_ROOM = 120;
/** Shortest connector line, in px. */
const MIN_LINE = 24;
/** The shortest connector OpenBridge can draw, in px. */
const MIN_Y = 2;
/** Distance from the view edge to the centre of the mark for a target outside the view, in px
 *  (room for the button and the arrow that OpenBridge draws beside it). */
const EDGE = 84;
/** Gap between the buttons and the top of the sleigh, in px. */
const SLEIGH_GAP = 8;

interface Mark { el: ObcPoiData; in: HTMLElement | null }

/**
 * OpenBridge AR points of interest over the 3D view: the next stop with its name and distance,
 * and a check mark on each city that has had its gift.
 *
 * The POIs live in an `obc-poi-layer`, so marks that come close on screen group together.
 * All buttons share one anchor line; each connector runs down from it to the city on the ground.
 * The anchor line follows the highest visible target, so the buttons stay just above the horizon,
 * and keeps clear of the sleigh, which is drawn above the POIs: the connectors may pass behind it,
 * the buttons do not.
 */
export class PoiOverlay {
  private target: Mark;
  private targetIdx = NaN;
  private targetDist = -1;
  private delivered = new Map<number, Mark>();
  private wrap: HTMLElement;
  private edgeWrap: HTMLElement;
  private anchor = -1;
  private dirty = new Set<HTMLElement>();
  private v = new THREE.Vector3();
  private camN = new THREE.Vector3();
  private onResize = (e: Event) => {
    (e.currentTarget as HTMLElement).style.height = `${(e as CustomEvent<{ height: number }>).detail.height}px`;
  };

  /**
   * `layer` holds the marks in view. `edgeLayer` holds the next stop while it is outside the view,
   * at the side of the view and halfway down, clear of the buttons in the corners.
   */
  constructor(private layer: HTMLElement, private edgeLayer: HTMLElement) {
    this.wrap = layer.parentElement!;
    this.edgeWrap = edgeLayer.parentElement!;
    for (const l of [layer, edgeLayer]) l.addEventListener('layer-resize', this.onResize);
    this.target = this.make('enhanced');
    this.target.el.selected = true;
    this.target.el.hasHeader = true;
    this.target.el.hasPointer = true;
  }

  dispose() {
    for (const l of [this.layer, this.edgeLayer]) l.removeEventListener('layer-resize', this.onResize);
    this.target.el.remove();
    for (const m of this.delivered.values()) m.el.remove();
    this.delivered.clear();
  }

  private make(buttonType: 'button' | 'enhanced'): Mark {
    const el = document.createElement('obc-poi-data') as ObcPoiData;
    el.setAttribute('buttonType', buttonType);
    el.buttonType = buttonType as ObcPoiData['buttonType'];
    // the 3D view already moves smoothly; the built-in smoothing would only make the marks lag
    el.xFilterCutoffHz = 0;
    el.yFilterCutoffHz = 0;
    return { el, in: null };
  }

  /** Put a mark in a layer, or take it out with null. */
  private show(m: Mark, layer: HTMLElement | null) {
    if (m.in === layer) return;
    if (m.in) this.dirty.add(m.in);
    m.in = layer;
    if (layer) { layer.appendChild(m.el); this.dirty.add(layer); }
    else m.el.remove();
  }

  private setIcon(el: HTMLElement, tag: string) {
    if (el.firstElementChild?.localName === tag) return;
    el.replaceChildren(document.createElement(tag));
  }

  /** Screen position of a point on the ground, or null when it is behind the camera. */
  private project(p: THREE.Vector3, cam: THREE.Camera, w: number, h: number) {
    this.v.copy(p).applyMatrix4(cam.matrixWorldInverse);
    if (this.v.z > -0.01) return null;
    this.v.applyMatrix4((cam as THREE.PerspectiveCamera).projectionMatrix);
    return { x: (this.v.x + 1) / 2 * w, y: (1 - this.v.y) / 2 * h };
  }

  /** `sleighTop` is the top of the sleigh and team on screen, in px from the top of the view. */
  update(sim: Sim, cam: THREE.PerspectiveCamera, w: number, h: number, sleighTop = Infinity) {
    if (!w || !h) return;
    const camPos = cam.position, camLen = camPos.length();
    this.camN.copy(camPos).normalize();
    const cosHorizon = R / camLen;
    const onView = (s: { x: number; y: number } | null) => !!s && s.x >= 0 && s.x <= w && s.y >= 0 && s.y <= h;
    const placed: { m: Mark; x: number; y: number }[] = [];
    let edge: { x: number } | null = null;

    // the next stop: always marked; past the horizon the mark sits on the horizon in its direction
    const t = this.target, el = t.el, ti = sim.target;
    if (ti !== this.targetIdx) {
      this.targetIdx = ti;
      el.headerContent = ti < 0 ? NORTH.n : CITIES[ti].n;
      this.setIcon(el, ti < 0 ? 'obi-home' : 'obi-waypoint-active-filled');
    }
    const dist = Math.round(sim.derived().dist);
    if (dist !== this.targetDist) {
      this.targetDist = dist;
      el.data = [{ label: '', value: String(dist), unit: 'km' }];
    }
    const tv = cityVector(ti);
    const ang = Math.acos(THREE.MathUtils.clamp(tv.dot(this.camN), -1, 1)), hor = Math.acos(cosHorizon);
    let ground: THREE.Vector3;
    if (ang <= hor) ground = tv.clone().multiplyScalar(R);
    else {
      // slerp from below the camera toward the target, stopping at the horizon
      const axis = new THREE.Vector3().crossVectors(this.camN, tv);
      if (axis.lengthSq() < 1e-12) axis.set(0, 1, 0);
      ground = this.camN.clone().applyAxisAngle(axis.normalize(), hor * 0.999).multiplyScalar(R);
    }
    const ts = this.project(ground, cam, w, h);
    if (onView(ts)) {
      el.type = 'line' as ObcPoiData['type'];
      placed.push({ m: t, x: ts!.x, y: ts!.y });
    } else {
      // off screen: an arrow at the side of the view that points the way to turn
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
      const toRight = ground.clone().sub(camPos).dot(right) >= 0;
      el.type = 'outside' as ObcPoiData['type'];
      el.outsideAngle = toRight ? 0 : 180; // OpenBridge: 0° points right, angles turn clockwise
      edge = { x: toRight ? w - EDGE : EDGE };
    }

    // delivered cities: a check mark while they are on this side of the horizon and in view
    sim.done.forEach((done, i) => {
      let m = this.delivered.get(i);
      if (!done) { if (m) this.show(m, null); return; }
      if (!m) {
        m = this.make('button');
        this.setIcon(m.el, 'obi-check-google');
        this.delivered.set(i, m);
      }
      const cv = cityVector(i);
      const s = i !== ti && cv.dot(this.camN) > cosHorizon ? this.project(cv.clone().multiplyScalar(R), cam, w, h) : null;
      if (onView(s)) placed.push({ m, x: s!.x, y: s!.y });
      else this.show(m, null);
    });

    // one anchor line for all buttons, just above the highest target
    let top = Infinity;
    for (const p of placed) if (Number.isFinite(p.y)) top = Math.min(top, p.y);
    const want = THREE.MathUtils.clamp(Math.min(Number.isFinite(top) ? top - MIN_LINE : h * 0.3, sleighTop - SLEIGH_GAP), BUTTON_ROOM, h * 0.6);
    // ease down, but move up at once so no connector ever has to point upwards
    const anchor = this.anchor < 0 || want < this.anchor ? want : this.anchor + (want - this.anchor) * 0.15;
    if (Math.abs(anchor - this.anchor) > 0.25) {
      this.anchor = anchor;
      this.wrap.style.height = `${anchor}px`;
    }
    for (const p of placed) {
      p.m.el.x = p.x;
      // OpenBridge draws a connector shorter than 2 px with a negative height
      p.m.el.y = Number.isFinite(p.y) ? Math.max(MIN_Y, p.y - this.anchor) : MIN_Y;
      this.show(p.m, this.layer);
    }
    if (edge) {
      this.edgeWrap.style.height = `${Math.round(h * 0.55)}px`;
      el.x = edge.x;
      el.y = MIN_Y;
      this.show(t, this.edgeLayer);
    }

    for (const l of this.dirty) (l as ObcPoiLayer).requestGroupingUpdate?.();
    this.dirty.clear();
  }
}
