import fs from 'fs'; import * as topo from 'topojson-client';
const t=JSON.parse(fs.readFileSync('node_modules/world-atlas/land-50m.json'));
const f=topo.feature(t,t.objects.land);
const polys=[];
for(const g of (f.features||[f])){const geom=g.geometry; const P=geom.type==='Polygon'?[geom.coordinates]:geom.coordinates; for(const p of P) polys.push(p);}
fs.writeFileSync('land.json',JSON.stringify(polys));
console.log(polys.length);
