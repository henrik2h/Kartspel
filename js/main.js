import { anslut, mock, soloDb } from './db.js';
import { FRAGOR_PER_OMGANG, KATEGORIER, NIVAER, ladda, valjFragor, hamtaFraga, avstand, poang, placeringspoang } from './spel.js';
import { bakgrundslager } from './kartlager.js';
import { initStartsida, lasInstallningar, harKategori } from './startsida.js';

// Spelarfärger som syns mot mörk karta. Grönt är reserverat för rätt svar och låst nål.
const FARGER = ['#ff5a5f', '#60a5fa', '#fb923c', '#c084fc', '#22d3ee', '#f472b6', '#fde047', '#f8fafc', '#b45309', '#fda4af'];
const GRON = '#10b981';
const MARGINAL_MS = 1500; // Tid för sena markeringar innan facit räknas
const VARLDSVY = { lat: 20, lng: 0, z: 2 };
const SVERIGEVY = { lat: 62.5, lng: 17, z: 4.25 };
// Kartan följer den aktuella frågans kategori, eftersom ett spel kan blanda Sverige och världen
const paSverigekartan = () => !!KATEGORIER[spel.questions[spel.state.index].k]?.sverige;
const startvy = () => paSverigekartan() ? SVERIGEVY : VARLDSVY;
const MAXZOOM = 10;
const SPARINTERVALL_MS = 400;
const $ = id => document.getElementById(id);
const lagring = mock ? sessionStorage : localStorage;

let db, natdb, solo = false, kod, spel, slutaLyssna = [], karta, kartlager, markorlager, granslager, kallrad;
let vy = '';                 // fas+fråga som kartan är uppritad för
let fraga = null, siktar = false, last = false, avslutar = false, wakeLock = null;
let senastSparad = 0, sparTimer, slutsparad = '', lastPunkt = null;

function el(tag, text, klass) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (klass) e.className = klass;
  return e;
}

function visa(id) {
  document.querySelectorAll('.skarm').forEach(s => s.hidden = s.id !== id);
}

let felTimer;
function fel(text) {
  $('fel').textContent = text;
  $('fel').hidden = false;
  clearTimeout(felTimer);
  felTimer = setTimeout(() => { $('fel').hidden = true; }, 6000);
}

const arVard = () => spel?.host === db.uid;
const spelare = () => Object.entries(spel?.players || {})
  .map(([uid, p]) => ({ uid, namn: p.namn, farg: FARGER[+p.slot] }));
const qk = () => `q${spel.state.index}`;
const jag = () => spelare().find(s => s.uid === db.uid);

function stallning(tillOchMed = Infinity) {
  return spelare().map(s => ({
    ...s,
    summa: Object.entries(spel.results || {})
      .filter(([k]) => +k.slice(1) <= tillOchMed)
      .reduce((sum, [, r]) => sum + (r[s.uid]?.p || 0), 0)
  })).sort((a, b) => b.summa - a.summa);
}

// ---------- Start, skapa och gå med ----------
// En omgång per kategori, i den ordning de valdes
async function valjSpelfragor(installningar) {
  if (!harKategori()) { fel('Välj minst en kategori.'); return null; }
  const fragor = await valjFragor(installningar.kategori.split(','), installningar.niva, FRAGOR_PER_OMGANG);
  if (fragor.length) return fragor;
  fel('Hittar inga frågor på den nivån.');
  return null;
}

async function spelaSjalv() {
  const installningar = lasInstallningar();
  const fragor = await valjSpelfragor(installningar);
  if (!fragor) return;
  stang();
  solo = true;
  db = soloDb();
  await db.satt('games/solo', {
    host: db.uid, settings: installningar, questions: fragor,
    players: { [db.uid]: { namn: $('namn').value.trim().slice(0, 16) || 'Du', slot: '0' } },
    state: { fas: 'fraga', index: 0, qkey: 'q0', start: db.tid() }
  });
  oppna('solo');
}

function namnet() {
  const n = $('namn').value.trim().slice(0, 16);
  if (!n) { fel('Skriv ditt namn först.'); return null; }
  localStorage.setItem('kartspel-namn', n);
  return n;
}

