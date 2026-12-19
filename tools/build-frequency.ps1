# Schneller Lauf nach neuen Wörtern oder Geschichten: schlägt die Grundformen aus data/dictionary.js und
# data/stories/*.js in der gespeicherten Rangliste tools/rangliste.tsv nach und schreibt data/frequency.js.
# Dauert Sekunden und braucht keine Downloads.
# Die Rangliste selbst erzeugt tools/build-top2000.ps1 (Minuten, braucht Leeds-Liste und JMdict) – nur nötig,
# wenn sich die Regeln für die Rangliste oder die Quellen ändern; dieses Skript läuft dort am Ende mit.
# Aufruf: powershell -File tools/build-frequency.ps1
$root = Split-Path $PSScriptRoot -Parent
$tsv = Join-Path $PSScriptRoot "rangliste.tsv"
if (-not (Test-Path $tsv)) { throw "tools/rangliste.tsv fehlt – zuerst tools/build-top2000.ps1 laufen lassen" }

# ---------- Rangliste: Schreibweise → Platz; „alt“ = nur über eine Nebenschreibweise zugeordnet ----------
$placeOf = @{}; $viaAlt = @{}; $Count = 2000; $places = 0
foreach ($line in [IO.File]::ReadAllLines($tsv, [Text.Encoding]::UTF8)) {
  if ($line -match '^# count=(\d+) places=(\d+)') { $Count = [int]$Matches[1]; $places = [int]$Matches[2]; continue }
  if ($line -match '^#' -or -not $line) { continue }
  $f = $line.Split("`t")
  $placeOf[$f[0]] = [int]$f[1]
  if ($f.Count -gt 2 -and $f[2] -eq "alt") { $viaAlt[$f[0]] = 1 }
}

# ---------- frequency.js: Platz jedes Wörterbuch-Worts in derselben Rangliste ----------
# Grundformen aus dem Wörterbuch und den dict-Abschnitten der Geschichten (Einträge ohne base:);
# die Kanji-Schreibweise hat Vorrang (kurze Kana wie き sind in der Liste oft Bruchstücke)
$files = @(Join-Path $root "data\dictionary.js") + @(Get-ChildItem (Join-Path $root "data\stories") -Filter *.js | Sort-Object Name | ForEach-Object { $_.FullName })
$freq = [ordered]@{}
foreach ($line in ($files | ForEach-Object { [IO.File]::ReadAllLines($_, [Text.Encoding]::UTF8) })) {
  if ($line -notmatch '^\s*"([^"]+)":\s*\{(.*)\},?\s*$') { continue }
  $key = $Matches[1]; $body = $Matches[2]
  if ($body -match 'base:' -or $freq.Contains($key)) { continue }
  $p = $null; $form = $null
  if ($body -match '\bk:\s*"([^"]+)"' -and $placeOf.ContainsKey($Matches[1])) { $form = $Matches[1] }
  elseif ($placeOf.ContainsKey($key)) { $form = $key }
  if ($form) { $p = $placeOf[$form] }
  # Über eine Nebenschreibweise zugeordnet: nicht für Grammatikwörter (sonst bekäme die Partikel や den Platz
  # eines gleich gelesenen Worts)
  if ($form -and $viaAlt.ContainsKey($form) -and $body -match 'pos:\s*"(Partikel|Satzendpartikel|Kopula|Suffix|Hilfsverb)"') { $p = $null }
  if ($null -ne $p) { $freq[$key] = $p }
}
$fbody = ($freq.GetEnumerator() | ForEach-Object { '  "{0}": {1},' -f $_.Key, $_.Value }) -join "`n"
$fheader = @"
// Platz der Grundformen in der Häufigkeitsrangliste der lernbaren Wörter des Japanischen (1 = häufigstes).
// Dieselbe Rangliste wie data/top2000.js (Platz 1–$Count) – automatisch erzeugt mit tools/build-frequency.ps1,
// nicht von Hand bearbeiten. Quelle: Leeds Internet Corpus (Serge Sharoff, University of Leeds), Liste von
// https://github.com/hingston/japanese, CC BY 2.5; Partikel, Hilfsverben und Wortbruchstücke sind (mithilfe
// von JMdict, EDRDG, CC BY-SA 4.0) herausgerechnet. Die Liste zählt Textbausteine – die Plätze sind eine Orientierung.
"@
[IO.File]::WriteAllText((Join-Path $root "data\frequency.js"), "$fheader`nconst FREQ_RANK = {`n$fbody`n};`n", (New-Object Text.UTF8Encoding $false))
"frequency.js: {0} Wörterbuch-Wörter mit Platz (Rangliste insgesamt {1} Plätze)" -f $freq.Count, $places

# ---------- rangliste.js: die ganze Rangliste für Wörter, die erst in der App dazukommen (Fundstücke) ----------
# Wird nur geladen, wenn man ein Fundstück anlegt; „alt“-Zuordnungen sind mit negativem Platz markiert
# (gelten nicht für Grammatikwörter, siehe oben)
$rbody = ($placeOf.GetEnumerator() | Sort-Object Value, Key | ForEach-Object {
  '"{0}":{1}' -f $_.Key, $(if ($viaAlt.ContainsKey($_.Key)) { - $_.Value } else { $_.Value }) }) -join ","
$rheader = @"
// Ganze Häufigkeitsrangliste (Schreibweise → Platz, negativ = nur über eine Nebenschreibweise zugeordnet) –
// automatisch erzeugt mit tools/build-frequency.ps1 aus tools/rangliste.tsv, nicht von Hand bearbeiten.
// Quelle: Leeds Internet Corpus (Serge Sharoff, University of Leeds), Liste von https://github.com/hingston/japanese,
// CC BY 2.5; ausgefiltert und zugeordnet mit JMdict, © EDRDG, CC BY-SA 4.0. Gebraucht von js/segmenter.js.
"@
[IO.File]::WriteAllText((Join-Path $root "data\rangliste.js"), "$rheader`nconst RANGLISTE = {$rbody};`n", (New-Object Text.UTF8Encoding $false))
"rangliste.js: {0} Schreibweisen" -f $placeOf.Count
