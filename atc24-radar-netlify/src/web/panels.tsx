import { useState } from "react";
import { airportData } from "../shared/navdata/AirportData.ts";
import { airportPositions } from "../shared/navdata/Fixes.ts";
import { bearing, distanceNm, lookupPoint, resolveRoute, secondsToFly } from "../shared/geo.ts";
import { STRIP_BAYS, type Aircraft, type Strip, type StripBay } from "../shared/types.ts";
import { centerOn, getState, planOf, removeStrip, saveStrip, select, setManualPlan, setState, toggle, useStore, type State } from "./store.ts";

const NA = "n/v";
const fl = (ft: number) => String(Math.round(ft / 100)).padStart(3, "0");
const hdg = (h: number) => String(Math.round(h)).padStart(3, "0");
const stripOf = (s: State, callsign: string) => s.strips.find((x) => x.callsign === callsign);

export function FlightList() {
  const s = useStore();
  const [sort, setSort] = useState("callsign");
  const [filter, setFilter] = useState("");
  const rows = s.aircraft
    .map((a) => {
      const p = planOf(s, a.callsign);
      return { a, callsign: a.callsign, type: a.aircraftType, dep: p?.departing ?? "", dest: p?.arriving ?? "", alt: a.altitude, gs: a.groundSpeed };
    })
    .filter((r) => `${r.callsign} ${r.type} ${r.dep} ${r.dest} ${r.a.playerName}`.toLowerCase().includes(filter.toLowerCase()))
    .sort((x, y) => {
      const k = sort as "callsign" | "alt";
      return typeof x[k] === "number" ? (y[k] as number) - (x[k] as number) : String(x[k]).localeCompare(String(y[k]));
    });
  const head = (k: string, label: string) => <th className="cursor-pointer" onClick={() => setSort(k)}>{label}{sort === k ? " ▾" : ""}</th>;
  return (
    <>
      <input className="fld mb-1 w-full" placeholder="Filter (Callsign, Typ, ICAO, Pilot)" value={filter} onChange={(e) => setFilter(e.target.value)} />
      <table className="list">
        <thead><tr>{head("callsign", "CALLSIGN")}{head("type", "TYP")}{head("dep", "ADEP")}{head("dest", "ADES")}{head("alt", "ALT")}{head("gs", "GS")}<th>HDG</th><th title="Aus Höhenänderung berechnet">VS*</th><th>SQ†</th></tr></thead>
        <tbody>
          {rows.map(({ a, dep, dest }) => (
            <tr key={a.callsign} className={s.selected === a.callsign ? "sel" : ""} onClick={() => select(a.callsign)} onDoubleClick={() => centerOn(a.position)}>
              <td className={a.isEmergencyOccuring ? "text-red-500" : ""}>{a.callsign}</td><td>{a.aircraftType}</td><td>{dep || NA}</td><td>{dest || NA}</td>
              <td>{fl(a.altitude)}</td><td>{Math.round(a.groundSpeed)}</td><td>{hdg(a.heading)}</td><td>{s.vs[a.callsign] ?? "–"}</td><td>{stripOf(s, a.callsign)?.squawk || NA}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p>{s.at ? "Keine Flugzeuge." : "Warte auf 24data …"}</p>}
      <p className="mt-1 text-gray-500">* berechnet · † manuell vergeben (nicht in der API) · ALT in Hunderten ft</p>
    </>
  );
}

function Field({ label, value, onSave, max }: { label: string; value: string; onSave: (v: string) => void; max: number }) {
  return (
    <label className="flex gap-1"><span className="w-20 text-gray-400">{label}</span>
      <input key={value} className="fld w-full" maxLength={max} defaultValue={value}
        onBlur={(e) => e.target.value !== value && onSave(e.target.value.toUpperCase())}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
    </label>
  );
}

export function FlightData() {
  const s = useStore();
  const a = s.aircraft.find((x) => x.callsign === s.selected);
  if (!a) return <p>Kein Flugzeug ausgewählt.</p>;
  const p = planOf(s, a.callsign);
  const st = stripOf(s, a.callsign);
  const route = p && resolveRoute(p);
  const dest = p && lookupPoint(p.arriving);
  const nm = dest ? distanceNm(a.position, dest) : null;
  const eta = nm !== null ? secondsToFly(nm, a.groundSpeed) : null;
  const rows: [string, string][] = [
    ["Typ", a.aircraftType], ["Pilot", a.playerName], ["Regeln", p?.flightrules ?? NA],
    ["ADEP → ADES", p ? `${p.departing} → ${p.arriving}` : NA], ["Plan-FL", p?.flightlevel ?? NA], ["Route", p?.route ?? NA],
    ["Höhe", `${Math.round(a.altitude)} ft`], ["VS (ber.)", s.vs[a.callsign] !== undefined ? `${s.vs[a.callsign]} ft/min` : NA],
    ["IAS / GS", `${Math.round(a.speed)} / ${Math.round(a.groundSpeed)} kt`], ["Heading", `${hdg(a.heading)}°`], ["Wind", a.wind || NA],
    ["Position", `x ${Math.round(a.position.x)}  y ${Math.round(a.position.y)}`],
    ["Status", a.isEmergencyOccuring ? "NOTFALL" : a.isOnGround === undefined ? NA : a.isOnGround ? "Boden (Taxi)" : "Airborne"],
    ["Bis Ziel", nm === null ? NA : `${nm.toFixed(1)} NM${eta ? ` · ~${Math.ceil(eta / 60)} min (ber.)` : ""}`],
  ];
  return (
    <>
      <div className="mb-1 flex justify-between text-sm text-white"><b>{a.callsign}</b><button className="btn" onClick={() => centerOn(a.position)}>Zentrieren</button></div>
      {rows.map(([k, v]) => <div key={k} className="flex gap-1"><span className="w-20 shrink-0 text-gray-400">{k}</span><span className="break-all">{v}</span></div>)}
      {!!route?.unresolved.length && <div className="text-yellow-400">Nicht darstellbar: {route.unresolved.join(" ")}</div>}
      <div className="mt-2 border-t border-gray-700 pt-1 text-gray-400">Flugplan von Hand (ersetzt den gemeldeten)</div>
      <Field label="ADEP" value={p?.departing ?? ""} max={4} onSave={(v) => setManualPlan(a, { departing: v })} />
      <Field label="ADES" value={p?.arriving ?? ""} max={4} onSave={(v) => setManualPlan(a, { arriving: v })} />
      <Field label="Route" value={p?.route ?? ""} max={200} onSave={(v) => setManualPlan(a, { route: v })} />
      <div className="mt-2 border-t border-gray-700 pt-1 text-gray-400">Controller-Eingaben (nur auf diesem Gerät)</div>
      <Field label="Squawk" value={st?.squawk ?? ""} max={4} onSave={(v) => saveStrip(a.callsign, { squawk: v })} />
      <Field label="Cleared FL" value={st?.clearedFl ?? ""} max={5} onSave={(v) => saveStrip(a.callsign, { clearedFl: v })} />
      <Field label="Runway" value={st?.runway ?? ""} max={5} onSave={(v) => saveStrip(a.callsign, { runway: v })} />
      <Field label="SID/STAR" value={st?.procedure ?? ""} max={20} onSave={(v) => saveStrip(a.callsign, { procedure: v })} />
      <Field label="Notiz" value={st?.note ?? ""} max={200} onSave={(v) => saveStrip(a.callsign, { note: v })} />
      {!st && <button className="btn mt-1" onClick={() => saveStrip(a.callsign, {})}>Strip anlegen</button>}
    </>
  );
}

export function Strips() {
  const s = useStore();
  const [sort, setSort] = useState<"manual" | "callsign" | "dest" | "alt">("manual");
  const airport = s.station?.split("_")[0] ?? s.airport;

  // Gespeicherte Strips + automatische Vorschläge aus Flugplänen dieses Flughafens.
  const items = new Map<string, { callsign: string; bay: StripBay; order: number; strip?: Strip; a?: Aircraft }>();
  for (const st of s.strips) items.set(st.callsign, { callsign: st.callsign, bay: st.bay, order: st.order, strip: st });
  for (const a of s.aircraft) {
    const known = items.get(a.callsign);
    if (known) known.a = a;
    else {
      const p = planOf(s, a.callsign);
      if (p?.departing === airport) items.set(a.callsign, { callsign: a.callsign, bay: "PENDING", order: 0, a });
      else if (p?.arriving === airport) items.set(a.callsign, { callsign: a.callsign, bay: "ARRIVAL", order: 0, a });
    }
  }
  const dest = (c: string) => planOf(s, c)?.arriving ?? "~";
  const sorted = [...items.values()].sort((x, y) =>
    sort === "callsign" ? x.callsign.localeCompare(y.callsign) : sort === "dest" ? dest(x.callsign).localeCompare(dest(y.callsign))
    : sort === "alt" ? (y.a?.altitude ?? -1) - (x.a?.altitude ?? -1) : x.order - y.order);

  const drop = (e: React.DragEvent, bay: StripBay, order: number) => {
    e.preventDefault(); e.stopPropagation();
    const c = e.dataTransfer.getData("text/plain");
    if (c) saveStrip(c, { bay, order });
  };
  const card = (it: (typeof sorted)[number]) => {
    const p = planOf(s, it.callsign), st = it.strip;
    return (
      <div key={it.callsign} draggable className={`strip ${p?.departing === airport ? "dep" : p?.arriving === airport ? "arr" : ""} ${s.selected === it.callsign ? "sel" : ""}`}
        onClick={() => select(it.callsign)} onDragStart={(e) => e.dataTransfer.setData("text/plain", it.callsign)}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, it.bay, it.order - 1)}>
        <div className="flex justify-between gap-2"><b className="text-white">{it.callsign}</b>
          <span className={it.a?.isEmergencyOccuring ? "text-red-500" : "text-gray-400"}>{!it.a ? "OFFLINE" : it.a.isEmergencyOccuring ? "EMG" : it.a.isOnGround ? "GND" : "AIR"}</span></div>
        {!s.settings.stripCompact && <>
          <div>{p ? `${p.aircraft} ${p.departing}→${p.arriving} F${p.flightlevel}` : it.a?.aircraftType ?? NA}</div>
          <div className="text-gray-400">SQ {st?.squawk || "----"} CFL {st?.clearedFl || "---"} RW {st?.runway || "--"} {st?.procedure}</div>
          {st?.note && <div className="text-yellow-300">{st.note}</div>}
        </>}
        {st && <button className="text-gray-500" onClick={(e) => { e.stopPropagation(); removeStrip(it.callsign); }}>entfernen</button>}
      </div>
    );
  };
  return (
    <div className="flex h-full flex-col">
      <div className="mb-1 flex items-center gap-2">
        <span>Sortierung</span>
        <select className="fld" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="manual">manuell</option><option value="callsign">Callsign</option><option value="dest">Ziel</option><option value="alt">Höhe</option></select>
        <span className="text-gray-500">{s.station ?? `Vorschläge für ${airport}`}</span>
      </div>
      <div className="flex min-h-0 flex-1 gap-1 overflow-x-auto">
        {STRIP_BAYS.map((bay) => {
          const list = sorted.filter((i) => i.bay === bay);
          return (
            <div key={bay} className="w-44 shrink-0 overflow-y-auto border border-gray-700 p-1" onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, bay, Date.now())}>
              <div className="text-gray-400">{bay} ({list.length})</div>
              {list.map(card)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Controllers() {
  const s = useStore();
  const online = s.positions.filter((p) => p.holder);
  const [all, setAll] = useState(false);
  const rows = [...(all ? s.positions : online)].sort((a, b) => a.airport.localeCompare(b.airport) || a.position.localeCompare(b.position));
  return (
    <>
      <div className="mb-1 flex justify-between"><span>{online.length} Stationen besetzt</span><button className={`btn ${all ? "on" : ""}`} onClick={() => setAll(!all)}>alle</button></div>
      <table className="list">
        <thead><tr><th>STATION</th><th title="Statisch aus ptfs-navdata">FREQ</th><th>CONTROLLER</th><th>SEIT</th><th>Q</th></tr></thead>
        <tbody>
          {rows.map((p) => {
            const id = `${p.airport}_${p.position}`;
            const freq = airportData.find((a) => a.code === p.airport)?.stations[p.position as "TWR"];
            return (
              <tr key={id} title={p.queue.length ? `Warteschlange: ${p.queue.join(", ")}` : ""} onClick={() => { setState({ airport: p.airport }); toggle("airport", true); }}>
                <td>{id}</td><td>{freq ?? NA}</td><td>{p.holder ?? (p.claimable ? "frei" : "–")}</td>
                <td>{p.heldSince ? `${Math.max(0, Math.floor((Date.now() - p.heldSince) / 60000))} min` : ""}</td><td>{p.queue.length || ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!s.positions.length && <p className="text-yellow-400">Keine Controller-Daten.</p>}
    </>
  );
}

export function Airport() {
  const s = useStore();
  const info = airportData.find((a) => a.code === s.airport);
  const atis = s.atis.find((a) => a.airport === s.airport);
  const match = (re: RegExp) => atis?.content.match(re)?.[1] ?? NA;
  const flights = (key: "departing" | "arriving") => s.aircraft.filter((a) => planOf(s, a.callsign)?.[key] === s.airport);
  return (
    <>
      <select className="fld w-full" value={s.airport} onChange={(e) => setState({ airport: e.target.value })}>
        {[...airportData].sort((a, b) => a.code.localeCompare(b.code)).map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
      </select>
      <button className="btn my-1" onClick={() => { const p = airportPositions.find((x) => x.icao === s.airport); if (p) centerOn(p); }}>Auf Karte zentrieren</button>
      {info && <>
        <div>IATA {info.iata} · Runways {info.runways.join(" ")}</div>
        <div>Frequenzen: {Object.entries(info.stations).map(([k, v]) => `${k} ${v}`).join(" · ")}</div>
        {!!info.topDowns.length && <div>Top-down (CTR-Bereich): {info.topDowns.join(" ")}</div>}
      </>}
      <div className="mt-2 text-white">Aktive Runways laut ATIS: DEP {match(/DEP RWY ([0-9LCR/ ]+?)(?= ARR|\n|$)/)} · ARR {match(/ARR RWY ([0-9LCR/]+)/)}</div>
      {atis ? <pre className="mt-1 whitespace-pre-wrap text-green-300">{atis.content}</pre> : <div className="text-gray-500">Keine ATIS verfügbar.</div>}
      {(["departing", "arriving"] as const).map((k) => (
        <div key={k} className="mt-1"><span className="text-gray-400">{k === "departing" ? "Abflüge" : "Ankünfte"}:</span>{" "}
          {flights(k).map((a) => <button key={a.callsign} className="mr-2 underline" onClick={() => select(a.callsign)}>{a.callsign}</button>)}
          {!flights(k).length && "–"}</div>
      ))}
    </>
  );
}

export function Log() {
  const s = useStore();
  return (
    <div className="flex h-full flex-col-reverse overflow-y-auto">
      {[...s.log].reverse().map((m, i) => <div key={i} className="text-yellow-300"><span className="text-gray-500">{new Date(m.at).toISOString().slice(11, 16)}</span> {m.text}</div>)}
    </div>
  );
}

/** Anflug-/Abflugfolge des gewählten Flughafens, nach Entfernung sortiert. */
export function Sequence() {
  const s = useStore();
  const apt = lookupPoint(s.airport);
  const rows = (key: "arriving" | "departing") => s.aircraft
    .flatMap((a) => (apt && planOf(s, a.callsign)?.[key] === s.airport ? [{ a, nm: distanceNm(a.position, apt) }] : []))
    .sort((x, y) => x.nm - y.nm);
  return (
    <>
      <select className="fld mb-1 w-full" value={s.airport} onChange={(e) => setState({ airport: e.target.value })}>
        {[...airportData].sort((a, b) => a.code.localeCompare(b.code)).map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
      </select>
      {(["arriving", "departing"] as const).map((key) => (
        <table key={key} className="list mb-2">
          <thead><tr><th>{key === "arriving" ? "ANKUNFT" : "ABFLUG"}</th><th>NM</th><th>ALT</th><th>GS</th><th>{key === "arriving" ? "ETA" : ""}</th></tr></thead>
          <tbody>{rows(key).map(({ a, nm }) => {
            const t = key === "arriving" && !a.isOnGround ? secondsToFly(nm, a.groundSpeed) : null;
            return <tr key={a.callsign} className={s.selected === a.callsign ? "sel" : ""} onClick={() => select(a.callsign)}><td>{a.callsign}</td><td>{nm.toFixed(1)}</td><td>{fl(a.altitude)}</td><td>{Math.round(a.groundSpeed)}</td><td>{t ? `~${Math.ceil(t / 60)} min` : ""}</td></tr>;
          })}</tbody>
        </table>
      ))}
      <p className="text-gray-500">Nur Flüge mit bekanntem Flugplan. ETA = Luftlinie bei aktueller GS.</p>
    </>
  );
}

export function Tools() {
  const s = useStore();
  const [from, setFrom] = useState("IRFD");
  const [to, setTo] = useState("ITKO");
  const [gs, setGs] = useState("300");
  const find = (id: string) => s.aircraft.find((a) => a.callsign.toLowerCase() === id.toLowerCase())?.position ?? lookupPoint(id);
  const a = find(from.trim()), b = find(to.trim());
  const nm = a && b ? distanceNm(a, b) : null;
  const t = nm !== null ? secondsToFly(nm, Number(gs)) : null;
  return (
    <>
      <p className="text-gray-400">Distanz-/Heading-Rechner (ICAO, Fix oder Callsign)</p>
      <div className="flex gap-1"><input className="fld w-full" value={from} onChange={(e) => setFrom(e.target.value)} /><input className="fld w-full" value={to} onChange={(e) => setTo(e.target.value)} /></div>
      <label>GS <input className="fld w-16" value={gs} onChange={(e) => setGs(e.target.value)} /> kt</label>
      {a && b && nm !== null ? (
        <div className="mt-1 text-white">Kurs {hdg(bearing(a, b))}° · Gegenkurs {hdg(bearing(b, a))}° · {nm.toFixed(1)} NM{t ? ` · ${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")} min` : ""}</div>
      ) : <div className="text-yellow-400">Punkt unbekannt.</div>}
      <button className={`btn mt-2 ${s.measuring ? "on" : ""}`} onClick={() => setState({ measuring: !s.measuring })}>Messwerkzeug (oder rechte Maustaste ziehen)</button>
      <p className="mt-2 text-gray-400">Konflikte ({s.conflicts.length}) – unterstützende Simulation, KEIN zertifiziertes Warnsystem</p>
      {s.conflicts.map((c) => (
        <div key={c.a + c.b} className={`cursor-pointer ${c.level === "critical" ? "text-red-500" : "text-yellow-300"}`} onClick={() => select(c.a)}>
          {c.a} ↔ {c.b}: {c.horizontalNm.toFixed(1)} NM / {Math.round(c.verticalFt)} ft{c.inSeconds ? ` in ${c.inSeconds}s` : " JETZT"}
        </div>
      ))}
    </>
  );
}
