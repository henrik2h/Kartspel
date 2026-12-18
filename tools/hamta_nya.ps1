# Hämtar rådata för stadioner, flygplatser, världsarv/nationalparker och kommuner till data/raw/nya/.
# Kör sedan: python -I tools/bygg_nya.py
# Körs från projektets rot:  powershell -ExecutionPolicy Bypass -File tools/hamta_nya.ps1
# (PowerShell används eftersom Pythons urllib kan nekas av Windows certifikatlager; Wikidata-frågorna tar någon minut.)
$ErrorActionPreference = 'Stop'
$raw = Join-Path $PSScriptRoot '..\data\raw\nya'
New-Item -ItemType Directory -Force $raw | Out-Null
$huvud = @{ 'User-Agent' = 'kartspel-databygge/1.0' }

function Hamta($url, $fil, $extra = @{}) {
    for ($forsok = 1; $forsok -le 4; $forsok++) {
        try {
            Invoke-WebRequest $url -OutFile (Join-Path $raw $fil) -UseBasicParsing -TimeoutSec 120 -Headers ($huvud + $extra)
            Write-Host "$fil ok"; return
        } catch {
            Write-Host "$fil försök $forsok misslyckades: $($_.Exception.Message)"
            Start-Sleep (30 * $forsok)
        }
    }
    throw "Kunde inte hämta $fil"
}

function Sparql($fil, $fraga) {
    $url = 'https://query.wikidata.org/sparql?format=json&query=' + [uri]::EscapeDataString($fraga)
    Hamta $url "$fil.json" @{ 'Accept' = 'application/sparql-results+json' }
    Start-Sleep 10
}

# Svenska etikett i första hand, annars engelska. Landet hämtas på samma sätt.
$etikett = 'SERVICE wikibase:label { bd:serviceParam wikibase:language "sv,en,mul". ?item rdfs:label ?namn. ?land rdfs:label ?landnamn }'
$falt = '(SAMPLE(?namn) AS ?n) (SAMPLE(?landnamn) AS ?l) (SAMPLE(?c) AS ?coord) (MAX(?s) AS ?sl)'

# Stadioner och arenor: tre klasser (stadion, arena, fotbollsarena), minst 10 språkversioner
foreach ($p in @(@('stadioner_a', 'wd:Q483110'), @('stadioner_b', 'wd:Q641226'), @('stadioner_c', 'wd:Q1154710'))) {
    Sparql $p[0] "SELECT ?item $falt WHERE { ?item wdt:P31 $($p[1]) . ?item wikibase:sitelinks ?s . FILTER(?s>=10) ?item wdt:P625 ?c . OPTIONAL{?item wdt:P17 ?land} $etikett } GROUP BY ?item"
}
# Flygplatser med IATA-kod, samt passagerarantal (rangordning)
Sparql 'flygplatser' "SELECT ?item $falt (SAMPLE(?iata) AS ?iata) WHERE { ?item wdt:P238 ?iata . ?item wdt:P31/wdt:P279* wd:Q1248784 . ?item wikibase:sitelinks ?s . FILTER(?s>=8) ?item wdt:P625 ?c . OPTIONAL{?item wdt:P17 ?land} $etikett } GROUP BY ?item"
Sparql 'flygplatser_pax' 'SELECT ?item ?pax WHERE { ?item wdt:P3872 ?pax . ?item wdt:P238 ?iata }'
# Världsarv och nationalparker
Sparql 'varldsarv' "SELECT ?item $falt WHERE { ?item wdt:P1435 wd:Q9259 . ?item wikibase:sitelinks ?s . ?item wdt:P625 ?c . OPTIONAL{?item wdt:P17 ?land} $etikett } GROUP BY ?item"
Sparql 'nationalparker' "SELECT ?item $falt WHERE { ?item wdt:P31/wdt:P279* wd:Q46169 . ?item wikibase:sitelinks ?s . FILTER(?s>=8) ?item wdt:P625 ?c . OPTIONAL{?item wdt:P17 ?land} $etikett } GROUP BY ?item"

# OurAirports (public domain): avgör vilka flygplatser som är stora
Hamta 'https://davidmegginson.github.io/ourairports-data/airports.csv' 'airports.csv'

# Folkmängd per kommun (svenska Wikipedias kommunlista), används för svårighetsgrad
Hamta 'https://sv.wikipedia.org/w/api.php?action=parse&page=Lista_%C3%B6ver_Sveriges_kommuner&prop=wikitext&format=json&formatversion=2' 'wp_kommuner.json'

# Kommungränser: geoBoundaries SWE ADM2 (CC0), 290 kommuner
$meta = Invoke-RestMethod 'https://www.geoboundaries.org/api/current/gbOpen/SWE/ADM2/' -Headers $huvud
Hamta $meta.gjDownloadURL 'kommuner.geojson'
