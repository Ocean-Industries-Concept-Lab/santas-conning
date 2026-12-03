// The ECDIS chart: the whole Earth as a globe seen from straight above the chart centre (an
// orthographic projection), drawn in greys on a dark background from Natural Earth's open map data.
// A globe has no edge at the poles, so the chart works all the way up to Santa's workshop.
import { geoArea, geoCentroid, geoCircle, geoDistance, geoGraticule10, geoOrthographic, geoPath, type GeoProjection } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { Vector3 } from 'three';
import type { Theme } from './game.svelte';
import { D2R, latlon, RKM } from './geo';

/** Greys for the chart, darkest at night. Every palette keeps a dark background. */
export interface ChartColors {
  space: string; water: string; land: string; coast: string; border: string; grid: string; label: string; halo: string;
  /** Stops on the chart: not yet visited, the next one, and those that have their gift. */
  city: string; next: string; done: string;
}
export const CHART: Record<Theme, ChartColors> = {
  bright: { space: '#0d0d0d', water: '#1c1e1f', land: '#3d3d3d', coast: '#5c5c5c', border: '#6a6a6a', grid: 'rgba(255,255,255,0.07)', label: '#a8a8a8', halo: '#1c1e1f', city: '#c8c8c8', next: '#ffffff', done: '#7c7c7c' },
  day: { space: '#0b0b0b', water: '#17191a', land: '#323232', coast: '#4d4d4d', border: '#595959', grid: 'rgba(255,255,255,0.06)', label: '#959595', halo: '#17191a', city: '#b8b8b8', next: '#f2f2f2', done: '#707070' },
  dusk: { space: '#070707', water: '#101112', land: '#252525', coast: '#383838', border: '#434343', grid: 'rgba(255,255,255,0.05)', label: '#777777', halo: '#101112', city: '#9a9a9a', next: '#d6d6d6', done: '#5c5c5c' },
  night: { space: '#000000', water: '#070808', land: '#151515', coast: '#232323', border: '#2a2a2a', grid: 'rgba(255,255,255,0.035)', label: '#4f4f4f', halo: '#070808', city: '#767676', next: '#a8a8a8', done: '#454545' }
};

/** Colours for what is drawn on top of the chart, taken from the OpenBridge palette in use. */
export interface OverlayColors { own: string; route: string; city: string; next: string; done: string; track: string }

// ---------- Natural Earth, three levels of detail ----------

/** Land, borders, and a label point per country with its area in steradians. */
type World = { land: Part<GeoJSON.Polygon>[]; borders: Part<GeoJSON.LineString>[]; labels: { n: string; at: [number, number]; area: number }[] };
/** A piece of the map with a circle round it (centre and radius in radians), to skip it when it is out of sight. */
interface Part<G> { g: G; c: [number, number]; r: number }

function part<G extends GeoJSON.Polygon | GeoJSON.LineString>(g: G): Part<G> {
  const pts = (g.type === 'Polygon' ? g.coordinates[0] : g.coordinates) as [number, number][];
  const c = geoCentroid(g) as [number, number];
  let r = 0;
  for (const p of pts) r = Math.max(r, geoDistance(c, p));
  return { g, c, r };
}
export type Detail = 110 | 50 | 10;
const worlds = new Map<Detail, Promise<World>>();
const LOADERS: Record<Detail, () => Promise<unknown>> = {
  110: () => import('world-atlas/countries-110m.json'),
  50: () => import('world-atlas/countries-50m.json'),
  10: () => import('world-atlas/countries-10m.json')
};

/** A polygon wound the wrong way covers the whole Earth but itself; 1:10M has a few tiny ones. Drop them. */
function dropInverted<T extends GeoJSON.Feature>(f: T): T {
  const g = f.geometry;
  if (g?.type === 'MultiPolygon') g.coordinates = g.coordinates.filter(c => geoArea({ type: 'Polygon', coordinates: c }) < 2 * Math.PI);
  return f;
}

