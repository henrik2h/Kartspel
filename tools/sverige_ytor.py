"""Lägger ytgeometri (fältet "polys", samma format som data/oar.json) på Sverige-frågor av typ Sjö och Ö.
Sjöar: OSM-polygoner med exakt namn nära frågans punkt. Öar: den sammanhängande landbit (OSM land_polygons)
som frågans punkt ligger på. Hänger ön ihop med fastlandet (för stor bit) behåller frågan bara sin punkt.
Användning: sverige_ytor.py namngivna_sjoar.geojson land.gpkg data/sverige.json"""
import json, subprocess, sys
from shapely.geometry import shape, Point, mapping
from shapely.ops import unary_union
from shapely.strtree import STRtree

sjofil, landfil, svfil = sys.argv[1:4]
sjoar = [(f['properties'].get('name', ''), shape(f['geometry']).buffer(0)) for f in json.load(open(sjofil, encoding='utf-8'))['features'] if f.get('geometry')]
fragor = json.load(open(svfil, encoding='utf-8'))

def polys(geom, tol):
    g = geom.simplify(tol, preserve_topology=True)
    ps = list(g.geoms) if g.geom_type == 'MultiPolygon' else [g]
    ut = []
    for p in ps:
        if p.is_empty or p.geom_type != 'Polygon': continue
        ringar = [list(p.exterior.coords)] + [list(r.coords) for r in p.interiors]
        ut.append([[[round(x, 4), round(y, 4)] for x, y in r] for r in ringar])
    return ut

def sjo(q):
    pt = Point(q['lng'], q['lat'])
    kand = [g for n, g in sjoar if n.lower() == q['n'].lower() and g.distance(pt) < 0.15]
    return polys(unary_union(kand), 0.0007) if kand else None

def o(q, vid=1.0):
    x0, y0, x1, y1 = q['lng'] - vid, q['lat'] - vid, q['lng'] + vid, q['lat'] + vid
    ut = subprocess.run(['ogr2ogr', '-f', 'GeoJSON', '/vsistdout/', landfil, '-spat', str(x0), str(y0), str(x1), str(y1)], capture_output=True, text=True, check=True).stdout
    bitar = [shape(f['geometry']).buffer(0) for f in json.loads(ut)['features']]
    if not bitar: return None
    trad = STRtree(bitar); pt = Point(q['lng'], q['lat'])
    start = [i for i, b in enumerate(bitar) if b.contains(pt)]
    if not start:
        n = min(range(len(bitar)), key=lambda i: bitar[i].distance(pt))
        if bitar[n].distance(pt) > 0.03: return None
        start = [n]
    med = set(start)
    # Enkel och säker sammanslagning: upprepa tills inga fler bitar rör vid unionen
    union = unary_union([bitar[i] for i in med])
    vaxt = True
    while vaxt:
        vaxt = False
        for j in trad.query(union):
            if j not in med and bitar[j].intersects(union):
                med.add(j); union = unary_union([union, bitar[j]]); vaxt = True
    bx0, by0, bx1, by1 = union.bounds
    if bx0 <= x0 + 1e-6 or by0 <= y0 + 1e-6 or bx1 >= x1 - 1e-6 or by1 >= y1 - 1e-6: return None  # fortsätter utanför fönstret: fastland
    return polys(union, 0.0004)

for q in fragor:
    if q.get('typ') not in ('Sjö', 'Ö'): continue
    try: p = sjo(q) if q['typ'] == 'Sjö' else o(q)
    except Exception as e:
        print('FEL', q['n'], e); p = None
    print(f"{q['typ']} {q['n']}: {'ingen träff (behåller punkt)' if not p else f'{len(p)} ytor, {sum(len(r) for y in p for r in y)} punkter'}")
    if p: q['polys'] = p
    else: q.pop('polys', None)
json.dump(fragor, open(svfil, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