async function skapa() {
  const namn = namnet();
  if (!namn) return;
  const installningar = lasInstallningar();
  const fragor = await valjSpelfragor(installningar);
  if (!fragor) return;
  for (let forsok = 0; forsok < 20; forsok++) {
    const k = String(1000 + Math.floor(Math.random() * 9000));
    if (!await db.ta(`games/${k}/host`, db.uid)) continue;
    await db.ta(`games/${k}/slots/0`, db.uid);
    await db.uppdatera(`games/${k}`, {
      settings: installningar, questions: fragor,
      state: { fas: 'lobby', index: 0, qkey: 'q0', start: 0 },
      [`players/${db.uid}`]: { namn, slot: '0' }
    });
    return oppna(k);
  }
  fel('Kunde inte skapa spel. Försök igen.');
}

async function gaMed() {
  const namn = namnet();
  if (!namn) return;
  const k = $('kod').value.trim();
  if (!/^\d{4}$/.test(k)) return fel('Koden består av fyra siffror.');
  const g = await db.hamta(`games/${k}`);
  if (!g?.state) return fel('Hittar inget spel med den koden.');
  if (g.state.fas === 'slut') return fel('Spelet är avslutat.');
  if (!g.players?.[db.uid]) {
    let slot = null;
    for (let i = 0; i < FARGER.length && slot === null; i++) {
      const agare = g.slots?.[i];
      if (agare === db.uid || (!agare && await db.ta(`games/${k}/slots/${i}`, db.uid))) slot = String(i);
    }
    if (slot === null) return fel('Spelet är fullt (10 spelare).');
    await db.satt(`games/${k}/players/${db.uid}`, { namn, slot });
  }
  oppna(k);
}

function oppna(k) {
  stang();
  $('pagaende').hidden = true;
  kod = k;
  if (!solo) lagring.setItem('kartspel-kod', k);
  slutaLyssna.push(db.lyssna(`games/${k}`, g => {
    if (!g) return lamna();
    spel = g;
    if (g.state && g.players?.[db.uid]) rita().catch(ritfel);
  }, () => fel('Tappade kontakten med spelet.')));
  navigator.wakeLock?.request('screen').then(w => wakeLock = w).catch(() => {});
}

function ritfel(e) {
  console.error(e);
  vy = '';
  fel('Kunde inte visa spelet. Ladda om sidan.');
}

function stang() {
  stoppaSikte();
  slutaLyssna.forEach(f => f());
  slutaLyssna = [];
  vy = '';
}

function lamna() {
  stang();
  wakeLock?.release();
  wakeLock = null;
  kod = spel = null;
  if (solo) { solo = false; db = natdb; }
  else lagring.removeItem('kartspel-kod');
  visa('start');
}

// Skaparen styr spelet: lämnar den, avslutas spelet för alla
async function avslutaForAlla(k, g) {
  if (g?.host !== db.uid || !g.state || g.state.fas === 'slut') return;
  await db.uppdatera(`games/${k}`, { 'state/fas': 'slut' }).catch(e => console.error(e));
}

async function overge() {
  const k = kod, g = spel, ensam = solo;
  lamna();
  if (!ensam) await avslutaForAlla(k, g);
}

async function avbryt() {
  if (!solo && !confirm(arVard() ? 'Avsluta spelet för alla spelare?' : 'Lämna spelet?')) return;
  await overge();
}

// Ett oavslutat spel öppnas inte automatiskt, utan spelaren får välja
async function visaPagaende(lankkod) {
  const sparad = lagring.getItem('kartspel-kod');
  if (!sparad) return;
  const g = await db.hamta(`games/${sparad}`).catch(() => undefined);
  if (g === undefined || kod) return;
  if (!g?.players?.[db.uid] || !g.state || g.state.fas === 'slut') return lagring.removeItem('kartspel-kod');
  if (lankkod && lankkod !== sparad) return;
  $('pagaendetext').textContent = `Du har ett oavslutat spel (${sparad})`;
  $('pagaende').hidden = false;
  $('aterga').onclick = () => oppna(sparad);
  $('glom').onclick = async () => {
    $('pagaende').hidden = true;
    lagring.removeItem('kartspel-kod');
    $('kod').value = '';
    await avslutaForAlla(sparad, g);
  };
}

