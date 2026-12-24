// Spellogik utan gränssnitt: frågeurval, avstånd och poäng.
export const FRAGOR_PER_OMGANG = 10;
export const KATEGORIER = {
  huvudstader: { namn: 'Huvudstäder', rubrik: 'Huvudstad' },
  stader: { namn: 'Städer', rubrik: 'Stad' },
  lander: { namn: 'Länder', rubrik: 'Land' },
  natur: { namn: 'Natur', rubrik: 'Natur' }, // sjöar, floder, sund, öknar och öar
  berg: { namn: 'Berg', rubrik: 'Berg' }, // berg, bergskedjor och skidorter
  sevardheter: { namn: 'Sevärdheter & världsarv', rubrik: 'Sevärdhet' },
  stadioner: { namn: 'Stadion & arenor', rubrik: 'Arena' },
  flygplatser: { namn: 'Flygplatser', rubrik: 'Flygplats' },
  sevsverige: { namn: 'Svenska sevärdheter', rubrik: 'Sevärdhet', sverige: true },
  symboler: { namn: 'Landskapssymboler', rubrik: 'Landskapssymbol', sverige: true }, // djur, fåglar, fiskar och växter (fåglar och fiskar bara på medel/svår)
  lanlandskap: { namn: 'Län & landskap', rubrik: 'Län', sverige: true },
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
const SMA_TYP = 15;
function valjUr(urval, antal, redan, storlek = new Map()) {
  // Blandade listor varvas per typ så att ingen typ dominerar
  const typer = blanda([...new Set(urval.map(x => x.typ))].map(typ => blanda(urval.filter(x => x.typ === typ))));
  const valda = [], tagna = new Map();
  // Mycket små typer (färre än SMA_TYP frågor på vald nivå, t.ex. sund) får högst en fråga per omgång så att de räcker längre
  const tak = typ => (storlek.get(typ) ?? Infinity) < SMA_TYP ? 1 : Infinity;
  for (let v = 0; valda.length < antal && typer.some(t => t.length && (tagna.get(t[t.length - 1].typ) || 0) < tak(t[t.length - 1].typ)); v++) {
    const t = typer[v % typer.length];
    if (!t.length || (tagna.get(t[t.length - 1].typ) || 0) >= tak(t[t.length - 1].typ)) continue;
    const f = t.pop();
    if (!redan.has(f.n)) { redan.add(f.n); valda.push(f); tagna.set(f.typ, (tagna.get(f.typ) || 0) + 1); }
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
    const id = f => `${f.typ || ''}|${f.n}`;
    // Minnet gäller per typ: när en typ (t.ex. sund) är genomspelad nollställs bara den, så att alla typer
    // fortsätter vara med i varje omgång även om en typ har många fler frågor än en annan
    const grupper = new Map();
    for (const f of urval) grupper.set(f.typ, [...(grupper.get(f.typ) || []), f]);
    const nya = [];
    for (const g of grupper.values()) {
      let ny = g.filter(f => !sett.has(id(f)));
      if (!ny.length) { g.forEach(f => sett.delete(id(f))); ny = g; }
      nya.push(...ny);
    }
    const storlek = new Map([...grupper].map(([typ, g]) => [typ, g.length]));
    let valda = valjUr(nya, perKategori, namn, storlek);
    if (valda.length < perKategori) valda = valda.concat(valjUr(urval, perKategori - valda.length, namn));
    for (const f of valda) sett.add(id(f));
    sparaSett(nyckel, sett);
    ut.push(...blanda(valda.map(f => ({ k: f.k, i: f.i, n: f.n, t: f.typ ?? '', l: f.land ?? '' }))));
  }
  return ut;
}

export async function hamtaFraga({ k, i, n, t, l }) {
  const lista = await ladda(k);
  // Frågan slås upp på namn (typ och land skiljer lika namn åt) så att alla spelare får samma fråga och plats
  // även om deras datafiler är olika versioner; indexet används bara om namnet saknas eller inte finns
  let idx = i;
  if (n !== undefined) {
    const j = lista.findIndex(x => x.n === n && (x.typ ?? '') === (t ?? '') && (x.land ?? '') === (l ?? ''));
    if (j >= 0) idx = j;
  }
  let objekt = lista[idx];
  // Landskapsdjur/-växter pekar på ett landskap: yta och mittpunkt hämtas därifrån
  if (objekt.yta) {
    const l = (await ladda(objekt.fil || 'landskap')).find(x => x.n === objekt.yta);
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
