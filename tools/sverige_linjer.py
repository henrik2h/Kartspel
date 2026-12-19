"""Lägger linjegeometri (OSM) på Sverige-frågor som är linjer: älvar och Göta kanal.
Indata: GeoJSON med OSM-linjer (waterway=river/canal) och data/sverige.json. Utdata: data/sverige.json med fältet "linjer"
(lista av linjer med [lng, lat], samma format som data/floder.json). Frågor utan träff behåller bara sin punkt."""
import json, sys, math

# Frågans namn -> söktexter (gemener, utan mellanslag) som ska finnas i OSM-namnet
MONSTER = {
    'Dalälven': ['dalälven'], 'Ångermanälven': ['ångermanälven'], 'Klarälven': ['klarälven'],
    'Indalsälven': ['indalsälven'], 'Stora Lule älv': ['storaluleälv', 'storaluleälven'],
    'Lule älv': ['luleälv'], 'Torne älv': ['torneälv', 'tornio'], 'Skellefteälven': ['skellefteälven'],
    'Kalix älv': ['kalixälv'], 'Muonio älv': ['muonio'], 'Göta älv': ['götaälv'],
    'Motala ström': ['motalaström'], 'Göta kanal': ['götakanal'],
}
UNDANTAG = {'Lule älv': ['stora', 'lilla']}  # Lule älv ska inte ta Stora/Lilla Lule älv

def tunna(pts, tol=0.0015):
    ut = [pts[0]]
    for p in pts[1:-1]:
        if abs(p[0] - ut[-1][0]) + abs(p[1] - ut[-1][1]) >= tol: ut.append(p)
    ut.append(pts[-1]); return ut

lin, sv = sys.argv[1], sys.argv[2]
osm = json.load(open(lin, encoding='utf-8'))['features']
fragor = json.load(open(sv, encoding='utf-8'))
for q in fragor:
    mon = MONSTER.get(q['n'])
    if not mon: continue
    linjer = []
    for f in osm:
        namn = (f['properties'].get('name') or '').lower().replace(' ', '')
        if not namn or not any(m in namn for m in mon): continue
        if any(u in namn for u in UNDANTAG.get(q['n'], [])): continue
        g = f['geometry']
        delar = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
        for d in delar:
            d = [[round(x, 4), round(y, 4)] for x, y in d]
            if len(d) >= 2: linjer.append(tunna(d))
    print(f"{q['n']}: {len(linjer)} delar, {sum(len(l) for l in linjer)} punkter")
    if linjer: q['linjer'] = linjer
    else: q.pop('linjer', None)
json.dump(fragor, open(sv, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
