# Topos – persönlicher Kletterführer

Web-App mit OpenStreetMap-Karte, auf der Kletter- und Bouldergebiete markiert sind.
Ein Tipp auf ein Gebiet öffnet das passende Topo-PDF direkt auf der richtigen Seite.

**Dieses Repo enthält nur Code – keine Topos, keine Führerliste, keine persönlichen Daten.**

## Wie die Daten privat bleiben

| Was | Wo es liegt | Öffentlich? |
|---|---|---|
| App-Code (dieses Repo) | GitHub / GitHub Pages | ja |
| Topo-PDFs | Google Drive (Standard) oder dein Ordner (iCloud Drive „Topos“) | nein |
| Google-Drive-Links, API-Schlüssel, Client-ID | nur im Browser deines Geräts (in der App eingegeben) | nein |
| `topos-index.json` (Führer, Seiten, Koordinaten) | im selben Ordner wie die PDFs | nein |
| Offline gespeicherte Topos | Browser-Speicher deines Geräts | nein |

- Die Seite hat keinen eigenen Server. Topos kommen direkt vom Browser aus Google Drive, aus deinem Ordner oder aus dem Gerätespeicher. Die App liest die PDFs direkt aus dem Ordner, den du freigibst, oder aus dem Speicher deines Geräts.
- Beim Anzeigen der Karte gehen nur Anfragen nach Kartenkacheln an OpenStreetMap. Deren Nutzungsregeln verlangen, dass der Browser mitschickt, von welcher Website die Anfrage kommt. Gesendet wird nur die Domain (z. B. `https://deinname.github.io`), weder der Pfad noch Daten.
- Die Karte funktioniert deshalb nur, wenn die App über `https://` aufgerufen wird (GitHub Pages). Öffnest du `index.html` direkt als Datei, sperrt OpenStreetMap die Kacheln. Dann erscheint nur die eingebaute Grundkarte.
- Eine Content-Security-Policy in `index.html` blockiert alle anderen Verbindungen.
- Für Sonne, Schatten und die geschätzte Ausrichtung lädt die App Höhendaten (AWS Terrain Tiles). Dabei geht nur die Kachelnummer raus, also ein etwa 27 km großes Kartenfeld. Die Berechnung läuft auf deinem Gerät. Einmal geladene Felder bleiben offline verfügbar.
- **Entlang der Route** fragt erst nach außen, wenn du auf „Suchen“ tippst. An den Routendienst OSRM (router.project-osrm.org) gehen die Koordinaten von Start, Ziel und bis zu 97 Gebieten nahe der Strecke, ohne Namen und ohne Führerdaten. Genaue Adressen gehen zusätzlich an Nominatim (OpenStreetMap). Orte findet die App in der eigenen Liste `vendor/places.json`.
- `.gitignore` verhindert, dass PDFs, ZIPs oder `topos-index*.json` aus Versehen hochgeladen werden.

## Benutzung

**Google Drive (Standard):** Tippe auf das Ordner-Symbol und trage unter „1 · Google Drive“ den Link zu deinem Topos-Ordner ein, einen pro Zeile. Dazu kommt ein API-Schlüssel, bei privaten Ordnern stattdessen die Anmeldung mit Google. Tippe dann auf „Speichern & einlesen“. Beim Öffnen lädt die App nur die Seiten, die du ansiehst. „Offline speichern“ lädt das ganze Topo aufs Gerät. Liegt die `topos-index.json` im Drive-Ordner, prüft die App bei jedem Öffnen, ob es dort eine neuere gibt, und übernimmt sie von selbst. Eine ältere ersetzt nie eine neuere. Den Stand siehst du oben unter „Meine Topos“, dort kannst du auch von Hand aktualisieren.


**Am PC (Chrome oder Edge):** Tippe auf das Ordner-Symbol, dann auf „Ordner wählen“ und wähle deinen Topos-Ordner aus. Die App öffnet jeweils nur das Topo, das du ansiehst. Ist in iCloud für Windows „Speicher optimieren“ an, lädt iCloud nur diese eine Datei. Mit „Offline speichern“ legst du eine Kopie auf dem Gerät ab.

