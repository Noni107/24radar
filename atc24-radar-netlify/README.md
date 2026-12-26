# ATC24 Radar Scope (Netlify)

Radar im EuroScope-Stil für ATC24, ohne Login. Inoffiziell, nur für das Spiel.

## Auf Netlify veröffentlichen
1. Diesen Ordnerinhalt in ein **öffentliches** GitHub-Repo hochladen (`package.json` ganz oben).
2. app.netlify.com → **Add new project → Import an existing project → GitHub** → Repo wählen.
3. Nichts ändern (`netlify.toml` enthält alles) → **Deploy**.

Nicht per Drag-and-Drop hochladen: dabei wird die Funktion für die 24data-Daten nicht gebaut.

## Lokal
`npm install`, `npm run dev`, dann http://localhost:5173 (Node 22.9+).

## Daten
| Inhalt | Quelle | Lizenz |
|---|---|---|
| Flugzeuge, Controller, ATIS | 24data API (über `netlify/functions/data.mjs`, mit CDN-Cache) | 24data-Terms |
| Flugpläne | `ws.awdevsoftware.org/fpls` (AWDEV, Drittanbieter, nicht Teil der 24data-Doku; abschaltbar) | – |
| Waypoints, Flughäfen, Frequenzen | github.com/awdev1/ptfs-navdata | CC BY-NC 4.0 (nicht kommerziell) |
| Küsten, Sektorgrenzen, Runway-Schwellen | github.com/atasoftofficial/atc24radar (Küste aus t-arpin/atc24radar) | GPL-3.0 |
| Bodenlayouts | github.com/Treelon/ptfs-charts, umgerechnet über die Ausrichtung aus atc24radar | CC BY-SA 4.0 |

Wegen der GPL-3.0-Daten steht dieses Projekt unter GPL-3.0 (`LICENSE`) und der Quellcode sollte öffentlich sein.
Kartendaten neu erzeugen: `python3 -I tools/build-map.py <atc24radar-Klon> src/web/public/data`

Stand der Kartendaten: 26.12.2026. Runway-Schwellen fehlen für IBAR, IBRD, IKFL, ITEY.

## Grenzen
- Kein Login: Station ist nur eine lokale Ansicht; Strips, Eingaben und Einstellungen bleiben im Browser.
- Kein Chat und kein Abgleich zwischen Controllern (dafür bräuchte es eine Datenbank).
- APP/DEP gibt es in 24data nicht; die Zoom-Presets ersetzen keine Station.
- Konflikterkennung ist eine Simulation, kein Sicherheitssystem.
- Netlify Free hat ein Monatskontingent (300 Credits); Deploys und Datenverkehr verbrauchen es.
