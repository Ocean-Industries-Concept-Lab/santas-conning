# Santa's conning

Fly Santa's sleigh over the Earth. At the top you see the sleigh from behind in 3D. Below is a Santa conning built with the [OpenBridge components](https://github.com/Ocean-Industries-Concept-Lab/openbridge-webcomponents): compass, speed, an attitude indicator for pitch and roll, and the reindeer team shown as azimuth thrusters.

**Play:** https://ocean-industries-concept-lab.github.io/santas-conning/

## Controls

| Key | Function |
| --- | --- |
| ← → | Steer the reindeer (port / starboard) |
| ↑ ↓ | Thrust from the reindeer |
| W / S | Climb and descend |
| Space | Drop gift |
| A | Rudolf autopilot on/off |
| T | Change target |
| P | Flush waste (below 20 km/s) |

### Game controllers

Xbox and Nintendo controllers (Switch Pro, Joy-Con pair) work in the browser. Connect one and press a button. The buttons follow the letter printed on them, so A is A on both Xbox and Nintendo.

| Controller | Function |
| --- | --- |
| Left stick / D-pad ← → | Steer the reindeer |
| Left stick / D-pad ↑ ↓ | Thrust |
| RB/RT (R/ZR) or right stick up | Climb |
| LB/LT (L/ZL) or right stick down | Descend |
| A | Drop gift |
| X | Rudolf autopilot on/off |
| Y | Change target |
| Start (+) | Start the trip |

Controllers that support it rumble a little when a gift is dropped.

The next stop is marked with a large OpenBridge AR POI with its name and distance, and the three stops after it with smaller, numbered POIs (2–4). Get inside the golden ring around the city and drop a gift. Cities that have their gift get a check mark. The sack holds 24 gifts. When it is empty, fly home to the North Pole for more.

The clock starts when you take off and stops when the last city has its gift. Then you see the total time, how many gifts you delivered and how many missed. The clock counts game time, so time while the browser hangs or the window is hidden is not counted.

## Alerts

The top bar follows OpenBridge: the alert line shows the most important active alert (an unacknowledged warning first), and the bell opens the OpenBridge alert menu with every active alert. Warnings (such as low altitude) must be acknowledged with **ACK**, in the alert line or in the menu; cautions (empty sack, hungry reindeer, full waste) stay until they clear. When there are no alerts, the line shows notifications such as the drop zone and the autopilot. The palette button opens the OpenBridge brilliance menu.

## Two screens on one PC

The app can be split into two windows, one for the 3D view and one for the conning:

- Press **Split into two windows** in the 3D view, or open the addresses directly:
  - `…/santas-conning/#view` – the 3D view only
  - `…/santas-conning/#conning` – the conning only, with larger instruments and the delivery list
- Drag each window to its own screen and press **Full screen**.
- You can steer from both windows. The palette (day, dusk, night) follows in both.

### Ballast and energy

Press **Ballast and energy** in the conning, or open `…/santas-conning/#ballast`, for a screen of its own showing the reindeer team from above with the bow to the right. For each reindeer you see two tanks:

- **Stomach**: lichen in the stomach (kg, max 12). The reindeer burn food by how hard they pull, so more thrust empties the stomach faster.
- **Waste**: waste in the bladder (l, max 3). Fills up as the food is digested.

On the right are energy and ballast for the whole team: consumption now, who first runs out of food or gets a full bladder, and the list and trim from the waste. The reindeer fill their stomachs and empty their bladders at the North Pole when they are home for more gifts. On the way you can flush waste with **Flush waste** (key <kbd>P</kbd>) when the speed is below 20 km/s. Low food or a full bladder raises an alert both here and in the conning.

Food and waste affect how the sleigh flies:

- A reindeer with less than 15 % food in its stomach pulls less, and with an empty stomach only a fifth. That means lower speed, and the thrusters in the conning show the reduced thrust.
- Waste makes the sleigh heavier. With every bladder full, the sleigh loses a fifth of its top speed and climbs more slowly.
- More waste on one side gives a list (0.8° per litre), and more waste forward or aft gives trim (0.6° per litre). It shows on the attitude indicator.