/** Land, country borders and country label points for a Natural Earth scale (1:110M, 1:50M or 1:10M). */
export function loadWorld(d: Detail): Promise<World> {
  let w = worlds.get(d);
  if (!w) {
    w = LOADERS[d]().then(m => {
      const t = ((m as { default?: unknown }).default ?? m) as Topology<{ countries: GeometryCollection<{ name: string }>; land: GeometryCollection }>;
      const countries = feature(t, t.objects.countries);
      countries.features.forEach(dropInverted);
      const land = feature(t, t.objects.land);
      land.features.forEach(dropInverted);
      const labels = countries.features
        .filter(f => f.properties?.name)
        .map(f => {
          // label the largest part of the country (France, not French Guiana)
          const parts = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates.map(c => ({ type: 'Polygon', coordinates: c }) as GeoJSON.Polygon) : [f.geometry as GeoJSON.Polygon];
          const big = parts.reduce((a, b) => (geoArea(b) > geoArea(a) ? b : a));
          return { n: f.properties!.name, at: geoCentroid(big) as [number, number], area: geoArea(big) };
        })
        .sort((a, b) => b.area - a.area);
      return {
        land: land.features.flatMap(f =>
          f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates.map(c => ({ type: 'Polygon', coordinates: c }) as GeoJSON.Polygon)
          : f.geometry.type === 'Polygon' ? [f.geometry] : []).map(part),
        borders: mesh(t, t.objects.countries, (a, b) => a !== b).coordinates.map(c => part({ type: 'LineString', coordinates: c })),
        labels
      };
    });
    worlds.set(d, w);
  }
  return w;
}

// ---------- geometry on the sphere ----------

const lonlat = (v: Vector3): [number, number] => {
  const [lat, lon] = latlon(v);
  return [lon, lat];
};
export { lonlat };

/** A point `km` ahead of p along direction f (unit vectors). */
export function ahead(p: Vector3, f: Vector3, km: number): Vector3 {
  const axis = new Vector3().crossVectors(p, f).normalize();
  return p.clone().applyAxisAngle(axis, km / RKM).normalize();
}

/**
 * Where the sleigh will be over the next `sec` seconds if it keeps its speed and rate of turn:
 * the curved course vector. p and f are the position and the direction of travel (unit vectors),
 * v the speed in km/s and rot the rate of turn in deg/s (+ = starboard), as in the simulation.
 */
export function predict(p: Vector3, f: Vector3, v: number, rot: number, sec: number, n = 48) {
  const P = p.clone(), F = f.clone(), axis = new Vector3();
  const dt = sec / n;
  const pts: [number, number][] = [lonlat(P)];
  for (let i = 0; i < n; i++) {
    F.applyAxisAngle(P, -rot * D2R * dt);
    axis.crossVectors(P, F).normalize();
    P.applyAxisAngle(axis, (v * dt) / RKM).normalize();
    F.applyAxisAngle(axis, (v * dt) / RKM);
    F.sub(P.clone().multiplyScalar(F.dot(P))).normalize();
    pts.push(lonlat(P));
  }
  return { pts, end: P, dir: F };
}

// ---------- drawing ----------

export interface ChartScene {
  /** Chart centre and the bearing that points up the screen. */
  center: [number, number]; bearing: number;
  /** Half the chart's height, in km at the centre. */
  range: number;
  own: { at: [number, number]; ahead: [number, number]; heading: [number, number][]; vector: [number, number][] | null; ticks: [number, number][] };
  track: [number, number][];
  /** The leg being flown, from the sleigh to the next stop, and the legs after it. */
  legs: [number, number][][];
  zone: { at: [number, number]; km: number } | null;
  /** Every stop; the stops after the next one carry their number on the route (2–4). */
  places: { n: string; at: [number, number]; s: 'next' | 'later' | 'done' | 'open'; k?: number }[];
}

const KM_PER_DEG = (RKM * Math.PI) / 180;

