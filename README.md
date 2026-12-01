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

Kom innenfor den gylne ringen rundt byen og slipp en gave. Sekken har 24 gaver. Når den er tom, flyr du hjem til Nordpolen for påfyll.

## To skjermer på én PC

Appen kan deles på to vinduer, ett for 3D-utsikten og ett for conningen:

- Trykk **Del på to vinduer** i 3D-visningen, eller åpn adressene direkte:
  - `…/santas-conning/#utsikt` – bare 3D-utsikten
  - `…/santas-conning/#conning` – bare conningen, med større instrumenter og leveringsliste
- Dra hvert vindu til sin skjerm og trykk **Fullskjerm**.
- Du kan styre fra begge vinduene. Paletten (dag, skumring, natt) følger med i begge.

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
| `src/lib/scene.ts` | three.js-scenen: jorda, sleden, reinsdyra, mål-ringen og fallende gaver |
| `src/lib/game.svelte.ts` | Spill-løkka, tastatur og synkronisering mellom vinduer |
| `src/lib/Sky.svelte` | 3D-utsikten med startkort og meldinger |
| `src/lib/Conning.svelte` | Conningen med OpenBridge-komponentene |
| `src/lib/cities.ts` | Byene du skal levere til |

### Sledeikonene

Tegningene i `art/santa-sleigh/` (topp, side, front og akter) blir til OpenBridge-fartøysbilder med `npm run vessels`, som kjøres automatisk før bygg. Skriptet lager én SVG per visning og palett i `public/vessels/`. Kompasset bruker toppvisningen (`vesselImageSrc`), stamp bruker sidevisningen (`vesselImageSideSrc`), og rull bruker aktervisningen (`vesselImageForeSrc`).

### Jordkartet

`public/tex/earth.jpg` (snødekt natt-jord) og `public/tex/lights.jpg` (bylys) er laget fra Natural Earth-data via [world-atlas](https://github.com/topojson/world-atlas) med skriptene i `scripts/earth-texture/`:

```sh
cd scripts/earth-texture
npm install --no-save world-atlas@2 topojson-client@3
node tojson.mjs          # land-50m → land.json
python3 tex.py           # krever numpy og Pillow
```
