"""Cuts NASA Blue Marble (December 2004, 500 m per pixel) into detail tiles for the globe.

  python3 tiles.py <download dir> <out dir> [processes]

The download dir must hold the eight 21600x21600 pieces of each, from assets.science.nasa.gov:
  world.topo.bathy.200412.3x21600x21600.{A1,A2,B1,B2,C1,C2,D1,D2}.jpg   Blue Marble, December 2004
  BlackMarble_2016_{A1,...,D2}.jpg                                       Black Marble 2016, city lights
A-D are 90 degree columns from 180 W eastwards, 1 is the northern half and 2 the southern.

Tiles are 512x512 JPEGs in an equirectangular quadtree: at level z the world is 2^(z+1) x 2^z tiles of
180/2^z degrees, x counted east from 180 W and y south from 90 N. File: <out>/<z>/<x>_<y>.jpg.
Levels 4-6 are written (level 6 is about 610 m per pixel). Below that the single globe texture is as sharp.
Tiles that are all open sea, and tiles poleward of 80 degrees, are left out: the globe texture covers them.
City lights for the same tiles go to <out>/l/<z>/<x>_<y>.jpg, only where there are lights.
<out>/index.json lists the tiles that exist.
"""
import json, os, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import seaice  # noqa: E402

Image.MAX_IMAGE_PIXELS = None
SIZE = 512
LEVELS = (4, 5, 6)
MAX_LAT = 80
NAME = 'world.topo.bathy.200412.3x21600x21600.{}.jpg'
LIGHTS = 'BlackMarble_2016_{}.jpg'


def has_land(a):
    water = (a[..., 2].astype(np.int16) > a[..., 0].astype(np.int16) + 25) & (a[..., 2] < 210)
    return water.mean() < 0.997


def cut(job):
    src, out, piece = job
    col, row = 'ABCD'.index(piece[0]), int(piece[1]) - 1
    lon0, lat0 = -180 + 90 * col, 90 - 90 * row       # top-left corner of this piece
    made, lit = [], []
    # Blue Marble first, then Black Marble for the same tiles: one 21600x21600 image in memory at a time.
    im = Image.open(os.path.join(src, NAME.format(piece))).convert('RGB')
    for z in LEVELS:
        n = 2 ** z // 2                                   # tiles per 90 degrees
        deg, px = 90 / n, im.width // n
        for j in range(n):
            top = lat0 - j * deg
            if min(abs(top), abs(top - deg)) >= MAX_LAT:
                continue
            for i in range(n):
                west = lon0 + i * deg
                t = im.crop((i * px, j * px, (i + 1) * px, (j + 1) * px)).resize((SIZE, SIZE), Image.LANCZOS)
                a = seaice.apply(np.asarray(t), seaice.centers(SIZE, top, top - deg), seaice.centers(SIZE, west, west + deg))
                if not has_land(a):
                    continue
                x, y = round((west + 180) / deg), round((90 - top) / deg)
                os.makedirs(os.path.join(out, str(z)), exist_ok=True)
                Image.fromarray(a).save(os.path.join(out, str(z), f'{x}_{y}.jpg'), quality=80, optimize=True)
                made.append((z, x, y, i, j, px))
    del im
    night = Image.open(os.path.join(src, LIGHTS.format(piece))).convert('RGB')
    for z, x, y, i, j, px in made:
        nt = night.crop((i * px, j * px, (i + 1) * px, (j + 1) * px)).resize((SIZE, SIZE), Image.LANCZOS)
        l = seaice.city_lights(np.asarray(nt))
        if l.max() > 12:
            os.makedirs(os.path.join(out, 'l', str(z)), exist_ok=True)
            Image.fromarray(l).save(os.path.join(out, 'l', str(z), f'{x}_{y}.jpg'), quality=82, optimize=True)
            lit.append((z, x, y))
    del night
    print(piece, len(made), len(lit), flush=True)
    return [(z, x, y) for z, x, y, *_ in made], lit


if __name__ == '__main__':
    src, out = sys.argv[1], sys.argv[2]
    procs = int(sys.argv[3]) if len(sys.argv) > 3 else 2
    pieces = [c + r for c in 'ABCD' for r in '12']
    with Pool(procs, maxtasksperchild=1) as pool:
        parts = pool.map(cut, [(src, out, p) for p in pieces])
    made = [t for m, _ in parts for t in m]
    lit = [t for _, l in parts for t in l]
    by_level = lambda ts: {str(z): sorted(f'{x}_{y}' for zz, x, y in ts if zz == z) for z in LEVELS}
    index = {'size': SIZE, 'levels': list(LEVELS), 'maxLat': MAX_LAT, 'tiles': by_level(made), 'lights': by_level(lit)}
    with open(os.path.join(out, 'index.json'), 'w') as f:
        json.dump(index, f, separators=(',', ':'))
    print('tiles:', {z: len(v) for z, v in index['tiles'].items()}, 'lights:', {z: len(v) for z, v in index['lights'].items()})
