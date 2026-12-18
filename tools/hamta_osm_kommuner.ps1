# Hämtar alla svenska kommungränser (admin_level 7) från OpenStreetMap via Overpass till data/raw/nya/osm_kommuner/.
# Kör från projektets rot:  powershell -ExecutionPolicy Bypass -File tools/hamta_osm_kommuner.ps1
# Därefter: python -I tools/bygg_nya.py
# Data: © OpenStreetMap-bidragsgivare, ODbL (källhänvisning visas på kartan).
$ErrorActionPreference = 'Stop'
$ut = Join-Path $PSScriptRoot '..\data\raw\nya\osm_kommuner'
New-Item -ItemType Directory -Force $ut | Out-Null
$huvud = @{ 'User-Agent' = 'kartspel-databygge/1.0' }

function Overpass($fraga, $fil) {
    foreach ($vanta in 0, 40, 90, 180, 300) {
        Start-Sleep $vanta
        try {
            Invoke-WebRequest 'https://overpass-api.de/api/interpreter' -Method Post -Body @{ data = $fraga } -Headers $huvud `
                -OutFile $fil -UseBasicParsing -TimeoutSec 240
            if ((Get-Content $fil -TotalCount 1) -match '^\s*\{') { return }
        } catch { Write-Host "  misslyckades ($($_.Exception.Message.Substring(0, [Math]::Min(60, $_.Exception.Message.Length)))), väntar" }
    }
    throw "Overpass svarar inte för $fil"
}

# 1. Alla kommun-id:n
$idfil = Join-Path $ut 'ids.json'
Overpass '[out:json][timeout:120];area["ISO3166-1"="SE"]->.s;rel(area.s)["boundary"="administrative"]["admin_level"="7"];out ids;' $idfil
$ids = (Get-Content $idfil -Raw | ConvertFrom-Json).elements.id
Write-Host "$($ids.Count) kommuner"

# 2. Geometrin i omgångar om 20
for ($i = 0; $i -lt $ids.Count; $i += 20) {
    $grupp = $ids[$i..([Math]::Min($i + 19, $ids.Count - 1))] -join ','
    $fil = Join-Path $ut ('del{0:D2}.json' -f ($i / 20))
    if (Test-Path $fil) { continue }  # redan hämtad
    Overpass "[out:json][timeout:180];rel(id:$grupp);out geom;" $fil
    Write-Host "del $($i / 20) ok ($([int]((Get-Item $fil).Length / 1KB)) kB)"
    Start-Sleep 5
}