**Am iPhone oder Android:** Tippe auf das Ordner-Symbol und lade einmal die `topos-index.json` über „Index laden“. Danach holst du einzelne Topos über „Topos (PDF) …“ aus der Dateien-App. Sie sind dann offline verfügbar. Füge die App mit „Teilen“ → „Zum Home-Bildschirm“ hinzu und tippe auf „Speicher dauerhaft machen“. Sonst kann Safari die Offline-Topos nach einigen Tagen löschen.

**Ohne Netz:** Die App selbst, die Offline-Topos und die Kartenausschnitte, die du schon angesehen hast, funktionieren weiter. Darunter liegt immer eine einfache Grundkarte mit Ländern und Grenzen.

## Standort korrigieren

Im geöffneten Klettergarten ganz unten: **Ich stehe hier**. Die App misst deinen Standort und zeigt Genauigkeit und Abstand zum bisherigen Punkt. Dann speicherst du ihn als Klettergarten oder als Parkplatz. Das geht auch ohne Netz. Die Korrektur bleibt auf dem Gerät und gilt auch über neuere Listen hinweg. Mit „Führerliste speichern“ unter „Meine Topos“ kommt sie in die `topos-index.json` und damit auf deine anderen Geräte.

## Hilfe in der App

Hinter dem Ordner-Symbol oben rechts stehen „Legende“ und „Rundgang starten“. Der Rundgang startet nie von selbst. Er lässt dich die Funktionen an deiner eigenen Karte ausprobieren und stellt danach Filter und Kartenausschnitt wieder her.

## Karte

- **Fähnchen mit Buch** = ein ganzer Führer. Ein Tipp zeigt den Führer mit allen Klettergärten. Seine Punkte bleiben kräftig, die übrigen werden blass.
- **Runder Punkt** = ein einzelner Klettergarten, sichtbar ab Zoomstufe 7. Ein Tipp öffnet nur diesen Klettergarten mit Topo-Seite, Graden, Ausrichtung und Sonne. Über den Knopf mit dem Führernamen kommst du zur Gesamtansicht.
- Liegen mehrere Punkte fast aufeinander, kommt eine kurze Auswahlliste.
- Schwarze Kreise mit Zahl fassen mehrere Führer zusammen. Ein Tipp zoomt hinein.

## Ausrichtung und Sonne

Tippe oben auf „☀ Ausrichtung“. Du kannst nach Himmelsrichtungen filtern („Südseitig“, „Nordseitig“ oder einzeln) und nach Sonne oder Schatten zu einer Uhrzeit. Der Sonnenfilter arbeitet ab Zoomstufe 9 im sichtbaren Ausschnitt.

Die Ausrichtung stammt aus den Führern (`a` im Index, z. B. `"S SW"`). Einzelne Angaben kommen aus dem Internet (`aw: 1`), die App zeigt dort „Web“. Fehlt beides, zeigt sie einen grauen Kompass mit „≈“: Das ist nur die grobe Hangrichtung aus dem Höhenmodell. In einer Stichprobe lag sie bei jedem dritten Gebiet deutlich daneben, darum zählt sie nicht für den Filter. Sonnenzeiten berücksichtigen den Schatten der Berge bis 22 km Entfernung, aber keine Bäume, Wolken oder Nachbarblöcke. Bei Bouldergebieten zählt nur das Gelände.

Wo ein Führer keine Lage nennt, stammt sie bei einzelnen Gebieten von camptocamp.org (CC BY-SA), climbingaway.fr oder Wikipedia. Hohle Punkte auf der Karte haben eine ungefähre Lage (`q`: `ort` = Ortsmitte, `ref` = gleicher Name in einem anderen Führer). `park` ist der Parkplatz, `pk` der Parkplatz zu einer Wand.

## Zustieg und Parkplatz

Bei jedem Klettergarten steht die Zustiegszeit aus dem Führer (`z` im Index, Minuten: `"15"` oder `"10-20"`). `zq: "t"` heißt: aus dem Fließtext oder einer Wegskizze gelesen, die App schreibt „ca.“. `zq: "b"` heißt: Der Führer nennt nur die Zeit ab Bus oder Bahn. `zq: "h"` heißt: Die Zeit gilt ab Hütte oder Bergstation, sie zählt darum nicht im Filter. Mit „Zustieg“ oben auf der Karte filterst du nach der Gehzeit. Bei Spannen zählt der größere Wert.

