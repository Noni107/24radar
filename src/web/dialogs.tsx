import { useState } from "react";
import { airportData } from "../shared/navdata/AirportData.ts";
import { login, updateSettings, useStore, system } from "./store.ts";
import { DEFAULT_SETTINGS, type Settings as S } from "./settings.ts";
import { parseSectorFile } from "./Scope.tsx";

const POSITIONS: Record<string, string> = { CTR: "Center", TWR: "Tower", GND: "Ground" };
const ORDER = ["CTR", "TWR", "GND"];
/** Ein FIR je Flughafen mit Center; die Plätze darin laut ptfs-navdata. */
const FIRS = airportData.filter((a) => a.stations.CTR).sort((a, b) => a.name.localeCompare(b.name));
const info = (icao: string) => airportData.find((a) => a.code === icao)!;

/** Eigene Position: rein lokal, steuert Strips, ATIS und Anfluglinien. Ohne Login keine Prüfung. */
export function Station() {
  const s = useStore();
  const [icao0, pos0] = (s.station ?? "IRFD_TWR").split("_");
  const firOf = (icao: string) => (FIRS.find((f) => f.code === icao) ?? FIRS.find((f) => f.topDowns.includes(icao as never)) ?? FIRS[0]).code;
  const [fir, setFir] = useState(firOf(icao0));
  const [airport, setAirport] = useState(icao0);
  const [position, setPosition] = useState(pos0);
  const airports = [fir, ...info(fir).topDowns];
  const positions = ORDER.filter((p) => p in info(airport).stations);
  const pos = positions.includes(position as "TWR") ? position : positions[0];
  const id = `${airport}_${pos}`;
  const holder = s.positions.find((p) => p.airport === airport && p.position === pos)?.holder;
  const pickAirport = (a: string) => { setAirport(a); setPosition(""); };
  const row = (label: string, value: string, onChange: (v: string) => void, options: [string, string][]) => (
    <label className="flex items-center gap-2"><span className="w-20">{label}</span>
      <select className="fld flex-1" value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
    </label>
  );
  return (
    <>
      <fieldset className="flex flex-col gap-1 border border-gray-500 px-2 pb-2">
        <legend className="px-1">Connection</legend>
        {row("FIR", fir, (f) => { setFir(f); pickAirport(f); }, FIRS.map((f) => [f.code, `${f.code} - ${f.name}`]))}
        {row("Airport", airport, pickAirport, airports.map((a) => [a, `${a} - ${info(a).name}`]))}
        {row("Position", pos, setPosition, positions.map((p) => [p, `${p} - ${POSITIONS[p]}`]))}
      </fieldset>
      <div className="mt-1 flex items-center gap-2">
        <b>{id}</b><span>{info(airport).stations[pos as "TWR"]}</span><span className="text-gray-400">{holder ?? "frei"}</span>
        <button className="btn ml-auto" disabled={id === s.station} onClick={() => login(id)}>Connect</button>
        <button className="btn" disabled={!s.station} onClick={() => login(null)}>Disconnect</button>
      </div>
      <p className="mt-1 text-gray-500">Nur deine Ansicht. Es wird nicht geprüft, ob du die Station im Spiel hältst.</p>
    </>
  );
}

const LABELS: Partial<Record<keyof S, string>> = {
  background: "Hintergrund", aircraftColor: "Flugzeuge", selectedColor: "Auswahl", mapColor: "Karte", landColor: "Land", boundaryColor: "Sektorgrenzen", runwayColor: "Runways", routeColor: "Route", warningColor: "Warnung", criticalColor: "Kritisch",
  tagSize: "Callsign-Größe", symbolSize: "Symbolgröße", vectorSec: "Heading-Vektor (s)", historyDots: "Trail-Punkte", ringNm: "Ringabstand (NM)", ringCount: "Anzahl Ringe",
  zoomStep: "Zoomschritt", updateSec: "Aktualisierung (s)", showFixes: "Waypoints", showFixNames: "Waypoint-Namen immer", showNavaids: "Navaids", showAirports: "Flughäfen",
  showRunways: "Runways", showSectors: "Eigene Linien", showCoast: "Küsten", showBoundaries: "Sektorgrenzen", showGroundMap: "Bodenlayout (Zoom)", allCenterlines: "Alle Bahnen der Station", finalNm: "Anfluglinie (NM)", glideDeg: "Gleitweg (Grad)", defaultClimb: "Standard Initial Climb", awdevPlans: "Flugpläne via AWDEV", showRings: "Range Rings", showTags: "Labels", showGround: "Bodenverkehr",
  conflicts: "Konflikterkennung", sound: "Warntöne", conflictNm: "Min. lateral (NM)", conflictFt: "Min. vertikal (ft)", conflictLookSec: "Vorausschau (s)", conflictFloorFt: "Ignorieren unter (ft)",
  keySearch: "Taste: Kommandozeile", keyMeasure: "Taste: Messen", keyRings: "Taste: Ringe", keyFixes: "Taste: Waypoints",
  keyTags: "Taste: Labels", keyList: "Taste: Flight List", keyStrips: "Taste: Strips", keyCenter: "Taste: Zentrieren", keyStation: "Taste: Station", keySequence: "Taste: Sequenz", keyAssume: "Taste: Assume", keySplit: "Taste: Split",
};
const LIMITS: Partial<Record<keyof S, [number, number, number]>> = {
  tagSize: [8, 20, 1], symbolSize: [4, 20, 1], vectorSec: [0, 300, 15], historyDots: [0, 39, 1], ringNm: [1, 50, 1], ringCount: [1, 10, 1],
  zoomStep: [1.05, 2, 0.05], updateSec: [1, 10, 1], conflictNm: [0.5, 10, 0.5], conflictFt: [100, 3000, 100], conflictLookSec: [0, 180, 15], conflictFloorFt: [0, 5000, 100], finalNm: [2, 15, 1], glideDeg: [2, 6, 0.5],
};

