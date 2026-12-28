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
- Die einzige Verbindung nach außen sind die Kartenkacheln von OpenStreetMap. Deren Nutzungsregeln verlangen, dass der Browser mitschickt, von welcher Website die Anfrage kommt. Gesendet wird nur die Domain (z. B. `https://deinname.github.io`), weder der Pfad noch Daten.
- Die Karte funktioniert deshalb nur, wenn die App über `https://` aufgerufen wird (GitHub Pages). Öffnest du `index.html` direkt als Datei, sperrt OpenStreetMap die Kacheln. Dann erscheint nur die eingebaute Grundkarte.
- Eine Content-Security-Policy in `index.html` blockiert alle anderen Verbindungen.
- Für Sonne und Schatten lädt die App Höhendaten (AWS Terrain Tiles). Dabei geht nur die Kachelnummer raus, also ein etwa 27 km großes Kartenfeld. Die Berechnung läuft auf deinem Gerät. Einmal geladene Felder bleiben offline verfügbar.
- `.gitignore` verhindert, dass PDFs, ZIPs oder `topos-index*.json` aus Versehen hochgeladen werden.

## Benutzung

**Google Drive (Standard):** Tippe auf das Ordner-Symbol und trage unter „1 · Google Drive“ den Link zu deinem Topos-Ordner ein, einen pro Zeile. Dazu kommt ein API-Schlüssel, bei privaten Ordnern stattdessen die Anmeldung mit Google. Tippe dann auf „Speichern & einlesen“. Beim Öffnen lädt die App nur die Seiten, die du ansiehst. „Offline speichern“ lädt das ganze Topo aufs Gerät. Liegt die `topos-index.json` im Drive-Ordner, lädt die App sie automatisch.


**Am PC (Chrome oder Edge):** Tippe auf das Ordner-Symbol, dann auf „Ordner wählen“ und wähle deinen Topos-Ordner aus. Die App öffnet jeweils nur das Topo, das du ansiehst. Ist in iCloud für Windows „Speicher optimieren“ an, lädt iCloud nur diese eine Datei. Mit „Offline speichern“ legst du eine Kopie auf dem Gerät ab.

**Am iPhone oder Android:** Tippe auf das Ordner-Symbol und lade einmal die `topos-index.json` über „Index laden“. Danach holst du einzelne Topos über „Topos (PDF) …“ aus der Dateien-App. Sie sind dann offline verfügbar. Füge die App mit „Teilen“ → „Zum Home-Bildschirm“ hinzu und tippe auf „Speicher dauerhaft machen“. Sonst kann Safari die Offline-Topos nach einigen Tagen löschen.

**Ohne Netz:** Die App selbst, die Offline-Topos und die Kartenausschnitte, die du schon angesehen hast, funktionieren weiter. Darunter liegt immer eine einfache Grundkarte mit Ländern und Grenzen.

## Ausrichtung und Sonne

Tippe oben auf „☀ Ausrichtung“. Du kannst nach Himmelsrichtungen filtern („Südseitig“, „Nordseitig“ oder einzeln) und nach Sonne oder Schatten zu einer Uhrzeit. Der Sonnenfilter arbeitet ab Zoomstufe 9 im sichtbaren Ausschnitt.

Die Ausrichtung stammt aus den Führern (`a` im Index, z. B. `"S SW"`). Fehlt sie, zählt die Hangrichtung aus dem Höhenmodell. Sonnenzeiten berücksichtigen den Schatten der Berge bis 22 km Entfernung, aber keine Bäume, Wolken oder Nachbarblöcke. Bei Bouldergebieten zählt nur das Gelände.

Hohle Punkte auf der Karte haben eine ungefähre Lage (`q`: `ort` = Ortsmitte, `ref` = gleicher Name in einem anderen Führer). `park` ist der Parkplatz, `pk` der Parkplatz zu einer Wand.

## Google Drive einrichten (einmalig, kostenlos)

Du brauchst ein Projekt in der Google Cloud Console (console.cloud.google.com):

1. Neues Projekt anlegen, dann unter „APIs & Dienste“ die **Google Drive API** aktivieren.
2. **Für Ordner mit „Jeder mit dem Link“:** Unter „Anmeldedaten“ einen **API-Schlüssel** erstellen. Ihn beschränken auf „Websites“ → `https://DEINNAME.github.io/*` und auf die API „Google Drive API“. Den Schlüssel trägst du in der App ein, nicht im Code.
3. **Für Ordner, die nur für dich freigegeben sind:**
   - Den OAuth-Zustimmungsbildschirm einrichten: „Extern“, Status „Testen“, und deine eigene Google-Adresse als Testnutzer eintragen. Dann kann sich niemand sonst anmelden.
   - Unter „Anmeldedaten“ eine **OAuth-Client-ID** vom Typ „Webanwendung“ anlegen, mit autorisiertem JavaScript-Ursprung `https://DEINNAME.github.io`.
   - Die Client-ID trägst du in der App ein. Eine Anmeldung gilt etwa eine Stunde, danach erscheint in der App ein Knopf zum erneuten Anmelden.

API-Schlüssel und Client-ID sind keine Passwörter. Sie funktionieren nur von deiner Domain aus, und bei der Client-ID nur mit deinem Google-Konto. Trotzdem gehören sie nicht ins Repo, sondern werden nur in der App eingegeben.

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

Leaflet (BSD-2), Leaflet.markercluster (MIT), PDF.js (Apache-2.0), Grundkarte: Natural Earth (gemeinfrei) über world-atlas (ISC). Karte © OpenStreetMap-Mitwirkende. Höhendaten: AWS Terrain Tiles / Mapzen (u. a. SRTM, EU-DEM © Europäische Union, Copernicus). Die Lizenztexte liegen in `vendor/`.
