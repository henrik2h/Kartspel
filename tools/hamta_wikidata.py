"""Hämtar antal språkversioner (sitelinks) per Wikidata-objekt. Kör: python -I tools/hamta_wikidata.py"""
import json, re, time, pathlib, urllib.request, urllib.parse
ROOT = pathlib.Path(__file__).resolve().parent.parent
NE = ROOT / 'data/raw/naturalearth'
ids = set()
for n in ['ne_10m_populated_places', 'ne_50m_admin_0_countries', 'ne_10m_admin_0_countries', 'ne_10m_lakes',
          'ne_10m_geography_regions_elevation_points', 'ne_10m_geography_regions_polys', 'ne_10m_geography_regions_points']:
    for f in json.load(open(NE / f'{n}.geojson', encoding='utf-8'))['features']:
        q = str({k.lower(): v for k, v in f['properties'].items()}.get('wikidataid') or '')
        if re.fullmatch(r'Q\d+', q):
            ids.add(q)
ids = sorted(ids)
out = {}
for i in range(0, len(ids), 400):
    query = 'SELECT ?i ?n WHERE { VALUES ?i { %s } ?i wikibase:sitelinks ?n }' % ' '.join('wd:' + q for q in ids[i:i+400])
    req = urllib.request.Request('https://query.wikidata.org/sparql',
        data=urllib.parse.urlencode({'query': query, 'format': 'json'}).encode(),
        headers={'User-Agent': 'kartspel-databygge/1.0', 'Accept': 'application/sparql-results+json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        for b in json.load(r)['results']['bindings']:
            out[b['i']['value'].rsplit('/', 1)[1]] = int(b['n']['value'])
    time.sleep(1)
json.dump(out, open(ROOT / 'data/raw/wikidata/sitelinks.json', 'w'))
print(len(ids), 'efterfrågade,', len(out), 'hämtade')
