"""Hämtar sevärdheter (världen och Sverige) samt svenska berg och öar från Wikidata.
Kör: python -I tools/hamta_sevardheter.py"""
import hashlib, json, pathlib, time, urllib.error, urllib.request, urllib.parse
ROOT = pathlib.Path(__file__).resolve().parent.parent
UT = ROOT / 'data/raw/wikidata'
JORDEN = 'http://www.wikidata.org/entity/Q2'

VARLD = ['Q23413', 'Q751876', 'Q16560', 'Q2977', 'Q163687', 'Q4989906', 'Q33506', 'Q207694', 'Q12518', 'Q12280',
         'Q194195', 'Q839954', 'Q34038', 'Q46169', 'Q570116', 'Q179700', 'Q32815', 'Q44539', 'Q11303', 'Q57831',
         'Q12516', 'Q162875', 'Q174782']
SVERIGE = ['Q23413', 'Q879050', 'Q16560', 'Q57831', 'Q16970', 'Q2977', 'Q33506', 'Q207694', 'Q756102', 'Q194195',
           'Q43501', 'Q46169', 'Q34038', 'Q12280', 'Q12518', 'Q839954', 'Q570116', 'Q820477', 'Q39715']

# Självklara mål som alltid ska finnas med (artikelnamn på Wikipedia)
IKONER_VARLD = """Eiffel Tower|Colosseum|Great Wall of China|Taj Mahal|Statue of Liberty|Machu Picchu|Petra|Great Pyramid of Giza
Great Sphinx of Giza|Stonehenge|Acropolis of Athens|Big Ben|Tower Bridge|Buckingham Palace|Tower of London|Louvre
Notre-Dame de Paris|Arc de Triomphe|Palace of Versailles|Mont-Saint-Michel|Leaning Tower of Pisa|St. Peter's Basilica
Trevi Fountain|Pompeii|Sagrada Família|Alhambra|Brandenburg Gate|Neuschwanstein Castle|Cologne Cathedral
Kremlin|Saint Basil's Cathedral|Hagia Sophia|Western Wall|Church of the Holy Sepulchre|Burj Khalifa|Angkor Wat
Borobudur|Forbidden City|Terracotta Army|Potala Palace|Mount Rushmore|Golden Gate Bridge|Empire State Building
White House|Grand Canyon|Yellowstone National Park|Niagara Falls|Victoria Falls|Iguazu Falls|Angel Falls
Christ the Redeemer (statue)|Chichen Itza|Teotihuacan|Tikal|Sydney Opera House|Uluru|Great Barrier Reef|Moai
CN Tower|Hollywood Sign|Times Square|Central Park|Atomium|Little Mermaid (statue)|Tivoli Gardens|Anne Frank House
Edinburgh Castle|Giant's Causeway|Schönbrunn Palace|Charles Bridge|Wawel Castle|Auschwitz concentration camp
Bran Castle|Meteora|Santorini|Blue Mosque, Istanbul|Cappadocia|Abu Simbel|Valley of the Kings|Table Mountain
Kilimanjaro National Park|Serengeti National Park|Persepolis|Sheikh Zayed Grand Mosque|Marina Bay Sands
Petronas Towers|Tokyo Tower|Fushimi Inari-taisha|Kinkaku-ji|Mount Fuji|Ha Long Bay|Shwedagon Pagoda
Golden Temple|Hawa Mahal|Matterhorn|Plitvice Lakes National Park|Pantheon, Rome|Rialto Bridge|Doge's Palace
Prado Museum|Uffizi|Hermitage Museum|British Museum|Metropolitan Museum of Art|Disneyland|Alcatraz Island
Panama Canal|Suez Canal|Easter Island|Galápagos Islands|Timbuktu|Great Zimbabwe""".replace('\n', '|').split('|')

IKONER_SVERIGE = """Vasamuseet|Liseberg|Skansen|Gröna Lund|Drottningholms slott|Stockholms slott|Stockholms stadshus
Avicii Arena|Gripsholms slott|Kalmar slott|Uppsala domkyrka|Lunds domkyrka|Visby ringmur|Ales stenar
Turning Torso|Öresundsbron|Ishotellet|Astrid Lindgrens värld|Kolmårdens djurpark|Göta kanal|Falu koppargruva
Birka|Höga kusten-bron|Glimmingehus|Läckö slott|Vadstena slott|Örebro slott|Malmöhus slott|Carlstens fästning
Bohus fästning|Varbergs fästning|Sofiero slott|Tjolöholms slott|Skoklosters slott|Nationalmuseum|Moderna museet
Treriksröset|Njupeskär|Storforsen|Trollhättefallen|Sareks nationalpark|Abisko nationalpark|Dalhalla
Gammelstads kyrkstad|Hällristningsområdet i Tanum|Kiviksgraven|Radiostationen i Grimeton|Engelsbergs bruk
Millesgården|Junibacken|Kiruna kyrka|Riddarholmskyrkan|Naturhistoriska riksmuseet|Marinmuseum
Gamla Uppsala|Eketorps borg|Borgholms slott|Solliden|Kullaberg|Lummelundagrottan|Skara Sommarland
Fotografiska|Universeum|Ulriksdals slott|Läckö slott|Vitlycke museum|Tyresö slott""".replace('\n', '|').split('|')


# Alternativa artikelnamn för ikoner (hämtas separat)
EXTRA_VARLD = ['The Little Mermaid (statue)', 'Hạ Long Bay', 'Museo del Prado']
EXTRA_SVERIGE = ['Globen', 'Öresundsbron', 'Öresundsförbindelsen', 'Icehotel', 'Astrid Lindgrens Värld', 'Högakustenbron',
                 'Malmöhus', 'Carlsten', 'Sofiero', 'Nationalmuseum, Stockholm', 'Moderna Museet', 'Sarek nationalpark',
                 'Kungagraven i Kivik', 'Borgholms slottsruin', 'Skara sommarland']


