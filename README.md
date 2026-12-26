# Binjeru – Japanisch mit Geschichten

Eine Lern-App, in der **Geschichten im Mittelpunkt** stehen: hören, mitlesen, unbekannte Wörter antippen – und nur die Wörter, die du wirklich lernen willst, landen in einer ruhigen Lernkartei.
Reines HTML, CSS und JavaScript, ohne Installation und ohne Abhängigkeiten.

## Starten

`index.html` im Browser öffnen. Fertig. (Die Tests laufen über `tests.html`.)

Online unter https://binjeru.github.io/japanese-app-binjeru/. Ein Service Worker (`sw.js`) holt dort bei jedem Laden die aktuellen Dateien – nach einem Update genügt also einfaches Neuladen – und hält die zuletzt geladene Version für den Offline-Betrieb bereit.

Für die Sprachausgabe braucht der Browser eine japanische Stimme – in Edge und Chrome meist vorhanden, unter Windows sonst über *Einstellungen → Zeit und Sprache → Sprache → Japanisch* nachinstallieren.

## Bereiche

- **Heute** – aktuelle Geschichte weiterhören, fällige Karten, wie viele neue Karten heute sinnvoll sind
- **Geschichten** – Bibliothek: jede Geschichte als kleiner Wandteppich mit einem Holzschnitt, der sich von unten nach oben „webt“, je mehr ihrer Wörter sitzen – als bekannt markiert oder in der Lernkartei ab Fach 4 (bei 100 % mit 完-Stempel; fertig gewebte Geschichten wandern in die Ansicht „Fertig gewebt“, eine Galerie großer Wandteppiche – fällt ein Wort zurück, ist die Geschichte wieder unter „Offen“); darunter, wie viele offene Wörter schon in der Lernkartei oder auf der Merkliste liegen; Geschichten beginnen beim Öffnen immer von vorne (ausser beim Sprung zu einem bestimmten Satz); Player mit Szenen, Hör- und Lesemodus, Tempo 0,75×/1×/1,25×, Satz wiederholen, Furigana/Romaji/Übersetzung zuschaltbar; im Text sind Merkliste-Wörter grau und gepunktet unterstrichen, Wörter der Lernkartei in der Farbe ihres Fachs geschrieben (Fach 1–5); Schalter 漢字 zeigt in Kana geschriebene Wörter mit ihrer Kanji-Schreibweise (auch gebeugte Formen; nur Kanji aus Heisigs 2200, Originaltexte bleiben unverändert). Wort antippen → Lesung, Bedeutung, Grundform, bei gebeugten Formen die **Zerlegung** in Grundform und Endungen mit Erklärung (z. B. 行っちゃう = 行く + ちゃう: ganz, endgültig – oft „leider“; Faustregeln in `js/forms.js`, gilt auch für die Fundstücke), Beispielsatz, Aussprache, „Zur Merkliste“
- **Wortschatz-Check** – nach einer Geschichte: Wort zeigen, überlegen, aufdecken; „Gewusst“ = bekannt, „Nicht gewusst“ = Merkliste. Beim ersten Hören einer Geschichte mit mehreren Kapiteln kommt am Ende jedes Kapitels eine Kapitel-Abfrage mit dessen neuen Wörtern (überspringbar), danach geht es mit dem nächsten Kapitel weiter
- **Merkliste** – gesammelte Wörter mit Beispielsatz und Herkunft; nach Häufigkeitsrang, Geschichte oder Kanji geordnet (Kanji: zuerst Wörter, deren Kanji schon in der Kanji-Kartei sind, dann nach dem Heisig-Rahmen, ab dem sie es sind) und danach filterbar; höchstens 20 Karten pro Tag in Fach 1 (Rückfälle zählen mit), für den Tag um je 5 erhöhbar
- **Lernkartei** – 5 Fächer wie eine echte Lernkartei: *Kennenlernen*, *Aufbau*, *Festigen*, *Vertiefen*, *Langzeit*. In jedem Fach mit Furigana und automatischer Aussprache; der Beispielsatz erscheint erst auf Wunsch: **„Satz zeigen“** (Leertaste) blendet ihn ohne Bedeutung und Übersetzung ein und liest ihn vor, ein zweites Mal Leertaste deckt auf; wer das Wort allein weiß, deckt mit Enter direkt auf. Neben „Noch nicht“ und „Gewusst“ gibt es ab Fach 2 **„↺ Im Satz verstanden“** (Taste 3): isoliert nicht gewusst, im Satz aber verstanden → ein Fach zurück mit dessen Abstand, zählt nicht als Rückfall. Wurde vorher der Satz gezeigt, ist dieser Knopf als Vorschlag hervorgehoben. Jeden Tag zuerst die **Tagesabfrage** – erst danach sind Geschichten und neue Wörter freigeschaltet. Von jeder Karte zurück zur Stelle in der Geschichte. **Vorschau** der fälligen Karten für die nächsten 7 Tage (auch bei den Kanji; die Merkliste zeigt, wie viele es morgen mit den ausgewählten Wörtern werden). Die Fächer sind schlichte Kacheln in den Fachfarben mit Anzahl, fälligen Karten und Abfrageabstand (`js/kasten.js`, auch bei den Kanji). Ein Fach antippen zeigt alle Wörter darin mit Fälligkeit und Rückfällen. **Wackelwörter** (3× oder öfter zurück in Fach 1) sind auf der Karte mit ↺ markiert; nach dem Aufdecken zeigt die Karte weitere Beispielsätze und eine eigene Merkhilfe, die man direkt dort schreibt (auch in den Wortdetails sichtbar). In der Übersicht (kleine Karte ganz unten) lassen sich alle Wackelwörter auflisten und frei üben (zählt nicht)
- **Stufenkartei** (段, Start in der Lernkartei, ersetzt die frühere Hörkartei) – gewusste Wörter Schritt für Schritt vom Erkennen zum Selbst-Sagen. Hinein kommen Wörter, die in der Lernkartei Fach 5 erreicht haben, und als bekannt markierte (oder abgeschlossene); einmal drin, bleibt ein Wort drin. Fächer: *Speicher* (keine Abfrage) → *Lesen* (Wort ohne Furigana und ohne Ton) → *Hören* (nur Ton, wahlweise den Satz hören) → *Sagen* (deutsches Wort, laut auf Japanisch sagen) → *Bestätigen* (nochmals Deutsch → Japanisch) → 🥇 Gold. Kein Wort überspringt ein Fach. Gewusst → ein Fach weiter (Hören nach 2 Tagen, Sagen nach 3, Bestätigen nach 7 Tagen), Noch nicht → ein Fach zurück (nie in den Speicher) und morgen wieder. **Üben** (zählt nicht, verschiebt nichts): am Ende eines Päckchens „Nicht gewusste üben“, auf der Startseite den ganzen Tag „Heute nicht gewusste üben“ – in der Abfrageart, in der das Wort nicht gewusst wurde; nicht Gewusstes kommt in der Runde wieder, bis alles sitzt. Freiwillig: kein Tagessoll, kein Einfluss auf die Tagesabfrage, Päckchen zu 10 so oft man will – fällige zuerst, den Rest füllt der Speicher, alles zufällig gemischt. Goldene Wörter in der **Gold-Sammlung** als Plaketten (antippen spielt das Wort). Daten: `stufen.words`. Der frühere Lesecheck ist nicht mehr verlinkt (Code und Daten bleiben)
- **Papierkarten** (automatisch, einmalig nach dem ersten Abgleich): markiert die Wörter aus `data/papierkarten.js` (240 N5-Wörter der früheren Papier-Lernkartei) als gewusst; Wörter in der Lernkartei bleiben dort. Fehlende Wörter stehen im Abschnitt „Grundwortschatz N5“ von `data/dictionary.js`
- **Fundstücke** (拾) – echte Sätze aus Manga, Spielen oder Filmen entschlüsseln (ersetzt die früheren Spiele Satzpuzzle, Wortwahl und Paare finden). Ein Fundstück ist ein Bild (Panel, Screenshot) mit einem Satz, dazu wahlweise eine Übersetzung, sortiert in selbst angelegte Kategorien. Die Startseite zeigt die Kategorien als Kacheln mit Titelbild (Link auf ein Bild im Netz oder eigene Datei); in der Kategorie lässt sich der Name direkt im Titel bearbeiten. Dort stehen alle Fundstücke in der angelegten Reihenfolge, mit einem Punkt als **Prognose**: ● alle Wörter bekannt oder in der Lernkartei, ◐ 1–2 neue Wörter, ○ mehr – gibt es mehrere Kapitel (aus der Quellenangabe, z. B. „One Piece, Kapitel 2“; ebenso Folge, Band, Teil), zuoberst eine Zeile „Alle · Kapitel 1 · Kapitel 2 …“ (merkt sich die Wahl pro Kategorie), filterbar nach Bekannt / Teilweise / Noch nicht und, kombinierbar, nach **Lernpotenzial**: „⭐ Top 2000“ (ein neues Wort gehört zu den 2000 häufigsten, `data/top2000.js`) oder „漢 Kanji bekannt“ (ein neues Wort, dessen Kanji alle schon bei Heisig gelernt sind); unter dem Satz stehen dann die passenden Wörter (z. B. „neu: 獲物 ⭐ Nr. 812“). Ein Fundstück antippen: der Satz mit Furigana über allen Kanji (Schalter „ふりがな aus/an“, merkt sich die Einstellung), dann die Auflösung (Übersetzung, Quelle, Originalton aus dem Paket oder sonst die Browser-Stimme, Wortliste mit Lernstand, „Claude fragen“); Selbsteinschätzung Noch nicht / Teilweise / Verstanden führt zum nächsten Fundstück der (gefilterten) Liste, ‹ › blättern. Wörter antippen öffnet die Wortdetails; Wörter, die von dort in die Merkliste kommen, stehen dort mit dem Fundstück-Satz unter ihrer Kategorie (z. B. One Piece) und behalten ihn als Lernkarte als Beispielsatz (gelesen von der Browser-Stimme). Häufigkeitsplätze neuer Wörter kommen aus `data/rangliste.js` (die ganze Rangliste, erzeugt von `tools/build-frequency.ps1`, nur beim Anlegen geladen) und werden im Wörterbuch des Fundstücks gespeichert. Eigene Fundstücke: Bild wählen (wird auf 1000 px verkleinert), Satz eintippen – die App zerlegt ihn mit kuromoji (beim ersten Mal aus dem Netz geladen) und ergänzt Lesung und Bedeutung aus JMdict. Ganze Sammlungen kommen als **Paket** (JSON `{type: "binjeru-fundstuecke", cats, items, dict, media}`). Text, Wörter und Fortschritt liegen im Lernstand (`fund`), Bilder als eigene Dateien `fundstuecke/<id>.json` auf dem Server bzw. im privaten Daten-Repo und im Browser in IndexedDB – urheberrechtlich geschützte Inhalte gehören nie ins öffentliche Repo
- **Shadowing** – Sätze hören und in der Pause laut nachsprechen: Quelle wählen (★ Favoriten – Standard –, Fach 1–5, alle Lernkarten, Merkliste oder eine Geschichte); Favoriten nach Geschichte und/oder Lernkartei-Fach filterbar. Sätze werden mit ☆ als Favorit markiert (Geschichten können Sätze vorschlagen – `shadow: true` am Satz und im Katalog –, die die App einmalig als Favoriten übernimmt): beim Lesen, im Hörmodus, auf der Lernkarte nach dem Aufdecken und in der Shadowing-Liste, einzelne Sätze an- oder abwählen, Wiederholungen pro Satz (1–10), Pause (2–8 s, mindestens Satzlänge + 0,5 s) und Tempo einstellen. Die Sätze laufen in Schleife, bis man stoppt – auch bei ausgeschaltetem Bildschirm (Pausen sind Stille im selben Audio-Element statt Timer; Steuerung über den Sperrbildschirm). Text, Furigana und Übersetzung zuschaltbar; Sätze ohne Aufnahme (Browser-Stimme) nur bei eingeschaltetem Bildschirm. Zähler, wie oft jeder Satz gehört wurde (heute / insgesamt)
- **Kanji** – eigenständige Heisig-Kartei („Die Kanji lernen und behalten 1“, 2200 Rahmen): Rahmen strikt in Heisigs Reihenfolge freischalten, Schlüsselwort und Merkgeschichte als Vorschlag aus dem eigenen Anki-Deck übernehmen oder selbst schreiben (die Vorschläge liegen nur im privaten Daten-Repo als `kanji-vorschlaege.json`, nicht in der App), Strichfolge als Animation (Strich für Strich, der aktuelle rot); Abfrage vom Schlüsselwort zum Kanji – mit dem Finger auf die Zeichenfläche zeichnen (die App vergleicht Strichzahl, Form, Lage, Richtung und Reihenfolge grob mit KanjiVG und schlägt eine Bewertung vor) oder auf Papier schreiben und aufdecken. Neue Rahmen pro Tag einstellbar, bereits Gelerntes übernehmbar. In den Wortdetails der Geschichten steht nur zur Info, welche Rahmen die Kanji eines Wortes haben. Beim Bewerten gibt es ab Fach 2 neben „Noch nicht“ und „Gewusst“ **„↺ Ein Fach zurück“** (Taste 3): Elemente gewusst, aber verschoben oder an der falschen Stelle → ein Fach zurück mit dessen Abstand, zählt nicht als Rückfall.
- **Profil** – Kacheln mit Statistik (die meisten führen per Klick in ihre Rubrik), bekannte/aktive/gemerkte Wörter, Hörstatistik, Themen, Sicherung (Export/Import), Abgleich (Konto auf dem Server oder GitHub), Kana-Übung: Tabelle, Quiz und **Kana schreiben** – Lesung sehen und hören, das Zeichen mit dem Finger schreiben, Abgleich mit der Strichfolge wie bei den Kanji, dazu ein Merkbild (Katakana) und eine Merkhilfe (`data/kana-merk.js`) und ein bekanntes Wort mit dem Zeichen; keine Kartei, Runden zu 10/20 Zeichen, schwierige Zeichen und Verwechslungspaare (シ/ツ, ソ/ン …) kommen öfter dran. Strichfolgen der Kana: `data/kana-strokes.js`, erzeugt mit `tools/build-kana-strokes.ps1` aus KanjiVG
- **Top 2000** (über das Profil) – die 2000 häufigsten lernbaren Wörter des Japanischen mit Lesung und Bedeutung, eingefärbt nach Lernstand (gefestigt, Lernkartei, Merkliste, in Geschichten noch offen, noch in keiner Geschichte); als Raster in Blöcken zu 250 mit Filter oder als **Wandteppich**: ein Holzschnitt unter 2000 Fäden in Rangfolge, das Motiv ist kaum zu erahnen – gefestigte Wörter zeigen ihren Faden in voller Farbe, Wörter in der Lernkartei als Ahnung (Motiv wählbar). Wörter, die in keiner Geschichte vorkommen, lassen sich direkt als bekannt markieren

