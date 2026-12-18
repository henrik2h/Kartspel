"""Bygger frågefiler för kategorierna kommuner, stadion & arenor, världsarv & nationalparker och flygplatser.
Kör: python -I tools/bygg_nya.py

Indata (data/raw/nya/, hämtas med tools/hamta_nya.ps1):
  stadioner_a/b/c.json, flygplatser.json, flygplatser_pax.json, varldsarv.json, nationalparker.json - Wikidata (CC0), SPARQL
  airports.csv                                                                 - OurAirports (public domain)
  kommuner.geojson                                                             - geoBoundaries SWE ADM2 (CC0)
  wp_kommuner.json                                                             - folkmängd per kommun, svenska Wikipedia (rangordning)
Utdata: data/kommuner.json, karta-kommuner.json, stadioner.json, flygplatser.json, parker.json"""
import json, math, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / 'data/raw/nya', ROOT / 'data'


def save(namn, obj):
    sokvag = OUT / namn
    sokvag.write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{namn}: {len(obj["features"] if isinstance(obj, dict) else obj)} poster, {sokvag.stat().st_size / 1024:.0f} kB')


# ---------- Wikidata-kategorier (punkter) ----------
def sparql(namn):
    return json.load(open(RAW / f'{namn}.json', encoding='utf-8'))['results']['bindings']


def post(b, typ=None):
    """En rad ur ett SPARQL-svar som spelpost, eller None om den inte går att använda."""
    namn = re.sub(r'\s*\(.*\)$', '', b['n']['value']).strip()
    m = re.match(r'Point\(([-\d.eE+]+) ([-\d.eE+]+)\)', b['coord']['value'])
    if not m or re.fullmatch(r'Q\d+', namn):  # saknar etikett: Wikidata ger då id:t
        return None
    lng, lat = float(m.group(1)), float(m.group(2))
    p = {'n': namn, 'lat': round(lat, 4), 'lng': round(lng, 4), 'sl': int(b['sl']['value']), 'q': b['item']['value'].rsplit('/', 1)[1]}
    land = b.get('l', {}).get('value')
    if land and not re.fullmatch(r'Q\d+', land):
        p['land'] = land
    if typ:
        p['typ'] = typ
    return p


def samla(kallor, typ=None):
    """Slår ihop flera frågor, tar bort dubbletter (samma id, eller samma namn och plats) och sorterar efter kändhet."""
    per_q, sedda = {}, set()
    for k in kallor:
        for b in sparql(k):
            p = post(b, typ)
            if p and (p['q'] not in per_q or p['sl'] > per_q[p['q']]['sl']):
                per_q[p['q']] = p
    ut = []
    for p in sorted(per_q.values(), key=lambda p: -p['sl']):
        nyckel = (p['n'].lower(), round(p['lat'], 1), round(p['lng'], 1))
        if nyckel not in sedda:
            sedda.add(nyckel)
            ut.append(p)
    return ut


def nivaer(lista, latt, medel, totalt):
    """Mest kända först: de första är lätta, därefter medel, resten svåra. Allt utöver 'totalt' tas bort."""
    lista = lista[:totalt]
    for rang, p in enumerate(lista):
        p['niva'] = 'latt' if rang < latt else 'medel' if rang < latt + medel else 'svar'
    return lista


def rensa(lista):
    for p in lista:
        p.pop('sl'), p.pop('q')
    return lista


stadioner = nivaer(samla(['stadioner_a', 'stadioner_b', 'stadioner_c']), 60, 120, 400)

# Flygplatser: antalet språkversioner på Wikipedia säger för lite (små flygplatser med många botartiklar
# hamnar högt), så OurAirports storleksklass avgör först: stora flygplatser före medelstora med reguljär trafik.
def flygplats_klasser():
    import csv
    klass = {}
    for r in csv.DictReader(open(RAW / 'airports.csv', encoding='utf-8')):
        if r['iata_code'] and r['scheduled_service'] == 'yes' and r['type'] in ('large_airport', 'medium_airport'):
            klass[r['iata_code']] = 0 if r['type'] == 'large_airport' else 1
    return klass

KLASS = flygplats_klasser()
iata = {b['item']['value'].rsplit('/', 1)[1]: b['iata']['value'] for b in sparql('flygplatser')}
alla = [p for p in samla(['flygplatser']) if iata.get(p['q']) in KLASS]
passagerare = {}
for b in sparql('flygplatser_pax'):
    q = b['item']['value'].rsplit('/', 1)[1]
    passagerare[q] = max(passagerare.get(q, 0), float(b['pax']['value']))
# Inom varje klass: flest passagerare först, därefter de utan uppgift i ordning efter språkversioner
alla.sort(key=lambda p: (KLASS[iata[p['q']]], -passagerare.get(p['q'], 0), -p['sl']))
flygplatser = nivaer(alla, 60, 150, 450)

