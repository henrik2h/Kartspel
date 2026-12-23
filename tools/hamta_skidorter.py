# Lägger skidorter (typ "Skidort") i data/berg.json från en egen urvalslista.
# Koordinaterna är ungefärliga och kontrolleras mot Wikidata (sökning på namn): avviker de mer än 25 km behålls mina
# och orten loggas som AVVIKER så att den kan granskas.
import json, math, time, pathlib, urllib.request, urllib.parse
D = pathlib.Path(__file__).parent.parent / 'data'
# (namn, land, lat, lng, nivå, sökord för Wikidata)
L = [
 ('Åre','Sverige',63.40,13.08,'latt','Åre'),('Sälen','Sverige',61.17,13.00,'latt','Sälen'),('Chamonix','Frankrike',45.92,6.87,'latt','Chamonix'),
 ('Zermatt','Schweiz',46.02,7.75,'latt','Zermatt'),('St. Moritz','Schweiz',46.49,9.84,'latt','St. Moritz'),('Kitzbühel','Österrike',47.45,12.39,'latt','Kitzbühel'),
 ('St. Anton am Arlberg','Österrike',47.13,10.27,'latt','Sankt Anton am Arlberg'),('Courchevel','Frankrike',45.41,6.63,'latt','Courchevel'),('Verbier','Schweiz',46.10,7.23,'latt','Verbier'),
 ('Whistler','Kanada',50.12,-122.95,'latt','Whistler'),('Aspen','USA',39.19,-106.82,'latt','Aspen'),('Vail','USA',39.64,-106.37,'latt','Vail'),
 ('Cortina d\'Ampezzo','Italien',46.54,12.14,'latt','Cortina d\'Ampezzo'),('Davos','Schweiz',46.80,9.84,'latt','Davos'),('Val d\'Isère','Frankrike',45.45,6.98,'latt','Val-d\'Isère'),
 ('Ischgl','Österrike',47.01,10.29,'latt','Ischgl'),('Niseko','Japan',42.86,140.70,'latt','Niseko'),('Lech','Österrike',47.21,10.14,'latt','Lech'),
 ('Lillehammer','Norge',61.12,10.47,'latt','Lillehammer'),('Garmisch-Partenkirchen','Tyskland',47.49,11.10,'latt','Garmisch-Partenkirchen'),
 ('Riksgränsen','Sverige',68.43,18.12,'medel','Riksgränsen'),('Idre Fjäll','Sverige',61.88,12.72,'medel','Idre Fjäll'),('Vemdalen','Sverige',62.45,13.86,'medel','Vemdalen'),
 ('Hemavan','Sverige',65.81,15.09,'medel','Hemavan'),('Trysil','Norge',61.31,12.26,'medel','Trysil'),('Hemsedal','Norge',60.86,8.57,'medel','Hemsedal'),
 ('Geilo','Norge',60.53,8.20,'medel','Geilo'),('Levi','Finland',67.80,24.80,'medel','Levi'),('Ylläs','Finland',67.57,24.20,'medel','Ylläs'),
 ('Méribel','Frankrike',45.40,6.57,'medel','Méribel'),('Val Thorens','Frankrike',45.30,6.58,'medel','Val Thorens'),('Tignes','Frankrike',45.47,6.91,'medel','Tignes'),
 ('Les Deux Alpes','Frankrike',45.01,6.12,'medel','Les Deux Alpes'),('La Plagne','Frankrike',45.51,6.68,'medel','La Plagne'),('Megève','Frankrike',45.86,6.62,'medel','Megève'),
 ('Sölden','Österrike',46.97,11.01,'medel','Sölden'),('Mayrhofen','Österrike',47.15,11.86,'medel','Mayrhofen'),('Saalbach-Hinterglemm','Österrike',47.39,12.64,'medel','Saalbach-Hinterglemm'),
 ('Schladming','Österrike',47.39,13.69,'medel','Schladming'),('Bad Gastein','Österrike',47.11,13.13,'medel','Bad Gastein'),('Zell am See','Österrike',47.32,12.80,'medel','Zell am See'),
 ('Val Gardena','Italien',46.56,11.67,'medel','Val Gardena'),('Cervinia','Italien',45.93,7.63,'medel','Breuil-Cervinia'),('Livigno','Italien',46.54,10.14,'medel','Livigno'),
 ('Madonna di Campiglio','Italien',46.23,10.83,'medel','Madonna di Campiglio'),('Bormio','Italien',46.47,10.37,'medel','Bormio'),('Saas-Fee','Schweiz',46.11,7.93,'medel','Saas-Fee'),
 ('Grindelwald','Schweiz',46.62,8.04,'medel','Grindelwald'),('Wengen','Schweiz',46.61,7.92,'medel','Wengen'),('Laax','Schweiz',46.80,9.26,'medel','Laax'),
 ('Crans-Montana','Schweiz',46.31,7.48,'medel','Crans-Montana'),('Arosa','Schweiz',46.78,9.68,'medel','Arosa'),('Jackson Hole','USA',43.59,-110.85,'medel','Teton Village'),
 ('Park City','USA',40.65,-111.50,'medel','Park City'),('Breckenridge','USA',39.48,-106.04,'medel','Breckenridge'),('Telluride','USA',37.94,-107.81,'medel','Telluride'),
 ('Mammoth Mountain','USA',37.63,-119.03,'medel','Mammoth Lakes'),('Lake Louise','Kanada',51.43,-116.16,'medel','Lake Louise'),('Banff','Kanada',51.18,-115.57,'medel','Banff'),
 ('Hakuba','Japan',36.70,137.86,'medel','Hakuba'),('Zakopane','Polen',49.30,19.95,'medel','Zakopane'),('Bansko','Bulgarien',41.84,23.49,'medel','Bansko'),
 ('Queenstown','Nya Zeeland',-45.03,168.66,'medel','Queenstown'),('Krasnaja Poljana','Ryssland',43.68,40.21,'medel','Krasnaya Polyana'),
 ('Andorra (Grandvalira)','Andorra',42.54,1.67,'svar','Grandvalira'),('Baqueira-Beret','Spanien',42.70,0.93,'svar','Baqueira-Beret'),
 ('Kläppen','Sverige',61.05,13.38,'svar','Kläppen'),('Branäs','Sverige',60.45,13.17,'svar','Branäs'),('Funäsdalen','Sverige',62.54,12.54,'svar','Funäsdalen'),
 ('Storlien','Sverige',63.31,12.10,'svar','Storlien'),('Kungsberget','Sverige',60.52,16.10,'svar','Kungsberget'),('Björkliden','Sverige',68.40,18.68,'svar','Björkliden'),
 ('Kvitfjell','Norge',61.46,10.15,'svar','Kvitfjell'),('Voss','Norge',60.63,6.42,'svar','Voss'),('Hafjell','Norge',61.23,10.43,'svar','Hafjell'),
 ('Ruka','Finland',66.17,29.15,'svar','Ruka'),('Les Arcs','Frankrike',45.57,6.83,'svar','Les Arcs'),('Avoriaz','Frankrike',46.19,6.77,'svar','Avoriaz'),
 ('Alpe d\'Huez','Frankrike',45.09,6.07,'svar','Alpe d\'Huez'),('Flaine','Frankrike',46.00,6.69,'svar','Flaine'),('La Clusaz','Frankrike',45.90,6.42,'svar','La Clusaz'),
 ('Serre Chevalier','Frankrike',44.94,6.55,'svar','Serre Chevalier'),('Obergurgl','Österrike',46.87,11.03,'svar','Obergurgl'),('Kaprun','Österrike',47.27,12.76,'svar','Kaprun'),
 ('Obertauern','Österrike',47.25,13.56,'svar','Obertauern'),('Sestriere','Italien',44.96,6.88,'svar','Sestriere'),('Courmayeur','Italien',45.80,6.97,'svar','Courmayeur'),
 ('Selva di Val Gardena','Italien',46.56,11.76,'svar','Selva di Val Gardena'),('Flims','Schweiz',46.84,9.28,'svar','Flims'),('Adelboden','Schweiz',46.49,7.56,'svar','Adelboden'),
 ('Lenzerheide','Schweiz',46.72,9.56,'svar','Lenzerheide'),('Engelberg','Schweiz',46.82,8.41,'svar','Engelberg'),('Sun Valley','USA',43.70,-114.35,'svar','Sun Valley'),
 ('Steamboat Springs','USA',40.48,-106.83,'svar','Steamboat Springs'),('Killington','USA',43.62,-72.82,'svar','Killington'),('Stowe','USA',44.47,-72.69,'svar','Stowe'),
 ('Big Sky','USA',45.28,-111.40,'svar','Big Sky'),('Heavenly','USA',38.94,-119.94,'svar','South Lake Tahoe'),('Mont Tremblant','Kanada',46.21,-74.58,'svar','Mont-Tremblant'),
 ('Thredbo','Australien',-36.50,148.30,'svar','Thredbo'),('Cardrona','Nya Zeeland',-44.88,168.95,'svar','Cardrona'),('Portillo','Chile',-32.84,-70.13,'svar','Portillo'),
 ('Gudauri','Georgien',42.48,44.48,'svar','Gudauri'),('Gulmarg','Indien',34.05,74.38,'svar','Gulmarg'),('Jasná','Slovakien',48.95,19.59,'svar','Jasná'),
 ('Sinaia','Rumänien',45.35,25.55,'svar','Sinaia'),('Poiana Brașov','Rumänien',45.60,25.55,'svar','Poiana Brașov'),
]
def km(a, b, c, d):
    r = math.pi / 180
    h = math.sin((c - a) * r / 2) ** 2 + math.cos(a * r) * math.cos(c * r) * math.sin((d - b) * r / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))
