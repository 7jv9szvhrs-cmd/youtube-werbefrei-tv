# YouTube Werbefrei – eigenständige App für Samsung-Fernseher

Eine eigene App für Samsung-Smart-TVs (Tizen, ab Modelljahr 2017). Sie erscheint mit eigenem Icon in der App-Leiste und startet **YouTube TV**. Das ist dieselbe Oberfläche, die auch die Original-App zeigt: gleiche Startseite, gleiche Bedienung, gleiches Konto, gleiche Abos und gleicher Verlauf. Der Unterschied: **keine Werbung**.

Es wird keine weitere App wie TizenBrew benötigt.

## So funktioniert die App

```
 App öffnen
    │
    ▼
 Startbildschirm (index.html + launcher.js)
    │  startet den Hintergrunddienst
    ▼
 Hintergrunddienst (service/)
    │  startet die App über die Entwickler-Schnittstelle des Fernsehers
    │  einmal im Debug-Modus neu (2–3 Sekunden) und verbindet sich
    │  mit ihrem Web-Inspector
    ▼
 YouTube TV (www.youtube.com/tv)
    │  der Dienst lädt den Werbefilter (userScript.js) in jede Seite
    ▼
 Werbefilter
    1. löscht die Werbung aus den Daten des YouTube-Servers,
       bevor der Player sie sieht
    2. Sicherheitsnetz: spult eine trotzdem laufende Werbung ans Ende
```

| Ordner/Datei | Inhalt |
|---|---|
| `userScript.js` | der Werbefilter |
| `app/config.xml` | App-Beschreibung für den Fernseher (Name, Icon, Rechte, Dienst) |
| `app/index.html`, `app/launcher.js` | Startbildschirm, inklusive Fehlerhinweisen auf Deutsch |
| `app/service/src/index.js` | Hintergrunddienst |
| `app/icon.png` | Standard-Icon (über `--icon` austauschbar) |
| `build.sh` | baut die installierbare App `dist/YouTubeWerbefrei.wgt` |
| `dist/YouTubeWerbefrei.wgt` | **fertig gebaute App** (wird beim Installieren signiert) |
| `test/` | automatische Tests (`npm test`) |

---

## Installation

Du brauchst den Fernseher und einen PC im **selben Netzwerk**. Es gibt zwei Wege. **Weg A ist der einfachere.**

### Vorbereitung: Entwicklermodus einschalten (für beide Wege)

1. Am PC die **IP-Adresse des PCs** herausfinden:
   - Windows: `cmd` öffnen und `ipconfig` eingeben, die Zeile „IPv4-Adresse“ ablesen.
   - Mac: *Systemeinstellungen → Netzwerk*.
2. Am Fernseher die **Apps**-Übersicht öffnen und **1 2 3 4 5** auf der Fernbedienung drücken. Ohne Zifferntasten geht das über die Bildschirm-Zahlentastatur.
3. **Developer mode** auf **On** stellen.
4. Bei **Host PC IP** die **IP des PCs** eintragen. *Das gilt nur für die Installation, später kommt hier `127.0.0.1` hin.*
5. Den Fernseher **komplett neu starten**: Netzstecker 30 Sekunden ziehen.
6. Die **IP des Fernsehers** notieren: *Einstellungen → Allgemein → Netzwerk → Netzwerkstatus → IP-Einstellungen*.

### Weg A: Mit dem TizenBrew Installer (ohne Programmierwerkzeuge)

Der Installer lädt die App von GitHub herunter, signiert sie für deinen Fernseher und installiert sie. Dafür muss die App in einem **öffentlichen** GitHub-Repository liegen. Dein Home-Assistant-Repository bleibt dabei privat.

1. **Öffentliches Repository anlegen:** Auf github.com → *New repository*, Name `youtube-werbefrei-tv`, Sichtbarkeit **Public** → *Create repository*.
2. **Release mit der App erstellen:** Im neuen Repository auf *Releases → Create a new release* gehen.
   - Tag: `v2.0.0`
   - Die Datei **`dist/YouTubeWerbefrei.wgt`** aus diesem Ordner in das Feld *Attach binaries* ziehen.
   - Dann *Publish release*.
3. **Installer herunterladen:** Auf dem PC den **TizenBrew Installer** laden (GitHub-Projekt `reisxd/TizenBrewInstaller` → *Releases* → Datei für dein Betriebssystem) und starten.
4. **Mit dem Fernseher verbinden:** Die **IP des Fernsehers** eingeben und die Verbindung am Fernseher bestätigen.
5. **Bei Modellen ab 2023 (Tizen 7+):** Mit dem Samsung-Konto anmelden, damit ein Zertifikat erstellt wird. Den Anweisungen im Installer folgen.
6. **App installieren:** Die Option zum Installieren einer App aus einem **GitHub-Repository** wählen und eingeben:
   ```
   7jv9szvhrs-cmd/youtube-werbefrei-tv
   ```
7. **Weiter mit dem Abschnitt „Nach der Installation“.**

### Weg B: Mit Tizen Studio (alles bleibt privat)

