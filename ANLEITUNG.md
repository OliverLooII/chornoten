# Chornoten – deine Noten-App mit Stimm-Markierung

## Was die App kann

- Zeigt deine Chornoten als PDF an, auch eingescannte oder abfotografierte Seiten.
- Du wählst oben deine Stimme: **S**opran, **A**lt, **T**enor oder **B**ass. Voreingestellt ist Bass.
- **Blättern statt Scrollen:** Die Noten werden seitenweise gezeigt, eine Seite passt immer ganz auf den Bildschirm. Auf breiten Bildschirmen stehen zwei Seiten nebeneinander, zum Beispiel am PC oder beim Tablet quer.
- **Ganze Seite:** Deine Notenzeile ist gelb markiert, die anderen Stimmen sind etwas blasser. Dein Liedtext bleibt kräftig.
- **Nur meine Stimme:** Nur deine Zeilen, so viele wie auf den Bildschirm passen, dann wird weitergeblättert. Mit **−** und **+** (unten links) vergrößerst du. Lange Zeilen werden dann an den Taktstrichen geteilt.
- **Geteilte Stimme (z. B. Bass 1 / Bass 2):** Neben S A T B auf **1** oder **2** tippen. Wo sich deine Stimme in einer Notenzeile teilt, werden deine Notenköpfe farbig umkreist (siehe unten).
- Die App funktioniert ohne Internet, auch in der Probe.
- Die Noten bleiben nur auf deinem Gerät. Es wird nichts hochgeladen.

Getestet mit deinen 5 PDFs. Der Bass wird überall richtig gefunden:

| Stück | Aufbau | Bass |
|---|---|---|
| And so it goes | Sopran, Alt, Tenor, Bass + Klavier | 4. Zeile |
| Danny Boy | Sopran, Alt, Tenor, Bass + Klavier | 4. Zeile |
| Human | Sopran, Mezzo, Alt, Tenor, Bass + „Slap/Stomp“ | 5. Zeile (Slap/Stomp wird übersprungen) |
| Hark! the herald angels sing | Choral: Sopran+Alt oben, Tenor+Bass unten | untere Zeile, die unteren Noten (B↓) |
| hark 2 | nur Strophentext, keine Noten | – |

## Jetzt schon am PC ausprobieren

1. Im Ordner `Chornoten-App` doppelt auf **`Chornoten-am-PC-starten.cmd`** klicken.
2. Der Browser öffnet sich mit der App. Das schwarze Fenster offen lassen.
3. **Noten hinzufügen (PDF)** anklicken und die PDFs aus deinem Chor-Ordner auswählen. Du kannst die Dateien auch einfach ins Fenster ziehen.

## Aufs Tablet bringen

Die App ist online, kostenlos über GitHub Pages:

### **https://oliverlooii.github.io/chornoten/**

Diese Adresse öffnest du auf dem Tablet und installierst die App (siehe unten). Das geht auch auf jedem anderen Gerät, z. B. auf dem Handy.

In der App stecken keine Noten. Auf GitHub liegt nur der Programmcode, deine PDFs lädst du erst auf dem Tablet hinein, und dort bleiben sie.

## Auf dem Tablet installieren

- **iPad:** Die Adresse in **Safari** öffnen, auf **Teilen** tippen (Quadrat mit Pfeil) und **„Zum Home-Bildschirm“** wählen.
- **Android-Tablet:** Die Adresse in **Chrome** öffnen, auf **⋮** tippen und **„App installieren“** wählen.

Danach startet „Chornoten“ wie eine normale App vom Startbildschirm, auch ohne Internet.

## Noten aufs Tablet holen

**Am schnellsten über „Teilen“ (Android):**

- In WhatsApp, OneDrive, Gmail oder der Dateien-App das PDF öffnen oder lange antippen.
- Auf **„Teilen“** tippen und dann **Chornoten** wählen. Die App öffnet sich und übernimmt das Stück automatisch.
- Mehrere PDFs auf einmal teilen geht auch.

**Oder in der App selbst:**

- In Chornoten auf **Noten hinzufügen (PDF)** tippen und die Dateien auswählen. Mehrere auf einmal gehen auch.
- Ist die **OneDrive-App** installiert, erscheint OneDrive in der Dateiauswahl unter **☰**.
- Die 5 Stücke vom PC liegen auf dem Tablet unter **☰ → Downloads → Chornoten**.

Die App sucht beim Hinzufügen auf jeder Seite die Notenzeilen. Das dauert ein paar Sekunden pro Stück und passiert nur einmal.

