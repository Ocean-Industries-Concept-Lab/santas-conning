// Turns the santa-sleigh drawings in art/santa-sleigh into OpenBridge vessel images,
// one SVG per view and palette, in public/vessels.
//
// OpenBridge draws a custom vessel image (vesselImageSrc, vesselImageSideSrc, vesselImageForeSrc)
// as an <image>, so the SVG cannot read the page's CSS variables. The colours are therefore
// written in per palette. They are the computed values of
//   fill:   --instrument-frame-primary-color
//   stroke: --instrument-tick-mark-secondary-color
// in @oicl/openbridge-webcomponents 2.1.1. Run `npm run vessels` after changing the drawings.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const PALETTES = {
  bright: { fill: '#ffffff', stroke: '#343434' },
  day: { fill: '#ffffff', stroke: '#8e8e8e' },
  dusk: { fill: '#242424', stroke: '#8b8b8b' },
  night: { fill: '#000000', stroke: '#9e6c4a' }
};
const VIEWS = ['top', 'side', 'aft', 'front'];
const short = d => d.replace(/-?\d+\.\d+/g, n => String(Math.round(parseFloat(n) * 10) / 10));

mkdirSync('public/vessels', { recursive: true });
for (const view of VIEWS) {
  const src = readFileSync(`art/santa-sleigh/santa-sleigh_${view}.svg`, 'utf8');
  const viewBox = src.match(/viewBox="([^"]+)"/)[1];
  const paths = [...src.matchAll(/<path[^>]*\sd="([^"]+)"[^>]*\/>/g)].map(m => short(m[1]));
  if (paths.length !== 2) throw new Error(`${view}: expected 2 paths, found ${paths.length}`);
  for (const [name, c] of Object.entries(PALETTES)) {
    // The drawings were made in a 320 px frame; at 160 px the 1 and 2 px lines become 0.5 and 1.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="${viewBox}" fill="none">` +
      `<path d="${paths[0]}" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>` +
      `<path d="${paths[1]}" fill="none" stroke="${c.stroke}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>` +
      `</svg>\n`;
    writeFileSync(`public/vessels/santa-sleigh-${view}-${name}.svg`, svg);
  }
}
console.log(`Wrote ${VIEWS.length * Object.keys(PALETTES).length} vessel images to public/vessels`);
