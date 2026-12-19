// Bakgrundskarta ritad som rutor (canvas). Geometrin projiceras en gång och återanvänds,
// så att panorering och zoom bara flyttar färdiga bilder i stället för att rita om allt.
const RUTA = 256;
// Detaljnivåer: [högsta zoom, minsta punktavstånd] där världen är 256 enheter bred (ca 1 bildpunkt)
const NIVAER = [[2, 0.2], [4, 0.06], [6, 0.015], [Infinity, 0]];
const BUDGET_MS = 10;      // ritid per bildruta innan skärmen får uppdateras

function projicera([lng, lat]) {
  const s = Math.sin(Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI / 180);
  return [(lng + 180) / 360 * RUTA, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * RUTA];
}

function forenkla(punkter, steg) {
  if (!steg) return punkter;
  const ut = [punkter[0]];
  for (let i = 1; i < punkter.length - 1; i++) {
    const [x, y] = punkter[i], [fx, fy] = ut[ut.length - 1];
    if (Math.abs(x - fx) + Math.abs(y - fy) >= steg) ut.push(punkter[i]);
  }
  ut.push(punkter[punkter.length - 1]);
  return ut;
}

// En form per yta (med hål) eller linje, med omslutande rektangel för snabb sållning
function form(delar, yta) {
  const punkter = delar.filter(d => d.length > 1).map(d => d.map(projicera));
  const ruta = [Infinity, Infinity, -Infinity, -Infinity];
  for (const del of punkter) for (const [x, y] of del) {
    ruta[0] = Math.min(ruta[0], x); ruta[1] = Math.min(ruta[1], y);
    ruta[2] = Math.max(ruta[2], x); ruta[3] = Math.max(ruta[3], y);
  }
  return { punkter, ruta, yta, banor: [] };
}

// Banan för en detaljnivå byggs första gången den behövs
function bana(f, niva) {
  if (!f.banor[niva]) {
    const p = new Path2D();
    for (const del of f.punkter) {
      forenkla(del, NIVAER[niva][1]).forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y));
      if (f.yta) p.closePath();
    }
    f.banor[niva] = p;
  }
  return f.banor[niva];
}

// g.nu = vilket objekt (land) formen tillhör, så att ett lands alla delar får samma nyans
function former(geo, ut = [], g = { n: 0, nu: 0 }) {
  if (!geo) return ut;
  const c = geo.coordinates;
  const yta = f => Object.assign(f, { grupp: g.nu });
  if (geo.type === 'FeatureCollection') geo.features.forEach(f => former(f, ut, g));
  else if (geo.type === 'Feature') { g.nu = g.n++; former(geo.geometry, ut, g); }
  else if (geo.type === 'GeometryCollection') geo.geometries.forEach(x => former(x, ut, g));
  else if (geo.type === 'Polygon') ut.push(yta(form(c, true)));
  else if (geo.type === 'MultiPolygon') c.forEach(p => ut.push(yta(form(p, true))));
  else if (geo.type === 'LineString') ut.push(form([c], false));
  else if (geo.type === 'MultiLineString') c.forEach(l => ut.push(form([l], false)));
  else if (Array.isArray(geo)) geo.forEach(x => former(x, ut, g));
  return ut;
}

const sparade = new WeakMap();
function formerFor(geo) {
  if (!sparade.has(geo)) sparade.set(geo, former(geo));
  return sparade.get(geo);
}

// Ger varje land en nyans (0..antal-1) så att grannländer får olika, där grannar är länder
// som delar minst en hörnpunkt. Girig färgläggning: mest omgivna länder först, och varje land
// väljer den nyans som ligger längst från grannarnas.
function tilldelaNyanser(lista, antal) {
  if (lista.nyansad === antal) return;
  const vid = new Map(), grannar = new Map();
  for (const f of lista) {
    if (!f.yta) continue;
    if (!grannar.has(f.grupp)) grannar.set(f.grupp, new Set());
    for (const del of f.punkter) for (const [x, y] of del) {
      const nyckel = x + ',' + y, andra = vid.get(nyckel);
      if (!andra) { vid.set(nyckel, [f.grupp]); continue; }
      if (andra.includes(f.grupp)) continue;
      for (const o of andra) { grannar.get(f.grupp).add(o); grannar.get(o).add(f.grupp); }
      andra.push(f.grupp);
    }
  }
  const nyans = new Map();
  [...grannar.keys()].sort((a, b) => grannar.get(b).size - grannar.get(a).size).forEach(land => {
    const used = [...grannar.get(land)].filter(o => nyans.has(o)).map(o => nyans.get(o));
    let bast = 0, bastAvstand = -1;
    for (let k = 0; k < antal; k++) {
      const avstand = used.length ? Math.min(...used.map(u => Math.abs(u - k))) : 1;
      if (avstand > bastAvstand) { bast = k; bastAvstand = avstand; }
    }
    nyans.set(land, bast);
  });
  for (const f of lista) if (f.yta) f.nyans = nyans.get(f.grupp);
  lista.nyansad = antal;
}