**WhatsApp auf dem Tablet:** Das Tablet als **verknüpftes Gerät** anmelden, nicht mit deiner Telefonnummer neu registrieren, sonst wirst du auf dem Handy abgemeldet. Auf dem Tablet erscheint ein QR-Code. Den scannst du auf dem Handy unter WhatsApp → Einstellungen → **„Verknüpfte Geräte“** → „Gerät verknüpfen“.

## Geteilte Stimme: Bass 1 und Bass 2

Manchmal stehen zwei Stimmen in einer Notenzeile, z. B. in „Danny Boy“ (SATB divisi).

- Oben neben **S A T B** auf **1** tippen für die obere Stimme (Bass 1) oder auf **2** für die untere (Bass 2). Nochmal auf dieselbe Zahl tippen heißt wieder ganze Stimme.
- Wo sich die Stimme teilt, sind deine Notenköpfe **farbig umkreist**:
  - **Zwei Stimmen mit eigenen Hälsen:** Hals nach oben ist Stimme 1, Hals nach unten ist Stimme 2.
  - **Akkord an einem Hals:** Der obere Ton ist Stimme 1, der untere Stimme 2.
  - **Unisono:** Wo beide dasselbe singen, wird für beide umkreist.
- Wo sich die Stimme nicht teilt, wird nichts umkreist, dann ist die ganze Zeile deine.
- Am linken Rand steht „B1“ bzw. „B2“.
- Mit deinen PDFs getestet:
  - **Danny Boy:** In 8 Systemen teilt sich der Bass, das wird richtig erkannt.
  - **And so it goes:** Im Solo-Abschnitt werden Solo (oben) und gehaltene Töne (unten) getrennt.
  - **Human:** An zwei kurzen Stellen teilt sich der Bass in Oktaven.
- **Grenze:** Bei unscharfen Scans wie dem Choral „Hark!“ werden die Notenköpfe nicht sicher erkannt. Dort wird nichts umkreist, und am Rand steht wie bisher „B↓“ (= die unteren Noten).

## Falsche Zeile markiert?

1. Im Stück oben rechts auf **⋯** tippen und **„Stimme zuordnen“** wählen.
2. Die richtige Notenzeile antippen. Das gilt automatisch für alle Systeme mit gleich vielen Zeilen.
3. Für Ausnahmen vorher **„Nur dieses eine System ändern“** ankreuzen.
4. Falls Systeme falsch zusammengefasst sind, bei **„Zeilen pro System“** die richtige Anzahl einstellen.
5. Mit **„Automatik“** kommt die automatische Erkennung zurück.

## Gut zu wissen

- **Blättern auf dem Tablet:** nach links wischen = weiter, nach rechts wischen = zurück.
- **Blättern am PC:** Pfeiltaste → = weiter, ← = zurück. Auch ↓/↑, Bild auf/ab, Leertaste und das Mausrad blättern.
- **Weitere Wege:** Die Knöpfe ◀ ▶ unten, und ein Bluetooth-Blätterpedal funktioniert genauso.
- **Zuletzt gelesene Seite:** Beim nächsten Öffnen geht es an der Seite weiter, an der du aufgehört hast.
- **Stimme wechseln:** oben S / A / T / B antippen. Das gilt für alle Stücke.
- **Sicherung:** Die importierten Noten liegen nur in der App. Wird die App gelöscht, sind sie dort weg. Behalte deshalb die Original-PDFs in OneDrive.
- **PC und Tablet sind getrennt:** Was du am PC hinzufügst, ist nicht automatisch auf dem Tablet.
- **Tipp zum Tablet-Kauf:** Für Noten gilt: je größer der Bildschirm, desto besser, ideal sind 12 bis 13 Zoll. iPad und Android funktionieren beide.

## Technisches (für später)

- `app/`: die komplette App (HTML/JavaScript). PDFs werden mit PDF.js von Mozilla angezeigt (`app/vendor/pdfjs`, Apache-Lizenz).
- **GitHub:** Der ganze Ordner `Chornoten-App` ist ein Git-Repository und liegt auf GitHub unter https://github.com/OliverLooII/chornoten. Deine Noten-PDFs sind nicht dabei. Nach jedem Push veröffentlicht GitHub den Ordner `app` automatisch unter der Adresse oben.
- **Neue Version veröffentlichen:**
  1. In `app/sw.js` die Zeile `VERSION` erhöhen (z. B. `'v7'`).
  2. Änderungen committen und pushen.
  3. Installierte Apps zeigen dann „Neue Version – jetzt aktualisieren“. Gern übernehme ich das für dich.
- `werkzeuge/server.js`: kleiner Webserver für den PC. `werkzeuge/make-icons.js` erzeugt die App-Symbole neu.