def api(**param):
    url = 'https://www.wikidata.org/w/api.php?' + urllib.parse.urlencode(dict(param, format='json'))
    cache = UT / 'cache' / (hashlib.sha1(url.encode()).hexdigest() + '.json')
    if cache.exists():
        return json.loads(cache.read_text(encoding='utf-8'))
    for forsok in range(8):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'kartspel-databygge/1.0'})
            with urllib.request.urlopen(req, timeout=60) as r:
                svar = json.load(r)
            if 'error' in svar:
                print('  fel från Wikidata:', svar['error'].get('code'), flush=True)
                time.sleep(30)
                continue
            cache.parent.mkdir(exist_ok=True)
            cache.write_text(json.dumps(svar), encoding='utf-8')
            time.sleep(2.5)
            return svar
        except urllib.error.HTTPError as e:
            vanta = int(e.headers.get('Retry-After') or 30)
            print(f'  HTTP {e.code}, väntar {vanta} s', flush=True)
            time.sleep(vanta + 1)
        except OSError as e:
            print('  nätverksfel:', e, flush=True)
            time.sleep(20)
    raise RuntimeError('Wikidata svarar inte')


def sok(villkor, antal):
    svar = api(action='query', list='search', srsearch=villkor, srsort='incoming_links_desc', srlimit=min(antal, 500))
    ids = [t['title'] for t in svar['query']['search']]
    start = svar.get('continue', {}).get('sroffset')
    while start is not None and len(ids) < antal:
        svar = api(action='query', list='search', srsearch=villkor, srsort='incoming_links_desc', srlimit=500, sroffset=start)
        ids += [t['title'] for t in svar['query']['search']]
        start = svar.get('continue', {}).get('sroffset')
    return ids[:antal]


def entiteter(**val):
    return api(action='wbgetentities', languages='sv|en|mul', **val).get('entities', {})


def etikett(e, *sprak):
    for s in sprak:
        if s in e.get('labels', {}):
            return e['labels'][s]['value']


def varden(e, egenskap):
    return [c['mainsnak']['datavalue']['value'] for c in e.get('claims', {}).get(egenskap, [])
            if 'datavalue' in c['mainsnak'] and c.get('rank') != 'deprecated']


def idn_for_titlar(wiki, titlar):
    ut, namn = [], set()
    for i in range(0, len(titlar), 40):
        e = entiteter(sites=wiki, titles='|'.join(titlar[i:i+40]), props='sitelinks')
        for q, v in e.items():
            if q.startswith('Q'):
                ut.append(q)
                namn.add(v.get('sitelinks', {}).get(wiki, {}).get('title'))
    print('  saknade artikelnamn:', ', '.join(t for t in titlar if t not in namn) or '-', flush=True)
    return ut


def detaljer(ids):
    ut = []
    for i in range(0, len(ids), 50):
        for q, e in entiteter(ids='|'.join(ids[i:i+50]), props='labels|claims|sitelinks').items():
            punkter = [[v['longitude'], v['latitude']] for v in varden(e, 'P625') if v.get('globe') == JORDEN]
            ut.append({'q': q, 'n': len(e.get('sitelinks', {})), 'sv': etikett(e, 'sv'), 'en': etikett(e, 'en', 'mul'),
                       'punkter': punkter, 'land': [v['id'] for v in varden(e, 'P17')][-1:],
                       'klass': [v['id'] for v in varden(e, 'P31')]})
    return ut


def namnge(data):
    """Byter id för land och klass mot namn."""
    ids = sorted({q for o in data for q in o['land'] + o['klass']})
    namn = {}
    for i in range(0, len(ids), 50):
        for q, e in entiteter(ids='|'.join(ids[i:i+50]), props='labels').items():
            namn[q] = (etikett(e, 'sv', 'en', 'mul'), etikett(e, 'en', 'mul'))
    for o in data:
        o['land'] = namn.get(o['land'][0], (None,))[0] if o['land'] else None
        o['klass'] = [namn.get(q, (None, None))[1] or '' for q in o['klass']]
    return data


def spara(namn, ids, ikoner=(), extra=()):
    ids = list(dict.fromkeys(list(ikoner) + ids))
    ALLA_EXTRA = list(extra)
    extra = [q for q in extra if q not in ids]
    data = namnge(detaljer(ids) + (detaljer(extra) if extra else []))
    ikoner = set(ikoner) | set(extra) | (set(ids) & set(ALLA_EXTRA))
    for o in data:
        o['ikon'] = o['q'] in ikoner
    (UT / f'{namn}.json').write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
    print(namn, len(data))


print('Världen')
ids = sok('haswbstatement:P1435=Q9259', 900)
for k in VARLD:
    ids += sok(f'haswbstatement:P31={k}', 120)
spara('sevardheter', ids, idn_for_titlar('enwiki', IKONER_VARLD), idn_for_titlar('enwiki', EXTRA_VARLD))

print('Sverige')
ids = sok('haswbstatement:P17=Q34 haswbstatement:P1435=Q9259', 50)
for k in SVERIGE:
    ids += sok(f'haswbstatement:P17=Q34 haswbstatement:P31={k}', 60)
spara('sevsverige', ids, idn_for_titlar('svwiki', IKONER_SVERIGE), idn_for_titlar('svwiki', EXTRA_SVERIGE))
spara('se_berg', sok('haswbstatement:P17=Q34 haswbstatement:P31=Q8502', 120))
spara('se_oar', sok('haswbstatement:P17=Q34 haswbstatement:P31=Q23442', 200))
