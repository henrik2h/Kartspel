"""Räknar om svårighetsnivåerna (lätt/medel/svår) efter hur ofta objektets Wikipedia-artikel läses (sidvisningar), i stället för antal språkversioner.
Metod: varje post kopplas till sitt Wikidata-objekt (artikeltitel på sv/en + koordinatkontroll), därefter hämtas medianen av månadsvisningar
senaste 12 månaderna (sv + en; svenska kategorier väger sv tyngre). Antalet lätta/medel/svåra per kategori (och typ) behålls; bara ordningen ändras.
Poster som inte går att koppla säkert behåller sin gamla nivå. Manuella ändringar i tools/granskning.csv (Ny nivå) respekteras.
Poster med poäng 0 (misslyckade anrop) och sökträffar som hoppar två nivåer behåller sin gamla nivå.
Användning: nivaer_pageviews.py            -> bara rapport (tools/nivaforslag.csv och .md)
            nivaer_pageviews.py --tillampa -> skriver även nya nivåer till data/*.json"""
import csv, json, math, pathlib, statistics, sys, time, urllib.error, urllib.parse, urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / 'data'
TILLAMPA = '--tillampa' in sys.argv
FRAN_RAPPORT = '--fran-rapport' in sys.argv  # återanvänd poängen i tools/nivaforslag.csv i stället för att fråga Wikipedia igen
UA = 'Kartspel-nivaer/1.0 (https://github.com/henrik2h/Kartspel)'
API = 'https://www.wikidata.org/w/api.php'
FRAN, TILL = '20251201', '20261130'  # tolv hela månader

KATEGORIER = ['huvudstader', 'stader', 'lander', 'floder', 'sjoar', 'berg', 'oknar', 'oar', 'sevardheter',
              'stadioner', 'parker', 'flygplatser', 'sevsverige', 'sverige']
# Största tillåtna avstånd (km) mellan vår punkt och Wikidatas koordinat; None = ingen kontroll (ytor och linjer har olika "mittpunkt")
TOL = {'huvudstader': 40, 'stader': 40, 'berg': 40, 'sevardheter': 40, 'stadioner': 40, 'flygplatser': 40,
       'sevsverige': 40, 'sverige': 60, 'parker': 150}
SV_VIKT = {'sevsverige': 5, 'sverige': 5}  # svenska kategorier: svenska läsare väger tyngre


def hamta(url, forsok=6):
    for i in range(forsok):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2 * (i + 1))
        except Exception:
            time.sleep(2 * (i + 1))
    return None


def km(la1, lo1, la2, lo2):
    r = math.pi / 180
    h = math.sin((la2 - la1) * r / 2) ** 2 + math.cos(la1 * r) * math.cos(la2 * r) * math.sin((lo2 - lo1) * r / 2) ** 2
    return 12742 * math.asin(min(1, math.sqrt(h)))


def entiteter(**p):
    d = hamta(API + '?' + urllib.parse.urlencode({'action': 'wbgetentities', 'format': 'json', 'props': 'sitelinks|claims', **p}))
    return (d or {}).get('entities', {})


def koord(e):
    for c in e.get('claims', {}).get('P625', []):
        v = c.get('mainsnak', {}).get('datavalue', {}).get('value')
        if v: return v['latitude'], v['longitude']
    return None


def ok(e, post, tol):
    """Koordinatkontroll. Saknar objektet koordinat godtas det bara när kontrollen inte krävs eller titeln träffade exakt."""
    if tol is None: return True
    k = koord(e)
    return k is None or km(post['lat'], post['lng'], k[0], k[1]) <= tol


def titlar_till_entiteter(site, titlar):
    lista = sorted({t for t in titlar if t and '|' not in t})
    chunkar = [lista[i:i + 50] for i in range(0, len(lista), 50)]
    ut = {}
    def jobb(c): return entiteter(sites=site, titles='|'.join(c), normalize=1)
    with ThreadPoolExecutor(5) as ex:
        for ent in ex.map(jobb, chunkar):
            for e in ent.values():
                t = e.get('sitelinks', {}).get(site, {}).get('title')
                if t: ut[t.lower()] = e
    return ut


def sok(post, tol):
    """Reserv: fritextsökning i Wikidata, bara kandidater med rätt namn och (om det krävs) rätt plats."""
    for sprak in ('sv', 'en'):
        d = hamta(API + '?' + urllib.parse.urlencode({'action': 'wbsearchentities', 'format': 'json', 'search': post['n'],
                                                      'language': sprak, 'uselang': sprak, 'type': 'item', 'limit': 7}))
        ids = [x['id'] for x in (d or {}).get('search', []) if x.get('label', '').lower() == post['n'].lower()]
        if not ids: continue
        kand = [e for e in entiteter(ids='|'.join(ids)).values() if ok(e, post, tol)]
        if tol is not None: kand = [e for e in kand if koord(e)]  # vid sökning krävs koordinat för att undvika felträffar
        if kand: return max(kand, key=lambda e: len(e.get('sitelinks', {})))
    return None