**Abgleich zwischen Handy und Computer:** Der Lernstand kann automatisch über ein *privates* GitHub-Repo
(hier `binjeru/binjeru-daten`, Datei `lernstand.json`) abgeglichen werden. Dafür auf
[github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new) ein
Fine-grained Token erstellen: *Only select repositories* → `binjeru-daten`, *Permissions* → *Contents: Read and write*.
Token im Profil unter „Abgleich über GitHub“ eintragen – auf jedem Gerät einmal. Das Token bleibt nur im Browser
des Geräts; öffentliche Repos lehnt die App ab, weil der Lernstand eigene Heisig-Schlüsselwörter und Geschichten enthält.
Abgeglichen wird beim Öffnen der App, beim Zurückwechseln und einige Sekunden nach jeder Änderung. Wurde auf beiden
Geräten seit dem letzten Abgleich gelernt, fragt die App im Profil, welcher Stand gelten soll.

**Server-Version mit Konto:** Läuft die App auf dem eigenen Binjeru-Server (`server/`), erkennt sie das beim Start
(`GET /api/me`) und zeigt im Profil „Konto & Abgleich“: anmelden oder ein Konto (Benutzername und Passwort)
erstellen. Angemeldet liegt der Lernstand pro Konto in SQLite (eine kleine Dateiablage mit denselben Dateien wie
im Daten-Repo; Schema in `server/schema.sql`, D1-kompatibel) und wird genauso abgeglichen wie über GitHub.
Ohne Anmeldung arbeitet die App nur lokal. Beim ersten Anmelden in einem Browser mit Lernstand und leerem Konto
wird der Lernstand hochgeladen, haben beide Daten, fragt die App. Meldet sich in einem Browser ein anderes Konto
an, wird der fremde lokale Stand nie in dieses Konto hochgeladen. Beim Abmelden kann man den Lernstand zusätzlich
aus dem Browser löschen (fremde Computer). Alte Daten kommen so auf den Server:
- **Sicherung laden** (Profil → Daten): ersetzt den Stand auf dem Server sofort.
- **Alte Daten aus GitHub übernehmen** (Profil → Konto & Abgleich): Repo und Token angeben; Lernstand, eigene
  Geschichten und Kanji-Vorschläge werden auf den Server kopiert. Das Token wird dafür nur im Speicher gehalten.

