import { useState } from "react";
import { IlsProfile } from "./IlsProfile.tsx";
import { airportData } from "../shared/navdata/AirportData.ts";
import { onFinal } from "../shared/final.ts";
import { getRunways } from "./layers.ts";
import { isAssumed, nameOf, select, toggleAssume, toggleSplit, useStore } from "./store.ts";
import { Scope } from "./Scope.tsx";

function FinalList({ airport }: { airport: string }) {
  const s = useStore();
  const list = onFinal(s.aircraft, getRunways(), airport);
  return (
    <div className="final">
      <div className="board bg-emerald-900">AUF DEM ILS / ENDANFLUG {airport} ({list.length})</div>
      <table className="list">
        <thead><tr><th>ASM</th><th>RWY</th><th>CALLSIGN</th><th>TYP</th><th>NM</th><th>ALT</th><th>GS</th><th>ETA</th><th title="Abstand zum Vordermann auf derselben Bahn">ABSTAND</th></tr></thead>
        <tbody>
          {list.map((f, i) => {
            const gap = list[i - 1]?.runway === f.runway ? f.nm - list[i - 1].nm : null;
            const id = f.a.callsign;
            return (
              <tr key={id} className={s.selected === id ? "sel" : ""} onClick={() => select(id)}>
                <td><button className="btn" onClick={(e) => { e.stopPropagation(); toggleAssume(id); }}>{isAssumed(s, id) ? "✓" : "+"}</button></td>
                <td className="text-emerald-300">{f.runway}</td><td className="text-white">{nameOf(s, id)}</td><td>{f.a.aircraftType}</td>
                <td>{f.nm.toFixed(1)}</td><td>{Math.round(f.a.altitude)}</td><td>{Math.round(f.a.groundSpeed)}</td>
                <td>{f.eta ? `${Math.floor(f.eta / 60)}:${String(Math.floor(f.eta % 60)).padStart(2, "0")}` : "–"}</td>
                <td className={gap !== null && gap < s.settings.conflictNm ? "text-red-500" : ""}>{gap === null ? "–" : `${gap.toFixed(1)} NM`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!list.length && <p className="text-gray-500">Gerade niemand im Endanflug.</p>}
      <p className="text-gray-500">Aus Position, Kurs und Höhe berechnet (bis 12 NM, unter 4000 ft).</p>
    </div>
  );
}

/** Links Boden, rechts Anflug mit Endanflug-Liste. */
export function Split() {
  const s = useStore();
  const airport = s.station?.split("_")[0] ?? s.airport;
  const [profile, setProfile] = useState(false);
  return (
    <div className="absolute inset-0 flex max-md:flex-col">
      <div className="relative min-h-0 min-w-0 flex-1 border-r-2 border-emerald-900">
        <Scope key={`gnd-${airport}`} kind="gnd" airport={airport} />
        <div className="pane">GND · {airport} {airportData.find((a) => a.code === airport)?.name}</div>
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="relative min-h-0 flex-[3]">
          <Scope key={`app-${airport}`} kind="app" airport={airport} />
          <div className="pane">APP · {airport}
            <button className="btn ml-2" onClick={toggleSplit}>Split aus</button></div>
        </div>
        <div className="min-h-0 flex-[2] overflow-auto border-t-2 border-emerald-900">
          <button className={`btn ${profile ? "" : "on"}`} onClick={() => setProfile(false)}>LISTE</button>
          <button className={`btn ${profile ? "on" : ""}`} onClick={() => setProfile(true)}>PROFIL</button>
          {profile ? <IlsProfile /> : <FinalList airport={airport} />}
        </div>
      </div>
    </div>
  );
}
