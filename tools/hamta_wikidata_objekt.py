"""Hämtar floder och berg med svenska namn och koordinater från Wikidata. Kör: python -I tools/hamta_wikidata_objekt.py"""
import json, pathlib, time, urllib.request, urllib.parse
ROOT = pathlib.Path(__file__).resolve().parent.parent
UT = ROOT / 'data/raw/wikidata'
JORDEN = 'http://www.wikidata.org/entity/Q2'

def api(**param):
    url = 'https://www.wikidata.org/w/api.php?' + urllib.parse.urlencode(dict(param, format='json'))
    for forsok in range(5):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'kartspel-databygge/1.0'})
            with urllib.request.urlopen(req, timeout=60) as r:
                svar = json.load(r)
            time.sleep(0.5)
            return svar
        except Exception:
            if forsok == 4:
                raise
            time.sleep(15 * (forsok + 1))

def sok(klass, antal):
    """Id för objekt av en klass, de mest länkade först."""
    ids, start = [], 0
    while start is not None and len(ids) < antal:
        svar = api(action='query', list='search', srsearch=f'haswbstatement:P31={klass}',
                   srsort='incoming_links_desc', srlimit=500, sroffset=start)
        ids += [t['title'] for t in svar['query']['search']]
        start = svar.get('continue', {}).get('sroffset')
    return ids[:antal]

def detaljer(ids):
    ut = []
    for i in range(0, len(ids), 50):
        svar = api(action='wbgetentities', ids='|'.join(ids[i:i+50]), props='labels|aliases|claims|sitelinks',
                   languages='sv|en|mul')
        for q, e in svar['entities'].items():
            namn = lambda s: e.get('labels', {}).get(s, {}).get('value')
            punkter = []
            for c in e.get('claims', {}).get('P625', []):
                v = c['mainsnak'].get('datavalue', {}).get('value')
                if v and v.get('globe') == JORDEN:
                    punkter.append([v['longitude'], v['latitude']])
            ut.append({'q': q, 'n': len(e.get('sitelinks', {})), 'sv': namn('sv'), 'en': namn('en') or namn('mul'),
                       'alias': [a['value'] for s in ('en', 'sv', 'mul') for a in e.get('aliases', {}).get(s, [])],
                       'punkter': punkter})
    return ut

for namn, klasser, antal in [('floder', ['Q4022'], 3000), ('berg', ['Q8502', 'Q8072', 'Q169358'], 700)]:
    ids = list(dict.fromkeys(q for k in klasser for q in sok(k, antal)))
    data = detaljer(ids)
    (UT / f'{namn}.json').write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
    print(namn, len(data), 'med svenskt namn', sum(bool(o['sv']) for o in data))