# Världsarv och nationalparker i samma kategori; typ visas som frågeprefix och varvas i urvalet.
# Ett världsarv som också är nationalpark räknas som världsarv.
arv = samla(['varldsarv'], 'Världsarv')[:350]
arv_id = {p['q'] for p in arv}
parker = samla(['nationalparker'], 'Nationalpark')
parker = [p for p in parker if p['q'] not in arv_id and p['sl'] >= 12][:250]
parker = nivaer(sorted(arv + parker, key=lambda p: -p['sl']), 70, 160, 600)

for namn, lista in [('stadioner', stadioner), ('flygplatser', flygplatser), ('parker', parker)]:
    ant = {n: sum(p['niva'] == n for p in lista) for n in ('latt', 'medel', 'svar')}
    print(namn, ant, '| lätt:', ', '.join(p['n'] for p in lista if p['niva'] == 'latt')[:260])
    save(f'{namn}.json', rensa(lista))


# ---------- Kommuner (ytor) ----------
def runda(c, d):
    return [round(c[0], d), round(c[1], d)] if isinstance(c[0], (int, float)) else [runda(x, d) for x in c]


def densify(ring, steg=0.1):
    """Lägger till punkter på långa raka kanter så att avstånd till närmaste kant blir rättvisande."""
    ut = []
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        n = max(1, math.ceil(math.hypot(x2 - x1, y2 - y1) / steg))
        ut += [[round(x1 + (x2 - x1) * i / n, 3), round(y1 + (y2 - y1) * i / n, 3)] for i in range(n)]
    ut.append([round(ring[-1][0], 3), round(ring[-1][1], 3)])
    return ut


def tyngdpunkt(ring):
    a = cx = cy = 0
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        k = x1 * y2 - x2 * y1
        a += k; cx += (x1 + x2) * k; cy += (y1 + y2) * k
    return (cx / (3 * a), cy / (3 * a)) if a else ring[0]


def folkmangd():
    """Folkmängd per kommun ur Wikipedias kommunlista (wp_kommuner.json). Kommunerna är länkade i genitiv ('Arjeplogs kommun')."""
    text = json.load(open(RAW / 'wp_kommuner.json', encoding='utf-8'))['parse']['wikitext']
    namn = {f['properties']['shapeName'] for f in json.load(open(RAW / 'kommuner.geojson', encoding='utf-8'))['features']}
    alias = {'Falu': 'Falun', 'Göteborg': 'Gothenburg', 'Göteborgs': 'Gothenburg'}
    folk = {}
    for rad in text.splitlines():
        m = re.search(r'<!-- start\d+ -->\s*(\d{4})\s*\|\|[^\[]*\[\[([^\]|]+)', rad)
        n = re.search(r'\{\{nts\|(\d+)\}\}', rad)
        if not (m and n):
            continue
        namnet = re.sub(r'\s+kommun$', '', m.group(2)).strip()
        for k in (alias.get(namnet), namnet, namnet[:-1] if namnet.endswith('s') else None):
            if k in namn:
                folk[k] = int(n.group(1))
                break
    saknas = namn - set(folk)
    if saknas:
        raise SystemExit(f'Folkmängd saknas för: {sorted(saknas)}')
    return folk


FOLK = folkmangd()
KOMMUNNAMN = {'Gothenburg': 'Göteborg'}
# Svårighetsgrad efter folkmängd: de folkrikaste är mest kända
LATT_KOMMUNER, MEDEL_KOMMUNER = 60, 110
rang = {k: i for i, k in enumerate(sorted(FOLK, key=lambda k: -FOLK[k]))}

geo = json.load(open(RAW / 'kommuner.geojson', encoding='utf-8'))
kommuner, kartfeatures = [], []
for f in sorted(geo['features'], key=lambda f: f['properties']['shapeName']):
    g = f['geometry']
    polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
    storst = max((p[0] for p in polys), key=lambda r: len(r))
    x, y = tyngdpunkt(storst)
    r = rang[f['properties']['shapeName']]
    kommuner.append({'n': KOMMUNNAMN.get(f['properties']['shapeName'], f['properties']['shapeName']), 'lat': round(y, 4), 'lng': round(x, 4),
                     'niva': 'latt' if r < LATT_KOMMUNER else 'medel' if r < LATT_KOMMUNER + MEDEL_KOMMUNER else 'svar',
                     'polys': [[densify(r) for r in poly] for poly in polys]})
    kartfeatures.append({'type': 'Feature', 'properties': {}, 'geometry': {'type': 'MultiPolygon', 'coordinates': runda(polys, 3)}})
namnlista = [k['n'] for k in kommuner]
dubbletter = {n for n in namnlista if namnlista.count(n) > 1}
print('Kommuner:', len(kommuner), '| dubblettnamn:', dubbletter or '-')
save('kommuner.json', kommuner)
save('karta-kommuner.json', {'type': 'FeatureCollection', 'features': kartfeatures})
