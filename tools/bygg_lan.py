"""Bygger data/lan.json: Sveriges 21 län som sammanslagna kommunytor.
Indata: data/karta-kommuner.json (kommunytor klippta mot land, n = index i data/kommuner.json), data/kommuner.json (namn),
tools/lan_kod.json (kommunnamn -> länskod, från okfse/sweden-geojson, Valmyndighetens data).
Kör: python3 tools/bygg_lan.py   (kräver shapely)"""
import json, pathlib
from shapely.geometry import shape
from shapely.ops import unary_union
ROOT = pathlib.Path(__file__).resolve().parent.parent
LAN = {'01': 'Stockholms län', '03': 'Uppsala län', '04': 'Södermanlands län', '05': 'Östergötlands län', '06': 'Jönköpings län',
       '07': 'Kronobergs län', '08': 'Kalmar län', '09': 'Gotlands län', '10': 'Blekinge län', '12': 'Skåne län', '13': 'Hallands län',
       '14': 'Västra Götalands län', '17': 'Värmlands län', '18': 'Örebro län', '19': 'Västmanlands län', '20': 'Dalarnas län',
       '21': 'Gävleborgs län', '22': 'Västernorrlands län', '23': 'Jämtlands län', '24': 'Västerbottens län', '25': 'Norrbottens län'}
kommuner = json.load(open(ROOT / 'data/kommuner.json', encoding='utf-8'))
kod = json.load(open(ROOT / 'tools/lan_kod.json', encoding='utf-8'))
karta = json.load(open(ROOT / 'data/karta-kommuner.json', encoding='utf-8'))
grupper = {}
for f in karta['features']:
    namn = kommuner[f['properties']['n']]['n']
    grupper.setdefault(kod[namn], []).append(shape(f['geometry']).buffer(0))
ut = []
for k in sorted(grupper):
    g = unary_union([x.buffer(0.0004) for x in grupper[k]]).buffer(-0.0004).simplify(0.003, preserve_topology=True)  # buffer sluter hårfina springor mellan kommunerna
    delar = [p for p in (g.geoms if g.geom_type == 'MultiPolygon' else [g]) if p.area > 0.00005]  # släng småskär
    stor = max(delar, key=lambda p: p.area)
    polys = [[[[round(x, 4), round(y, 4)] for x, y in r.coords] for r in [p.exterior, *p.interiors]] for p in delar]
    pt = stor.representative_point()
    ut.append({'n': LAN[k], 'lat': round(pt.y, 4), 'lng': round(pt.x, 4), 'niva': 'alla', 'polys': polys})
    print(LAN[k], len(delar), 'delar', sum(len(r) for p in polys for r in p), 'punkter')
(ROOT / 'data/lan.json').write_text(json.dumps(ut, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print('data/lan.json', (ROOT / 'data/lan.json').stat().st_size // 1024, 'kB')
