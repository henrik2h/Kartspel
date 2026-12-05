# Kartspel

Flerspelarspel där upp till 10 spelare markerar geografiska lägen på sin mobil eller padda.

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

## Källor
Kartdata: [Natural Earth](https://www.naturalearthdata.com/) (public domain). Kändhetsmått: antal språkversioner enligt [Wikidata](https://www.wikidata.org/) (CC0).