def visningar(projekt, titel):
    t = urllib.parse.quote(titel.replace(' ', '_'), safe='')
    d = hamta(f'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/{projekt}/all-access/user/{t}/monthly/{FRAN}/{TILL}')
    if not d: return 0
    v = [x['views'] for x in d['items']]
    return statistics.median(v + [0] * (12 - len(v)))


def omrangera(poster, poang, last):
    """poster: lista i filordning med 'niva'. poang: {index: poäng} för kopplade poster. last: index som ska behålla sin nivå.
    Returnerar {index: ny nivå}. Antal lätta/medel/svåra per grupp (typ) behålls; poster i last räknas som redan placerade."""
    ny = {}
    grupper = defaultdict(list)
    for i, p in enumerate(poster): grupper[p.get('typ', '')].append(i)
    for idx in grupper.values():
        antal = Counter(poster[i]['niva'] for i in idx)
        fasta = [i for i in idx if i in last or i not in poang]
        for i in fasta: ny[i] = poster[i]['niva']
        kvar_latt = max(0, antal['latt'] - sum(poster[i]['niva'] == 'latt' for i in fasta))
        kvar_medel = max(0, antal['medel'] - sum(poster[i]['niva'] == 'medel' for i in fasta))
        rang = sorted((i for i in idx if i not in set(fasta)), key=lambda i: (-poang[i], i))
        for r, i in enumerate(rang):
            ny[i] = 'latt' if r < kvar_latt else 'medel' if r < kvar_latt + kvar_medel else 'svar'
    return ny


def manuella():
    f = ROOT / 'tools/granskning.csv'
    ut = set()
    if f.exists():
        with open(f, encoding='utf-8-sig', newline='') as fh:
            for r in csv.DictReader(fh, delimiter=';'):
                if (r.get('Ny nivå') or '').strip(): ut.add((r['Kategori'], r['Nyckel']))
    return ut


def fran_rapport(data):
    """Läser poäng ur den sparade rapporten och tillämpar dem utan nätverksanrop. Poäng 0 och osäkra sökträffar med två stegs hopp behåller gammal nivå."""
    rad = list(csv.DictReader(open(ROOT / 'tools/nivaforslag.csv', encoding='utf-8-sig', newline=''), delimiter=';'))
    steg = {'latt': 0, 'medel': 1, 'svar': 2}
    pos, lasta, rapport = 0, manuella(), []
    for k in KATEGORIER:
        poang, last = {}, set()
        for i, p in enumerate(data[k]):
            r = rad[pos]; pos += 1
            assert r['Kategori'] == k and r['Namn'] == p['n'], f'Rapporten stämmer inte med data vid {k}/{p["n"]}'
            nyckel = f"{p['n']}|{p['lat']:.1f}|{p['lng']:.1f}"
            sp = float(r['Poäng'])
            osaker = r['Koppling'] == 'sökning' and abs(steg[r['Ny']] - steg[p['niva']]) == 2
            if (k, nyckel) in lasta or r['Koppling'].startswith('manuell'): last.add(i)
            elif sp > 0 and not osaker and r['Koppling'] in ('titel', 'sökning'): poang[i] = sp
        ny = omrangera(data[k], poang, last)
        andrade = Counter(f"{p['niva']}->{ny[i]}" for i, p in enumerate(data[k]) if p['niva'] != ny[i])
        print(f'{k}: {len(poang)} omrankade, {len(data[k]) - len(poang)} behåller nivå, {sum(andrade.values())} ändrar {dict(andrade)}')
        for i, p in enumerate(data[k]): p['niva'] = ny[i]


