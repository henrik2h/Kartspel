# Kartspel

Geografispel där man markerar lägen på sin mobil eller padda: ensam ("Spela själv") eller i tävlan med upp till 10 spelare. Välj 1–5 världskategorier (spelas i vald ordning) eller en Sverigekategori, 10 frågor per kategori. I spel med andra väljer man poäng efter avstånd eller efter placering i gruppen.

**Spela:** https://henrik2h.github.io/Kartspel/

## Struktur
| Fil / mapp | Innehåll |
|---|---|
| `index.html`, `css/`, `js/` | Spelet |
| `data/` | Bearbetade frågefiler och kartlager |
| `database.rules.json` | Regler för Firebase Realtime Database |
| `tools/` | Skript som bygger `data/` från rådata |

## Lokal test utan Firebase
`python -m http.server 8765` och öppna `http://localhost:8765/?mock=1` i två flikar.

## Justera frågelistorna
Öppna `tools/granskning.csv` i Excel. Fyll i `Åtgärd` (`ta bort`), `Nytt namn` eller `Ny nivå` (`lätt`, `medel`, `svår`). Spara som CSV UTF-8 med semikolon och kör `python -I tools/bygg_data.py` (kräver rådata i `data/raw/`).

## Kategorier tillagda separat
Svenska kommuner, arenor, världsarv/nationalparker och flygplatser byggs av `tools/bygg_nya.py` (egen fil, påverkar inte `bygg_data.py`). Rådata hämtas med `tools/hamta_nya.ps1` till `data/raw/nya/`. Kommunerna har en enda svårighetsgrad (`niva: "alla"`).

## Källor
Kommungränser: © [OpenStreetMap](https://www.openstreetmap.org/copyright)-bidragsgivare (ODbL), hämtade med `tools/hamta_osm_kommuner.ps1` och förenklade av `tools/bygg_nya.py`; kommunernas namn och rangordning (folkmängd) från svenska Wikipedia. Källan visas på kartan när kommuner spelas. Flygplatser: storleksklass från [OurAirports](https://ourairports.com/) (public domain), namn, koordinater och passagerarantal från Wikidata. Arenor, världsarv och nationalparker: Wikidata.

Floder och kompletterande berg: namn och koordinater från Wikidata (`tools/hamta_wikidata_objekt.py`).

Sevärdheter: Wikidata (`tools/hamta_sevardheter.py`). Svenska orter: [GeoNames](https://www.geonames.org/) (CC BY 4.0).

Kartdata: [Natural Earth](https://www.naturalearthdata.com/) (public domain). Kändhetsmått: antal språkversioner enligt [Wikidata](https://www.wikidata.org/) (CC0).
