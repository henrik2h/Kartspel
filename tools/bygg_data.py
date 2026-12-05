"""Bygger frågefiler och kartlager till data/. Kör: python -I tools/bygg_data.py"""
import json, math, pathlib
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

OUT.mkdir(exist_ok=True)
save('huvudstader.json', capitals)
save('stader.json', cities)
save('lander.json', countries)
for src, dst in [('ne_50m_land', 'karta-land.json'), ('ne_50m_admin_0_countries', 'karta-granser.json')]:
    save(dst, {'type': 'FeatureCollection', 'features': [
        {'type': 'Feature', 'properties': {}, 'geometry': {'type': f['geometry']['type'], 'coordinates': rnd(f['geometry']['coordinates'], 2)}}
        for f in features(src)]})

for namn, lista, a, b in [('Huvudstäder', capitals, 60, 130), ('Städer', cities, 150, 450), ('Länder', countries, 60, 130)]:
    print(f'\n== {namn}: {len(lista)}')
    for niva, del_ in [('lätt', lista[:a]), ('medel', lista[a:b]), ('svår', lista[b:])]:
        print(niva, len(del_), ':', ', '.join(i['n'] for i in del_[:25]), '... |', ', '.join(i['n'] for i in del_[-10:]))
