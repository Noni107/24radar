import { useEffect, useState } from "react";
import { airportData } from "../shared/navdata/AirportData.ts";
import { distanceNm, lookupPoint, secondsToFly } from "../shared/geo.ts";
import { icaoType, wake } from "../shared/aircraft.ts";
import { clearance, delhel, depRunways, filedSid } from "../shared/delhel.ts";
import { SIDS } from "../shared/procedures.ts";
import { stationAirports } from "../shared/station.ts";
import type { Aircraft, FlightPlan, Strip } from "../shared/types.ts";
import { activeRunways, getRunways } from "./layers.ts";
import { assignSquawk, centerOn, nameOf, planOf, saveStrip, select, setState, setStatus, system, useStore } from "./store.ts";

const atisOf = (list: { airport: string; content: string }[], icao: string) => list.find((a) => a.airport === icao)?.content ?? "";

/** Freitextfeld in einer Liste; gespeichert wird beim Verlassen oder mit Enter. */
function Txt({ value, onSave, w = 44, max = 6 }: { value: string; onSave: (v: string) => void; w?: number; max?: number }) {
  return <input key={value} className="cell" style={{ width: w }} maxLength={max} defaultValue={value}
    onClick={(e) => e.stopPropagation()} onBlur={(e) => e.target.value !== value && onSave(e.target.value.trim())}
    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />;
}
function Sel({ value, options, onSave }: { value: string; options: string[]; onSave: (v: string) => void }) {
  return (
    <select className="cell" value={value} onClick={(e) => e.stopPropagation()} onChange={(e) => onSave(e.target.value)}>
      {[...new Set(["", value, ...options])].map((o) => <option key={o} value={o}>{o || "–"}</option>)}
    </select>
  );
}

function useFlights(key: "departing" | "arriving") {
  const s = useStore();
  const airports = s.station ? stationAirports(s.station) : [s.airport];
  const rows = s.aircraft.flatMap((a) => {
    const p = planOf(s, a.callsign);
    return p && airports.includes(p[key]) ? [{ a, p, st: s.strips.find((x) => x.callsign === a.callsign) }] : [];
  });
  return { s, airports, rows };
}

