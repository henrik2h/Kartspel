# Bygger data/natur.json (floder, sjöar, öknar, sund) och utökar data/berg.json (bergskedjor, skidorter).
# Kör: python3 -I tools/bygg_natur_berg.py <mapp med Natural Earth-geojson>
import json, sys, pathlib
from shapely.geometry import shape, mapping
NE = pathlib.Path(sys.argv[1]); D = pathlib.Path(__file__).parent.parent / 'data'
lasa = lambda p: json.load(open(p, encoding='utf-8'))

def polys(geom, tol):
    g = shape(geom).buffer(0).simplify(tol, preserve_topology=True)
    ps = [g] if g.geom_type == 'Polygon' else list(g.geoms)
    ut = []
    for p in ps:
        if p.is_empty or p.area < 0.02: continue
        ringar = [[[round(x, 2), round(y, 2)] for x, y in p.exterior.coords]]
        ringar += [[[round(x, 2), round(y, 2)] for x, y in i.coords] for i in p.interiors]
        ut.append(ringar)
    return ut

# --- Sund (Natural Earth marine polys), urval och nivå är mitt eget omdöme ---
SUND = {
 'latt': ['Gibraltar sund', 'Bosporen', 'Engelska kanalen', 'Öresund', 'Malackasundet', 'Dardanellerna', 'Magellans sund', 'Drakes sund'],
 'medel': ['Bab el-Mandeb', 'Bass sund', 'Cooksundet', 'Torres sund', 'Danmarksundet', 'Taiwansundet', 'Koreasundet', 'Hudsonsundet',
           'Davis sund', 'Moçambiquekanalen', 'Nordvästpassagen', 'Floridasundet', 'Singaporesundet', 'Luzonsundet'],
 'svar': ['Bristolkanalen', 'Makassarsundet', 'Yucatánkanalen', 'Palksundet', 'Tsugarusundet', 'Tatarsundet', 'La Pérousesundet',
          'Hainansundet', 'Belle Isle-sundet', 'Karasundet', 'Bransfieldsundet', 'Hecate Strait', 'Prince William Sound', 'Long Island Sound',
          'Norton Sound', 'Kotzebuesundet', 'McClures sund', 'Vilkitskijsundet', 'Dmitri Laptev-sundet', 'Surigaosundet',
          'Cumberlandsundet', 'Viscount Melvillesundet', 'McMurdosundet', 'Jones Sound'],
}
niva_sund = {n: k for k, v in SUND.items() for n in v}
sund = []
for f in lasa(NE / 'ne_10m_geography_marine_polys.geojson')['features']:
    n = f['properties'].get('name_sv')
    if n in niva_sund and n not in {s['n'] for s in sund}:
        c = shape(f['geometry']).representative_point()
        sund.append({'n': n, 'lng': round(c.x, 4), 'lat': round(c.y, 4), 'typ': 'Sund', 'niva': niva_sund[n], 'polys': polys(f['geometry'], 0.01)})
saknas = set(niva_sund) - {s['n'] for s in sund}
print('sund', len(sund), 'saknas', saknas)

natur = []
for fil, typ in (('floder', 'Flod'), ('sjoar', 'Sjö'), ('oknar', 'Öken')):
    for x in lasa(D / f'{fil}.json'): natur.append({**x, 'typ': typ})
natur += sund
json.dump(natur, open(D / 'natur.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('natur', len(natur))

# --- Bergskedjor (Natural Earth regions, Range/mtn) ---
LATT = {'Alperna', 'Anderna', 'Himalaya', 'Klippiga bergen', 'Kaukasus', 'Uralbergen', 'Pyrenéerna', 'Apenninerna', 'Karpaterna', 'Skanderna', 'Atlasbergen', 'Appalacherna'}
MEDEL = {'Tianshan', 'Transantarktiska bergen', 'Skanderna'}
EXTRA = {'Tatrabergen', 'Ardennerna', 'Vogeserna', 'Jurabergen', 'Balkanbergen', 'Dinariska alperna', 'Kantabriska bergen', 'Harz', 'Hardangervidda', 'Grampian Mountains'}
SKIP = {'Cordillera Blanca', 'Västkordiljäran', 'Östkordiljäran', 'Centrala höglandet', 'Kristallbergen', 'Ethiopian Highlands', 'Siwalik Hills', 'Pensacola Mountains', 'Ellsworth Mountains', 'Queen Maud Mountains', 'Mitumbabergen', 'Nan Ling', 'Wuyishan', 'Dabiebergen'}
kedjor, sett = [], set()
for f in lasa(NE / 'ne_10m_geography_regions_polys.geojson')['features']:
    p = f['properties']
    if p['FEATURECLA'] != 'Range/mtn': continue
    n = p['NAME_SV']
    if not n or n in sett or n in SKIP: continue
    if p['SCALERANK'] > 3 and n not in EXTRA: continue
    if n == 'Transantarktiska bergen' and f['geometry']['type'] == 'Polygon' and shape(f['geometry']).area < 50: continue
    sett.add(n)
    niva = 'medel' if n in MEDEL else 'latt' if n in LATT or p['SCALERANK'] == 1 else 'medel' if p['SCALERANK'] == 2 else 'svar'
    c = shape(f['geometry']).representative_point()
    kedjor.append({'n': n, 'lng': round(c.x, 4), 'lat': round(c.y, 4), 'typ': 'Bergskedja', 'niva': niva, 'polys': polys(f['geometry'], 0.03)})
print('bergskedjor', len(kedjor), {k: sum(x['niva'] == k for x in kedjor) for k in ('latt', 'medel', 'svar')})
berg = [x for x in lasa(D / 'berg.json') if x.get('typ') != 'Bergskedja']
for x in berg: x.setdefault('typ', 'Berg')
berg = [x for x in berg if x['typ'] in ('Berg', 'Skidort')] + kedjor
json.dump(berg, open(D / 'berg.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('berg totalt', len(berg))
