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
  stadioner: { namn: 'Stadion & arenor', rubrik: 'Arena' },
  parker: { namn: 'Världsarv & parker', rubrik: 'Världsarv' },
  flygplatser: { namn: 'Flygplatser', rubrik: 'Flygplats' },
  sevsverige: { namn: 'Svenska sevärdheter', rubrik: 'Sevärdhet', sverige: true },
  landskap: { namn: 'Svenska landskap', rubrik: 'Landskap', sverige: true },
  landskapsdjur: { namn: 'Landskapsdjur', rubrik: 'Landskapsdjur', sverige: true },
  landskapsfagel: { namn: 'Landskapsfåglar', rubrik: 'Landskapsfågel', sverige: true, ejLatt: true },
  landskapsfisk: { namn: 'Landskapsfiskar', rubrik: 'Landskapsfisk', sverige: true, ejLatt: true },
  landskapsvaxt: { namn: 'Landskapsväxter', rubrik: 'Landskapsväxt', sverige: true },
  lan: { namn: 'Svenska län', rubrik: 'Län', sverige: true },
  kommuner: { namn: 'Svenska kommuner', rubrik: 'Kommun', sverige: true, skala: 80 }, // kommunerna är små: strängare poäng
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

// Minne av redan ställda frågor per kategori och nivå (på den här enheten), så att samma fråga inte kommer om och om igen.
// När alla frågor i en kategori har kommit nollställs minnet och bunken blandas om.
function lasSett(nyckel) {
  try { return new Set(JSON.parse(localStorage.getItem(nyckel) || '[]')); } catch { return new Set(); }
}
function sparaSett(nyckel, sett) {
  try { localStorage.setItem(nyckel, JSON.stringify([...sett])); } catch { /* lagring otillgänglig: ingen historik */ }
}

// Väljer upp till antal frågor ur urval, varvat per typ och utan namn i redan.
function valjUr(urval, antal, redan) {
  // Blandade listor varvas per typ så att ingen typ dominerar
  const typer = blanda([...new Set(urval.map(x => x.typ))].map(typ => blanda(urval.filter(x => x.typ === typ))));
  const valda = [];
  for (let v = 0; valda.length < antal && typer.some(t => t.length); v++) {
    const f = typer[v % typer.length].pop();
    if (f && !redan.has(f.n)) { redan.add(f.n); valda.push(f); }
  }
  return valda;
}

// Returnerar [{k: kategori, i: index}] utan upprepade namn: alla frågor i en kategori, sedan nästa, i vald ordning.
export async function valjFragor(kategorier, niva, perKategori) {
  const namn = new Set(), ut = [];
  for (const k of kategorier) {
    const lista = await ladda(k);
    // niva 'medelsvar': bara medel och svår (fåglar, fiskar). niva 'alla': kategorier med en enda svårighetsgrad (kommuner) ingår på alla nivåer
    const urval = lista.map((x, i) => ({ k, i, n: x.n, niva: x.niva, typ: x.typ })).filter(x => x.niva === niva || x.niva === 'alla' || (x.niva === 'medelsvar' && niva !== 'latt'));
    const nyckel = `kartspel-sett-${k}-${niva}`;
    let sett = lasSett(nyckel);
    // Först frågor som inte kommit sedan senaste nollställningen; räcker de inte fylls resten på ur hela urvalet
    let valda = valjUr(urval.filter(x => !sett.has(x.n)), perKategori, namn);
    if (valda.length < perKategori) {
      sett = new Set();
      valda = valda.concat(valjUr(urval, perKategori - valda.length, namn));
    }
    for (const f of valda) sett.add(f.n);
    sparaSett(nyckel, sett);
    ut.push(...blanda(valda.map(f => ({ k: f.k, i: f.i }))));
  }
  return ut;
}

export async function hamtaFraga({ k, i }) {
  const lista = await ladda(k);
  let objekt = lista[i];
  // Landskapsdjur/-växter pekar på ett landskap: yta och mittpunkt hämtas därifrån
  if (objekt.yta) {
    const l = (await ladda('landskap')).find(x => x.n === objekt.yta);
    return { ...objekt, lat: l.lat, lng: l.lng, polys: l.polys, kategori: k, visningsnamn: objekt.n };
  }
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

// Placeringspoäng: närmast får lika många poäng som gruppen är stor, därefter en mindre per placering.
// Samma avstånd ger samma poäng. Utan svar ges 0.
export function placeringspoang(resultat, gruppstorlek) {
  const svar = Object.values(resultat).filter(r => r.km !== undefined);
  for (const r of svar) r.p = gruppstorlek - svar.filter(a => a.km < r.km).length;
  return resultat;
}

// Strängare poängskala på Sverigekartan
export const poang = (d, kategori) => Math.round(1000 * Math.exp(-d / (KATEGORIER[kategori]?.skala ?? (KATEGORIER[kategori]?.sverige ? 200 : 1500))));