1. **Tizen Studio installieren:** Die Anleitung von Samsung findest du unter developer.samsung.com → *Smart TV → Installing TV SDK*. Im *Package Manager* zusätzlich **Samsung Certificate Extension** und **TV Extensions** installieren.
2. **Zertifikat erstellen:** *Tools → Certificate Manager → +* → **Samsung** → TV, Profilname z. B. `MeinTV`, mit dem Samsung-Konto anmelden. Bei der Frage nach der Geräte-ID den Fernseher auswählen, der vorher über den *Device Manager* verbunden wurde.
3. **App signieren und installieren:** Ein Terminal öffnen. Unter Windows liegen die Werkzeuge in `C:\tizen-studio\tools` und `C:\tizen-studio\tools\ide\bin`. Dann:
   ```bash
   sdb connect <IP-des-Fernsehers>
   tizen package -t wgt -s MeinTV -o ./signiert -- dist/YouTubeWerbefrei.wgt
   tizen install -n ./signiert/YouTubeWerbefrei.wgt -t <Gerätename aus "sdb devices">
   ```
4. **Weiter mit dem Abschnitt „Nach der Installation“.**

### Nach der Installation (wichtig!)

1. Am Fernseher wieder **Apps → 1 2 3 4 5** öffnen.
2. **Host PC IP** auf **`127.0.0.1`** ändern. Der Entwicklermodus bleibt **On**.
3. Den Fernseher **komplett neu starten**.
4. Die App **„YouTube Werbefrei“** in der App-Übersicht öffnen.
   - Beim Öffnen erscheint kurz ein schwarzer Bildschirm mit Ladekreis. Die App startet sich dabei einmal selbst neu, das ist normal. Danach öffnet sich YouTube.
5. Mit dem Google-Konto anmelden, wie bei der Original-App über den Code auf `youtube.com/activate`.
6. **Tipp:** In der App-Leiste die App verschieben (OK gedrückt halten → *Verschieben*) und nach ganz vorne setzen.

---

## Aussehen: Name und Icon anpassen

In der App läuft **die echte YouTube-TV-Oberfläche**, kein Nachbau. Alles, was du nach dem Start siehst, ist also identisch mit der Original-App. Die App blendet nichts Eigenes ein: kein Logo, keinen „Werbefrei“-Hinweis. Der Startbildschirm ist nur ein schwarzer Hintergrund mit Ladekreis.

Name und Icon in der App-Leiste kannst du beim Bauen selbst festlegen, z. B. mit einem eigenen Bild:

```bash
./build.sh --name "YouTube" --icon /pfad/zu/meinem-icon.png
```

- Das Icon sollte eine **quadratische PNG-Datei** sein, ideal 512 × 512 Pixel.
- Danach die neue `dist/YouTubeWerbefrei.wgt` installieren (Weg A oder B). Bei Weg A die Datei im GitHub-Release austauschen.
- Ohne Angaben heißt die App „YouTube Werbefrei“ und bekommt das mitgelieferte Icon.

## Unterschiede zur Original-App

Die Oberfläche ist identisch, weil beide Apps dieselbe YouTube-TV-Seite anzeigen. Ein paar Dinge laufen aber über das Betriebssystem des Fernsehers. Bei denen gibt es technische Grenzen:

| Funktion | In „YouTube Werbefrei“ |
|---|---|
| Startseite, Suche, Abos, Playlists, Verlauf, Kinderprofile, Shorts | ✅ gleich |
| 4K und Qualitätsauswahl | ✅ aktiviert (abhängig vom Modell) |
| Play-/Pause-/Spul-Tasten der Fernbedienung | ✅ |
| **Vom Handy streamen** | ✅ nach einmaligem Verknüpfen: In der App *Einstellungen → Mit TV-Code verknüpfen*, dann in der YouTube-App am Handy *Einstellungen → Fernsehwiedergabe → Mit TV-Code verknüpfen*. Danach erscheint der Fernseher beim Streamen-Symbol. |
| **YouTube-Taste auf der Fernbedienung** | ❌ öffnet weiter die Original-App, die Taste ist fest vergeben |
| Sprachsuche über das Fernbedienungs-Mikrofon | ⚠️ je nach Modell; die Textsuche funktioniert immer |
| Startzeit | ⚠️ etwa 2–3 Sekunden länger, wegen des Neustarts im Debug-Modus |

## Fehlerbehebung

| Meldung / Problem | Lösung |
|---|---|
| „Entwicklermodus noch nicht richtig eingestellt“ | **Host PC IP** muss `127.0.0.1` sein, dann den Fernseher neu starten. |
| „Hintergrunddienst startet nicht“ | App schließen und neu öffnen. Hilft das nicht, den Fernseher vom Strom trennen. |
| „Werbefilter konnte sich nicht verbinden“ | App erneut öffnen. Tritt der Fehler dauerhaft auf, einmal den Entwicklermodus aus- und wieder einschalten (IP `127.0.0.1`). |
| App startet nach einigen Monaten nicht mehr | Bei manchen Modellen läuft das Entwickler-Zertifikat ab. Dann die App neu installieren (Weg A oder B). |
| Es kommt wieder Werbung durch | YouTube hat etwas geändert. Die Listen `AD_KEYS` und `AD_RENDERERS` in `userScript.js` anpassen, `./build.sh` ausführen und neu installieren. |

## Selbst bauen und testen

```bash
npm test        # Werbefilter + Hintergrunddienst testen (simulierter Fernseher)
./build.sh      # erzeugt dist/YouTubeWerbefrei.wgt
```

## Hinweise

- Die App ist mit einem simulierten Fernseher getestet, nicht auf einem echten Gerät.
- Das Blockieren von Werbung verstößt gegen die Nutzungsbedingungen von YouTube. Nutzung auf eigene Verantwortung, nur für den privaten Gebrauch.
- Der Startmechanismus (Neustart im Debug-Modus über die Entwickler-Schnittstelle des Fernsehers) funktioniert nach demselben Prinzip wie das Open-Source-Projekt TizenBrew.
