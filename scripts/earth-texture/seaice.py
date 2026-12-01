"""December pack ice for the Blue Marble imagery, and the city-light filter for Black Marble.

Blue Marble shows the Arctic Ocean as open water. Santa lives on the ice, so we add an ice cap and a
frozen Hudson Bay. The noise is a function of latitude and longitude, not of pixels, so the globe
texture and the detail tiles get exactly the same ice wherever they meet.
"""
import numpy as np

OCTAVES = ((4.2, 0.5, 1), (1.05, 0.28, 2), (0.26, 0.14, 3), (0.066, 0.08, 4))  # cell size (deg), weight, seed


def _hash(ix, iy, seed):
    h = (ix.astype(np.uint32) * np.uint32(73856093)) ^ (iy.astype(np.uint32) * np.uint32(19349663)) ^ np.uint32(seed * 83492791)
    h ^= h >> np.uint32(13)
    h *= np.uint32(1274126177)
    h ^= h >> np.uint32(16)
    return (h & np.uint32(0xFFFFFF)).astype(np.float32) / np.float32(0xFFFFFF)


def value_noise(lat, lon, cell, seed):
    """Smooth value noise in [0, 1] on a lat/lon lattice, seamless across the date line."""
    nlon = int(round(360 / cell))
    gx = (lon + 180) / cell
    gy = (lat + 90) / cell
    x0, y0 = np.floor(gx), np.floor(gy)
    fx, fy = gx - x0, gy - y0
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    x0 = x0.astype(np.int64) % nlon
    x1 = (x0 + 1) % nlon
    y0 = y0.astype(np.int64)
    y1 = y0 + 1
    a, b = _hash(x0, y0, seed), _hash(x1, y0, seed)
    c, d = _hash(x0, y1, seed), _hash(x1, y1, seed)
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy


def apply(rgb, lat, lon):
    """rgb: HxWx3 uint8. lat: H latitudes (deg, top row first). lon: W longitudes (deg). Returns uint8."""
    lat2 = np.broadcast_to(np.asarray(lat, np.float32)[:, None], rgb.shape[:2])
    lon2 = np.broadcast_to(np.asarray(lon, np.float32)[None, :], rgb.shape[:2])
    # Only the far north and Hudson Bay get ice; skip the work everywhere else.
    if lat2.max() < 48:
        return rgb
    a = rgb.astype(np.float32)
    water = ((a[..., 2] > a[..., 0] + 25) & (a[..., 2] < 210)) | ((lat2 > 78) & (a.mean(-1) < 120))
    n = sum(value_noise(lat2, lon2, c, s) * w for c, w, s in OCTAVES) / sum(w for _, w, _ in OCTAVES)
    edge = 73 + 4 * np.sin(np.radians(lon2) * 2 + 1)                     # ragged ice edge
    edge = edge + 6 * np.exp(-((lon2 + 12) / 28) ** 2)                    # Gulf Stream keeps the Norwegian Sea open
    hudson = np.clip(1 - np.maximum(np.abs(lon2 + 80) / 18, np.abs(lat2 - 61) / 12), 0, 1) ** 0.3  # Hudson Bay freezes over
    f = np.clip((lat2 - edge) / 3 + (n - 0.5) * 1.6, 0, 1)
    f = np.maximum(f, np.clip(hudson * 1.6 - 0.2 + (n - 0.5) * 1.2, 0, 1))
    f = np.where(water, f, 0)[..., None]
    ice = np.stack([205 + 30 * n, 220 + 25 * n, 235 + 18 * n], -1)
    return np.clip(a * (1 - f) + ice * f, 0, 255).astype(np.uint8)


def city_lights(rgb):
    """Black Marble -> emissive map. The lights are warm and the backdrop (land, ice, sea) is blue-grey,
    so keep what is warmer than the backdrop and give it a sodium-lamp colour."""
    a = rgb.astype(np.float32)
    warm = np.clip(a[..., 0] - 0.55 * a[..., 2] - 10, 0, None)
    v = np.clip(warm / 170, 0, 1) ** 1.1
    return np.stack([v * 255, v * 200, v * 125], -1).astype(np.uint8)


def centers(n, lo, hi):
    """Pixel-centre coordinates of n pixels spanning lo..hi."""
    step = (hi - lo) / n
    return lo + step * (np.arange(n, dtype=np.float32) + 0.5)