/** Draws the chart and everything on it into a canvas, at the device's pixel ratio. */
export class ChartRenderer {
  readonly projection: GeoProjection = geoOrthographic().clipAngle(90).precision(0.7);
  private ctx: CanvasRenderingContext2D;
  private world: World | null = null;
  private detail: Detail | null = null;
  private loading: Detail | null = null;
  private w = 0; private h = 0; private dpr = 1;
  /**
   * The map itself (sea, land, borders) is costly at fine detail, so it is drawn into this buffer now and
   * then and moved, turned and scaled to follow the chart in between.
   */
  private base = document.createElement('canvas');
  private baseCtx = this.base.getContext('2d')!;
  private baseFor: { a: [number, number]; b: [number, number]; at: number; scale: number; cost: number; key: string } | null = null;
  sleigh: HTMLImageElement | null = null;
  /** How long the sleigh and its team are drawn on the screen (px). */
  sleighPx = 96;
  font = '"Noto Sans", sans-serif';

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.want(110);
  }

  resize(w: number, h: number) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = w; this.h = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.base.width = this.canvas.width;
    this.base.height = this.canvas.height;
    this.baseFor = null;
  }

  /** Point the projection at the scene: centre, bearing up and range. */
  aim(center: [number, number], bearing: number, range: number) {
    this.projection
      .rotate([-center[0], -center[1], bearing])
      .translate([this.w / 2, this.h / 2])
      .scale((this.h / 2) / (range / RKM));
  }

  /** Detail to suit the range: coarse for the whole globe, fine close up. */
  private want(d: Detail) {
    if (d === this.detail || d === this.loading) return;
    this.loading = d;
    loadWorld(d).then(w => {
      if (this.loading !== d) return;
      this.world = w; this.detail = d; this.loading = null;
    }).catch(() => { if (this.loading === d) this.loading = null; });
  }

  /** Sea, grid, land, borders and the rim of the globe, as the projection stands now. */
  private drawMap(g: CanvasRenderingContext2D, center: [number, number], c: ChartColors) {
    const p = this.projection, path = geoPath(p, g);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = c.space;
    g.fillRect(0, 0, this.w, this.h);
    g.beginPath(); path({ type: 'Sphere' }); g.fillStyle = c.water; g.fill();
    g.beginPath(); path(geoGraticule10()); g.strokeStyle = c.grid; g.lineWidth = 1; g.stroke();
    if (this.world) {
      // only what can be seen: the chart reaches this far (radians) from its centre
      const half = Math.hypot(this.w, this.h) / 2 / p.scale();
      const reach = half >= 1 ? Math.PI / 2 : Math.asin(half);
      const near = <G>(parts: Part<G>[]) => parts.filter(q => geoDistance(q.c, center) - q.r < reach + 0.01).map(q => q.g);
      g.beginPath(); path({ type: 'GeometryCollection', geometries: near(this.world.land) }); g.fillStyle = c.land; g.fill();
      g.strokeStyle = c.coast; g.lineWidth = 0.8; g.stroke();
      g.beginPath(); path({ type: 'GeometryCollection', geometries: near(this.world.borders) }); g.strokeStyle = c.border; g.lineWidth = 0.6; g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]);
    }
    g.beginPath(); path({ type: 'Sphere' }); g.strokeStyle = c.coast; g.lineWidth = 1; g.stroke();
  }

  draw(s: ChartScene, c: ChartColors, o: OverlayColors) {
    const g = this.ctx, p = this.projection;
    this.want(s.range > 2000 ? 110 : s.range > 250 ? 50 : 10);
    this.aim(s.center, s.bearing, s.range);
    const path = geoPath(p, g);

    if (this.detail === 110 || !this.world) {
      // the whole globe in coarse detail is cheap enough to draw every frame
      this.drawMap(g, s.center, c);
      this.baseFor = null;
    } else {
      const now = performance.now(), key = `${this.detail}${c.land}${c.water}`, bf = this.baseFor;
      let a = bf && p(bf.a), b = bf && p(bf.b);
      const stale = !bf || !a || !b || bf.key !== key ||
        now - bf.at > Math.max(100, 4 * bf.cost) ||
        Math.abs(Math.log(p.scale() / bf.scale)) > 0.05 ||
        Math.hypot(a[0] - this.w / 2, a[1] - this.h / 2) > 0.2 * Math.min(this.w, this.h);
      if (stale) {
        this.drawMap(this.baseCtx, s.center, c);
        const ref = this.invert(this.w / 2 + 100, this.h / 2);
        this.baseFor = { a: s.center, b: ref ?? s.center, at: now, scale: p.scale(), cost: performance.now() - now, key };
        a = [this.w / 2, this.h / 2]; b = [this.w / 2 + 100, this.h / 2];
      }
      // place the buffer so its centre and a point 100 px to the right land where they belong now
      const ang = Math.atan2(b![1] - a![1], b![0] - a![0]), k = Math.hypot(b![0] - a![0], b![1] - a![1]) / 100;
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      g.fillStyle = c.water;
      g.fillRect(0, 0, this.w, this.h);
      g.translate(a![0], a![1]); g.rotate(ang); g.scale(k, k);
      g.drawImage(this.base, -this.w / 2, -this.h / 2, this.w, this.h);
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    const visible = (at: [number, number]) => geoDistance(at, s.center) < Math.PI / 2 - 0.01;

    // country names, the biggest first, as long as there is room
    if (this.world) {
      g.font = `11px ${this.font}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = c.label;
      const k = p.scale(); // px per radian at the centre
      const taken: number[][] = [];
      for (const l of this.world.labels) {
        // skip countries too small on the screen to hold their name
        if (l.area * k * k < 4000) continue;
        if (!visible(l.at)) continue;
        const xy = p(l.at);
        if (!xy) continue;
        const t = l.n.toUpperCase(), wdt = g.measureText(t).width + 8;
        const box = [xy[0] - wdt / 2, xy[1] - 8, xy[0] + wdt / 2, xy[1] + 8];
        if (taken.some(b => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) continue;
        taken.push(box);
        g.fillText(t, xy[0], xy[1]);
        if (taken.length > 40) break;
      }
    }

    // the track flown
    if (s.track.length > 1) {
      g.beginPath(); path({ type: 'LineString', coordinates: s.track });
      g.strokeStyle = o.track; g.lineWidth = 1.5; g.setLineDash([1.5, 3]); g.lineCap = 'round'; g.stroke(); g.setLineDash([]);
    }

    // the drop zone round the next stop
    if (s.zone) {
      g.beginPath(); path(geoCircle().center(s.zone.at).radius(s.zone.km / KM_PER_DEG)());
      g.fillStyle = o.route; g.globalAlpha = 0.1; g.fill(); g.globalAlpha = 1;
      g.strokeStyle = o.route; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.stroke(); g.setLineDash([]);
    }

    // the route: the leg flown now in full, the legs after it dashed (great circles, as d3 draws lines)
    s.legs.forEach((leg, i) => {
      g.beginPath(); path({ type: 'LineString', coordinates: leg });
      g.strokeStyle = o.route; g.lineWidth = i === 0 ? 2 : 1.5; g.globalAlpha = i === 0 ? 1 : 0.75;
      g.setLineDash(i === 0 ? [] : [6, 4]); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    });

    // the stops
    g.textAlign = 'center'; g.textBaseline = 'top';
    for (const pl of s.places) {
      if (!visible(pl.at)) continue;
      const xy = p(pl.at);
      if (!xy) continue;
      const r = pl.s === 'next' ? 6 : pl.s === 'later' ? 5 : 4;
      g.beginPath(); g.arc(xy[0], xy[1], r, 0, Math.PI * 2);
      g.fillStyle = pl.s === 'done' ? o.done : pl.s === 'next' ? o.route : c.halo;
      g.fill();
      g.strokeStyle = pl.s === 'next' || pl.s === 'later' ? o.route : pl.s === 'done' ? o.done : o.city;
      g.lineWidth = 1.5; g.stroke();
      const label = pl.s === 'later' ? `${pl.k}  ${pl.n}` : pl.s === 'done' ? `✓ ${pl.n}` : pl.n;
      g.font = `${pl.s === 'next' ? 'bold 14px' : '12px'} ${this.font}`;
      g.lineWidth = 3; g.strokeStyle = c.halo; g.lineJoin = 'round';
      g.strokeText(label, xy[0], xy[1] + r + 3);
      g.fillStyle = pl.s === 'next' ? o.next : pl.s === 'done' ? o.done : o.city;
      g.fillText(label, xy[0], xy[1] + r + 3);
    }

    // own sleigh: heading line, course vector with a tick every TICK seconds and an arrow at the end
    g.beginPath(); path({ type: 'LineString', coordinates: s.own.heading });
    g.strokeStyle = o.own; g.lineWidth = 1.5; g.stroke();
    if (s.own.vector) {
      g.beginPath(); path({ type: 'LineString', coordinates: s.own.vector });
      g.setLineDash([7, 4]); g.lineWidth = 2; g.stroke(); g.setLineDash([]);
      g.fillStyle = o.own;
      for (const t of s.own.ticks) {
        const xy = visible(t) ? p(t) : null;
        if (xy) { g.beginPath(); g.arc(xy[0], xy[1], 2.5, 0, Math.PI * 2); g.fill(); }
      }
      const v = s.own.vector, end = v[v.length - 1], before = v[v.length - 2];
      const a = visible(end) ? p(end) : null, b = visible(before) ? p(before) : null;
      if (a && b) {
        const ang = Math.atan2(a[1] - b[1], a[0] - b[0]);
        g.save(); g.translate(a[0], a[1]); g.rotate(ang);
        g.beginPath(); g.moveTo(-8, -6); g.lineTo(0, 0); g.lineTo(-8, 6);
        g.lineWidth = 2; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(); g.restore();
      }
    }
    const at = visible(s.own.at) ? p(s.own.at) : null;
    const fw = p(s.own.ahead);
    if (at && this.sleigh?.complete && this.sleigh.naturalWidth) {
      // turn the sleigh to the heading as it shows on the screen
      const ang = fw ? Math.atan2(fw[0] - at[0], -(fw[1] - at[1])) : 0;
      const img = this.sleigh, hgt = this.sleighPx * SLEIGH_SCALE, wdt = (hgt * img.naturalWidth) / img.naturalHeight;
      g.save(); g.translate(at[0], at[1]); g.rotate(ang);
      g.drawImage(img, -wdt / 2, -hgt / 2, wdt, hgt);
      g.restore();
    }
  }

  /** The point on the Earth under a point on the chart, or null off the globe. */
  invert(x: number, y: number): [number, number] | null {
    return (this.projection.invert?.([x, y]) as [number, number] | null) ?? null;
  }
}

/** The sleigh image is cut 432 units tall with the sleigh in the middle; the team itself is 255 units long. */
export const SLEIGH_SCALE = 432 / 255;
export const SLEIGH_CUT = { cy: -40, half: 216, hw: 24 };
