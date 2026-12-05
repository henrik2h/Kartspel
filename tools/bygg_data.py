"""Bygger frågefiler och kartlager till data/. Kör: python -I tools/bygg_data.py
Manuella ändringar görs i tools/granskning.csv (kolumnerna Åtgärd, Nytt namn, Ny nivå)."""
import csv, json, math, pathlib, re, unicodedata
ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / 'data/raw', ROOT / 'data'

def features(name):
    return json.load(open(RAW / f'naturalearth/{name}.geojson', encoding='utf-8'))['features']

def save(name, obj):
    path = OUT / name
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{name}: {path.stat().st_size / 1024:.0f} kB')

SITELINKS = json.load(open(RAW / 'wikidata/sitelinks.json'))
# Rättningar av svenska namn i Natural Earth
NAMNFIX = {'Tokyo prefektur': 'Tokyo', 'Nur-Sultan': 'Astana', 'Kiev': 'Kyiv',
           'Folkrepubliken Kina': 'Kina', 'Republiken Irland': 'Irland'}

def fame(p):
    """Antal språkversioner; folkmängd avgör vid lika värde eller saknat värde."""
    return (SITELINKS.get(p.get('WIKIDATAID'), 0), p.get('POP_MAX') or p.get('POP_EST') or 0)

def sv(p):
    n = p.get('NAME_SV') or p.get('NAME')
    return NAMNFIX.get(n, n)

countries50 = features('ne_50m_admin_0_countries')
LAND_SV = {f['properties']['ADM0_A3']: sv(f['properties']) for f in features('ne_10m_admin_0_countries')}
LAND_SV.update({f['properties']['ADM0_A3']: sv(f['properties']) for f in countries50})

def rnd(c, d):
    if isinstance(c[0], (int, float)):
        return [round(c[0], d), round(c[1], d)]
    return [rnd(x, d) for x in c]

def densify(ring, step=0.25):
    """Lägger till punkter på långa raka gränser så att avstånd till närmaste punkt blir rättvisande."""
    out = []
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        n = max(1, math.ceil(math.hypot(x2 - x1, y2 - y1) / step))
        out += [[round(x1 + (x2 - x1) * i / n, 3), round(y1 + (y2 - y1) * i / n, 3)] for i in range(n)]
    out.append([round(ring[-1][0], 3), round(ring[-1][1], 3)])
    return out

def polygons(geom):
    return [geom['coordinates']] if geom['type'] == 'Polygon' else geom['coordinates']

def point_item(f):
    p = f['properties']
    x, y = f['geometry']['coordinates'][:2]
    return {'n': sv(p), 'land': LAND_SV.get(p['ADM0_A3'], p['ADM0NAME']), 'lat': round(y, 4), 'lng': round(x, 4)}

places = [f for f in features('ne_10m_populated_places')
          if f['properties']['FEATURECLA'] not in ('Scientific station', 'Meteorological Station', 'Historic place')]
places.sort(key=lambda f: fame(f['properties']), reverse=True)

def unique(items, limit=None):
    seen, out = set(), []
    for f in items:
        p = f['properties']
        key = p.get('WIKIDATAID') or (sv(p), p['ADM0_A3'])
        if key not in seen:
            seen.add(key)
            out.append(f)
    return out[:limit]

capitals = [point_item(f) for f in unique(f for f in places
            if f['properties']['FEATURECLA'] == 'Admin-0 capital' and f['properties']['ADM0_A3'] != 'SOL')]
cities = [point_item(f) for f in unique(places, 1000)]

def sovereign(p):
    if p['ADM0_A3'] in ('SOL', 'CYN', 'SAH', 'KAS', 'ATA'):
        return False
    return p['ADM0_A3'] == 'PSX' or p['ADMIN'] == p['SOVEREIGNT']

countries = []
for f in sorted((f for f in countries50 if sovereign(f['properties'])), key=lambda f: fame(f['properties']), reverse=True):
    p = f['properties']
    polys = [[densify(r) for r in poly] for poly in polygons(f['geometry'])]
    countries.append({'n': sv(p), 'lat': p['LABEL_Y'], 'lng': p['LABEL_X'], 'polys': polys})

# ---------- Natur: sjöar, berg, öknar, öar ----------
MIN_SPRAK = 15  # Objekt med färre språkversioner anses för okända

def gemener(name):
    return [({k.lower(): v for k, v in f['properties'].items()}, f['geometry']) for f in features(name)]