// ---------- Karta ----------
function initKarta() {
  if (karta) return;
  karta = L.map('karta', {
    center: [VARLDSVY.lat, VARLDSVY.lng], zoom: VARLDSVY.z, minZoom: 1, maxZoom: MAXZOOM,
    zoomSnap: 0.25, zoomDelta: 0.5, preferCanvas: true, attributionControl: false
  });
  markorlager = L.layerGroup().addTo(karta);
  // Ett tryck flyttar kartan så att nålen hamnar på den tryckta punkten
  karta.on('click', e => { if (siktar) karta.panTo(e.latlng); });
  karta.on('move', () => sparaSnart());
  karta.on('moveend', () => {
    const c = karta.getCenter();
    const inom = L.latLng(Math.max(-85, Math.min(85, c.lat)), Math.max(-180, Math.min(180, c.lng)));
    if (!inom.equals(c)) karta.panTo(inom, { animate: false });
    sparaSnart();
  });
}

async function ritaBakgrund() {
  const svar = spel.settings.niva === 'svar', sverige = paSverigekartan();
  // Kommunfrågor: på lätt/medel ritas kommungränser (med nyanser) över Sverigekartan
  const fraga = spel.questions[spel.state.index];
  // I Sverigemixen avgör frågans typ vilken karta som visas
  const typ = sverige && fraga.k === 'sverige' ? (await ladda('sverige'))[fraga.i]?.typ : null;
  const kommunkarta = sverige && !svar && (fraga.k === 'kommuner' || typ === 'Kommun');
  // Län- och landskapsfrågor: gränserna visas som stöd bara på lätt
  let gransfil = null;
  if (sverige && spel.settings.niva === 'latt') {
    gransfil = fraga.k === 'lan' || typ === 'Län' ? 'karta-lan'
      : ['landskap', 'landskapsdjur', 'landskapsfagel', 'landskapsfisk', 'landskapsvaxt'].includes(fraga.k) || ['Landskap', 'Landskapsdjur', 'Landskapsväxt'].includes(typ) ? 'karta-landskap' : null;
  }
  const namn = `${sverige ? 'sverige' : 'varlden'}-${svar ? 'svar' : 'latt'}${kommunkarta ? '-kommuner' : ''}${gransfil ? '-' + gransfil : ''}`;
  if (kartlager === namn) return;
  const filer = sverige
    ? ['karta-sverige', svar ? null : kommunkarta ? 'karta-sverige-sjoar-osm' : 'karta-sverige-sjoar', svar ? null : 'karta-sverige-alvar', kommunkarta ? 'karta-kommuner' : gransfil]
    : [svar ? 'karta-land' : 'karta-granser', svar ? null : 'karta-sjoar', svar ? null : 'karta-floder'];
  // Detaljerade OSM-sjöar är valfria: saknas filen används Natural Earths sjöar
  const [land, sjoar, floder, kommuner] = await Promise.all(filer.map(f => f && ladda(f).catch(async e => { if (f !== 'karta-sverige-sjoar-osm') throw e; return ladda('karta-sverige-sjoar'); })));
  const LAND = '#3b404a', VATTEN = '#1b2f44', STRAND = '#4f87b3';
  // Svår nivå på Sverigekartan: kantlinje i landfärgen döljer gränserna
  // På lätt/medel får varje land en egen, svagt avvikande nyans så att länderna går att skilja åt
  // från floder och sjöar. Ändra NYANSER för att göra skillnaden större eller mindre.
  const NYANSER = ['#2f343e', '#363b45', '#3d424c', '#444953', '#4b505a'];
  const skikt = [{ geo: land, fyll: LAND, linje: sverige && svar ? LAND : '#8a93a3', bredd: 0.8, nyanser: svar || kommunkarta || gransfil ? null : NYANSER }];
  if (kommuner) skikt.push({ geo: kommuner, fyll: LAND, linje: '#8a93a3', bredd: 0.6, nyanser: NYANSER });
  if (floder) skikt.push({ geo: floder, linje: STRAND, bredd: 0.9 });
  // OSM-sjöarna på kommunkartan är många och små: dämpad kant så att de inte tar över kartan
  if (sjoar) skikt.push({ geo: sjoar, fyll: VATTEN, linje: kommunkarta ? '#2c5174' : STRAND, bredd: kommunkarta ? 0.4 : 0.7 });
  granslager?.remove();
  granslager = bakgrundslager(skikt).addTo(karta);
  kartlager = namn;
  // Kommungränserna kommer från OpenStreetMap (ODbL): källan ska anges när de visas
  kallrad?.remove();
  kallrad = kommuner ? L.control.attribution({ prefix: false }).addAttribution(kommunkarta || gransfil === 'karta-lan' ? 'Gränser © OpenStreetMap-bidragsgivare' : 'Landskapsgränser © Lantmäteriet').addTo(karta) : null;
}

