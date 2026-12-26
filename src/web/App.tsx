import { useEffect, useRef, useState } from "react";
import { airportData } from "../shared/navdata/AirportData.ts";
import { lookupPoint } from "../shared/geo.ts";
import type { GameServer } from "../shared/types.ts";
import { centerOn, getState, leaveRoom, nameOf, removeStrip, saveStrip, toggleAssume, openStream, select, setState, system, toggle, updateSettings, useStore, type Win } from "./store.ts";
import type { Settings as S } from "./settings.ts";
import { Scope, cursor } from "./Scope.tsx";
import { Window } from "./Window.tsx";
import { Airport, Controllers, FlightData, FlightList, Log, Sequence, StationAtis, Strips, Tools } from "./panels.tsx";
import { Help, Settings, Station } from "./dialogs.tsx";

function command(input: string) {
  const [cmd, arg = ""] = input.trim().split(/\s+/);
  const s = getState();
  if (cmd === ".find") {
    const a = s.aircraft.find((x) => `${x.callsign} ${nameOf(s, x.callsign)}`.toLowerCase().includes(arg.toLowerCase()));
    if (a && arg) { select(a.callsign); centerOn(a.position); } else system(`Nicht gefunden: ${arg}`);
  } else if (cmd === ".center") {
    const p = lookupPoint(arg);
    if (p) centerOn(p); else system(`Unbekannter Punkt: ${arg}`);
  } else if (cmd === ".rings" && Number(arg) > 0) updateSettings({ ringNm: Number(arg), showRings: true });
  else if (cmd === ".vector" && Number(arg) >= 0) updateSettings({ vectorSec: Math.min(300, Number(arg)) });
  else if (cmd === ".apt" && airportData.some((a) => a.code === arg.toUpperCase())) { setState({ airport: arg.toUpperCase() }); toggle("airport", true); }
  else system(`Unbekanntes Kommando: ${input}`);
}

function StatusBar({ input }: { input: React.RefObject<HTMLInputElement | null> }) {
  const s = useStore();
  const [, tick] = useState(0);
  useEffect(() => {
    let last = 0;
    const f = () => { if (Date.now() - last > 100) { last = Date.now(); tick((n) => n + 1); } };
    window.addEventListener("scope-cursor", f);
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => { window.removeEventListener("scope-cursor", f); clearInterval(t); };
  }, []);
  const age = s.at ? Math.round((Date.now() - s.at) / 1000) : null;
  const feed = age === null ? ["text-red-500", "KEINE 24DATA-DATEN"] : age > 10 ? ["text-yellow-300", `DATEN ALT ${age}s`]
    : ["text-green-400", "24DATA LIVE"];
  return (
    <footer className="flex items-center gap-3 border-t border-gray-700 bg-neutral-900 px-2 py-0.5 whitespace-nowrap">
      <form onSubmit={(e) => { e.preventDefault(); if (input.current?.value) command(input.current.value); input.current!.value = ""; input.current!.blur(); }}>
        <input ref={input} className="fld w-64" placeholder=".find .center .rings .vector .apt" />
      </form>
      <span className={feed[0]} title={s.error ?? ""}>● {feed[1]}</span>
      <span className="text-gray-400">{s.station ? `Eingeloggt: ${s.station}` : "Beobachter"}</span>
      <span title={s.plansState}>FPL {s.plans.length}</span>
      <span>{s.aircraft.length} ACFT</span>
      {!!s.conflicts.length && <button className="text-yellow-300" onClick={() => toggle("tools", true)}>⚠ {s.conflicts.length} Konflikt(e)</button>}
      <span className="ml-auto text-gray-500">x {Math.round(cursor.p.x)} y {Math.round(cursor.p.y)}</span>
      <span className="text-gray-500">Daten: ptfs-navdata · atc24radar · ptfs-charts (siehe ?)</span>
    </footer>
  );
}

function ContextMenu() {
  const s = useStore();
  const m = s.menu;
  const a = m && s.aircraft.find((x) => x.callsign === m.callsign);
  if (!m || !a) return null;
  const item = (label: string, run: () => void) => <button onClick={() => { run(); setState({ menu: null }); }}>{label}</button>;
  return (
    <div className="menu" style={{ left: Math.min(m.x, window.innerWidth - 170), top: Math.min(m.y, window.innerHeight - 200) }}>
      <div>{nameOf(s, a.callsign)}</div>
      {item(s.assumed.includes(a.callsign) ? "Unassume" : "Assume", () => toggleAssume(a.callsign))}
      {item("Flight Data", () => select(a.callsign))}
      {item("Zentrieren", () => centerOn(a.position))}
      {s.strips.some((x) => x.callsign === a.callsign) ? item("Strip entfernen", () => removeStrip(a.callsign)) : item("Strip anlegen", () => saveStrip(a.callsign, {}))}
    </div>
  );
}

