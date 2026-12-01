import * as THREE from 'three';
import '@oicl/openbridge-webcomponents/dist/ar/poi-layer/poi-layer.js';
import '@oicl/openbridge-webcomponents/dist/ar/poi/poi-data.js';
import '@oicl/openbridge-webcomponents/dist/icons/icon-waypoint-active-filled.js';
import '@oicl/openbridge-webcomponents/dist/icons/icon-waypoint-next-iec.js';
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
const MIN_Y = 2; // OpenBridge draws a shorter connector with a negative height
/** Distance from the view edge to the centre of the mark for a target outside the view, in px
 *  (room for the button and the arrow that OpenBridge draws beside it). */
const EDGE = 84;
/** Gap between the buttons and the top of the sleigh, in px. */
const SLEIGH_GAP = 8;

interface Mark { el: ObcPoiData; in: HTMLElement | null }

/** How many stops after the current target are shown. */
const UPCOMING = 3;

/**
 * OpenBridge AR points of interest over the 3D view: the next stop with its name and distance,
 * the three stops after it, numbered 2–4, and a check mark on each city that has had its gift.
 *
 * The next stop stands out: a large selected button with a filled waypoint and the distance,
 * in a layer of its own above the others, so it is never folded into a group or hidden.
 * The other marks share an `obc-poi-layer`, so marks that come close on screen group together.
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
  private later: Mark[] = [];
  private laterIdx: number[] = [];
  private wrap: HTMLElement;
  private targetWrap: HTMLElement;
  private edgeWrap: HTMLElement;
  private anchor = -1;
  private dirty = new Set<HTMLElement>();
  private v = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  private camN = new THREE.Vector3();
  private onResize = (e: Event) => {
    (e.currentTarget as HTMLElement).style.height = `${(e as CustomEvent<{ height: number }>).detail.height}px`;
  };

  /**
   * `layer` holds the upcoming stops and delivered cities in view, `targetLayer` (drawn above it)
   * the next stop in view. `edgeLayer` holds the next stop while it is outside the view,
   * at the side of the view and halfway down, clear of the buttons in the corners.
   */
  constructor(private layer: HTMLElement, private targetLayer: HTMLElement, private edgeLayer: HTMLElement) {
    this.wrap = layer.parentElement!;
    this.targetWrap = targetLayer.parentElement!;
    this.edgeWrap = edgeLayer.parentElement!;
    for (const l of this.layers) l.addEventListener('layer-resize', this.onResize);
    this.target = this.make('enhanced');
    this.target.el.selected = true;
    this.target.el.hasHeader = true;
    this.target.el.hasPointer = true;
    for (let k = 0; k < UPCOMING; k++) {
      const m = this.make('button');
      m.el.hasHeader = true;
      this.setIcon(m.el, 'obi-waypoint-next-iec');
      this.later.push(m);
    }
  }

  private get layers() { return [this.layer, this.targetLayer, this.edgeLayer]; }

  dispose() {
    for (const l of this.layers) l.removeEventListener('layer-resize', this.onResize);
    this.target.el.remove();
    for (const m of [...this.delivered.values(), ...this.later]) m.el.remove();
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
    let tPlace: { x: number; y: number } | null = null;
    /** Screen position of a place on this side of the horizon and in view, else null. */
    const visible = (v: THREE.Vector3) => {
      if (v.dot(this.camN) <= cosHorizon) return null;
      const s = this.project(this.tmp.copy(v).multiplyScalar(R), cam, w, h);
      return onView(s) ? s : null;
    };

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
      tPlace = ts;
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
      const s = i !== ti ? visible(cityVector(i)) : null;
      if (s) placed.push({ m, ...s });
      else this.show(m, null);
    });

    // the stops after the next one, numbered from 2, while they are in view
    const up = sim.upcoming(UPCOMING);
    this.later.forEach((m, k) => {
      const ci = up[k];
      if (ci === undefined || ci === ti) { this.show(m, null); return; }
      if (this.laterIdx[k] !== ci) {
        this.laterIdx[k] = ci;
        m.el.headerContent = `${k + 2}. ${ci < 0 ? NORTH.n : CITIES[ci].n}`;
        this.setIcon(m.el, ci < 0 ? 'obi-home' : 'obi-waypoint-next-iec');
      }
      const s = visible(cityVector(ci));
      if (s) placed.push({ m, ...s });
      else this.show(m, null);
    });

    // one anchor line for all buttons, just above the highest target
    let top = tPlace ? tPlace.y : Infinity;
    for (const p of placed) top = Math.min(top, p.y);
    const want = THREE.MathUtils.clamp(Math.min(Number.isFinite(top) ? top - MIN_LINE : h * 0.3, sleighTop - SLEIGH_GAP), BUTTON_ROOM, h * 0.6);
    // ease down, but move up at once so no connector ever has to point upwards
    const anchor = this.anchor < 0 || want < this.anchor ? want : this.anchor + (want - this.anchor) * 0.15;
    if (Math.abs(anchor - this.anchor) > 0.25) {
      this.anchor = anchor;
      this.wrap.style.height = this.targetWrap.style.height = `${anchor}px`;
    }
    const lineTo = (y: number) => Math.max(MIN_Y, y - this.anchor);
    for (const p of placed) {
      p.m.el.x = p.x;
      p.m.el.y = lineTo(p.y);
      this.show(p.m, this.layer);
    }
    if (tPlace) {
      el.x = tPlace.x;
      el.y = lineTo(tPlace.y);
      this.show(t, this.targetLayer);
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
