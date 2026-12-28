#!/usr/bin/env python3
"""Gleicht topos-index.json mit deinem Topos-Ordner ab – läuft nur lokal auf deinem Rechner.

Aufruf (im Terminal / in der Eingabeaufforderung):
    python update_index.py "C:\\Users\\DU\\iCloudDrive\\Topos"

Was es macht:
  * sucht alle PDFs im Ordner und seinen Unterordnern (nur Namen und Größe,
    ohne die Dateien zu öffnen – iCloud muss also nichts herunterladen)
  * trägt bei jedem Führer im Index den aktuellen Pfad und die Größe ein
    (Zuordnung über den Dateinamen)
  * listet PDFs, die noch keinem Führer zugeordnet sind, und Einträge,
    deren Datei fehlt
  * schreibt den Index zurück in den Ordner (vorher eine Sicherungskopie)

Es sendet nichts ins Internet.
"""
import json, os, sys, shutil, unicodedata, datetime

INDEX = 'topos-index.json'
norm = lambda s: unicodedata.normalize('NFC', s).strip().lower()


def main(root):
    path = os.path.join(root, INDEX)
    if not os.path.exists(path):
        sys.exit(f'Keine {INDEX} in {root} gefunden. Lege die Datei zuerst in den Ordner.')
    idx = json.load(open(path, encoding='utf-8'))
    guides = idx['guides'] if isinstance(idx, dict) else idx

    found = {}
    for dp, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if not d.startswith('.')]
        for fn in files:
            if fn.lower().endswith('.pdf'):
                full = os.path.join(dp, fn)
                rel = os.path.relpath(full, root).replace(os.sep, '/')
                found.setdefault(norm(fn), []).append((rel, os.stat(full).st_size))

    used, missing = set(), []
    for g in guides:
        for f in g.get('f', []):
            name = norm(os.path.basename(f.get('path') or f.get('name', '')))
            hits = found.get(name, [])
            for a in f.get('alt', []):
                hits = hits or found.get(norm(a), [])
            if len(hits) > 1 and f.get('size'):
                hits = [h for h in hits if h[1] == f['size']] or hits
            if hits:
                f['path'], f['size'] = hits[0]
                used.add(hits[0][0])
            else:
                missing.append(f"{g.get('n')}: {f.get('path') or f.get('name')}")

    new = sorted(r for lst in found.values() for r, _ in lst if r not in used)
    shutil.copyfile(path, path + '.bak')
    if isinstance(idx, dict):
        idx['generated'] = datetime.date.today().isoformat()
    json.dump(idx, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    print(f'{len(used)} Dateien zugeordnet, Index aktualisiert (Sicherung: {INDEX}.bak).')
    if missing:
        print(f'\n{len(missing)} Einträge ohne Datei im Ordner:')
        print('\n'.join('  - ' + m for m in missing))
    if new:
        print(f'\n{len(new)} PDFs ohne Eintrag im Index (noch nicht auf der Karte):')
        print('\n'.join('  - ' + n for n in new))


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
