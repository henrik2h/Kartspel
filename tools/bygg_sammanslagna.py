# Slår ihop kategorier (kör efter bygg_natur_berg.py): öar -> natur, världsarv/parker -> sevärdheter,
# och bygger om Sverigemixen (data/sverige.json) så att den innehåller alla Sverigekategorier.
import json, pathlib
D = pathlib.Path(__file__).parent.parent / 'data'
lasa = lambda f: json.load(open(D / f, encoding='utf-8'))
def skriv(f, d): json.dump(d, open(D / f, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

if (D / 'oar.json').exists():
    natur = [x for x in lasa('natur.json') if x.get('typ') != 'Ö']
    skriv('natur.json', natur + [{**x, 'typ': 'Ö'} for x in lasa('oar.json')])
if (D / 'parker.json').exists():
    sev = [x for x in lasa('sevardheter.json') if x.get('typ') in (None, 'Sevärdhet')]
    skriv('sevardheter.json', [{**x, 'typ': 'Sevärdhet'} for x in sev] + lasa('parker.json'))

# Sverigemix: grundposterna behålls (sevärdheter, städer, öar, berg, sjöar, älvar), övriga typer byggs om
GRUND = {'Sevärdhet', 'Stad', 'Ö', 'Berg', 'Sjö', 'Älv'}
mix = [x for x in lasa('sverige.json') if x.get('typ') in GRUND]
ref = lambda n, typ, fil, niva: {'n': n, 'typ': typ, 'niva': niva, 'yta': n, 'fil': fil}
mix += [ref(x['n'], 'Kommun', 'kommuner', x['niva']) for x in lasa('kommuner.json')]
mix += [ref(x['n'], 'Län', 'lan', 'alla') for x in lasa('lan.json')]
mix += [ref(x['n'], 'Landskap', 'landskap', 'alla') for x in lasa('landskap.json')]
for fil, typ in (('landskapsdjur', 'Landskapsdjur'), ('landskapsvaxt', 'Landskapsväxt'), ('landskapsfagel', 'Landskapsfågel'), ('landskapsfisk', 'Landskapsfisk')):
    mix += [{'n': x['n'], 'typ': typ, 'niva': x['niva'], 'yta': x['yta']} for x in lasa(f'{fil}.json')]
skriv('sverige.json', mix)
import collections
print(len(mix), dict(collections.Counter(x['typ'] for x in mix)))