**Offline lernen:** Gelerntes liegt immer zuerst im Browser und wird abgeglichen, sobald der Server wieder da ist (nach
einem Ausfall versucht es die App jede Minute). Die App startet auch ohne Netz, bei Serverfehlern (5xx) und bei einem sehr
langsamen Server aus ihrer Reserve; unter Profil → „Offline lernen“ lässt sich alles vorab speichern (braucht https).
Ein Hinweis in der Kopfzeile zeigt, wenn etwas noch nicht abgeglichen ist. Liegt auf dem Server ein älterer Stand als im
Browser (z. B. zurückgespielte Sicherung), fragt die App, statt ihn zu übernehmen.

Ohne Server (GitHub Pages) bleibt alles wie oben beschrieben.

Tastatur: Player `Leertaste` Play/Pause, `←`/`→` Satz, `R` Satz wiederholen · Check/Lernkartei `Leertaste` aufdecken, `1` Noch nicht, `2` Gewusst · `Esc` schließt die Wortdetails.

## Aufbau

```
data/        Inhalte: Wörterbuch (dictionary.js), Geschichten (stories.js), Kana (kana.js)
js/util.js       Hilfsfunktionen (Furigana, Romaji, …), meldet den Service Worker an
sw.js            Service Worker: immer zuerst frisch vom Server, Reserve für offline
js/content.js    bereitet Geschichten auf: Satz-IDs, Wortvorkommen, Häufigkeiten
js/scheduler.js  Wiederholungsplanung – reine Funktionen, getestet in js/scheduler.test.js
js/store.js      Datenschicht (localStorage): Merkliste, Karten, Wiederholungshistorie, Fortschritt
js/sync.js       Abgleich des Lernstands: Binjeru-Server (Konto) oder privates GitHub-Repo (Contents-API)
js/offline.js    Offline speichern, Hinweis auf nicht Abgeglichenes
js/own-stories.js eigene Geschichten aus dem Daten-Repo bzw. vom Server: Kopie im Browser, Abgleich, Übernehmen, Löschen
js/speech.js     Sprachausgabe (Platzhalter bis echte Aufnahmen vorliegen)
js/strokes.js    lädt und animiert Strichfolgen (KanjiVG)
js/kana-write.js Kana schreiben (Kana-Übung)
js/kanji-draw.js Zeichenfläche der Kanji-Abfrage und grober Abgleich mit den KanjiVG-Strichen
js/heisig.js     Heisig-Kartei: Reihenfolge, Freischalten, Wiederholung (ohne UI)
js/kanji-view.js Oberfläche der Kanji-Rubrik
js/top-words.js  Top 2000: Liste laden, Lernstand zuordnen, Raster und Wandteppich
js/shadow.js     Shadowing: Satzauswahl, Wiedergabe-Schleife mit Nachsprech-Pausen, Zähler
js/segmenter.js Wortzerlegung japanischer Sätze (kuromoji + JMdict, erst bei Bedarf geladen)
js/fund.js      Fundstücke: Kategorien, Runden, eigene Fundstücke, Pakete, Bilder und Ton
js/player.js     Geschichtenplayer + Wortdetails
js/forms.js      Konjugierte Formen zerlegen (Grundform + Endungen mit Erklärung)
js/app.js        Navigation und übrige Ansichten
```

