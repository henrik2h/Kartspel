import { anslut, mock } from './db.js';
import { FRAGOR_PER_OMGANG, KATEGORIER, NIVAER, ladda, valjFragor, hamtaFraga, avstand, poang } from './spel.js';

const FARGER = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#00a6c7', '#f032e6', '#9a6324', '#000000', '#808000'];
const MARGINAL_MS = 1500; // Tid för sena markeringar innan facit räknas
const STARTVY = { lat: 20, lng: 0, z: 2 };
const MAXZOOM = 10;
const SPARINTERVALL_MS = 400;
const $ = id => document.getElementById(id);
const lagring = mock ? sessionStorage : localStorage;

let db, kod, spel, slutaLyssna = [], karta, kartlager, markorlager, granslager;
let vy = '';                 // fas+fråga som kartan är uppritad för
let fraga = null, siktar = false, last = false, avslutar = false, wakeLock = null;
let senastSparad = 0, sparTimer, slutsparad = '';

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
function namnet() {
  const n = $('namn').value.trim().slice(0, 16);
  if (!n) { fel('Skriv ditt namn först.'); return null; }
  localStorage.setItem('kartspel-namn', n);
  return n;
}

async function skapa() {
  const namn = namnet();
  if (!namn) return;
  const installningar = {
    kategori: $('kategori').value, niva: $('niva').value,
    omgangar: +$('omgangar').value, sekunder: +$('sekunder').value
  };
  let fragor = await valjFragor(installningar.kategori, installningar.niva, installningar.omgangar * FRAGOR_PER_OMGANG);
  // Små kategorier räcker inte till alla omgångar
  const omgangar = Math.floor(fragor.length / FRAGOR_PER_OMGANG);
  if (omgangar < installningar.omgangar) {
    fel(`Kategorin räcker till ${omgangar} omgång(ar) på den nivån.`);
    installningar.omgangar = omgangar;
    fragor = fragor.slice(0, omgangar * FRAGOR_PER_OMGANG);
  }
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
  kod = k;
  lagring.setItem('kartspel-kod', k);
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
  lagring.removeItem('kartspel-kod');
  visa('start');
}

// ---------- Karta ----------
function initKarta() {
  if (karta) return;
  karta = L.map('karta', {
    center: [STARTVY.lat, STARTVY.lng], zoom: STARTVY.z, minZoom: 1, maxZoom: MAXZOOM,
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
  const svar = spel.settings.niva === 'svar';
  const namn = svar ? 'karta-land' : 'karta-granser';
  if (kartlager === namn) return;
  const [geo, sjoar, floder] = await Promise.all([ladda(namn), svar ? null : ladda('karta-sjoar'), svar ? null : ladda('karta-floder')]);
  granslager?.remove();
  const lager = [L.geoJSON(geo, { interactive: false, style: { fillColor: '#f1ead8', fillOpacity: 1, color: '#8a8470', weight: 0.8 } })];
  if (floder) lager.push(L.geoJSON(floder, { interactive: false, style: { color: '#7fa9bd', weight: 0.9, fill: false } }));
  if (sjoar) lager.push(L.geoJSON(sjoar, { interactive: false, style: { fillColor: '#bcdcea', fillOpacity: 1, color: '#7fa9bd', weight: 0.6 } }));
  granslager = L.layerGroup(lager).addTo(karta);
  kartlager = namn;
}

// Droppformad nål. Spetsen är den punkt som räknas.
const nalSvg = farg => `<svg viewBox="0 0 34 48"><path d="M17 48C14 38 2 28 2 16a15 15 0 1 1 30 0c0 12-12 22-15 32z" fill="${farg}" stroke="#fff" stroke-width="2"/><circle cx="17" cy="16" r="5" fill="#fff"/></svg>`;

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
  nal([p.lat, p.lng], jag().farg);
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
    markorlager.clearLayers();
    $('sikte').hidden = false;
    siktar = true;
    $('bekrafta').disabled = false;
    throw e;
  }
  await rita();
}

// ---------- Flöde (skaparen styr) ----------
const kvarMs = () => spel.state.start + spel.settings.sekunder * 1000 - db.nu();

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
      resultat[s.uid] = { lat: g.lat, lng: g.lng, km: Math.round(d), p: poang(d) };
    }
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
  $('tid').textContent = Math.max(0, Math.min(spel.settings.sekunder, Math.ceil(kvar / 1000)));
  $('tid').classList.toggle('bradskar', kvar < 6000);
  if (kvar <= 0) {
    $('bekrafta').disabled = true;
    // Sista läget skickas när tiden går ut
    if (siktar && slutsparad !== `${kod}-${qk()}`) { slutsparad = `${kod}-${qk()}`; spara(); }
  }
  if (arVard()) {
    const alla = spelare().every(s => spel.locked?.[qk()]?.[s.uid]);
    if (alla || kvar <= -MARGINAL_MS) raknaFacit();
  }
}