// Droppformad nål. Spetsen är den punkt som räknas.
const nalSvg = farg => `<svg viewBox="0 0 34 48"><path d="M17 48C14 38 2 28 2 16a15 15 0 1 1 30 0c0 12-12 22-15 32z" fill="${farg}" stroke="#fff" stroke-width="2"/><circle cx="17" cy="16" r="5" fill="#fff"/></svg>`;

// Facitstjärna som SVG: mittpunkten ligger exakt på platsen (en textglyf ★ hamnar olika högt beroende på typsnitt)
const STJARNA = (() => {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const v = i * Math.PI / 5, r = i % 2 ? 6 : 14;
    return `${(15 + r * Math.sin(v)).toFixed(2)},${(15 - r * Math.cos(v)).toFixed(2)}`;
  }).join(' ');
  return `<svg viewBox="0 0 30 30" width="30" height="30"><polygon points="${pts}" fill="#ffc400" stroke="#000" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
})();

function nal(latlng, farg, etikett) {
  const icon = L.divIcon({ className: 'nal', html: nalSvg(farg), iconSize: [28, 40], iconAnchor: [14, 40] });
  const m = L.marker(latlng, { icon, interactive: false, keyboard: false }).addTo(markorlager);
  if (etikett) m.bindTooltip(el('span', etikett), { permanent: true, direction: 'top', offset: [0, -40] });
  return m;
}

function siktpunkt() {
  const c = karta.getCenter().wrap();
  return { lat: +Math.max(-85, Math.min(85, c.lat)).toFixed(5), lng: +c.lng.toFixed(5), z: +karta.getZoom().toFixed(2) };
}

function spara() {
  clearTimeout(sparTimer);
  sparTimer = null;
  if (!siktar || spel?.state.fas !== 'fraga') return Promise.resolve();
  senastSparad = Date.now();
  return db.satt(`answers/${kod}/${qk()}/${db.uid}`, siktpunkt()).catch(e => {
    if (kvarMs() > 0) { console.error(e); fel('Markeringen kunde inte sparas.'); }
  });
}

// Begränsar antalet skrivningar medan kartan dras
function sparaSnart() {
  if (!siktar || sparTimer) return;
  sparTimer = setTimeout(spara, Math.max(0, SPARINTERVALL_MS - (Date.now() - senastSparad)));
}

function stoppaSikte() {
  siktar = false;
  clearTimeout(sparTimer);
  sparTimer = null;
  $('sikte').hidden = true;
}

// Efter bekräftelse sitter nålen fast på kartan, som sedan kan flyttas fritt
function fastNal(p) {
  stoppaSikte();
  markorlager.clearLayers();
  nal([p.lat, p.lng], GRON);
  lastPunkt = p;
}

function startaSikte() {
  markorlager.clearLayers();
  $('sikte').innerHTML = nalSvg(jag().farg);
  $('sikte').hidden = false;
  siktar = true;
}

// Knappar och tips efter om svaret är låst
function visaSvarsrad() {
  const antal = Object.keys(spel.locked?.[qk()] || {}).length, alla = spelare().length;
  $('klara').textContent = solo ? '' : `${antal}/${alla} klara`;
  $('bekrafta').textContent = last ? `Svar låst · väntar på andra (${antal}/${alla})` : 'Lås svar';
  $('bekrafta').classList.toggle('last', last);
  $('bekrafta').disabled = last || !siktar || kvarMs() <= 0;
  $('andra').hidden = !last || kvarMs() <= 0;
  $('tips').hidden = last;
}

async function andra() {
  if (!last || kvarMs() <= 0) return;
  await db.satt(`games/${kod}/locked/${qk()}/${db.uid}`, null);
  last = false;
  karta.setView([lastPunkt.lat, lastPunkt.lng], lastPunkt.z || karta.getZoom(), { animate: false });
  startaSikte();
  visaSvarsrad();
  await spara();
}

async function bekrafta() {
  if (!siktar || last) return;
  const p = siktpunkt();
  $('bekrafta').disabled = true;
  await spara();
  last = true;
  fastNal(p);
  try {
    await db.satt(`games/${kod}/locked/${qk()}/${db.uid}`, true);
  } catch (e) {
    last = false;
    startaSikte();
    visaSvarsrad();
    throw e;
  }
  await rita();
}

// ---------- Flöde (skaparen styr) ----------
const kvarMs = () => spel.settings.sekunder ? spel.state.start + spel.settings.sekunder * 1000 - db.nu() : Infinity;

const startaFraga = index =>
  db.uppdatera(`games/${kod}`, { state: { fas: 'fraga', index, qkey: `q${index}`, start: db.tid() } });

async function raknaFacit() {
  if (avslutar) return;
  avslutar = true;
  try {
    const nyckel = qk();
    const q = await hamtaFraga(spel.questions[spel.state.index]);
    const svar = await db.hamta(`answers/${kod}/${nyckel}`) || {};
    const resultat = {};
    for (const s of spelare()) {
      const g = svar[s.uid];
      if (!g) { resultat[s.uid] = { p: 0 }; continue; }
      const d = avstand(q, g.lat, g.lng).km;
      resultat[s.uid] = { lat: g.lat, lng: g.lng, km: Math.round(d), p: poang(d, q.kategori) };
    }
    if (spel.settings.poang === 'placering') placeringspoang(resultat, spelare().length);
    await db.uppdatera(`games/${kod}`, { [`results/${nyckel}`]: resultat, 'state/fas': 'facit' });
  } catch (e) {
    console.error(e);
    fel('Kunde inte räkna facit. Försöker igen.');
    await new Promise(r => setTimeout(r, 3000));
  } finally {
    avslutar = false;
  }
}

async function nasta() {
  const i = spel.state.index + 1;
  if (i >= spel.questions.length) await db.uppdatera(`games/${kod}`, { 'state/fas': 'slut' });
  else await startaFraga(i);
}

function tick() {
  if (spel?.state?.fas !== 'fraga') return;
  const kvar = kvarMs();
  $('klocka').hidden = solo && !spel.settings.sekunder;
  const sek = Math.max(0, Math.min(spel.settings.sekunder, Math.ceil(kvar / 1000)));
  $('tid').textContent = `00:${String(sek).padStart(2, '0')}`.replace('00:60', '01:00');
  $('klocka').classList.toggle('bradskar', sek <= 5);
  if (kvar <= 0) {
    $('bekrafta').disabled = true;
    $('andra').hidden = true;
    // Sista läget skickas när tiden går ut
    if (siktar && slutsparad !== `${kod}-${qk()}`) { slutsparad = `${kod}-${qk()}`; spara(); }
  }
  if (arVard()) {
    const alla = spelare().every(s => spel.locked?.[qk()]?.[s.uid]);
    if (alla || kvar <= -MARGINAL_MS) raknaFacit();
  }
}

// ---------- Uppritning ----------
function omgang(index) {
  const kategorier = spel.settings.kategori.split(','), k = spel.questions[index].k;
  const egna = spel.questions.map((q, i) => ({ ...q, i })).filter(q => q.k === k);
  return {
    namn: KATEGORIER[k].namn, nr: kategorier.indexOf(k) + 1, antal: kategorier.length,
    fraga: egna.findIndex(q => q.i === index) + 1, fragor: egna.length
  };
}

async function rita() {
  const { fas, index } = spel.state;
  if (fas === 'lobby') return ritaLobby();
  if (fas === 'slut') return ritaSlut();
  visa('spelskarm');
  const nyVy = `${fas}-${index}`;
  const byte = vy !== nyVy;
  if (byte) {
    vy = nyVy;
    fraga = null;
    stoppaSikte();
    last = !!spel.locked?.[qk()]?.[db.uid];
    $('facit').hidden = fas !== 'facit';
    $('svarsrad').hidden = fas !== 'fraga';
    $('klocka').hidden = fas !== 'fraga';
    $('andra').hidden = true;
    $('bekrafta').disabled = true;
    initKarta();
    markorlager.clearLayers();
    await ritaBakgrund();
    const q = await hamtaFraga(spel.questions[index]);
    if (vy !== nyVy) return;
    fraga = q;
    karta.invalidateSize();
    const o = omgang(index);
    $('raknare').textContent = `${o.namn} ${o.nr}/${o.antal} · Fråga ${o.fraga}/${o.fragor}`;
    $('fragetext').textContent = `${fraga.typ || KATEGORIER[fraga.kategori].rubrik}: ${fraga.visningsnamn}`;
    if (fas === 'fraga') {
      // Tidigare läge återställs efter omladdning, annars startvyn
      const tidigare = await db.hamta(`answers/${kod}/${qk()}/${db.uid}`).catch(() => null);
      if (vy !== nyVy) return;
      const p = tidigare || startvy();
      karta.setView([p.lat, p.lng], p.z || startvy().z, { animate: false });
      if (last) fastNal(p);
      else {
        startaSikte();
        spara(); // Alla har en markering från start
      }
    }
  }
  if (fas === 'fraga') {
    visaSvarsrad();
    tick();
  } else if (byte) {
    ritaFacit();
  }
}

function ritaFacit() {
  const { index } = spel.state;
  const r = spel.results?.[qk()] || {};
  const punkter = [];

  $('facitrubrik').textContent = fraga.yta && fraga.yta !== fraga.n ? `${fraga.n} · ${fraga.yta}` : fraga.land ? `${fraga.n}, ${fraga.land}` : fraga.n;
  const rader = stallning(index).map(s => ({
    ...s, info: avstandstext(r[s.uid]), tillagg: `+${r[s.uid]?.p || 0} p`
  }));
  resultatkort($('facitlista'), rader, stallning(index - 1).map(s => s.uid));

  const sista = index + 1 >= spel.questions.length;
  const omgangSlut = !sista && spel.questions[index + 1].k !== spel.questions[index].k;
  $('omgangsinfo').textContent = omgangSlut ? `${omgang(index).namn} är klar. Nästa: ${omgang(index + 1).namn}.` : '';
  $('nasta').hidden = !arVard();
  $('nasta').textContent = sista ? 'Visa slutresultat' : omgangSlut ? 'Starta nästa kategori' : 'Nästa fråga';
  $('vantar').hidden = arVard();
  karta.invalidateSize();

  if (fraga.polys) {
    const ringar = fraga.polys.map(p => p.map(ring => ring.map(([x, y]) => [y, x])));
    L.polygon(ringar, { color: GRON, weight: 2, fillColor: GRON, fillOpacity: 0.6, interactive: false }).addTo(markorlager);
    for (const ring of ringar) punkter.push(...ring[0]);
  }
  if (fraga.linjer) {
    const linjer = fraga.linjer.map(l => l.map(([x, y]) => [y, x]));
    L.polyline(linjer, { color: GRON, weight: 5, opacity: 0.85, interactive: false }).addTo(markorlager);
    for (const l of linjer) punkter.push(...l);
  }
  for (const s of spelare()) {
    const g = r[s.uid];
    if (g?.lat === undefined) continue;
    const { mal } = avstand(fraga, g.lat, g.lng);
    if (g.km > 0) L.polyline([[g.lat, g.lng], mal], { color: s.farg, weight: 2, dashArray: '5 5', interactive: false }).addTo(markorlager);
    punkter.push([g.lat, g.lng]);
  }
  const arPunkt = !fraga.polys && !fraga.linjer;
  if (arPunkt) punkter.push([fraga.lat, fraga.lng]);
  const ruta = $('facit').getBoundingClientRect(), hoger = ruta.left > innerWidth / 3;
  karta.fitBounds(L.latLngBounds(punkter), {
    paddingTopLeft: [40, 130], paddingBottomRight: hoger ? [ruta.width + 50, 40] : [40, $('facit').offsetHeight + 30],
    maxZoom: paSverigekartan() ? 9 : 7, animate: false
  });
  for (const s of spelare()) {
    const g = r[s.uid];
    if (g?.lat !== undefined) nal([g.lat, g.lng], s.farg, `${s.namn} · ${avstandstext(g)}`);
  }
  if (arPunkt) {
    L.marker([fraga.lat, fraga.lng], { icon: L.divIcon({ className: 'ratt', html: STJARNA, iconSize: [30, 30], iconAnchor: [15, 15] }), interactive: false }).addTo(markorlager);
  }
}

function prick(farg) {
  const p = el('span', undefined, 'prick');
  p.style.background = farg;
  return p;
}

const avstandstext = g => g?.km === undefined ? 'inget svar' : `${g.km.toLocaleString('sv-SE')} km`;

// Kort per spelare. Med tidigare ordning glider korten till sina nya platser.
function resultatkort(behallare, rader, tidigare) {
  const kortlista = rader.map((s, plats) => {
    const k = el('div', undefined, s.uid === db.uid ? 'rkort jag' : 'rkort');
    k.dataset.uid = s.uid;
    k.style.animationDelay = `${plats * 90}ms`;
    const namn = el('span', s.namn, 'namn');
    if (s.info) namn.append(el('small', s.info));
    k.append(prick(s.farg), namn);
    if (s.tillagg) k.append(el('span', s.tillagg, 'tillagg'));
    k.append(el('span', s.summa.toLocaleString('sv-SE'), 'summa'));
    return k;
  });
  behallare.replaceChildren(...kortlista);
  if (!tidigare) return;
  const lagen = kortlista.map(k => k.offsetTop);
  kortlista.forEach((k, i) => {
    const fore = tidigare.indexOf(k.dataset.uid);
    k.style.transition = 'none';
    k.style.transform = `translateY(${lagen[fore] - lagen[i]}px)`;
  });
  setTimeout(() => kortlista.forEach(k => { k.style.transition = ''; k.style.transform = ''; }), 600);
}

function ritaLobby() {
  visa('lobby');
  const i = spel.settings;
  $('lobbykod').textContent = kod;
  const kategorier = i.kategori.split(',').map(k => KATEGORIER[k]?.namn).filter(Boolean).join(' → ');
  $('lobbyinfo').textContent = `${kategorier} · ${NIVAER[i.niva]} · ${FRAGOR_PER_OMGANG} frågor per kategori · ${i.sekunder} s per fråga · ${i.poang === 'placering' ? 'placeringspoäng' : 'avståndspoäng'}`;
  $('spelarlista').replaceChildren(...spelare().map(s => {
    const li = el('li');
    li.append(prick(s.farg), s.namn + (s.uid === spel.host ? ' (skapare)' : ''));
    return li;
  }));
  $('starta').hidden = !arVard();
  $('lobbyvantar').hidden = arVard();
}

function ritaSlut() {
  visa('slut');
  const s = stallning();
  const max = spel.questions.length * 1000;
  const iFortid = !solo && Object.keys(spel.results || {}).length < spel.questions.length;
  $('vinnare').textContent = iFortid ? 'Spelet avslutades i förtid' : solo ? `${s[0].summa.toLocaleString('sv-SE')} av ${max.toLocaleString('sv-SE')} poäng`
    : s.length > 1 && s[0].summa === s[1].summa ? 'Delad seger!' : `${s[0].namn} vinner!`;
  resultatkort($('slutlista'), s);
}

async function dela() {
  const url = new URL(location.href);
  url.searchParams.set('kod', kod);
  try {
    if (navigator.share) await navigator.share({ title: 'Kartspel', text: `Spelkod ${kod}`, url: url.href });
    else { await navigator.clipboard.writeText(url.href); fel('Länken är kopierad.'); }
  } catch { /* användaren avbröt delningen */ }
}

async function start() {
  $('namn').value = mock ? '' : localStorage.getItem('kartspel-namn') || '';
  const lankkod = new URLSearchParams(location.search).get('kod');
  if (lankkod) $('kod').value = lankkod;
  initStartsida({ fel, inbjuden: !!lankkod });
  const koppla = (knapp, f) => $(knapp).onclick = async () => {
    $(knapp).disabled = true;
    let ok = false;
    try { await f(); ok = true; } catch (e) { console.error(e); fel('Något gick fel. Kontrollera anslutningen och försök igen.'); }
    if (knapp !== 'bekrafta' || !ok) $(knapp).disabled = false;
  };
  koppla('skapa', skapa);
  koppla('gamed', gaMed);
  koppla('starta', () => startaFraga(0));
  koppla('nasta', nasta);
  koppla('bekrafta', bekrafta);
  koppla('dela', dela);
  koppla('andra', andra);
  koppla('solo', spelaSjalv);
  document.querySelectorAll('.lamna').forEach(b => b.onclick = overge);
  $('avsluta').onclick = avbryt;
  setInterval(tick, 250);
  $('solo').disabled = false;
  try {
    natdb = await anslut();
  } catch (e) {
    console.error(e);
    $('anslutning').textContent = `Spel med andra kräver anslutning, som misslyckades (${e.code || e.message}).`;
    return;
  }
  if (!solo) db = natdb;
  $('anslutning').textContent = mock ? 'Testläge: simulerad databas' : '';
  $('skapa').disabled = $('gamed').disabled = false;
  if (!solo) await visaPagaende(lankkod);
}

start();