**Wiederholungsplanung (Lernkartei mit 5 Fächern):**
- Neue Karten liegen in Fach 1 und dürfen am selben Tag beliebig oft geübt werden – das zählt nicht.
- Ab dem nächsten Tag wird bei Fälligkeit abgefragt („do or die“): gewusst → ein Fach weiter, nicht gewusst → zurück in Fach 1.
- Abstände nach dem Eintritt ins Fach: Fach 1 täglich, Fach 2 nach 2 Tagen, Fach 3 nach 5, dann bei Wörtern Fach 4 nach 10, Fach 5 nach 25 Tagen, bei Kanji 14 und 35; Kanji in Fach 5 gewusst → bleiben dort, wieder in 90 Tagen (Abstufung ≈ ×2,5 wie bei SuperMemo/Anki). Wörter in Fach 5 gewusst → **abgeschlossen**: die Karte fällt weg, das Wort gilt als gewusst (Kennzahlen der Karte bleiben in `userVocab[…].done`) und spielt ab dann in der Stufenkartei mit (dorthin kommt es schon, sobald es Fach 5 erreicht).
- Reihenfolge der Tagesabfrage: Fach 1 zuerst, dann die übrigen; höchstens 50 Karten pro Tag (der Rest kommt am nächsten Tag). Wer Zeit hat, holt danach mit „Weitere fällige Karten abfragen“ in Paketen zu 25 auf; das zählt wie eine normale Abfrage.
- Freie Plätze für neue Karten: 20 (plus heutige Erhöhungen) minus heute aktivierte minus heutige Rückfälle aus Fach 2–5.
- Die Kanji-Kartei funktioniert genauso (eigenes Tageslimit, sperrt die Geschichten nicht).
- Jede Abfrage wird protokolliert (Grundlage für einen späteren Algorithmus wie FSRS).

