# Santa's conning

Fly julenissens slede over jorden. Øverst ser du sleden bakfra i 3D. Nederst er en julenisse-conning bygd med [OpenBridge-komponentene](https://github.com/Ocean-Industries-Concept-Lab/openbridge-webcomponents): kompass, fart, stamp og rull, og reinsdyrspannet vist som azimuth-thrustere.

**Spill:** https://ocean-industries-concept-lab.github.io/santas-conning/

## Styring

| Tast | Funksjon |
| --- | --- |
| ← → | Retning på reinsdyra (babord / styrbord) |
| ↑ ↓ | Pådrag fra reinsdyra |
| W / S | Stig og senk |
| Mellomrom | Slipp gave |
| A | Rudolf-autopilot av/på |
| T | Bytt mål |
| P | Tøm waste (under 20 km/s) |

### Spillkontroller

Xbox- og Nintendo-kontrollere (Switch Pro, Joy-Con-par) virker i nettleseren. Koble til og trykk en knapp. Knappene følger bokstaven som står på dem, så A er A både på Xbox og Nintendo.

| Kontroller | Funksjon |
| --- | --- |
| Venstre stikke / styrekors ← → | Retning på reinsdyra |
| Venstre stikke / styrekors ↑ ↓ | Pådrag |
| RB/RT (R/ZR) eller høyre stikke opp | Stig |
| LB/LT (L/ZL) eller høyre stikke ned | Senk |
| A | Slipp gave |
| X | Rudolf-autopilot av/på |
| Y | Bytt mål |
| Start (+) | Start ferden |

Kontrollere som støtter det, rister litt når en gave slippes.

Neste stopp er merket med en stor OpenBridge AR-POI med navn og avstand, og de tre stoppene etter det med mindre, nummererte POI-er (2.–4.). Kom innenfor den gylne ringen rundt byen og slipp en gave. Byer som har fått gave, får en hake. Sekken har 24 gaver. Når den er tom, flyr du hjem til Nordpolen for påfyll.

Klokka starter når du tar av og stopper når den siste byen har fått gaven sin. Da får du se total tid, hvor mange gaver du leverte og hvor mange som bommet. Klokka teller spilltid, så tid nettleseren henger eller vinduet er skjult, telles ikke.

## To skjermer på én PC

Appen kan deles på to vinduer, ett for 3D-utsikten og ett for conningen:

- Trykk **Del på to vinduer** i 3D-visningen, eller åpn adressene direkte:
  - `…/santas-conning/#utsikt` – bare 3D-utsikten
  - `…/santas-conning/#conning` – bare conningen, med større instrumenter og leveringsliste
- Dra hvert vindu til sin skjerm og trykk **Fullskjerm**.
- Du kan styre fra begge vinduene. Paletten (dag, skumring, natt) følger med i begge.

### Ballast og energi

Trykk **Ballast og energi** i conningen, eller åpn `…/santas-conning/#ballast`, for en egen skjerm over reinsdyrspannet sett ovenfra med baugen mot høyre. For hvert reinsdyr ser du to tanker:

- **Mage**: lav i magen (kg, maks 12). Reinsdyra bruker mat etter hvor hardt de drar, så mer pådrag tømmer magen fortere.
- **Waste**: waste i blæra (l, maks 3). Fylles opp etter hvert som maten fordøyes.

Til høyre står energi og ballast for hele spannet: forbruk nå, hvem som først går tom for mat eller får full blære, og slagside og trim fra wasten. Reinsdyra fyller magen og tømmer blæra på Nordpolen når de er hjemme for påfyll av gaver. Underveis kan du tømme waste med **Tøm waste** (tast <kbd>P</kbd>) når farten er under 20 km/s. Lite mat eller full blære gir varsel både her og i conningen.

Mat og waste påvirker hvordan sleden flyr:

- Et reinsdyr med under 15 % mat i magen trekker svakere, og med tom mage bare en femtedel. Det gir lavere fart, og thrusterne i conningen viser det reduserte pådraget.
- Waste gjør sleden tyngre. Er alle blærene fulle, mister sleden en femtedel av toppfarten og stiger saktere.
- Mer waste på den ene siden gir slagside (0,8° per liter), og mer waste foran eller bak gir trim (0,6° per liter). Det synes i rull- og stampmåleren.

Vinduene må være i samme nettleser på samme maskin. De snakker sammen via `BroadcastChannel`. Ett vindu eier simuleringen om gangen (avgjort med en Web Lock) og sender tilstanden ca. 30 ganger i sekundet. De andre regner videre mellom oppdateringene, slik at bevegelsen blir jevn. Lukker du vinduet som eier simuleringen, eller skjuler det, tar det andre over.

## Utvikling

```sh
npm install
npm run dev      # http://localhost:5173
npm run check    # svelte-check
npm run build    # bygger til dist/
```

Pushes til `main` bygges og publiseres til GitHub Pages av `.github/workflows/deploy.yml`. Under **Settings → Pages** må kilden være satt til **GitHub Actions**.

## Oppbygging

| Fil | Innhold |
| --- | --- |
| `src/lib/sim.ts` | Simuleringen: posisjon på kula, kurs, fart, stamp, rull, gaver og mål |
| `src/lib/scene.ts` | three.js-scenen i to lag: globen (jorda, mål-ringen, fallende gaver) nederst og sleden med reinsdyra øverst |
| `src/lib/poi.ts` | OpenBridge AR-POI-er som et HTML-lag mellom globen og sleden: neste stopp med navn og avstand, de tre neste stoppene etter det, og hake på byer som har fått gave |
| `src/lib/game.svelte.ts` | Spill-løkka, tastatur og synkronisering mellom vinduer |
| `src/lib/Sky.svelte` | 3D-utsikten med startkort og meldinger |
| `src/lib/Conning.svelte` | Conningen med OpenBridge-komponentene |
| `src/lib/Ballast.svelte` | Ballast og energi: mat i magen og waste i blæra for hvert reinsdyr |
| `src/lib/Finish.svelte` | Sluttkortet med total tid når alle gavene er levert |
| `src/lib/cities.ts` | Byene du skal levere til |

### Sledeikonene

Tegningene i `art/santa-sleigh/` (topp, side, front og akter) blir til OpenBridge-fartøysbilder med `npm run vessels`, som kjøres automatisk før bygg. Skriptet lager én SVG per visning og palett i `public/vessels/`. Kompasset bruker toppvisningen (`vesselImageSrc`), stamp bruker sidevisningen (`vesselImageSideSrc`), og rull bruker aktervisningen (`vesselImageForeSrc`).

### Jordkartet

Jorda bruker bilder fra NASA (fritt til bruk):

- **Blue Marble Next Generation, desember 2004**, med topografi og havbunn. Ekte satellittbilder med snødekket slik det var i desember. Polhavet vises som åpent vann i originalen, så skriptet legger på havis i Arktis og Hudsonbukta.
- **GEBCO-høydedata** blir til et normalkart, slik at fjell og daler fanger månelyset (høydene er overdrevet for at relieffet skal synes fra lufta).
- **Black Marble 2016** gir bylysene.

| Fil | Innhold |
| --- | --- |
| `public/tex/earth-8k.jpg`, `earth.jpg` | Farger, 8192 og 4096 piksler bred |
| `public/tex/normal.jpg` | Relieff (normalkart) |
| `public/tex/rough.jpg` | Glatt vann, så månen speiler seg i havet |
| `public/tex/lights-8k.jpg`, `lights.jpg` | Bylys |

8k-versjonene lastes bare på maskiner med stort grafikkort (`maxTextureSize` ≥ 16384) og ikke på berøringsskjermer.

Last ned kildefilene fra `assets.science.nasa.gov` og kjør skriptet:

```sh
A=https://assets.science.nasa.gov/content/dam/science/esd/eo/images
mkdir -p /tmp/nasa && cd /tmp/nasa
curl -LO $A/bmng/bmng-topography-bathymetry/december/world.topo.bathy.200412.3x21600x10800.jpg
curl -LO $A/bmng/topography/gebco_08_rev_elev_21600x10800.jpg
curl -LO $A/imagerecords/144000/144898/BlackMarble_2016_3km.jpg
cd -
python3 scripts/earth-texture/nasa.py /tmp/nasa   # krever numpy og Pillow
```

#### Detaljfliser

Nær bakken blir selv 8k uskarpt (5 km per piksel). Derfor legges det skarpere fliser over jorda rundt sleden, laget fra NASAs fulle Blue Marble og Black Marble på 500 m per piksel. Flisene er 512×512 piksler i tre nivåer (ca. 2,4 km, 1,2 km og 610 m per piksel), og bare flisene nær kameraet lastes. Hav og områder nærmere polene enn 80° har ikke fliser; der vises jordteksturen. Hver flis har også egne bylys (der det er lys), så byer blir lysende flekker i riktig form i stedet for firkantede klatter. Relieff og ruhet kommer fra jordteksturene, så flisene blir lyssatt likt med resten av jorda.

| Fil | Innhold |
| --- | --- |
| `scripts/earth-texture/tiles.py` | Kutter NASA-bildene til fliser i `<z>/<x>_<y>.jpg` (bylys i `l/<z>/<x>_<y>.jpg`) og lager `index.json` |
| `scripts/earth-texture/seaice.py` | Havisen og bylysfilteret, felles for jordteksturen og flisene så de møtes uten skjøt |
| `src/lib/tiles.ts` | Velger, laster og tegner flisene rundt kameraet |

Flisene er rundt 210 MB og ligger ikke i repoet. Deploy-workflowen laster ned de 16 NASA-delene (ca. 700 MB), lager flisene og cacher dem til `tiles.py` eller `seaice.py` endres. Uten fliser (for eksempel med `npm run dev`) vises bare jordteksturen. Vil du teste flisene lokalt:

```sh
A=https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/december
mkdir -p /tmp/nasa
for t in A1 A2 B1 B2 C1 C2 D1 D2; do
  curl -Lo /tmp/nasa/world.topo.bathy.200412.3x21600x21600.$t.jpg $A/world.topo.bathy.200412.3x21600x21600.$t.jpg
  curl -Lo /tmp/nasa/BlackMarble_2016_$t.jpg https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144898/BlackMarble_2016_$t.jpg
done
python3 scripts/earth-texture/tiles.py /tmp/nasa public/tiles 2   # ca. 3 GB minne per prosess
```

Det gamle, tegnede jordkartet laget fra Natural Earth (`tex.py`) ligger fortsatt i `scripts/earth-texture/`.
