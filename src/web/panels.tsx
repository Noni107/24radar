import { useState } from "react";
import { airportData } from "../shared/navdata/AirportData.ts";
import { airportPositions } from "../shared/navdata/Fixes.ts";
import { bearing, distanceNm, lookupPoint, resolveRoute, secondsToFly } from "../shared/geo.ts";
import { STRIP_BAYS, type Aircraft, type Strip, type StripBay } from "../shared/types.ts";
import { concernsStation, stationAirports } from "../shared/station.ts";
import { activeRunways } from "./layers.ts";
import { assignSquawk, centerOn, getState, nameOf, toggleAssume, planOf, saveStrip, select, setManualPlan, setState, toggle, useStore, type State } from "./store.ts";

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
      return { a, callsign: nameOf(s, a.callsign), type: a.aircraftType, dep: p?.departing ?? "", dest: p?.arriving ?? "", alt: a.altitude, gs: a.groundSpeed };
    })
    .filter((r) => `${r.callsign} ${r.a.callsign} ${r.type} ${r.dep} ${r.dest}`.toLowerCase().includes(filter.toLowerCase()))
    .sort((x, y) => {
      const k = sort as "callsign" | "alt";
      return typeof x[k] === "number" ? (y[k] as number) - (x[k] as number) : String(x[k]).localeCompare(String(y[k]));
    });
  const head = (k: string, label: string) => <th className="cursor-pointer" onClick={() => setSort(k)}>{label}{sort === k ? " ▾" : ""}</th>;
  return (
    <>
      <input className="fld mb-1 w-full" placeholder="Filter (Callsign, Typ, ICAO)" value={filter} onChange={(e) => setFilter(e.target.value)} />
      <table className="list">
        <thead><tr><th title="Übernehmen">ASM</th>{head("callsign", "CALLSIGN")}{head("type", "TYP")}{head("dep", "ADEP")}{head("dest", "ADES")}{head("alt", "ALT")}{head("gs", "GS")}<th>HDG</th><th title="Aus Höhenänderung berechnet">VS*</th><th>SQ†</th></tr></thead>
        <tbody>
          {rows.map(({ a, dep, dest }) => (
            <tr key={a.callsign} className={s.selected === a.callsign ? "sel" : ""} onClick={() => select(a.callsign)} onDoubleClick={() => centerOn(a.position)}>
              <td><AssumeButton id={a.callsign} small /></td>
              <td className={a.isEmergencyOccuring ? "text-red-500" : ""}>{nameOf(s, a.callsign)}</td><td>{a.aircraftType}</td><td>{dep || NA}</td><td>{dest || NA}</td>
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

function AssumeButton({ id, small }: { id: string; small?: boolean }) {
  const on = useStore().assumed.includes(id);
  return (
    <button className={`btn ${on ? "on" : ""}`} onClick={(e) => { e.stopPropagation(); toggleAssume(id); }}>
      {small ? (on ? "✓" : "+") : on ? "UNASSUME" : "ASSUME"}
    </button>
  );
}

function Field({ label, value, onSave, max }: { label: string; value: string; onSave: (v: string) => void; max: number }) {
  return (
    <label className="flex gap-1"><span className="w-24 shrink-0 text-gray-400">{label}</span>
      <input key={value} className="fld w-full" maxLength={max} defaultValue={value}
        onBlur={(e) => e.target.value !== value && onSave(e.target.value.toUpperCase())}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
    </label>
  );
}

const Block = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="block"><h4>{title}</h4><div>{children}</div></section>
);
const Cell = ({ label, value, wide, color }: { label: string; value: React.ReactNode; wide?: boolean; color?: string }) => (
  <div className={wide ? "col-span-2" : ""}><div className="text-gray-500">{label}</div><div className={`break-words ${color ?? "text-gray-100"}`}>{value}</div></div>
);

export function FlightData() {
  const s = useStore();
  const a = s.aircraft.find((x) => x.callsign === s.selected);
  if (!a) return <p>Kein Flugzeug ausgewählt.</p>;
  const p = planOf(s, a.callsign);
  const st = stripOf(s, a.callsign);
  const assumed = s.assumed.includes(a.callsign);
  const route = p && resolveRoute(p, st?.runway);
  const dest = p && lookupPoint(p.arriving);
  const nm = dest ? distanceNm(a.position, dest) : null;
  const eta = nm !== null ? secondsToFly(nm, a.groundSpeed) : null;
  const direct = !p || !p.route || /^(N\/A|.*VECTOR.*|DCT|DIRECT)$/i.test(p.route.trim());
  const status = a.isEmergencyOccuring ? "NOTFALL" : a.isOnGround === undefined ? NA : a.isOnGround ? "Boden" : "Airborne";
  return (
    <>
      <div className="mb-1 flex items-center gap-1">
        <b className="mr-auto text-base text-white">{nameOf(s, a.callsign)}</b>
        <AssumeButton id={a.callsign} /><button className="btn" onClick={() => centerOn(a.position)}>Zentrieren</button>
      </div>
      <Block title="FLUGPLAN">
        <Cell label="ADEP" value={p?.departing || NA} color="text-sky-400" />
        <Cell label="ADES" value={p?.arriving || NA} color="text-amber-400" />
        <Cell label="Typ" value={a.aircraftType} />
        <Cell label="Regeln / FL" value={`${p?.flightrules ?? NA} / ${p?.flightlevel ?? NA}`} />
        <Cell label="Route" wide value={direct ? "Radar Vectors (direkt)" : p!.route} />
        {!!route?.procedures.length && <Cell label="SID / STAR" wide color="text-teal-300" value={route.procedures.join(" · ")} />}
        {!!route?.unresolved.length && <Cell label="Nicht darstellbar" wide color="text-yellow-400" value={route.unresolved.join(" ")} />}
      </Block>
      <Block title="LIVE">
        <Cell label="Höhe" value={`${Math.round(a.altitude)} ft`} />
        <Cell label="GS / IAS" value={`${Math.round(a.groundSpeed)} / ${Math.round(a.speed)} kt`} />
        <Cell label="Squawk" value={st?.squawk || "----"} color="text-pink-300" />
        <Cell label="Status" value={status} color={a.isEmergencyOccuring ? "text-red-500" : undefined} />
        {assumed && <>
          <Cell label="Heading" value={`${hdg(a.heading)}°`} />
          <Cell label="VS (ber.)" value={s.vs[a.callsign] !== undefined ? `${s.vs[a.callsign]} ft/min` : NA} />
          <Cell label="Wind" value={a.wind || NA} />
          <Cell label="Bis Ziel (ber.)" value={nm === null ? NA : `${nm.toFixed(1)} NM${eta ? ` · ${Math.ceil(eta / 60)} min` : ""}`} />
        </>}
      </Block>
      {!assumed ? <p className="mt-1 text-gray-500">ASSUME zeigt alle Daten und Eingabefelder.</p> : <>
        <Block title="FREIGABE">
          <div className="col-span-2">
            <div className="flex gap-1"><Field label="Squawk" value={st?.squawk ?? ""} max={4} onSave={(v) => saveStrip(a.callsign, { squawk: v })} />
              <button className="btn" onClick={() => assignSquawk(a.callsign)}>neu</button></div>
            <Field label="Cleared FL" value={st?.clearedFl ?? ""} max={5} onSave={(v) => saveStrip(a.callsign, { clearedFl: v })} />
            <Field label="Runway" value={st?.runway ?? ""} max={5} onSave={(v) => saveStrip(a.callsign, { runway: v })} />
            <Field label="SID/STAR" value={st?.procedure ?? ""} max={20} onSave={(v) => saveStrip(a.callsign, { procedure: v })} />
            <Field label="Notiz" value={st?.note ?? ""} max={200} onSave={(v) => saveStrip(a.callsign, { note: v })} />
          </div>
        </Block>
        <Block title="FLUGPLAN ÄNDERN (nur dein Gerät)">
          <div className="col-span-2">
            <Field label="Callsign" value={nameOf(s, a.callsign)} max={24} onSave={(v) => setManualPlan(a, { callsign: v })} />
            <Field label="ADEP" value={p?.departing ?? ""} max={4} onSave={(v) => setManualPlan(a, { departing: v })} />
            <Field label="ADES" value={p?.arriving ?? ""} max={4} onSave={(v) => setManualPlan(a, { arriving: v })} />
            <Field label="Route" value={p?.route ?? ""} max={200} onSave={(v) => setManualPlan(a, { route: v })} />
          </div>
        </Block>
      </>}
    </>
  );
}

/** Strips nur für die eingeloggte Station: Ab-/Anflüge ihrer Plätze und übernommene Flugzeuge. */
export function Strips() {
  const s = useStore();
  const [sort, setSort] = useState<"manual" | "callsign" | "dest" | "alt">("manual");
  const mine = stationAirports(s.station);
  if (!s.station) return <p>Erst in eine Station einloggen (Knopf STATION).</p>;

  const items = new Map<string, { callsign: string; bay: StripBay; order: number; strip?: Strip; a?: Aircraft }>();
  for (const st of s.strips) {
    const a = s.aircraft.find((x) => x.callsign === st.callsign);
    if (a && (s.assumed.includes(st.callsign) || concernsStation(mine, planOf(s, st.callsign))))
      items.set(st.callsign, { callsign: st.callsign, bay: st.bay, order: st.order, strip: st, a });
  }
  for (const a of s.aircraft) {
    if (items.has(a.callsign)) continue;
    const p = planOf(s, a.callsign);
    const departing = !!p && mine.includes(p.departing);
    if (departing || concernsStation(mine, p) || s.assumed.includes(a.callsign))
      items.set(a.callsign, { callsign: a.callsign, bay: departing ? "PENDING" : "ARRIVAL", order: 0, a });
  }
  const dest = (c: string) => planOf(s, c)?.arriving ?? "~";
  const sorted = [...items.values()].sort((x, y) =>
    sort === "callsign" ? nameOf(s, x.callsign).localeCompare(nameOf(s, y.callsign)) : sort === "dest" ? dest(x.callsign).localeCompare(dest(y.callsign))
    : sort === "alt" ? (y.a?.altitude ?? -1) - (x.a?.altitude ?? -1) : x.order - y.order);

  const drop = (e: React.DragEvent, bay: StripBay, order: number) => {
    e.preventDefault(); e.stopPropagation();
    const c = e.dataTransfer.getData("text/plain");
    if (c) saveStrip(c, { bay, order });
  };
  const card = (it: (typeof sorted)[number]) => {
    const p = planOf(s, it.callsign), st = it.strip;
    const given = [st?.squawk && `SQ ${st.squawk}`, st?.clearedFl && `CFL ${st.clearedFl}`, st?.runway && `RW ${st.runway}`, st?.procedure, st?.note].filter(Boolean).join(" ");
    return (
      <div key={it.callsign} draggable className={`strip ${p && mine.includes(p.departing) ? "dep" : "arr"} ${s.selected === it.callsign ? "sel" : ""}`}
        onClick={() => select(it.callsign)} onDragStart={(e) => e.dataTransfer.setData("text/plain", it.callsign)}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, it.bay, it.order - 1)}>
        <div className="flex justify-between gap-1"><b className={s.assumed.includes(it.callsign) ? "text-green-400" : "text-white"}>{nameOf(s, it.callsign)}</b>
          <span className={it.a?.isEmergencyOccuring ? "text-red-500" : "text-gray-400"}>{it.a?.isEmergencyOccuring ? "EMG" : it.a?.isOnGround ? "GND" : "AIR"}</span></div>
        <div className="truncate text-gray-300">{p ? `${p.departing}→${p.arriving} F${p.flightlevel}` : it.a?.aircraftType ?? NA}</div>
        {given && <div className="truncate text-yellow-300" title={given}>{given}</div>}
      </div>
    );
  };
  return (
    <div className="flex h-full flex-col">
      <div className="mb-1 flex items-center gap-2">
        <span>Sortierung</span>
        <select className="fld" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="manual">manuell</option><option value="callsign">Callsign</option><option value="dest">Ziel</option><option value="alt">Höhe</option></select>
        <span className="text-gray-500">{s.station} · {mine.join(" ")}</span>
        <span className={s.sync === "ok" ? "text-green-400" : "text-yellow-300"}>{s.sync === "ok" ? "● geteilt" : s.sync === "fehler" ? "● nur lokal (Sync-Fehler)" : "● verbinde …"}</span>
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

/** Aktuelle ATIS der eingeloggten Station. */
export function StationAtis() {
  const s = useStore();
  if (!s.station) return <p>Nicht eingeloggt.</p>;
  const airport = s.station.split("_")[0];
  const atis = s.atis.find((a) => a.airport === airport);
  if (!atis) return <p className="text-gray-400">Keine ATIS für {airport} verfügbar.</p>;
  const dep = atis.content.match(/DEP RWY ([0-9LCR/ ]+?)(?= ARR|\n|$)/)?.[1];
  return (
    <>
      <div className="mb-1 flex gap-3 text-sm">
        <b className="text-white">{airport} INFO {atis.letter}</b>
        <span className="text-sky-400">DEP {dep ?? NA}</span>
        <span className="text-amber-400">ARR {activeRunways(atis.content).join("/") || NA}</span>
      </div>
      <pre className="whitespace-pre-wrap text-green-300">{atis.content}</pre>
    </>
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
          {flights(k).map((a) => <button key={a.callsign} className="mr-2 underline" onClick={() => select(a.callsign)}>{nameOf(s, a.callsign)}</button>)}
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

/** Abflüge und Ankünfte des gewählten Flughafens. */
export function Sequence() {
  const s = useStore();
  const apt = lookupPoint(s.airport);
  const rows = (key: "arriving" | "departing") => s.aircraft
    .flatMap((a) => {
      const p = planOf(s, a.callsign);
      return apt && p?.[key] === s.airport ? [{ a, p, st: stripOf(s, a.callsign), nm: distanceNm(a.position, apt) }] : [];
    })
    .sort((x, y) => x.nm - y.nm);
  const table = (key: "departing" | "arriving") => {
    const dep = key === "departing";
    const list = rows(key);
    return (
      <div className="min-w-0 flex-1">
        <div className={`board ${dep ? "bg-sky-900" : "bg-amber-900"}`}>{dep ? "DEPARTURES" : "ARRIVALS"} ({list.length})</div>
        <table className="list">
          <thead><tr><th>CALLSIGN</th><th>TYP</th><th>{dep ? "ZIEL" : "VON"}</th>{dep ? <><th>FL</th><th>RW</th><th>SID</th></> : <><th>ALT</th><th>NM</th><th>ETA</th></>}<th>SQ</th><th>STATUS</th></tr></thead>
          <tbody>{list.map(({ a, p, st, nm }) => {
            const eta = !dep && !a.isOnGround ? secondsToFly(nm, a.groundSpeed) : null;
            const sid = st?.procedure || resolveRoute(p, st?.runway).procedures.find((x) => x.startsWith("SID"))?.split(" ")[1] || "–";
            return (
              <tr key={a.callsign} className={s.selected === a.callsign ? "sel" : ""} onClick={() => select(a.callsign)} onDoubleClick={() => centerOn(a.position)}>
                <td className="text-white">{nameOf(s, a.callsign)}</td><td>{a.aircraftType}</td><td>{dep ? p.arriving : p.departing}</td>
                {dep ? <><td>{p.flightlevel}</td><td>{st?.runway || "–"}</td><td>{sid}</td></> : <><td>{fl(a.altitude)}</td><td>{nm.toFixed(1)}</td><td>{eta ? `${Math.ceil(eta / 60)} min` : "–"}</td></>}
                <td className="text-pink-300">{st?.squawk || "----"}</td><td>{st?.bay ?? (a.isOnGround ? "GND" : "AIR")}</td>
              </tr>
            );
          })}</tbody>
        </table>
        {!list.length && <p className="text-gray-500">Keine Flüge mit Flugplan.</p>}
      </div>
    );
  };
  return (
    <>
      <select className="fld mb-1" value={s.airport} onChange={(e) => setState({ airport: e.target.value })}>
        {[...airportData].sort((a, b) => a.code.localeCompare(b.code)).map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
      </select>
      <div className="flex flex-wrap gap-3">{table("departing")}{table("arriving")}</div>
    </>
  );
}

export function Tools() {
  const s = useStore();
  const [from, setFrom] = useState("IRFD");
  const [to, setTo] = useState("ITKO");
  const [gs, setGs] = useState("300");
  const find = (id: string) => s.aircraft.find((a) => [a.callsign, nameOf(s, a.callsign)].some((c) => c.toLowerCase() === id.toLowerCase()))?.position ?? lookupPoint(id);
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
          {nameOf(s, c.a)} ↔ {nameOf(s, c.b)}: {c.horizontalNm.toFixed(1)} NM / {Math.round(c.verticalFt)} ft{c.inSeconds ? ` in ${c.inSeconds}s` : " JETZT"}
        </div>
      ))}
    </>
  );
}