MISSLYCKADE = 0
def api(**p):
    global MISSLYCKADE
    if MISSLYCKADE >= 6: return None   # Wikidata nås inte: hoppa över kontrollen
    for f in range(2):
        try:
            u = 'https://www.wikidata.org/w/api.php?format=json&' + urllib.parse.urlencode(p)
            return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Kartspel/1.0 (github.com/henrik2h/Kartspel)'}), timeout=20))
        except Exception as e:
            print('API-fel', e); time.sleep(2)
    MISSLYCKADE += 1
    return None
def wd(sok):
    for sprak in ('sv', 'en'):
        r = api(action='wbsearchentities', search=sok, language=sprak, limit=5, type='item')
        if not r: continue
        for t in r.get('search', []):
            e = api(action='wbgetentities', ids=t['id'], props='claims')
            try:
                c = e['entities'][t['id']]['claims']['P625'][0]['mainsnak']['datavalue']['value']
                return c['latitude'], c['longitude'], t['id']
            except Exception: continue
    return None
skid, avviker = [], 0
for n, land, lat, lng, niva, sok in L:
    w = wd(sok)
    status = 'ej kontrollerad'
    if w:
        d = km(lat, lng, w[0], w[1])
        if d <= 25: lat, lng, status = round(w[0], 4), round(w[1], 4), f'ok ({d:.0f} km, {w[2]})'
        else: status = f'AVVIKER {d:.0f} km från Wikidata {w[2]} ({w[0]:.2f},{w[1]:.2f}); behåller mina'; avviker += 1
    print(f'{n}: {status}')
    skid.append({'n': n, 'lat': lat, 'lng': lng, 'typ': 'Skidort', 'niva': niva, 'land': land})
print(len(skid), 'skidorter,', avviker, 'avviker')
berg = [x for x in json.load(open(D / 'berg.json', encoding='utf-8')) if x.get('typ') != 'Skidort']
json.dump(berg + skid, open(D / 'berg.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
