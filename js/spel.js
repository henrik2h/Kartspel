// Spellogik utan gränssnitt: frågeurval, avstånd och poäng.
export const FRAGOR_PER_OMGANG = 10;
export const KATEGORIER = {
  huvudstader: { namn: 'Huvudstäder', fil: 'huvudstader', rubrik: 'Huvudstad', granser: [60, 130] },
  stader: { namn: 'Städer', fil: 'stader', rubrik: 'Stad', granser: [150, 450] },
  lander: { namn: 'Länder', fil: 'lander', rubrik: 'Land', granser: [60, 130] }
};
export const NIVAER = { latt: 'Lätt', medel: 'Medel', svar: 'Svår' };

const cache = {};
export async function ladda(namn) {
  cache[namn] ??= fetch(`data/${namn}.json`).then(r => {
    if (!r.ok) throw new Error(`Kunde inte läsa ${namn}`);
    return r.json();
  }).catch(e => { delete cache[namn]; throw e; });
  return cache[namn];
}

function blanda(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Returnerar [{k: kategori, i: index}] utan upprepade namn.
export async function valjFragor(kategori, niva, antal) {
  const valda = kategori === 'blandat' ? Object.keys(KATEGORIER) : [kategori];
  const pooler = [];
  for (const k of valda) {
    const lista = await ladda(KATEGORIER[k].fil);
    const [a, b] = KATEGORIER[k].granser;
    const [fran, till] = { latt: [0, a], medel: [a, b], svar: [b, lista.length] }[niva];
    pooler.push(blanda(lista.slice(fran, till).map((x, i) => ({ k, i: fran + i, n: x.n }))));
  }
  const namn = new Set(), ut = [];
  for (let varv = 0; ut.length < antal && pooler.some(p => p.length); varv++) {
    const f = pooler[varv % pooler.length].pop();
    if (f && !namn.has(f.n)) { namn.add(f.n); ut.push({ k: f.k, i: f.i }); }
  }
  return blanda(ut);
}

export async function hamtaFraga({ k, i }) {
  const lista = await ladda(KATEGORIER[k].fil);
  const objekt = lista[i];
  const dubblett = k !== 'lander' && lista.filter(x => x.n === objekt.n).length > 1;
  return { ...objekt, kategori: k, visningsnamn: dubblett ? `${objekt.n} (${objekt.land})` : objekt.n };
}

export function km(lat1, lng1, lat2, lng2) {
  const r = Math.PI / 180;
  const h = Math.sin((lat2 - lat1) * r / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lng2 - lng1) * r / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function iRing(lat, lng, ring) {
  let inne = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < (xj - xi) * (lat - yi) / (yj - yi) + xi) inne = !inne;
  }
  return inne;
}

// Avstånd i km samt närmaste rätta punkt. Länder: 0 km inom landet, annars till närmaste gräns.
export function avstand(fraga, lat, lng) {
  if (!fraga.polys) return { km: km(lat, lng, fraga.lat, fraga.lng), mal: [fraga.lat, fraga.lng] };
  for (const poly of fraga.polys) {
    if (iRing(lat, lng, poly[0]) && !poly.slice(1).some(h => iRing(lat, lng, h))) return { km: 0, mal: [lat, lng] };
  }
  let bast = Infinity, mal = null;
  for (const poly of fraga.polys) for (const ring of poly) for (const [x, y] of ring) {
    const d = km(lat, lng, y, x);
    if (d < bast) { bast = d; mal = [y, x]; }
  }
  return { km: bast, mal };
}

export const poang = d => Math.round(1000 * Math.exp(-d / 1500));
