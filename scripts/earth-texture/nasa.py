"""Builds the globe textures in public/tex/ from NASA imagery (public domain).

  python3 nasa.py <download dir>

The download dir must hold these files from assets.science.nasa.gov:
  world.topo.bathy.200412.3x21600x10800.jpg  Blue Marble Next Generation, December 2004, with topography and bathymetry
  gebco_08_rev_elev_21600x10800.jpg          GEBCO land elevation (grey levels)
  BlackMarble_2016_3km.jpg                   Black Marble 2016, city lights

Outputs:
  earth-8k.jpg  8192x4096 colour, for big GPUs
  earth.jpg     4096x2048 colour
  earth-2k.jpg  2048x1024 colour, shown while the big one loads
  normal.jpg    4096x2048 tangent-space normal map from the elevation (OpenGL convention, +Y north)
  rough.jpg     2048x1024 roughness: dark on open water so the moon glints off the sea
  lights.jpg    4096x2048 city lights for the emissive map (lights-8k.jpg: 8192x4096)
"""
import os, sys
import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import seaice  # noqa: E402

Image.MAX_IMAGE_PIXELS = None
src = sys.argv[1]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'tex')


def load(name, size, mode='RGB'):
    im = Image.open(os.path.join(src, name)).convert(mode)
    return im.resize(size, Image.LANCZOS)


def sea_ice(im):
    """Adds the December pack ice (see seaice.py), a band of rows at a time to keep memory low."""
    w, h = im.size
    a = np.asarray(im).copy()
    lat, lon = seaice.centers(h, 90, -90), seaice.centers(w, -180, 180)
    for y in range(0, h, 256):
        a[y:y + 256] = seaice.apply(a[y:y + 256], lat[y:y + 256], lon)
    return Image.fromarray(a)


# ---------- colour ----------
big = sea_ice(load('world.topo.bathy.200412.3x21600x10800.jpg', (8192, 4096)))
big.save(os.path.join(out, 'earth-8k.jpg'), quality=84, optimize=True, progressive=True)
col = big.resize((4096, 2048), Image.LANCZOS)
col.save(os.path.join(out, 'earth.jpg'), quality=86, optimize=True, progressive=True)
col.resize((2048, 1024), Image.LANCZOS).save(os.path.join(out, 'earth-2k.jpg'), quality=82, optimize=True)

# ---------- relief: normal map ----------
W, H = 4096, 2048
elev = load('gebco_08_rev_elev_21600x10800.jpg', (W, H), 'L')
h = np.asarray(elev.filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32) / 255 * 6400  # metres, roughly
EXAG = 22  # flat relief is invisible from orbit; exaggerate the slopes
px = 2 * np.pi * 6371000 / W  # metres per pixel at the equator
lat = np.radians(np.linspace(90, -90, H, dtype=np.float32))[:, None]
dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px * np.maximum(np.cos(lat), 0.05))
dy = np.zeros_like(h)
dy[1:-1] = (h[:-2] - h[2:]) / (2 * px)  # +y is north (row 0 is the north pole)
nx, ny, nz = -dx * EXAG, -dy * EXAG, np.ones_like(h)
n = np.sqrt(nx * nx + ny * ny + nz * nz)
nrm = np.stack([nx / n, ny / n, nz / n], -1) * 0.5 + 0.5
Image.fromarray((nrm * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, 'normal.jpg'), quality=90, optimize=True)

# ---------- roughness: water is smooth ----------
c = np.asarray(col.resize((2048, 1024), Image.LANCZOS)).astype(np.float32)
e = np.asarray(elev.resize((2048, 1024), Image.LANCZOS)).astype(np.float32)
water = (e <= 1) & (c[..., 2] > c[..., 0] + 12) & (c[..., 2] < 200)  # blue, at sea level, not ice
r = np.where(water, 0.42, 0.95)
r = np.asarray(Image.fromarray((r * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5)))
Image.fromarray(r).save(os.path.join(out, 'rough.jpg'), quality=88, optimize=True)

# ---------- city lights ----------
for size, name in (((8192, 4096), 'lights-8k.jpg'), ((W, H), 'lights.jpg')):
    bm = np.asarray(load('BlackMarble_2016_3km.jpg', size, 'RGB').filter(ImageFilter.GaussianBlur(size[0] / 8192))).astype(np.float32)
    # The lights are warm, the backdrop (land, ice, sea) is blue-grey. Keep what is warmer than the backdrop.
    warm = np.clip(bm[..., 0] - 0.55 * bm[..., 2] - 10, 0, None)
    v = np.clip(warm / 170, 0, 1) ** 1.1
    rgb = np.stack([v * 255, v * 200, v * 125], -1)
    Image.fromarray(rgb.astype(np.uint8)).save(os.path.join(out, name), quality=86, optimize=True)
print('done')