„Navi zum Parkplatz“ öffnet Google Maps mit dem Parkplatz als Ziel. Er steht als `pk` im Index. Bei `q: "park"` nennt der Führer nur den Parkplatz, dann liegt schon der Punkt auf der Karte dort. Kennt der Führer keinen Parkplatz, führt die Navigation zur Wand, und „Parkplätze suchen“ öffnet die Umgebungssuche.

`pq` kennzeichnet Parkplätze, die nicht im Führer stehen: `pq: "v"` ist ein Parkplatz aus OpenStreetMap, der zum Fußweg passt. `pq: "w"` ist die Stelle, an der der Fußweg eine öffentliche Straße erreicht. Beide sind geschätzt, die App schreibt „vermutet“ oder „geschätzt“ dazu.

## Schwierigkeiten

Jeder Klettergarten zeigt, wie viele Routen es je Grad gibt. Tippe auf „34 Routen 6a–8b“ für die Verteilung als Balken. Volle Grade enthalten das „+“: 6b steht für 6b und 6b+. Der Filter „Grad“ zeigt nur Gebiete mit genug passenden Routen, z. B. mindestens fünf 7a.

Die Zahlen sind automatisch aus dem Text der Topos gezählt (`gr` im Index, z. B. `"6a:3,7a+:2"`, `gs` = Skala: `F` französisch/Fb, `U` UIAA, `Y` amerikanisch, `V` V-Skala). `gq:"o"` steht für einen Scan, dort sind die Zahlen ungefähr. `gm` heißt, dass mehrere Gebiete auf derselben Seite stehen. Für den Filter rechnet die App andere Skalen ungefähr um.

## Entlang der Route

Start und Ziel eintragen, den größten Umweg wählen, „Suchen“ tippen. Die Liste zeigt die Gebiete mit dem kleinsten Umweg zuerst. Der Umweg ist die zusätzliche Fahrzeit für Hin- und Rückweg zur Strecke, ohne Verkehr. Filter für Typ, Ausrichtung, Grad und Zustieg gelten mit. „Navi“ öffnet die Route mit Zwischenstopp in Google Maps. OSRM ist ein kostenloser Demo-Dienst ohne Garantie, gedacht für wenige Abfragen.

## Google Drive einrichten (einmalig, kostenlos)

Du brauchst ein Projekt in der Google Cloud Console (console.cloud.google.com):

1. Neues Projekt anlegen, dann unter „APIs & Dienste“ die **Google Drive API** aktivieren.
2. **Für Ordner mit „Jeder mit dem Link“:** Unter „Anmeldedaten“ einen **API-Schlüssel** erstellen. Ihn beschränken auf „Websites“ → `https://DEINNAME.github.io/*` und auf die API „Google Drive API“. Den Schlüssel trägst du in der App ein, nicht im Code.
3. **Für Ordner, die nur für dich freigegeben sind:**
   - Den OAuth-Zustimmungsbildschirm einrichten: „Extern“, Status „Testen“, und deine eigene Google-Adresse als Testnutzer eintragen. Dann kann sich niemand sonst anmelden.
   - Unter „Anmeldedaten“ eine **OAuth-Client-ID** vom Typ „Webanwendung“ anlegen, mit autorisiertem JavaScript-Ursprung `https://DEINNAME.github.io`.
   - Die Client-ID trägst du in der App ein. Eine Anmeldung gilt etwa eine Stunde, danach erscheint in der App ein Knopf zum erneuten Anmelden.

API-Schlüssel und Client-ID sind keine Passwörter. Sie funktionieren nur von deiner Domain aus, und bei der Client-ID nur mit deinem Google-Konto. Trotzdem gehören sie nicht ins Repo, sondern werden nur in der App eingegeben.

## Schnellansicht

Das Öffnen eines ganzen PDFs aus Drive braucht viele einzelne Anfragen. Schneller geht es mit `.tpk`-Paketen: Darin liegt jede Seite eines Klettergartens als kleines Bild (rund 100 kB), die App holt nur die angezeigte Seite. Lege den Ordner `Schnell` mit den Paketen in deinen Drive-Ordner und tippe einmal auf „Speichern & einlesen“. „Ganzer Führer“ öffnet weiterhin das Original-PDF. Die letzten 600 angesehenen Seiten bleiben auf dem Gerät und gehen auch ohne Netz. Fehlt ein Paket, öffnet die App wie bisher das PDF. Die Pakete enthalten Buchseiten und gehören deshalb nie ins Repo.