def main():
    data = {k: json.load(open(DATA / f'{k}.json', encoding='utf-8')) for k in KATEGORIER}
    if FRAN_RAPPORT:
        fran_rapport(data)
        for k in KATEGORIER:
            (DATA / f'{k}.json').write_text(json.dumps(data[k], ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        return
    lasta = manuella()
    # 1. koppla poster till Wikidata via artikeltitel (sv och en)
    alla = [(k, i, p) for k in KATEGORIER for i, p in enumerate(data[k])]
    sv = titlar_till_entiteter('svwiki', [p['n'] for _, _, p in alla])
    en = titlar_till_entiteter('enwiki', [p['n'] for _, _, p in alla])
    print(f'Titelträffar: sv {len(sv)}, en {len(en)}', flush=True)
    koppling = {}
    for k, i, p in alla:
        tol = None if p.get('typ') in ('Älv', 'Sjö', 'Ö') else TOL.get(k)
        for kalla in (sv, en):
            e = kalla.get(p['n'].lower())
            if e and ok(e, p, tol):
                koppling[(k, i)] = (e, 'titel'); break
    # 2. reserv: sökning
    kvar = [(k, i, p) for k, i, p in alla if (k, i) not in koppling]
    print(f'Ej kopplade via titel: {len(kvar)}, söker...', flush=True)
    def sokjobb(x):
        k, i, p = x
        return (k, i), sok(p, None if p.get('typ') in ('Älv', 'Sjö', 'Ö') else TOL.get(k))
    with ThreadPoolExecutor(4) as ex:
        for nyckel, e in ex.map(sokjobb, kvar):
            if e: koppling[nyckel] = (e, 'sökning')
    # 3. sidvisningar
    jobb = []
    for (k, i), (e, _) in koppling.items():
        sl = e.get('sitelinks', {})
        jobb.append(((k, i), 'sv.wikipedia', sl.get('svwiki', {}).get('title')))
        jobb.append(((k, i), 'en.wikipedia', sl.get('enwiki', {}).get('title')))
    def vjobb(x): return x[0], x[1], (visningar(x[1], x[2]) if x[2] else 0)
    vis = defaultdict(dict)
    with ThreadPoolExecutor(8) as ex:
        for n, (nyckel, proj, v) in enumerate(ex.map(vjobb, jobb)):
            vis[nyckel][proj[:2]] = v
            if n % 1000 == 0: print(f'  sidvisningar {n}/{len(jobb)}', flush=True)
    # 4. nya nivåer
    rader, sammanfattning = [], []
    for k in KATEGORIER:
        poster = data[k]
        poang, last = {}, set()
        for i, p in enumerate(poster):
            nyckel = f"{p['n']}|{p['lat']:.1f}|{p['lng']:.1f}"
            if (k, nyckel) in lasta: last.add(i)
            if (k, i) in vis:
                v = vis[(k, i)]
                poang[i] = v.get('en', 0) + SV_VIKT.get(k, 1) * v.get('sv', 0)
        ny = omrangera(poster, poang, last)
        andrade = Counter()
        for i, p in enumerate(poster):
            e, hur = koppling.get((k, i), (None, 'ej kopplad'))
            v = vis.get((k, i), {})
            rader.append({'Kategori': k, 'Namn': p['n'], 'Land': p.get('land', ''), 'Typ': p.get('typ', ''), 'Gammal': p['niva'], 'Ny': ny[i],
                          'Poäng': round(poang.get(i, 0)), 'en': round(v.get('en', 0)), 'sv': round(v.get('sv', 0)),
                          'Koppling': ('manuell nivå behålls' if i in last else hur), 'Wikidata': (e or {}).get('id', '')})
            if p['niva'] != ny[i]: andrade[f"{p['niva']}->{ny[i]}"] += 1
            if TILLAMPA: p['niva'] = ny[i]
        kopplade = sum((k, i) in koppling for i in range(len(poster)))
        sammanfattning.append((k, len(poster), kopplade, sum(andrade.values()), dict(andrade)))
        print(f'{k}: {len(poster)} poster, {kopplade} kopplade, {sum(andrade.values())} ändrar nivå {dict(andrade)}', flush=True)
    with open(ROOT / 'tools/nivaforslag.csv', 'w', encoding='utf-8-sig', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=list(rader[0]), delimiter=';'); w.writeheader(); w.writerows(rader)
    md = ['# Nivåförslag (sidvisningar)', '', '| Kategori | Poster | Kopplade | Ändrar nivå | Detaljer |', '|---|---|---|---|---|']
    md += [f'| {k} | {n} | {kop} | {och} | {d} |' for k, n, kop, och, d in sammanfattning]
    for k in KATEGORIER:
        r = [x for x in rader if x['Kategori'] == k]
        md += ['', f'## {k}: lätta nu → lätta förslag', '', '**Lätt (förslag):** ' + ', '.join(x['Namn'] for x in r if x['Ny'] == 'latt')]
    (ROOT / 'tools/nivaforslag.md').write_text('\n'.join(md), encoding='utf-8')
    if TILLAMPA:
        for k in KATEGORIER:
            (DATA / f'{k}.json').write_text(json.dumps(data[k], ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        print('Nya nivåer skrivna till data/*.json')


if __name__ == '__main__':
    main()
