// Spellogik utan gränssnitt: frågeurval, avstånd och poäng.
export const FRAGOR_PER_OMGANG = 10;
export const KATEGORIER = {
  huvudstader: { namn: 'Huvudstäder', rubrik: 'Huvudstad' },
  stader: { namn: 'Städer', rubrik: 'Stad' },
  lander: { namn: 'Länder', rubrik: 'Land' },
  floder: { namn: 'Floder', rubrik: 'Flod' },
  sjoar: { namn: 'Sjöar', rubrik: 'Sjö' },
  berg: { namn: 'Berg', rubrik: 'Berg' },
  oknar: { namn: 'Öknar', rubrik: 'Öken' },
  oar: { namn: 'Öar', rubrik: 'Ö' },
  sevardheter: { namn: 'Sevärdheter', rubrik: 'Sevärdhet' },
  sevsverige: { namn: 'Svenska sevärdheter', rubrik: 'Sevärdhet', sverige: true },
  sverige: { namn: 'Sverige (mix)', rubrik: 'Sverige', sverige: true }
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
  const valda = kategori === 'blandat' ? Object.keys(KATEGORIER).filter(k => !KATEGORIER[k].sverige) : [kategori];
  const pooler = [];
  for (const k of valda) {
    const lista = await ladda(k);
    const urval = lista.map((x, i) => ({ k, i, n: x.n, niva: x.niva, typ: x.typ })).filter(x => x.niva === niva);
    // Blandade listor delas upp per typ så att ingen typ dominerar
    for (const typ of new Set(urval.map(x => x.typ))) pooler.push(blanda(urval.filter(x => x.typ === typ)));
  }
  const namn = new Set(), ut = [];
  blanda(pooler);
  for (let varv = 0; ut.length < antal && pooler.some(p => p.length); varv++) {
    const f = pooler[varv % pooler.length].pop();
    if (f && !namn.has(f.n)) { namn.add(f.n); ut.push({ k: f.k, i: f.i }); }
  }
  return blanda(ut);
}

export async function hamtaFraga({ k, i }) {
  const lista = await ladda(k);
  const objekt = lista[i];
  const dubblett = objekt.land && lista.filter(x => x.n === objekt.n).length > 1;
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

// Närmaste punkt på en linje (floder), räknat i ett lokalt plan runt markeringen
function narmastPaLinje(linjer, lat, lng) {
  const skala = Math.cos(lat * Math.PI / 180);
  let bast = Infinity, mal = null;
  for (const linje of linjer) for (let i = 1; i < linje.length; i++) {
    const [x1, y1] = linje[i - 1], [x2, y2] = linje[i];
    const dx = (x2 - x1) * skala, dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((lng - x1) * skala * dx + (lat - y1) * dy) / (dx * dx + dy * dy || 1)));
    const y = y1 + t * (y2 - y1), x = x1 + t * (x2 - x1);
    const d = km(lat, lng, y, x);
    if (d < bast) { bast = d; mal = [y, x]; }
  }
  return { km: bast, mal };
}

// Avstånd i km samt närmaste rätta punkt. Ytor (länder, sjöar, öar, öknar): 0 km inom ytan, annars till närmaste kant.
export function avstand(fraga, lat, lng) {
  if (fraga.linjer) return narmastPaLinje(fraga.linjer, lat, lng);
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

// Strängare poängskala på Sverigekartan
export const poang = (d, kategori) => Math.round(1000 * Math.exp(-d / (KATEGORIER[kategori]?.sverige ? 200 : 1500)));