def natur(kallor):
    """Slår ihop delar med samma Wikidata-id och sorterar efter kändhet."""
    objekt = {}
    for lager, klasser in kallor:
        for p, g in gemener(lager):
            q = p.get('wikidataid')
            namn = p.get('name_sv') or p.get('name')
            if p.get('featurecla') not in klasser or not namn or SITELINKS.get(q, 0) < MIN_SPRAK:
                continue
            o = objekt.setdefault(q, {'n': NAMNFIX.get(namn, namn), 'q': q, 'polys': [], 'punkt': None})
            if g['type'] == 'Point':
                o['punkt'] = g['coordinates'][:2]
            else:
                o['polys'] += polygons(g)
    ut = []
    for o in sorted(objekt.values(), key=lambda o: SITELINKS[o['q']], reverse=True):
        item = {'n': o['n'], 'q': o['q']}
        if o['polys']:
            ring = max((p[0] for p in o['polys']), key=len)
            xs, ys = [c[0] for c in ring], [c[1] for c in ring]
            item['lng'], item['lat'] = round((min(xs) + max(xs)) / 2, 4), round((min(ys) + max(ys)) / 2, 4)
            item['polys'] = [[densify(r) for r in poly] for poly in o['polys']]
        else:
            item['lng'], item['lat'] = round(o['punkt'][0], 4), round(o['punkt'][1], 4)
        ut.append(item)
    return ut

lakes = natur([('ne_10m_lakes', ('Lake', 'Alkaline Lake', 'Reservoir'))])
mountains = natur([('ne_10m_geography_regions_elevation_points', ('mountain',))])
deserts = natur([('ne_10m_geography_regions_polys', ('Desert',))])
islands = natur([('ne_10m_geography_regions_polys', ('Island', 'Island group')),
                 ('ne_10m_geography_regions_points', ('island', 'island group'))])

# ---------- Komplettering från Wikidata ----------
def wd(namn):
    return sorted(json.load(open(RAW / f'wikidata/{namn}.json', encoding='utf-8')), key=lambda o: o['n'], reverse=True)

def avst(a, b):
    """Ungefärligt avstånd i km mellan två punkter [lng, lat]."""
    dx = (a[0] - b[0]) * math.cos(math.radians((a[1] + b[1]) / 2))
    return 111.2 * math.hypot(dx, a[1] - b[1])

def norm(s):
    s = unicodedata.normalize('NFKD', s.lower())
    s = ''.join(c for c in s if not unicodedata.combining(c))
    s = re.sub(r'\b(river|rio|floden|mount|mont|monte)\b', ' ', s)
    return re.sub(r'[^\w]+', '', s)

# Kaspiska havet ligger bland haven i Natural Earth
for p, g in gemener('ne_10m_geography_marine_polys'):
    if p.get('wikidataid') == 'Q5484':
        kasp = polygons(g)
        ring = max((x[0] for x in kasp), key=len)
        lakes.insert(0, {'n': 'Kaspiska havet', 'q': 'Q5484', 'lng': 50.5, 'lat': 41.9,
                         'polys': [[densify(r) for r in poly] for poly in kasp]})

# Berg som saknas i Natural Earth
MIN_BERG = 45
sitel = {m['q']: SITELINKS.get(m['q'], 0) for m in mountains}
for o in wd('berg'):
    if o['n'] < MIN_BERG or not o['sv'] or not o['punkter'] or o['q'] in sitel:
        continue
    x, y = o['punkter'][0]
    if any(avst([x, y], [m['lng'], m['lat']]) < 8 for m in mountains):
        continue
    mountains.append({'n': o['sv'], 'q': o['q'], 'lng': round(x, 4), 'lat': round(y, 4)})
    sitel[o['q']] = o['n']
mountains.sort(key=lambda m: sitel[m['q']], reverse=True)

# Floder: linjer från Natural Earth, svenska namn från Wikidata
segment = []
for p, g in gemener('ne_10m_rivers_lake_centerlines'):
    namn = {norm(n) for k in ('name', 'name_en', 'name_alt') for n in re.split(r'[;/|]', p.get(k) or '') if n.strip()} - {''}
    if namn and g:
        for linje in ([g['coordinates']] if g['type'] == 'LineString' else g['coordinates']):
            segment.append({'namn': namn, 'linje': linje, 'tagen': False})

def komponenter(delar, grans=500):
    """Grupperar linjestycken som ligger nära varandra."""
    grupper = []
    for d in delar:
        prov = d['linje'][::5] + [d['linje'][-1]]
        nara = [g for g in grupper if any(avst(a, b) < grans for a in prov for b in g['prov'])]
        ny = {'delar': [d], 'prov': prov}
        for g in nara:
            ny['delar'] += g['delar']; ny['prov'] += g['prov']; grupper.remove(g)
        grupper.append(ny)
    return grupper

