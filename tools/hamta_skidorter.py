# Hämtar skidorter från Wikidata och lägger dem som typ "Skidort" i data/berg.json.
# Nivå efter antal språkversioner på Wikipedia (fler = mer känd): 25 lätt, 50 medel, resten svår.
import json, sys, time, pathlib, urllib.request, urllib.parse
D = pathlib.Path(__file__).parent.parent / 'data'
Q = """SELECT ?item ?itemLabel ?coord ?links ?landLabel WHERE {
  ?item wdt:P31/wdt:P279* wd:Q130003 ; wdt:P625 ?coord ; wikibase:sitelinks ?links .
  OPTIONAL { ?item wdt:P17 ?land }
  FILTER(?links >= 6)
  SERVICE wikibase:label { bd:serviceParam wikibase:language "sv,en". }
}"""
def fraga():
    url = 'https://query.wikidata.org/sparql?format=json&query=' + urllib.parse.quote(Q)
    for f in range(5):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Kartspel/1.0 (github.com/henrik2h/Kartspel)'}), timeout=120))
        except Exception as e:
            print('försök', f, e); time.sleep(10 * (f + 1))
    sys.exit('Wikidata svarade inte')
rader = fraga()['results']['bindings']
bäst = {}
for r in rader:
    q = r['item']['value'].rsplit('/', 1)[1]
    n = r['itemLabel']['value']
    if n == q: continue                       # saknar etikett
    lng, lat = r['coord']['value'][6:-1].split()
    x = {'q': q, 'n': n, 'lat': round(float(lat), 4), 'lng': round(float(lng), 4), 'links': int(r['links']['value']), 'land': r.get('landLabel', {}).get('value', '')}
    if q not in bäst or x['links'] > bäst[q]['links']: bäst[q] = x
lista = sorted(bäst.values(), key=lambda x: -x['links'])
# Samma namn två gånger (t.ex. Wikidata-dubbletter): behåll den med flest språkversioner
sett, ut = set(), []
for x in lista:
    if x['n'].lower() in sett: continue
    sett.add(x['n'].lower()); ut.append(x)
lista = ut[:120]
skid = []
for i, x in enumerate(lista):
    o = {'n': x['n'], 'lng': x['lng'], 'lat': x['lat'], 'typ': 'Skidort', 'niva': 'latt' if i < 25 else 'medel' if i < 75 else 'svar'}
    if x['land']: o['land'] = x['land']
    skid.append(o)
print(len(rader), 'rader ->', len(skid), 'skidorter')
for o in skid[:30]: print(' ', o['niva'], o['n'], o.get('land'))
berg = [x for x in json.load(open(D / 'berg.json', encoding='utf-8')) if x.get('typ') != 'Skidort']
json.dump(berg + skid, open(D / 'berg.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