function Workspace() {
  const s = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [clock, setClock] = useState("");
  useEffect(() => openStream(s.server), [s.server]);
  useEffect(() => {
    const t = setInterval(() => setClock(new Date().toISOString().slice(11, 19) + "Z"), 500);
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === "Escape") { el.blur?.(); select(null); setState({ measuring: false, menu: null }); return; }
      if (["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      const st = getState(), k = st.settings, pressed = e.key.toLowerCase();
      const actions: [keyof S, () => void][] = [
        ["keySearch", () => input.current?.focus()], ["keyMeasure", () => setState({ measuring: !st.measuring })],
        ["keyRings", () => updateSettings({ showRings: !k.showRings })], ["keyFixes", () => updateSettings({ showFixes: !k.showFixes })],
        ["keyTags", () => updateSettings({ showTags: !k.showTags })], ["keyList", () => toggle("list")], ["keyStrips", () => toggle("strips")],
        ["keyStation", () => toggle("station")], ["keyAssume", () => { if (st.selected) toggleAssume(st.selected); }], ["keySequence", () => toggle("sequence")],
        ["keyCenter", () => { const a = st.aircraft.find((x) => x.callsign === st.selected); if (a) centerOn(a.position); }],
      ];
      const hit = actions.find(([name]) => k[name] === pressed);
      if (hit) { e.preventDefault(); hit[1](); }
      else if (e.key === "+" || e.key === "-") window.dispatchEvent(new CustomEvent("scope-zoom", { detail: e.key === "+" ? 1.25 : 0.8 }));
    };
    window.addEventListener("keydown", key);
    return () => { clearInterval(t); window.removeEventListener("keydown", key); };
  }, []);

  const menu: [Win, string][] = [["station", "CONNECT"], ["atis", "ATIS"], ["list", "FLIGHT LIST"], ["sequence", "DEP/ARR"], ["strips", "STRIPS"], ["controllers", "CONTROLLER"], ["airport", "AIRPORT"], ["log", "MELDUNGEN"], ["tools", "TOOLS"], ["settings", "SETTINGS"], ["help", "?"]];
  const preset = (scale: number) => { const p = lookupPoint(s.airport); if (p) centerOn(p, scale); };
  const w = s.windows;
  return (
    <div className="flex h-full flex-col">
      <nav className="flex items-center gap-0.5 overflow-x-auto border-b border-gray-700 bg-neutral-900 px-1 py-0.5">
        {menu.map(([id, label]) => <button key={id} className={`btn ${w[id] ? "on" : ""}`} onClick={() => toggle(id)}>{label}</button>)}
        <select className="fld ml-2" value={s.airport} onChange={(e) => { setState({ airport: e.target.value }); const p = lookupPoint(e.target.value); if (p) centerOn(p, 0.06); }}>
          {airportData.map((a) => a.code).sort().map((c) => <option key={c}>{c}</option>)}
        </select>
        {([["GND", 0.3], ["TWR", 0.07], ["APP", 0.022], ["CTR", 0.008]] as const).map(([n, z]) => <button key={n} className="btn" onClick={() => preset(z)}>{n}</button>)}
        <select className="fld ml-2" value={s.server} onChange={(e) => { leaveRoom(); setState({ server: e.target.value as GameServer, aircraft: [], history: {}, selected: null, at: null, conflicts: [] }); }}>
          <option value="main">Main Server</option><option value="event">Event Server</option></select>
        <span className="ml-auto text-white">{clock}</span>
      </nav>
      <main className="relative min-h-0 flex-1">
        <Scope />
        <ContextMenu />
        {w.atis && <Window id="atis" title="ATIS" style={{ right: 8, top: 8, width: 360, height: 220 }}><StationAtis /></Window>}
        {w.list && <Window id="list" title="FLIGHT LIST" style={{ left: 8, top: 8, width: 520, height: 260 }}><FlightList /></Window>}
        {w.controllers && <Window id="controllers" title="CONTROLLER / FREQUENZEN" style={{ right: 376, top: 8, width: 400, height: 220 }}><Controllers /></Window>}
        {w.flight && <Window id="flight" title="FLIGHT PLAN" style={{ right: 8, top: 236, width: 320, height: 470 }}><FlightData /></Window>}
        {w.airport && <Window id="airport" title="AIRPORT / ATIS" style={{ right: 320, top: 236, width: 340, height: 340 }}><Airport /></Window>}
        {w.log && <Window id="log" title="MELDUNGEN" style={{ left: 8, bottom: 8, width: 380, height: 120 }}><Log /></Window>}
        {w.strips && <Window id="strips" title="FLIGHT STRIPS" style={{ left: 8, bottom: 8, width: 1275, height: 210 }}><Strips /></Window>}
        {w.tools && <Window id="tools" title="CONTROLLER TOOLS" style={{ left: 540, top: 8, width: 320, height: 260 }}><Tools /></Window>}
        {w.station && <Window id="station" title="Connect to ATC24" style={{ left: "35%", top: 100, width: 360, height: 210 }}><Station /></Window>}
        {w.sequence && <Window id="sequence" title="DEPARTURES / ARRIVALS" style={{ left: 8, top: 276, width: 860, height: 300 }}><Sequence /></Window>}
        {w.settings && <Window id="settings" title="SETTINGS" style={{ left: "40%", top: 40, width: 340, height: 480 }}><Settings /></Window>}
        {w.help && <Window id="help" title="HILFE" style={{ left: "30%", top: 80, width: 520, height: 230 }}><Help /></Window>}
      </main>
      <StatusBar input={input} />
    </div>
  );
}

export const App = Workspace;