### ECDIS

Press **ECDIS** in the conning, or open `…/santas-conning/#ecdis`, for a chart of its own, laid out like the ECDIS in the OpenBridge vue demo (without targets):

- **The chart** is the whole Earth as a globe, in greys on a dark background, from [Natural Earth](https://www.naturalearthdata.com/) (public domain): land, coastlines, country borders and country names, with a 10° grid. It works all the way to the North Pole, where web map tiles stop at 85°. The detail follows the range: 1:110M for the whole globe, 1:50M and 1:10M closer in.
- **The sleigh** is drawn with Santa's sleigh and the reindeer team seen from above (the same drawing as in the compass), turned to the heading. From it run the heading line and a dashed course vector for the next 30 seconds, curved by the rate of turn, with a tick every 10 seconds. The dotted line behind it is the track of the last few minutes.
- **The route** runs from the sleigh to the next stop (full line, with the drop zone as a dashed ring) and on to the three stops after it (dashed, numbered 2–4). Cities that have their gift get a check mark.
- **The side panel** shows own sleigh data (heading, course to steer, rate of turn, speed, altitude with its last 30 seconds, position) and the route with distance, bearing and ETA.
- **The toolbar** has the range (half the chart's height, in km), heading up / north up / course up (course up turns the chart to the course to the next stop), and follow the sleigh or move the chart freely. Scroll to zoom; drag the chart to look elsewhere.

The windows must be in the same browser on the same machine. They talk through `BroadcastChannel`. One window owns the simulation at a time (decided with a Web Lock) and sends the state about 30 times a second. The others compute on between updates, so the motion stays smooth. If you close or hide the window that owns the simulation, another one takes over.

## Development

```sh
npm install
npm run dev      # http://localhost:5173
npm run check    # svelte-check
npm run build    # builds to dist/
```

Pushes to `main` are built and published to GitHub Pages by `.github/workflows/deploy.yml`. Under **Settings → Pages** the source must be set to **GitHub Actions**.

## Structure

| File | Contents |
| --- | --- |
| `src/lib/sim.ts` | The simulation: position on the globe, heading, speed, pitch, roll, gifts and targets |
| `src/lib/scene.ts` | The three.js scene in two layers: the globe (the Earth, the target ring, falling gifts) below and the sleigh with the reindeer on top |
| `src/lib/poi.ts` | OpenBridge AR POIs as an HTML layer between the globe and the sleigh: the next stop with name and distance, the three stops after it, and a check mark on cities that have their gift |
| `src/lib/game.svelte.ts` | The game loop, keyboard and sync between windows |
| `src/lib/Sky.svelte` | The 3D view with the start card and messages |
| `src/lib/Conning.svelte` | The conning with the OpenBridge components |
| `src/lib/Ballast.svelte` | Ballast and energy: food in the stomach and waste in the bladder for each reindeer |
| `src/lib/Ecdis.svelte` | The ECDIS: own sleigh data, route, chart and toolbar |
| `src/lib/chart.ts` | Draws the ECDIS chart: the globe from Natural Earth (`world-atlas`, drawn with `d3-geo`), the route, the stops and the sleigh |
| `src/lib/alerts.ts` | The navigation alerts shared by the conning and the ECDIS |
| `src/lib/TopBar.svelte` | The OpenBridge top bar with the alert line, alert menu and brilliance menu |
| `src/lib/Finish.svelte` | The finish card with the total time when every gift is delivered |
| `src/lib/cities.ts` | The cities to deliver to |

### The sleigh icons

The drawings in `art/santa-sleigh/` (top, side, front and aft) become OpenBridge vessel images with `npm run vessels`, which runs automatically before a build. The script makes one SVG per view and palette in `public/vessels/`. The compass and the ECDIS use the top view (`vesselImageSrc`). The pitch and roll now share one OpenBridge attitude indicator (`obc-attitude`, from the `next` release of the components), which draws its own symbol, so the side and aft views are not used at the moment.

### The Earth map

The Earth uses images from NASA (free to use):

- **Blue Marble Next Generation, December 2004**, with topography and bathymetry. Real satellite images with the snow cover as it was in December. The Arctic Ocean shows as open water in the original, so the script adds sea ice in the Arctic and Hudson Bay.
- **GEBCO elevation data** becomes a normal map, so mountains and valleys catch the moonlight (the heights are exaggerated so the relief shows from the air).
- **Black Marble 2016** gives the city lights.

| File | Contents |
| --- | --- |
| `public/tex/earth-8k.jpg`, `earth.jpg` | Colour, 8192 and 4096 pixels wide |
| `public/tex/normal.jpg` | Relief (normal map) |
| `public/tex/rough.jpg` | Smooth water, so the moon reflects in the sea |
| `public/tex/lights-8k.jpg`, `lights.jpg` | City lights |

The 8k versions only load on machines with a large graphics card (`maxTextureSize` ≥ 16384) and not on touch screens.

Download the source files from `assets.science.nasa.gov` and run the script:

```sh
A=https://assets.science.nasa.gov/content/dam/science/esd/eo/images
mkdir -p /tmp/nasa && cd /tmp/nasa
curl -LO $A/bmng/bmng-topography-bathymetry/december/world.topo.bathy.200412.3x21600x10800.jpg
curl -LO $A/bmng/topography/gebco_08_rev_elev_21600x10800.jpg
curl -LO $A/imagerecords/144000/144898/BlackMarble_2016_3km.jpg
cd -
python3 scripts/earth-texture/nasa.py /tmp/nasa   # needs numpy and Pillow
```

#### Detail tiles

Close to the ground even 8k is blurry (5 km per pixel). So sharper tiles are laid over the Earth around the sleigh, made from NASA's full Blue Marble and Black Marble at 500 m per pixel. The tiles are 512×512 pixels in three levels (about 2.4 km, 1.2 km and 610 m per pixel), and only the tiles near the camera are loaded. The sea and areas closer to the poles than 80° have no tiles; there the Earth texture shows. Each tile also has its own city lights (where there are lights), so cities become glowing patches of the right shape instead of square blobs. Relief and roughness come from the Earth textures, so the tiles are lit the same as the rest of the Earth.

| File | Contents |
| --- | --- |
| `scripts/earth-texture/tiles.py` | Cuts the NASA images into tiles in `<z>/<x>_<y>.jpg` (city lights in `l/<z>/<x>_<y>.jpg`) and writes `index.json` |
| `scripts/earth-texture/seaice.py` | The sea ice and the city light filter, shared by the Earth texture and the tiles so they meet without a seam |
| `src/lib/tiles.ts` | Picks, loads and draws the tiles around the camera |

The tiles are about 210 MB and are not in the repository. The deploy workflow downloads the 16 NASA parts (about 700 MB), makes the tiles and caches them until `tiles.py` or `seaice.py` changes. Without tiles (for example with `npm run dev`) only the Earth texture shows. To test the tiles locally:

```sh
A=https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/december
mkdir -p /tmp/nasa
for t in A1 A2 B1 B2 C1 C2 D1 D2; do
  curl -Lo /tmp/nasa/world.topo.bathy.200412.3x21600x21600.$t.jpg $A/world.topo.bathy.200412.3x21600x21600.$t.jpg
  curl -Lo /tmp/nasa/BlackMarble_2016_$t.jpg https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144898/BlackMarble_2016_$t.jpg
done
python3 scripts/earth-texture/tiles.py /tmp/nasa public/tiles 2   # about 3 GB memory per process
```

The old, drawn Earth map made from Natural Earth (`tex.py`) is still in `scripts/earth-texture/`.