## In der Nähe

„In der Nähe“ sucht um deinen Standort oder einen Ort herum, begrenzt nach Fahrzeit oder Kilometern. Die Filter gelten mit. Startpunkt und Koordinaten gehen erst beim Tippen auf „Suchen“ an OSRM.

## Neue Topos aufnehmen

1. PDF in deinen Topos-Ordner in Google Drive legen (Unterordner sind egal).
2. In der App auf das Ordner-Symbol tippen, dann „Neue Topos aufnehmen“ → „Nach neuen Topos suchen“.
3. Beim neuen PDF auf „Aufnehmen“ tippen. Die App liest es auf deinem Gerät aus: Koordinaten (Text, Links, QR-Codes), Kapitel und Routengrade. Das dauert je nach Führer Sekunden bis einige Minuten. Bei Drive wird das PDF dafür einmal geladen.
4. Name, Art, Land und Lage prüfen, dann „Aufnehmen“.
5. „Führerliste speichern“ und die neue `topos-index.json` in denselben Drive-Ordner legen. Danach übernehmen alle Geräte sie beim nächsten Öffnen der App. Liegt die Datei mehrfach im Ordner, zählt die zuletzt hochgeladene. Ein Zusatz im Namen wie `topos-index 2.json` stört nicht.

Ist das PDF nur eine andere Fassung eines vorhandenen Führers (z. B. komprimiert), wähle oben im Formular diesen Führer aus. Reine Scans ohne Text kommen als ein Punkt auf die Karte.

## Text im Topo suchen

Im geöffneten Topo auf die Lupe tippen (am PC: Strg+F). Die erste Suche liest das ganze PDF, danach ist der Text gespeichert und die Suche sofort fertig. Bei Scans hängt das Ergebnis davon ab, ob das PDF eine Texterkennung enthält.

## CondiCaster

„Wetter“ öffnet direkt die Seite des Gebiets, wenn ein Link bekannt ist (`cc` im Index oder von dir gemerkt). Sonst öffnet sich die Startseite und der Name liegt in der Zwischenablage. Mit „Link merken“ fügst du die Adresse einmal ein, sie bleibt auf deinem Gerät.

## Führerliste pflegen

In der Datei stehen pro Führer Klettergärten mit Koordinaten (`k`) und Kapitel ohne Koordinaten (`s`). Beide verweisen auf eine PDF-Seite (`pg`). Mit `alt` gibst du einer Datei weitere Namen, unter denen die App sie findet.

`topos-index.json` liegt in deinem Topos-Ordner. Wenn du PDFs verschiebst oder neue hinzufügst, gleichst du den Index lokal ab:

```
python tools/update_index.py "C:\Users\DU\iCloudDrive\Topos"
```

Das Skript trägt die aktuellen Pfade ein und listet PDFs ohne Eintrag auf. Es sendet nichts ins Internet. Das Format zeigt `example/topos-index.example.json`, mit erfundenen Daten.

## Auf GitHub Pages veröffentlichen

1. Repo-Einstellungen → Pages → Source: „Deploy from a branch“, Branch `main`, Ordner `/ (root)`.
2. Empfohlen: Settings → Branches → eine Regel für `main` anlegen, damit nur du dorthin schreiben kannst. In einem öffentlichen Repo können ohnehin nur du und von dir eingeladene Personen Änderungen übernehmen.

## Lizenzen

Leaflet (BSD-2), Leaflet.markercluster (MIT), PDF.js (Apache-2.0), Grundkarte: Natural Earth (gemeinfrei) über world-atlas (ISC). Karte © OpenStreetMap-Mitwirkende. Routen: OSRM. Ortsliste: GeoNames (CC BY 4.0). QR-Codes: jsQR (Apache 2.0). Höhendaten: AWS Terrain Tiles / Mapzen (u. a. SRTM, EU-DEM © Europäische Union, Copernicus). Die Lizenztexte liegen in `vendor/`.
