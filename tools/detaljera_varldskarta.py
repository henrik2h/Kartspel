import json, sys
# Förenklar Natural Earth 10m till speldata: avrundning + borttagning av nästan sammanfallande punkter
def rnd(c, d):
    return [round(c[0], d), round(c[1], d)] if isinstance(c[0], (int, float)) else [rnd(x, d) for x in c]
def tunna(ring, tol):
    ut = [ring[0]]
    for p in ring[1:-1]:
        if abs(p[0]-ut[-1][0]) + abs(p[1]-ut[-1][1]) >= tol: ut.append(p)
    ut.append(ring[-1]); return ut
def geom(g, d, tol):
    t, c = g['type'], g['coordinates']
    def rings(rs): 
        r = [tunna(rnd(x, d), tol) for x in rs]
        return [x for x in r if len(x) >= 4]
    if t == 'Polygon':
        r = rings(c); return {'type': t, 'coordinates': r} if r else None
    if t == 'MultiPolygon':
        r = [x for x in (rings(p) for p in c) if x]; return {'type': t, 'coordinates': r} if r else None
src, dst, d, tol = sys.argv[1], sys.argv[2], int(sys.argv[3]), float(sys.argv[4])
fs = []
for f in json.load(open(src, encoding='utf-8'))['features']:
    g = geom(f['geometry'], d, tol)
    if g: fs.append({'type': 'Feature', 'properties': {}, 'geometry': g})
json.dump({'type': 'FeatureCollection', 'features': fs}, open(dst, 'w'), separators=(',', ':'))