// Rutorna ritas i kö, så att fingerrörelser hinner behandlas mellan dem
const ko = [];
let igang = false;
function arbeta() {
  const start = performance.now();
  while (ko.length && performance.now() - start < BUDGET_MS) ko.shift()();
  igang = ko.length > 0;
  if (igang) requestAnimationFrame(arbeta);
}
function koa(jobb) {
  ko.push(jobb);
  if (!igang) { igang = true; requestAnimationFrame(arbeta); }
}

function rita(duk, koord, tathet, data) {
  const c = duk.getContext('2d');
  const s = 2 ** koord.z, sida = RUTA / s, marg = 2 / s;
  const x0 = koord.x * sida - marg, y0 = koord.y * sida - marg;
  const x1 = x0 + sida + 2 * marg, y1 = y0 + sida + 2 * marg;
  const niva = NIVAER.findIndex(([zoom]) => koord.z <= zoom);
  c.setTransform(s * tathet, 0, 0, s * tathet, -koord.x * RUTA * tathet, -koord.y * RUTA * tathet);
  c.lineJoin = c.lineCap = 'round';
  for (const lager of data) {
    c.lineWidth = lager.bredd / s;
    c.strokeStyle = lager.linje;
    if (lager.fyll) c.fillStyle = lager.fyll;
    // klipp: lagret ritas bara över landytorna i lagret med klippkalla (annars första lagret) (kommunpolygoner innehåller annars hav)
    c.save();
    if (lager.klipp) {
      const land = new Path2D();
      for (const f of (data.find(l => l.klippkalla) || data[0]).former) {
        const [a, b, d, e] = f.ruta;
        if (f.yta && !(d < x0 || a > x1 || e < y0 || b > y1)) land.addPath(bana(f, niva));
      }
      c.clip(land, 'evenodd');
    }
    for (const f of lager.former) {
      const [a, b, d, e] = f.ruta;
      if (d < x0 || a > x1 || e < y0 || b > y1) continue;
      if ((d - a) * s < 0.6 && (e - b) * s < 0.6) continue; // mindre än en bildpunkt
      const p = bana(f, niva);
      if (f.yta && lager.fyll) {
        if (lager.nyanser) c.fillStyle = lager.nyanser[f.nyans] || lager.fyll;
        c.fill(p, 'evenodd');
      }
      c.stroke(p);
    }
    c.restore();
  }
}

// skikt: [{ geo, fyll, linje, bredd, nyanser?, klipp? }], ritas i angiven ordning.
// nyanser: lista med fyllfärger; då får varje land (objekt) en av dem, olika för grannländer.
export function bakgrundslager(skikt) {
  const data = skikt.map(s => {
    const former = formerFor(s.geo);
    if (s.nyanser) tilldelaNyanser(former, s.nyanser.length);
    return { ...s, former };
  });
  const Lager = L.GridLayer.extend({
    createTile(koord, klar) {
      const duk = document.createElement('canvas');
      const tathet = Math.min(2, window.devicePixelRatio || 1);
      duk.width = duk.height = RUTA * tathet;
      koa(() => {
        // Rutor som hunnit bli inaktuella hoppas över
        if (duk.isConnected) rita(duk, koord, tathet, data);
        klar(null, duk);
      });
      return duk;
    }
  });
  return new Lager({ noWrap: true, keepBuffer: 4, updateWhenIdle: false, updateWhenZooming: false });
}