# Andra namn som delar av samma flod har i Natural Earth
FLODALIAS = {'Rhen': ['Rhein'], 'Amazonfloden': ['Amazonas', 'Solimões'], 'Torne älv': ['Tornelven']}
rivers, omatchade = [], []
for o in wd('floder'):
    if o['n'] < 20 or not o['sv'] or not o['punkter']:
        continue
    namn = {norm(n) for n in [o['sv'], o['en'] or ''] + o['alias'] + FLODALIAS.get(o['sv'], []) if len(n) > 2} - {''}
    kand = [s for s in segment if not s['tagen'] and s['namn'] & namn]
    valda = [g for g in komponenter(kand) if any(avst(c, b) < 400 for c in o['punkter'] for b in g['prov'])]
    if not valda:
        omatchade.append(o['sv'])
        continue
    linjer = []
    for g in valda:
        for d in g['delar']:
            d['tagen'] = True
            linjer.append([[round(x, 3), round(y, 3)] for x, y in d['linje']])
    langst = max(linjer, key=len)
    mitt = langst[len(langst) // 2]
    namnet = re.sub(r'\s*\(.*\)$', '', o['sv'])
    rivers.append({'n': NAMNFIX.get(namnet, namnet), 'q': o['q'], 'lng': mitt[0], 'lat': mitt[1], 'linjer': linjer})
print('Floder matchade:', len(rivers), '| kända utan träff:', ', '.join(omatchade[:40]))

# ---------- Nivåer och manuell granskning ----------
KATEGORIER = [('huvudstader', capitals, 60, 130), ('stader', cities, 150, 450), ('lander', countries, 60, 130),
              ('floder', rivers, 50, 130), ('sjoar', lakes, 40, 110), ('berg', mountains, 40, 110), ('oknar', deserts, 18, 36), ('oar', islands, 60, 160)]
GRANSKNING = ROOT / 'tools/granskning.csv'
FALT = ['Kategori', 'Nyckel', 'Namn', 'Rang', 'Nivå', 'Åtgärd', 'Nytt namn', 'Ny nivå']
andringar = {}
if GRANSKNING.exists():
    with open(GRANSKNING, encoding='utf-8-sig', newline='') as fh:
        for r in csv.DictReader(fh, delimiter=';'):
            if r.get('Åtgärd') or r.get('Nytt namn') or r.get('Ny nivå'):
                andringar[(r['Kategori'], r['Nyckel'])] = r

OUT.mkdir(exist_ok=True)
rader = []
for kat, lista, a, b in KATEGORIER:
    ut = []
    for rang, item in enumerate(lista, 1):
        nyckel = f"{item['n']}|{item['lat']:.1f}|{item['lng']:.1f}"
        r = andringar.get((kat, nyckel), {})
        niva = 'latt' if rang <= a else 'medel' if rang <= b else 'svar'
        ny = (r.get('Ny nivå') or '').strip().lower().replace('ä', 'a').replace('å', 'a')
        rader.append({'Kategori': kat, 'Nyckel': nyckel, 'Namn': item['n'], 'Rang': rang, 'Nivå': niva,
                      'Åtgärd': r.get('Åtgärd', ''), 'Nytt namn': r.get('Nytt namn', ''), 'Ny nivå': r.get('Ny nivå', '')})
        if (r.get('Åtgärd') or '').strip().lower() == 'ta bort':
            continue
        item = {k: v for k, v in item.items() if k != 'q'}
        item['niva'] = ny if ny in ('latt', 'medel', 'svar') else niva
        if (r.get('Nytt namn') or '').strip():
            item['n'] = r['Nytt namn'].strip()
        ut.append(item)
    save(f'{kat}.json', ut)
    print('  ', {n: sum(i['niva'] == n for i in ut) for n in ('latt', 'medel', 'svar')},
          '| lätt:', ', '.join(i['n'] for i in ut if i['niva'] == 'latt')[:300])

with open(GRANSKNING, 'w', encoding='utf-8-sig', newline='') as fh:
    w = csv.DictWriter(fh, FALT, delimiter=';')
    w.writeheader()
    w.writerows(rader)

def karta(dst, lager, decimaler):
    save(dst, {'type': 'FeatureCollection', 'features': [
        {'type': 'Feature', 'properties': {}, 'geometry': {'type': f['geometry']['type'], 'coordinates': rnd(f['geometry']['coordinates'], decimaler)}}
        for f in lager if f['geometry'] and f['geometry']['coordinates']]})

karta('karta-land.json', features('ne_50m_land'), 3)
karta('karta-granser.json', features('ne_50m_admin_0_countries'), 3)
karta('karta-floder.json', [f for f in features('ne_10m_rivers_lake_centerlines') if f['properties']['scalerank'] <= 5], 2)
karta('karta-sjoar.json', [f for f in features('ne_10m_lakes') if f['properties']['scalerank'] <= 5], 3)
