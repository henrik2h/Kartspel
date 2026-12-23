// Startsidan: val av spelläge, kategorier, nivå, omgångar och tid.
import { FRAGOR_PER_OMGANG, KATEGORIER, NIVAER } from './spel.js';
import { KATEGORIIKON, NIVAIKON, POANGIKON, tidsikon } from './ikoner.js';

export const MAX_KATEGORIER = 5;
const TIDER = [20, 30, 45, 60];
const NYCKEL = 'kartspel-val';
const VARLDEN = ['huvudstader', 'stader', 'lander', 'floder', 'sjoar', 'berg', 'oknar', 'oar', 'sevardheter', 'stadioner', 'parker', 'flygplatser'];
const SVERIGE = ['sverige', 'sevsverige', 'kommuner', 'lan', 'landskap', 'landskapsdjur', 'landskapsfagel', 'landskapsfisk', 'landskapsvaxt'];
const POANGSYSTEM = {
  avstand: { namn: 'Avstånd', tips: 'Upp till 1 000 poäng per fråga, mer ju närmare du är.' },
  placering: { namn: 'Placering', tips: 'Närmast får lika många poäng som antalet spelare, sedan en mindre per placering. Inget svar ger 0.' }
};
const KORTNAMN = { sverige: 'Sverigemix', sevsverige: 'Svenska sevärdheter', kommuner: 'Svenska kommuner', lan: 'Svenska län', landskap: 'Svenska landskap', landskapsdjur: 'Landskapsdjur', landskapsfagel: 'Landskapsfåglar', landskapsfisk: 'Landskapsfiskar', landskapsvaxt: 'Landskapsväxter', stadioner: 'Arenor', parker: 'Världsarv' };
const $ = id => document.getElementById(id);

// tid och ensamtid sparas var för sig: ensam spelar man normalt utan tidsgräns
const val = { ensam: false, kategorier: [], niva: 'latt', poang: 'avstand', tid: 30, ensamtid: 0 };

function lasSparat() {
  try {
    // Kategorierna väljs på nytt varje gång, övriga val återställs
    Object.assign(val, JSON.parse(localStorage.getItem(NYCKEL)), { kategorier: [] });
  } catch { /* trasigt sparat val ignoreras */ }
}

export const arEnsam = () => val.ensam;

export const lasInstallningar = () => ({
  kategori: val.kategorier.join(','), niva: val.niva, omgangar: val.kategorier.length, // en omgång per kategori
  sekunder: val.ensam ? val.ensamtid : val.tid, // 0 = ingen tidsgräns
  poang: val.ensam ? 'avstand' : val.poang // placering kräver motspelare
});

function knapp(klass, innehall, text, vald, vid) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = klass;
  b.setAttribute('aria-pressed', vald);
  if (innehall) b.innerHTML = `<i class="ring">${innehall}</i>`;
  if (text) {
    const s = document.createElement('span');
    s.textContent = text;
    b.append(s);
  }
  b.onclick = () => { vid(); rita(); localStorage.setItem(NYCKEL, JSON.stringify(val)); };
  return b;
}

function rita() {
  // Kategorier som bara finns på medel/svår döljs (och avmarkeras) på lätt
  if (val.niva === 'latt') val.kategorier = val.kategorier.filter(k => !KATEGORIER[k]?.ejLatt);
  const synliga = SVERIGE.filter(k => !(val.niva === 'latt' && KATEGORIER[k]?.ejLatt));
  const kategoriknapp = k => {
    const nr = val.kategorier.indexOf(k) + 1;
    const b = knapp('bricka', KATEGORIIKON[k], KORTNAMN[k] || KATEGORIER[k].namn, nr > 0, () => vaxlaKategori(k));
    if (nr) b.insertAdjacentHTML('beforeend', `<b class="nummer">${nr}</b>`);
    return b;
  };
  $('kat-varlden').replaceChildren(...VARLDEN.map(kategoriknapp));
  $('kat-sverige').replaceChildren(...synliga.map(kategoriknapp));
  $('katantal').textContent = SVERIGE.includes(val.kategorier[0]) ? 'Sverige valt' : `${val.kategorier.length} av ${MAX_KATEGORIER} valda`;

  $('nivaer').replaceChildren(...Object.entries(NIVAER).map(([n, namn]) =>
    knapp(`bricka niva ${n}`, NIVAIKON[n], namn, val.niva === n, () => { val.niva = n; })));
  $('nivatips').hidden = val.niva !== 'svar';

  const falt = val.ensam ? 'ensamtid' : 'tid';
  const tider = val.ensam ? [0, ...TIDER] : TIDER;
  $('tider').style.setProperty('--antal', tider.length);
  $('tider').replaceChildren(...tider.map(t =>
    knapp('bricka tid', tidsikon(t), t ? `${t} s` : 'Ingen', val[falt] === t, () => { val[falt] = t; })));

  $('poangdel').hidden = val.ensam;
  $('poangsystem').replaceChildren(...Object.entries(POANGSYSTEM).map(([p, { namn }]) =>
    knapp('bricka niva', POANGIKON[p], namn, val.poang === p, () => { val.poang = p; })));
  $('poangtips').textContent = POANGSYSTEM[val.poang].tips;

  const antal = val.kategorier.length;
  $('summering').textContent = antal ? `${antal} kategori${antal > 1 ? 'er' : ''} · ${antal * FRAGOR_PER_OMGANG} frågor` : 'Välj kategori';
  $('lage-med').setAttribute('aria-pressed', !val.ensam);
  $('lage-ensam').setAttribute('aria-pressed', val.ensam);
  $('medandra').hidden = val.ensam;
  $('skapa').hidden = val.ensam;
  $('solo').hidden = !val.ensam;
}

let felmeddelande = () => {};
// Antingen 1–5 världskategorier eller en av Sverigekategorierna
function vaxlaKategori(k) {
  const i = val.kategorier.indexOf(k);
  if (i >= 0) return val.kategorier.splice(i, 1);
  if (SVERIGE.includes(k) || SVERIGE.includes(val.kategorier[0])) val.kategorier = [k];
  else if (val.kategorier.length < MAX_KATEGORIER) val.kategorier.push(k);
  else felmeddelande(`Du kan välja högst ${MAX_KATEGORIER} kategorier.`);
}

export const harKategori = () => val.kategorier.length > 0;

export function initStartsida({ fel, inbjuden }) {
  felmeddelande = fel;
  lasSparat();
  if (inbjuden) val.ensam = false; // en spellänk leder alltid till spel med andra
  for (const [id, ensam] of [['lage-med', false], ['lage-ensam', true]]) {
    $(id).onclick = () => { val.ensam = ensam; rita(); localStorage.setItem(NYCKEL, JSON.stringify(val)); };
  }
  rita();
}
