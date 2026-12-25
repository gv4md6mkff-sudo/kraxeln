# Topos – persönlicher Kletterführer

Web-App mit OpenStreetMap-Karte, auf der Kletter- und Bouldergebiete markiert sind.
Ein Tipp auf ein Gebiet öffnet das passende Topo-PDF direkt auf der richtigen Seite.

**Dieses Repo enthält nur Code – keine Topos, keine Führerliste, keine persönlichen Daten.**

## Wie die Daten privat bleiben

| Was | Wo es liegt | Öffentlich? |
|---|---|---|
| App-Code (dieses Repo) | GitHub / GitHub Pages | ja |
| Topo-PDFs | dein eigener Ordner (z. B. iCloud Drive „Topos“) | nein |
| `topos-index.json` (Führer, Seiten, Koordinaten) | im selben Ordner wie die PDFs | nein |
| Offline gespeicherte Topos | Browser-Speicher deines Geräts | nein |

- Die Seite schickt nichts an einen Server. Die App liest die PDFs direkt aus dem Ordner, den du freigibst, oder aus dem Speicher deines Geräts.
- Die einzige Verbindung nach außen sind die Kartenkacheln von OpenStreetMap. Deren Nutzungsregeln verlangen, dass der Browser mitschickt, von welcher Website die Anfrage kommt. Gesendet wird nur die Domain (z. B. `https://deinname.github.io`), weder der Pfad noch Daten.
- Die Karte funktioniert deshalb nur, wenn die App über `https://` aufgerufen wird (GitHub Pages). Öffnest du `index.html` direkt als Datei, sperrt OpenStreetMap die Kacheln. Dann erscheint nur die eingebaute Grundkarte.
- Eine Content-Security-Policy in `index.html` blockiert alle anderen Verbindungen.
- `.gitignore` verhindert, dass PDFs, ZIPs oder `topos-index*.json` aus Versehen hochgeladen werden.

## Benutzung

**Am PC (Chrome oder Edge):** Tippe auf das Ordner-Symbol, dann auf „Ordner wählen“ und wähle deinen Topos-Ordner aus. Die App öffnet jeweils nur das Topo, das du ansiehst. Ist in iCloud für Windows „Speicher optimieren“ an, lädt iCloud nur diese eine Datei. Mit „Offline speichern“ legst du eine Kopie auf dem Gerät ab.

**Am iPhone oder Android:** Tippe auf das Ordner-Symbol und lade einmal die `topos-index.json` über „Index laden“. Danach holst du einzelne Topos über „Topos (PDF) …“ aus der Dateien-App. Sie sind dann offline verfügbar. Füge die App mit „Teilen“ → „Zum Home-Bildschirm“ hinzu und tippe auf „Speicher dauerhaft machen“. Sonst kann Safari die Offline-Topos nach einigen Tagen löschen.

**Ohne Netz:** Die App selbst, die Offline-Topos und die Kartenausschnitte, die du schon angesehen hast, funktionieren weiter. Darunter liegt immer eine einfache Grundkarte mit Ländern und Grenzen.

## Führerliste pflegen

`topos-index.json` liegt in deinem Topos-Ordner. Wenn du PDFs verschiebst oder neue hinzufügst, gleichst du den Index lokal ab:

```
python tools/update_index.py "C:\Users\DU\iCloudDrive\Topos"
```

Das Skript trägt die aktuellen Pfade ein und listet PDFs ohne Eintrag auf. Es sendet nichts ins Internet. Das Format zeigt `example/topos-index.example.json`, mit erfundenen Daten.

## Auf GitHub Pages veröffentlichen

1. Repo-Einstellungen → Pages → Source: „Deploy from a branch“, Branch `main`, Ordner `/ (root)`.
2. Empfohlen: Settings → Branches → eine Regel für `main` anlegen, damit nur du dorthin schreiben kannst. In einem öffentlichen Repo können ohnehin nur du und von dir eingeladene Personen Änderungen übernehmen.

## Lizenzen

Leaflet (BSD-2), Leaflet.markercluster (MIT), PDF.js (Apache-2.0), Grundkarte: Natural Earth (gemeinfrei) über world-atlas (ISC). Karte © OpenStreetMap-Mitwirkende. Die Lizenztexte liegen in `vendor/`.
