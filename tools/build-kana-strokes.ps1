# Strichfolgen der Kana (Hiragana und Katakana) aus KanjiVG → data/kana-strokes.js (für „Kana schreiben“).
# Aufruf: powershell -File tools/build-kana-strokes.ps1 -KanjiVG <kanjivg-…-main.zip>
# Quelle: KanjiVG, © Ulrich Apel, Lizenz CC BY-SA 3.0, https://kanjivg.tagaini.net
param([Parameter(Mandatory)][string]$KanjiVG)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Split-Path $PSScriptRoot -Parent
$utf8 = New-Object Text.UTF8Encoding $false
$zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path $KanjiVG))
$entries = @{}
foreach ($e in $zip.Entries) { if ($e.FullName -match '^kanji/([0-9a-f]{5})\.svg$') { $entries[$Matches[1]] = $e } }
# Hiragana ぁ–ゖ, Katakana ァ–ヺ und der Längenstrich ー
$codes = @(0x3041..0x3096) + @(0x30A1..0x30FA) + @(0x30FC)
$items = @(); $missing = @()
foreach ($c in $codes) {
  $hex = "{0:x5}" -f $c; $ch = [string][char]$c
  if (-not $entries.ContainsKey($hex)) { $missing += $ch; continue }
  $sr = New-Object IO.StreamReader($entries[$hex].Open()); $svg = $sr.ReadToEnd(); $sr.Close()
  $paths = [regex]::Matches($svg, '<path [^>]*\sd="([^"]+)"') | ForEach-Object { '"' + $_.Groups[1].Value + '"' }
  $items += '  "{0}": [{1}],' -f $ch, ($paths -join ",")
}
$zip.Dispose()
$content = @"
// Strichfolge der Kana (SVG-Pfade, viewBox 0 0 109 109, in Schreibreihenfolge).
// Quelle: KanjiVG, © Ulrich Apel, Lizenz CC BY-SA 3.0 (https://kanjivg.tagaini.net). Erzeugt mit tools/build-kana-strokes.ps1.
KanjiStrokes.add({
$($items -join "`n")
});
"@
[IO.File]::WriteAllText((Join-Path $root "data\kana-strokes.js"), $content + "`n", $utf8)
"{0} Kana mit Strichfolge; ohne KanjiVG-Daten: {1}" -f $items.Count, $(if ($missing.Count) { $missing -join " " } else { "keine" })