function DepartureList() {
  const { s, airports, rows } = useFlights("departing");
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const since = (st?: Strip) => {
    if (!st?.reqAt) return "";
    const sec = Math.max(0, Math.round((now - Number(st.reqAt)) / 1000));
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  };
  // Am längsten Wartende zuerst, danach alphabetisch.
  rows.sort((x, y) => Number(x.st?.reqAt || Infinity) - Number(y.st?.reqAt || Infinity) || x.a.callsign.localeCompare(y.a.callsign));

  const autofix = (a: Aircraft, p: FlightPlan, st?: Strip) => {
    const runway = depRunways(atisOf(s.atis, p.departing))[0] ?? "";
    saveStrip(a.callsign, {
      ...(runway && !st?.runway && { runway }),
      ...(!st?.procedure && filedSid(p) && { procedure: filedSid(p) }),
      ...(!st?.climb && s.settings.defaultClimb && { climb: s.settings.defaultClimb }),
    });
    if (!st?.squawk) assignSquawk(a.callsign);
  };
  return (
    <>
      <div className="board bg-sky-900">DEPARTURE LIST {airports.join(" ")} ({rows.length})</div>
      <div className="overflow-x-auto">
        <table className="list">
          <thead><tr>{["TIME", "REQ", "C/S", "ATYP", "STAND", "ADEP", "ADES", "SID", "RWY", "CLMB", "aSSR", "DEL", "C", "FR", "STATUS", "RMK"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{rows.map(({ a, p, st }) => {
            const id = a.callsign;
            const issues = delhel(p, st, atisOf(s.atis, p.departing));
            const sids = SIDS.filter((x) => x.airport === p.departing).flatMap((x) => (x.byRunway ? [`${x.name}1A`] : Object.keys(x.variants).map((v) => `${x.name}1${v}`)));
            return (
              <tr key={id} className={s.selected === id ? "sel" : ""} onClick={() => select(id)} onDoubleClick={() => centerOn(a.position)}>
                <td className="text-yellow-300">{since(st)}</td>
                <td><Sel value={st?.req ?? ""} options={["CLR", "SU", "PB", "TX"]} onSave={(req) => saveStrip(id, { req, reqAt: req ? String(Date.now()) : "" })} /></td>
                <td className="text-white">{nameOf(s, id)}</td><td>{icaoType(a.aircraftType)}</td>
                <td><Txt value={st?.stand ?? ""} onSave={(stand) => saveStrip(id, { stand })} /></td>
                <td>{p.departing}</td><td>{p.arriving}</td>
                <td><Sel value={st?.procedure ?? ""} options={[...sids, filedSid(p)].filter(Boolean)} onSave={(procedure) => saveStrip(id, { procedure })} /></td>
                <td><Sel value={st?.runway ?? ""} options={getRunways().filter((r) => r.airport === p.departing).map((r) => r.id)} onSave={(runway) => saveStrip(id, { runway })} /></td>
                <td><Txt value={st?.climb ?? ""} onSave={(climb) => saveStrip(id, { climb })} /></td>
                <td><Txt value={st?.squawk ?? ""} max={4} w={40} onSave={(squawk) => saveStrip(id, { squawk })} /></td>
                <td>
                  <button className={`cell ${issues.length ? "text-yellow-300" : "text-green-400"}`}
                    title={issues.length ? "Klick: automatisch ausfüllen" : "Rechtsklick: Freigabe kopieren"}
                    onClick={(e) => { e.stopPropagation(); if (issues.length) autofix(a, p, st); }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (issues.length || !st) return system(`DelHel: erst ${issues.join(", ")} beheben`);
                      const text = clearance(nameOf(s, id), p, st);
                      void navigator.clipboard?.writeText(text);
                      system(`Kopiert: ${text}`);
                    }}>{issues.join(" ") || "OK"}</button>
                </td>
                <td><input type="checkbox" checked={st?.clrd === "1"} onClick={(e) => e.stopPropagation()} onChange={(e) => setStatus(id, { clrd: e.target.checked ? "1" : "" })} /></td>
                <td>{p.flightrules}</td>
                <td><Sel value={st?.status ?? ""} options={["SU", "PB", "TX", "ALU", "DEP"]} onSave={(status) => setStatus(id, { status })} /></td>
                <td><Txt value={st?.note ?? ""} w={120} max={200} onSave={(note) => saveStrip(id, { note })} /></td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      {!rows.length && <p className="text-gray-500">Keine Abflüge mit Flugplan.</p>}
    </>
  );
}

function ArrivalList() {
  const { s, airports, rows } = useFlights("arriving");
  const flights = rows.map((r) => {
    const apt = lookupPoint(r.p.arriving);
    const sec = apt && !r.a.isOnGround ? secondsToFly(distanceNm(r.a.position, apt), r.a.groundSpeed) : null;
    return { ...r, sec };
  }).sort((x, y) => (x.sec ?? Infinity) - (y.sec ?? Infinity));
  return (
    <>
      <div className="board bg-amber-900">ARRIVAL LIST {airports.join(" ")} ({rows.length})</div>
      <table className="list">
        <thead><tr>{["C/S", "ATYP", "W", "ADEP", "ADES", "RWY", "STAND", "ETA"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{flights.map(({ a, p, st, sec }) => {
          const id = a.callsign;
          const active = activeRunways(atisOf(s.atis, p.arriving));
          const all = getRunways().filter((r) => r.airport === p.arriving).map((r) => r.id);
          return (
            <tr key={id} className={s.selected === id ? "sel" : ""} onClick={() => select(id)} onDoubleClick={() => centerOn(a.position)}>
              <td className="text-white">{nameOf(s, id)}</td><td>{icaoType(a.aircraftType)}</td><td>{wake(a.aircraftType)}</td>
              <td>{p.departing}</td><td>{p.arriving}</td>
              <td><Sel value={st?.runway ?? ""} options={[...active, ...all]} onSave={(runway) => saveStrip(id, { runway })} /></td>
              <td><Txt value={st?.stand ?? ""} onSave={(stand) => saveStrip(id, { stand })} /></td>
              <td>{sec ? `${new Date(Date.now() + sec * 1000).toISOString().slice(11, 16)}Z` : "–"}</td>
            </tr>
          );
        })}</tbody>
      </table>
      {!rows.length && <p className="text-gray-500">Keine Anflüge mit Flugplan.</p>}
    </>
  );
}

export function Sequence() {
  const s = useStore();
  return (
    <>
      {!s.station && (
        <select className="fld mb-1" value={s.airport} onChange={(e) => setState({ airport: e.target.value })}>
          {[...airportData].sort((a, b) => a.code.localeCompare(b.code)).map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
        </select>
      )}
      <DepartureList />
      <div className="h-2" />
      <ArrivalList />
    </>
  );
}