// ---------- Uppritning ----------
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
    $('tid').hidden = fas !== 'fraga';
    $('bekrafta').disabled = true;
    initKarta();
    markorlager.clearLayers();
    await ritaBakgrund();
    const q = await hamtaFraga(spel.questions[index]);
    if (vy !== nyVy) return;
    fraga = q;
    karta.invalidateSize();
    const omg = Math.floor(index / FRAGOR_PER_OMGANG) + 1;
    $('raknare').textContent = `Omgång ${omg}/${spel.settings.omgangar} · Fråga ${index % FRAGOR_PER_OMGANG + 1}/${FRAGOR_PER_OMGANG}`;
    $('fragetext').textContent = `${KATEGORIER[fraga.kategori].rubrik}: ${fraga.visningsnamn}`;
    if (fas === 'fraga') {
      // Tidigare läge återställs efter omladdning, annars startvyn
      const tidigare = await db.hamta(`answers/${kod}/${qk()}/${db.uid}`).catch(() => null);
      if (vy !== nyVy) return;
      const p = tidigare || STARTVY;
      karta.setView([p.lat, p.lng], p.z || STARTVY.z, { animate: false });
      if (last) fastNal(p);
      else {
        $('sikte').innerHTML = nalSvg(jag().farg);
        $('sikte').hidden = false;
        siktar = true;
        $('bekrafta').disabled = false;
        spara(); // Alla har en markering från start
      }
    }
  }
  if (fas === 'fraga') {
    const antal = Object.keys(spel.locked?.[qk()] || {}).length;
    $('status').textContent = `${antal} av ${spelare().length} har bekräftat`;
    $('bekrafta').textContent = last ? 'Bekräftad ✓' : 'Bekräfta';
    tick();
  } else if (byte) {
    ritaFacit();
  }
}

function ritaFacit() {
  const { index } = spel.state;
  const r = spel.results?.[qk()] || {};
  const punkter = [];

  $('facitrubrik').textContent = fraga.land ? `${fraga.n}, ${fraga.land}` : fraga.n;
  const total = Object.fromEntries(stallning(index).map(s => [s.uid, s.summa]));
  const rader = spelare().sort((a, b) => total[b.uid] - total[a.uid]).map(s => {
    const g = r[s.uid];
    return [s, g?.km === undefined ? 'inget svar' : `${g.km.toLocaleString('sv-SE')} km`, `+${g?.p || 0}`, total[s.uid].toLocaleString('sv-SE')];
  });
  tabell($('facittabell'), ['Spelare', 'Avstånd', 'Poäng', 'Totalt'], rader);

  const sista = index + 1 >= spel.questions.length;
  const omgangSlut = (index + 1) % FRAGOR_PER_OMGANG === 0;
  $('omgangsinfo').textContent = omgangSlut && !sista ? `Omgång ${(index + 1) / FRAGOR_PER_OMGANG} är klar.` : '';
  $('nasta').hidden = !arVard();
  $('nasta').textContent = sista ? 'Visa slutresultat' : omgangSlut ? 'Starta nästa omgång' : 'Nästa fråga';
  $('vantar').hidden = arVard();
  karta.invalidateSize();

  if (fraga.polys) {
    const ringar = fraga.polys.map(p => p.map(ring => ring.map(([x, y]) => [y, x])));
    L.polygon(ringar, { color: '#0a7d32', weight: 2, fillColor: '#2fbf5f', fillOpacity: 0.6, interactive: false }).addTo(markorlager);
    for (const ring of ringar) punkter.push(...ring[0]);
  }
  if (fraga.linjer) {
    const linjer = fraga.linjer.map(l => l.map(([x, y]) => [y, x]));
    L.polyline(linjer, { color: '#0a7d32', weight: 5, opacity: 0.85, interactive: false }).addTo(markorlager);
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
  karta.fitBounds(L.latLngBounds(punkter).pad(0.25), { maxZoom: 7, animate: false });
  for (const s of spelare()) {
    const g = r[s.uid];
    if (g?.lat !== undefined) nal([g.lat, g.lng], s.farg, s.namn);
  }
  if (arPunkt) {
    L.marker([fraga.lat, fraga.lng], { icon: L.divIcon({ className: 'ratt', html: '★', iconSize: [34, 34] }), interactive: false }).addTo(markorlager);
  }
}

function prick(farg) {
  const p = el('span', undefined, 'prick');
  p.style.background = farg;
  return p;
}

function tabell(t, huvud, rader) {
  t.replaceChildren();
  const h = t.insertRow();
  huvud.forEach(x => h.append(el('th', x)));
  for (const [s, ...varden] of rader) {
    const tr = t.insertRow();
    if (s.uid === db.uid) tr.className = 'jag';
    tr.insertCell().append(prick(s.farg), s.namn);
    varden.forEach(v => tr.insertCell().textContent = v);
  }
}

function ritaLobby() {
  visa('lobby');
  const i = spel.settings;
  $('lobbykod').textContent = kod;
  $('lobbyinfo').textContent = `${KATEGORIER[i.kategori]?.namn || 'Blandat'} · ${NIVAER[i.niva]} · ${i.omgangar} omgång${i.omgangar > 1 ? 'ar' : ''} · ${i.sekunder} s per fråga`;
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
  $('vinnare').textContent = s.length > 1 && s[0].summa === s[1].summa ? 'Delad seger!' : `${s[0].namn} vinner!`;
  tabell($('sluttabell'), ['Spelare', 'Poäng'], s.map(x => [x, x.summa.toLocaleString('sv-SE')]));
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
  $('sekunder').oninput = e => $('sekundvarde').textContent = e.target.value;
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
  document.querySelectorAll('.lamna').forEach(b => b.onclick = lamna);
  try {
    db = await anslut();
  } catch (e) {
    console.error(e);
    $('anslutning').textContent = `Kunde inte ansluta till databasen (${e.code || e.message}).`;
    return;
  }
  $('anslutning').textContent = mock ? 'Testläge: simulerad databas' : '';
  $('skapa').disabled = $('gamed').disabled = false;
  setInterval(tick, 250);
  // Återanslut till pågående spel efter omladdning
  const sparad = lagring.getItem('kartspel-kod');
  if (sparad && (!lankkod || lankkod === sparad)) {
    const g = await db.hamta(`games/${sparad}`).catch(() => null);
    if (g?.players?.[db.uid] && g.state?.fas !== 'slut') oppna(sparad);
  }
}

start();
