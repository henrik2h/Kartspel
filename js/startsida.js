// Startsidan: val av spelläge, kategorier, nivå, omgångar och tid.
import { FRAGOR_PER_OMGANG, KATEGORIER, NIVAER } from './spel.js';
import { KATEGORIIKON, NIVAIKON, tidsikon } from './ikoner.js';

export const MAX_KATEGORIER = 5;
const TIDER = [20, 30, 45, 60];
const NYCKEL = 'kartspel-val';
const VARLDEN = ['huvudstader', 'stader', 'lander', 'floder', 'sjoar', 'berg', 'oknar', 'oar', 'sevardheter'];
const SVERIGE = ['sverige', 'sevsverige'];
const KORTNAMN = { sverige: 'Sverigemix', sevsverige: 'Svenska sevärdheter' };
const $ = id => document.getElementById(id);

// tid och ensamtid sparas var för sig: ensam spelar man normalt utan tidsgräns
const val = { ensam: false, kategorier: ['huvudstader'], niva: 'latt', tid: 30, ensamtid: 0 };

function lasSparat() {
  try {
    const s = JSON.parse(localStorage.getItem(NYCKEL)) || {};
    const kategorier = (s.kategorier || []).filter(k => KATEGORIER[k]).slice(0, MAX_KATEGORIER);
    Object.assign(val, s, { kategorier: kategorier.length ? kategorier : val.kategorier });
  } catch { /* trasigt sparat val ignoreras */ }
}

export const arEnsam = () => val.ensam;

export const lasInstallningar = () => ({
  kategori: val.kategorier.join(','), niva: val.niva, omgangar: val.kategorier.length, // en omgång per kategori
  sekunder: val.ensam ? val.ensamtid : val.tid // 0 = ingen tidsgräns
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
  const kategoriknapp = k => {
    const nr = val.kategorier.indexOf(k) + 1;
    const b = knapp('bricka', KATEGORIIKON[k], KORTNAMN[k] || KATEGORIER[k].namn, nr > 0, () => vaxlaKategori(k));
    if (nr) b.insertAdjacentHTML('beforeend', `<b class="nummer">${nr}</b>`);
    return b;
  };
  $('kat-varlden').replaceChildren(...VARLDEN.map(kategoriknapp));
  $('kat-sverige').replaceChildren(...SVERIGE.map(kategoriknapp));
  $('katantal').textContent = `${val.kategorier.length} av ${MAX_KATEGORIER} valda`;

  $('nivaer').replaceChildren(...Object.entries(NIVAER).map(([n, namn]) =>
    knapp(`bricka niva ${n}`, NIVAIKON[n], namn, val.niva === n, () => { val.niva = n; })));
  $('nivatips').hidden = val.niva !== 'svar';

  const falt = val.ensam ? 'ensamtid' : 'tid';
  const tider = val.ensam ? [0, ...TIDER] : TIDER;
  $('tider').style.setProperty('--antal', tider.length);
  $('tider').replaceChildren(...tider.map(t =>
    knapp('bricka tid', tidsikon(t), t ? `${t} s` : 'Ingen', val[falt] === t, () => { val[falt] = t; })));

  const antal = val.kategorier.length;
  $('summering').textContent = `${antal} kategori${antal > 1 ? 'er' : ''} · ${antal * FRAGOR_PER_OMGANG} frågor`;
  $('lage-med').setAttribute('aria-pressed', !val.ensam);
  $('lage-ensam').setAttribute('aria-pressed', val.ensam);
  $('medandra').hidden = val.ensam;
  $('skapa').hidden = val.ensam;
  $('solo').hidden = !val.ensam;
}

let felmeddelande = () => {};
function vaxlaKategori(k) {
  const i = val.kategorier.indexOf(k);
  if (i >= 0) {
    if (val.kategorier.length > 1) val.kategorier.splice(i, 1);
    else felmeddelande('Minst en kategori måste vara vald.');
  } else if (val.kategorier.length < MAX_KATEGORIER) val.kategorier.push(k);
  else felmeddelande(`Du kan välja högst ${MAX_KATEGORIER} kategorier.`);
}

export function initStartsida({ fel, inbjuden }) {
  felmeddelande = fel;
  lasSparat();
  if (inbjuden) val.ensam = false; // en spellänk leder alltid till spel med andra
  for (const [id, ensam] of [['lage-med', false], ['lage-ensam', true]]) {
    $(id).onclick = () => { val.ensam = ensam; rita(); localStorage.setItem(NYCKEL, JSON.stringify(val)); };
  }
  rita();
}