export function Settings() {
  const { settings } = useStore();
  return (
    <>
      {(Object.keys(LABELS) as (keyof S)[]).map((k) => {
        const v = settings[k];
        const color = typeof v === "string" && v.startsWith("#");
        return (
          <label key={k} className="flex justify-between gap-2"><span>{LABELS[k]}</span>
            {typeof v === "boolean" ? <input type="checkbox" checked={v} onChange={(e) => updateSettings({ [k]: e.target.checked })} />
              : typeof v === "number" ? <input type="number" className="fld w-20" min={LIMITS[k]?.[0]} max={LIMITS[k]?.[1]} step={LIMITS[k]?.[2]} value={v}
                  onChange={(e) => { const n = Number(e.target.value), l = LIMITS[k]!; if (n >= l[0] && n <= l[1]) updateSettings({ [k]: n }); }} />
              : color ? <input type="color" value={v} onChange={(e) => updateSettings({ [k]: e.target.value })} />
              : <input className="fld w-10 text-center" maxLength={1} value={v} onChange={(e) => e.target.value && updateSettings({ [k]: e.target.value.toLowerCase() })} />}
          </label>
        );
      })}
      <div className="mt-2">Eigene Sektor-/Küstenlinien (JSON, Stud-Koordinaten, max. 18 kB)</div>
      <input type="file" accept=".json" onChange={async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const text = await file.text();
          if (text.length > 18000) throw new Error("Datei zu groß");
          parseSectorFile(text);
          updateSettings({ sectorFile: text });
        } catch (err) { system(`Sektordatei: ${(err as Error).message}`); }
      }} />
      {settings.sectorFile && <button className="btn" onClick={() => updateSettings({ sectorFile: "" })}>Linien entfernen</button>}
      <button className="btn mt-2" onClick={() => updateSettings(DEFAULT_SETTINGS)}>Standard wiederherstellen</button>
    </>
  );
}

export function Help() {
  const { settings: k } = useStore();
  return (
    <pre className="whitespace-pre-wrap">{`Maus: ziehen = Karte · Rad = Zoom · Klick = Flugzeug wählen · Label ziehen
      rechte Taste ziehen = messen · Rechtsklick auf Flugzeug = Menü
Tasten: ${k.keySearch} Kommando · ${k.keyMeasure} Messen · ${k.keyRings} Ringe · ${k.keyFixes} Waypoints · ${k.keyTags} Labels
        ${k.keyList} Flight List · ${k.keyStrips} Strips · ${k.keyStation} Station · ${k.keySequence} Sequenz · ${k.keyCenter} zentrieren · ${k.keyAssume} Assume (oder Doppelklick) · ${k.keySplit} Split · Strg+K Flughafensuche · F2 Vorhersagelinien · Shift+F Flugplan · Strg+Maus = Route zeigen · Mausrad auf übernommener Box = Höhe, mit Shift = Speed · Doppelklick ins Leere = QDM (Shift: dauerhaft) · +/- Zoom · Esc abwählen
Kommandos: .find CALLSIGN   .center ICAO|FIX   .rings NM   .vector SEK   .apt ICAO

Presets oben: GND / TWR / APP / CTR zoomen auf den gewählten Flughafen

Navigationsdaten: ptfs-navdata (github.com/awdev1/ptfs-navdata), CC BY-NC 4.0
SIDs/STARs: aus den Charts von Treelon/ptfs-charts abgelesen (CC BY-SA 4.0)
Küsten, Sektoren, Runways: github.com/atasoftofficial/atc24radar (GPL-3.0),
  Küstenlinie ursprünglich aus github.com/t-arpin/atc24radar
Bodenlayouts: github.com/Treelon/ptfs-charts (CC BY-SA 4.0), umgerechnet
Flugpläne: AWDEV (Drittanbieter, abschaltbar in Settings)
Live-Daten: 24data (ATC24). Inoffizielles Tool, nur für das Spiel.`}</pre>
  );
}
