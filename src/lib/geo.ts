import { Vector3 } from 'three';

/** Earth radius in km and in scene units (1 unit = 6.371 km). */
export const RKM = 6371;
export const R = 1000;
export const KPU = RKM / R;

export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export const wrap360 = (a: number) => ((a % 360) + 360) % 360;
export const wrap180 = (a: number) => ((a + 540) % 360) - 180;

/** Unit vector for a latitude/longitude, matching three.js SphereGeometry texture mapping. */
export function vec(lat: number, lon: number): Vector3 {
  return new Vector3(
    Math.cos(lat * D2R) * Math.cos(lon * D2R),
    Math.sin(lat * D2R),
    -Math.cos(lat * D2R) * Math.sin(lon * D2R)
  );
}

export function latlon(v: Vector3): [number, number] {
  return [Math.asin(clamp(v.y, -1, 1)) * R2D, Math.atan2(-v.z, v.x) * R2D];
}

/** Great-circle distance in km between two unit vectors. */
export function gcDist(a: Vector3, b: Vector3): number {
  return Math.acos(clamp(a.dot(b), -1, 1)) * RKM;
}

/** Initial great-circle bearing in degrees. */
export function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = lat1 * D2R, p2 = lat2 * D2R, dl = (lon2 - lon1) * D2R;
  return wrap360(
    Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) * R2D
  );
}

/** Heading of tangent direction f at position p, degrees clockwise from north. */
export function headingOf(p: Vector3, f: Vector3): number {
  const [lat, lon] = latlon(p);
  const ex = -Math.sin(lon * D2R), ez = -Math.cos(lon * D2R);
  const nx = -Math.sin(lat * D2R) * Math.cos(lon * D2R), ny = Math.cos(lat * D2R), nz = Math.sin(lat * D2R) * Math.sin(lon * D2R);
  return wrap360(Math.atan2(f.x * ex + f.z * ez, f.x * nx + f.y * ny + f.z * nz) * R2D);
}

export function fmtPos(lat: number, lon: number): string {
  const f = (v: number, pad: number, n: string) => {
    const a = Math.abs(v), d = Math.floor(a), m = (a - d) * 60;
    return String(d).padStart(pad, '0') + '°' + m.toFixed(1).padStart(4, '0') + "' " + (v >= 0 ? n[0] : n[1]);
  };
  return f(lat, 2, 'NS') + '   ' + f(lon, 3, 'ØV');
}

/** A duration as m:ss, or h:mm:ss from an hour; with tenths when asked. */
export function fmtTime(sec: number, tenths = false): string {
  const t = Math.max(0, tenths ? Math.floor(sec * 10) / 10 : Math.floor(sec));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const ss = tenths ? s.toFixed(1).padStart(4, '0').replace('.', ',') : String(s).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
