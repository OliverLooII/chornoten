# Chornoten

Web-App für Chornoten: zeigt PDF-Noten (auch Scans) seitenweise an und markiert die eigene Stimme
(Sopran, Alt, Tenor, Bass – auch geteilt, z. B. Bass 1 / Bass 2). Läuft offline und lässt sich
auf Tablet, Handy und PC als App installieren.

**App öffnen:** https://oliverlooii.github.io/chornoten/

Die Noten werden nur auf dem jeweiligen Gerät gespeichert (im Browser-Speicher der App) –
in diesem Repository und auf dem Server liegen keine Noten.

## Ordner

- `app/` – die App (HTML/JavaScript); wird bei jedem Push automatisch über GitHub Pages veröffentlicht
- `werkzeuge/` – `server.js` zum Ausprobieren am PC, `make-icons.js` erzeugt die App-Symbole
- `Chornoten-am-PC-starten.cmd` – startet die App am Windows-PC
- `ANLEITUNG.md` – Bedienungsanleitung
- `Chornoten-Kurzinfo.png` – Kurzinfo mit QR-Code zum Weitergeben

## Neue Version veröffentlichen

In `app/sw.js` die `VERSION` erhöhen, committen und pushen. GitHub Pages veröffentlicht `app/`
automatisch; installierte Apps zeigen dann „Neue Version – jetzt aktualisieren“.

PDF-Anzeige mit [PDF.js](https://mozilla.github.io/pdf.js/) von Mozilla (Apache-2.0, siehe `app/vendor/pdfjs/LICENSE`).