## Quellen und Lizenzen

- **Häufigkeitsplätze** (`data/frequency.js`) und **Top 2000** (`data/top2000.js`): eine durchgehende Rangliste der lernbaren Wörter aus dem Leeds Internet Corpus (Serge Sharoff, University of Leeds), Liste von [hingston/japanese](https://github.com/hingston/japanese), CC BY 2.5 – Partikel, Hilfsverben und Wortbruchstücke mithilfe von JMdict herausgerechnet, sodass Merkliste, Wortdetails und Top 2000 dieselbe Nummer zeigen. `tools/build-top2000.ps1` erzeugt daraus (in einigen Minuten, mit Leeds-Liste und JMdict als Download) die Top 2000 und die ganze Rangliste `tools/rangliste.tsv` (CC BY-SA 4.0); `tools/build-frequency.ps1` schlägt darin in Sekunden die Wörter aus Wörterbuch und Geschichten nach und schreibt `data/frequency.js`.
- **Top 2000** (`data/top2000.js`): Reihenfolge aus derselben Leeds-Liste (CC BY 2.5), Lesungen und Bedeutungen aus JMdict (CC BY-SA 4.0; die Datei steht deshalb unter CC BY-SA 4.0), erzeugt mit `tools/build-top2000.ps1`. Partikel, Hilfsverben und Wortbruchstücke sind herausgefiltert; bei sehr häufigen mehrdeutigen Wörtern ist die Bedeutung von Hand festgelegt.
- **Kanji-Daten** (`data/kanji.js`): [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) der EDRDG, CC BY-SA 4.0 – Heisig-Nummern der 6. Auflage (2200 Zeichen, entspricht der deutschen Ausgabe bei Klostermann), Strichzahl, Lesungen.
- **Merkbilder der Katakana** (`data/kana-bilder/`): aus dem Wikibook [„Memorizing the Katakana“](https://en.wikibooks.org/wiki/Memorizing_the_Katakana), Bilder von Ikou über [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Kata_ka.jpg), CC BY-SA 3.0, verkleinert. Die Katakana-Merkhilfen in `data/kana-merk.js` sind eine bearbeitete deutsche Übertragung der Texte des Wikibooks und stehen ebenfalls unter CC BY-SA 3.0.
- **Strichfolgen** (`data/strokes/`, `data/kana-strokes.js`): [KanjiVG](https://kanjivg.tagaini.net) von Ulrich Apel, CC BY-SA 3.0.
  Kanji-Daten und Strichfolgen werden mit `tools/build-kanji.ps1` erzeugt; für diese Dateien gilt die jeweilige Share-Alike-Lizenz.
- **Bedeutungsvorschläge in der Werkstatt** (`data/werkstatt/jmdict-de.js`): deutsche Glossen aus [JMdict](https://www.edrdg.org/jmdict/j_jmdict.html) der EDRDG, CC BY-SA 4.0, erzeugt mit `tools/build-jmdict-de.ps1`. Wird nur von der Werkstatt geladen, nicht von der App.
- **Geschichten:** eigene Texte (darunter die Abenteuergeschichte 「ハルと星の笛」 mit eigenen Figuren, 「駅はどこですか」 mit Alltagssätzen fürs Shadowing, 「合格しました！」 und 「冬の村で」, gezielt mit Top-2000-Wörtern, deren Kanji man schon aus der Kanji-Kartei kennt) und Nacherzählungen gemeinfreier Märchen (Momotarō, Issun-bōshi, Urashima Tarō, Kasa-Jizō). 「手袋を買いに」 von 新美南吉 (Niimi Nankichi, 1913–1943) stammt aus [Aozora Bunko](https://www.aozora.gr.jp/cards/000121/card637.html) (gemeinfrei) und ist ungekürzt übernommen; Wortzerlegung und deutsche Übersetzung sind eigene Arbeit.
- **Sprachaufnahmen** (`data/audio/`): erzeugt mit [VOICEVOX](https://voicevox.hiroshiba.jp), Stimme **VOICEVOX:夜語トバリ** (ノーマル). Nutzung laut [Bedingungen der Stimme](https://yogataritobari.studio.site/#rules) mit dieser Nennung, nicht kommerziell. 「ハルと星の笛」 ist mit der Stimme **VOICEVOX:雀松朱司** (ノーマル) vertont; laut [Bedingungen der Stimme](https://www.virvoxproject.com/voicevoxの利用規約) mit dieser Nennung kommerziell und nicht kommerziell nutzbar.
- **Bilder der Geschichten** (`data/art/`): gemeinfreie Holzschnitte über [Wikimedia Commons](https://commons.wikimedia.org), verkleinert – Kitagawa Utamaro „Junge Frau, einen Brief lesend“ (Metropolitan Museum of Art, CC0) · Utagawa Toyoharu „Momotarō und seine Tierfreunde besiegen die Dämonen“ · Utagawa Hiroshige „Fuchsfeuer beim Kleiderbaum von Ōji“, „Reisfelder von Asakusa und Torinomachi-Fest“, „Pflaumengarten in Kameido“ (alle 1857), „Suruga-chō“ (1856, Brooklyn Museum) und „Mishima, Morgennebel“ (Met, CC0) und „Restaurant Kawachiya in Yanagibashi, Ryōgoku“ aus „Berühmte Restaurants von Edo“ (um 1835/40, Rijksmuseum, CC0), „Abendschnee in Kambara“ aus „Die 53 Stationen des Tōkaidō“ (um 1833/34, LACMA), „Fujikawa, ein Bergdorf im Schnee“ (1855, Rijksmuseum) · Katsushika Hokusai „Gewitter unterhalb des Gipfels“ · Tsukioka Yoshitoshi „Urashima kehrt heim“ (1882, LACMA) · Kobayashi Kiyochika „Glühwürmchen bei Ochanomizu“ (um 1880, LACMA) · Issunshi Hanasato „Schätze der Gelehrsamkeit“, Unterricht in einer Tempelschule (1844–48, Tokyo Metropolitan Library) · unbekannter Künstler, „Issun-bōshi“ aus dem Otogi-zōshi (um 1725, National Diet Library). Die Nachweise stehen auch im Katalog (`art.credit`) und erscheinen beim Antippen/Überfahren des Bildes.
- **Schrift für Titel:** Shippori Mincho (Google Fonts, SIL Open Font License).
- Heisigs Schlüsselwörter und Geschichten sind urheberrechtlich geschützt und nicht enthalten.

## Sprachaufnahmen erzeugen

Die Geschichten werden Satz für Satz mit VOICEVOX vertont (eine MP3 pro Satz, `data/audio/<id>/<szene>-<satz>.mp3`). Der Player spielt die Aufnahme ab, wenn der Katalogeintrag ein `audio`-Feld hat, und nutzt sonst die Sprachausgabe des Browsers; einzelne Wörter in den Wortdetails spricht weiterhin der Browser.

1. VOICEVOX starten (die Engine läuft dann auf http://127.0.0.1:50021); ffmpeg muss installiert sein.
2. `powershell -ExecutionPolicy Bypass -File tools/build-audio.ps1 -Story <id>` – erzeugt nur neue oder geänderte Sätze (`manifest.json`). Standardstimme ist 118 (夜語トバリ ノーマル), andere mit `-Speaker <id>`.
3. Das Skript vergleicht VOICEVOX' Lesung mit den Lesungen im Wörterbuch und listet Abweichungen. Liest VOICEVOX ein Wort falsch, im Wörterbucheintrag `tts: "かな"` ergänzen und das Skript erneut starten.
4. Im Katalog (`data/stories/index.js`) beim Eintrag `audio: { path: "data/audio/<id>/", credit: "VOICEVOX:夜語トバリ" }` ergänzen (andere Stimme: Skript mit `-Speaker <ID>` starten und die Nennung anpassen, z. B. 52 = 雀松朱司).

## Werkstatt: neue Geschichten aufbereiten

`werkstatt.html` (Link auch im Profil) macht aus einem japanischen Text eine fertige Geschichtsdatei:

0. *Optional* **Geschichte mit Claude schreiben:** Wunsch, Niveau (N5–N3), Länge und Anzahl neuer Wörter wählen → **In Claude öffnen** (oder Auftrag kopieren). Der Auftrag enthält die bekannten und gerade gelernten Wörter aus dem Lernstand dieses Browsers. Claude antwortet mit einem Codeblock (`@feld: wert` für die Angaben, `#` für Szenen, je Zeile ein japanischer Satz, darunter `= Übersetzung`, am Ende eine Wortliste `~ Wort | Lesung | Bedeutung | Wortart` mit den Bedeutungen im Zusammenhang). Den Codeblock in das Antwortfeld einfügen → **Übernehmen und zerlegen** füllt Angaben, Text und Übersetzungen aus und zerlegt den Text; Bedeutungen aus Claudes Wortliste haben Vorrang vor JMdict, mehrteilige Ausdrücke (ある朝) bleiben zusammen.
1. Angaben zur Geschichte eintragen und den Text einfügen. Eine Zeile mit `#` am Anfang startet eine neue Szene; Ruby im Aozora-Format (`漢字《かんじ》`) wird als Lesung übernommen und dann entfernt.
2. **Text zerlegen:** Die Wortzerlegung übernimmt [kuromoji.js](https://github.com/takuyaa/kuromoji.js) (Apache-2.0, wird vom CDN geladen – Internetverbindung nötig). Verbformen werden zu lernfreundlichen Einheiten zusammengefasst (行き+まし+た → 行きました mit Grundform 行く); Ausdrücke, die schon im Wörterbuch stehen, werden wiederverwendet; für neue Wörter schlägt die Werkstatt deutsche Bedeutungen aus JMdict vor (bitte prüfen – JMdict deckt nicht alle Wörter ab und ist manchmal knapp).
3. **Prüfen:** Wort anklicken → Lesung, Grundform, Bedeutung, Wortart, Hinweis bearbeiten; Wörter verbinden/teilen, Sätze teilen/verbinden; zu jedem Satz die deutsche Übersetzung eintragen. Rot markiert, was noch fehlt. Der Entwurf wird im Browser gespeichert.
4. **In die App übernehmen:** speichert die Geschichte als `geschichten/<id>.json` im privaten Daten-Repo (gleiches Token wie der Abgleich). Die App holt eigene Geschichten nach jedem Abgleich, hält eine Kopie im Browser (offline nutzbar) und zeigt sie in der Bibliothek als „Eigene Geschichte“. Löschen im Profil unter „Eigene Geschichten“ – nur solange keine Wörter daraus in Lernkartei oder Merkliste liegen.
   *Alternativ* als mitgelieferte Geschichte exportieren: erzeugt `data/stories/<id>.js` und den Katalogeintrag für `data/stories/index.js`. Datei einbinden wie unten beschrieben.

Am besten über den lokalen Server öffnen: `powershell -ExecutionPolicy Bypass -File tools/serve.ps1`, dann http://localhost:8123/werkstatt.html.

## Geschichten hinzufügen

Jede Geschichte ist eine eigene Datei und wird erst geladen, wenn sie gebraucht wird:

1. Metadaten (Titel, Beschreibung, Niveau, Thema, Quelle) in `data/stories/index.js` eintragen.
2. Den Text als `data/stories/<id>.js` anlegen: `Content.register({ id, scenes: [...], dict: {...} })`.
   Wörter im Satz werden mit `|` getrennt (vorbereitete Wortsegmente), z. B. `"手紙|に|は|「|秘密|の|約束|」|と|書いて|ありました|。"`.
3. Jedes Wort braucht einen Wörterbucheintrag – entweder im gemeinsamen `data/dictionary.js` oder im `dict`-Abschnitt der Geschichte (siehe `momotaro.js`). Gebeugte Formen zeigen mit `base` auf ihre Grundform.
4. Die Datei in `tests.html` einbinden; die Tests melden fehlende Einträge. Danach `powershell -ExecutionPolicy Bypass -File tools/build-frequency.ps1` laufen lassen (Sekunden), damit neue Wörter einen Häufigkeitsplatz bekommen. Den langen Lauf `tools/build-top2000.ps1` braucht es nur, wenn sich die Regeln der Rangliste oder die Quellen ändern.

Die Bibliothek zeigt zu jeder Geschichte, welcher Anteil der Wörter schon bekannt ist oder in der Lernkartei liegt.
