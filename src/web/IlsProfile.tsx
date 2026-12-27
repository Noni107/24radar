import { useState } from "react";
import { onFinal } from "../shared/final.ts";
import { icaoType, wake } from "../shared/aircraft.ts";
import { activeRunways, getRunways } from "./layers.ts";
import { nameOf, select, useStore } from "./store.ts";

const W = 640, H = 230, MAX_NM = 10, MAX_FT = 3500;
const x = (nm: number) => W - 20 - (nm / MAX_NM) * (W - 60);
const y = (ft: number) => H - 22 - (Math.min(ft, MAX_FT) / MAX_FT) * (H - 40);

/** Seitenansicht des Endanflugs mit Abweichung vom angenommenen Gleitweg. */
export function IlsProfile() {
  const s = useStore();
  const airport = s.station?.split("_")[0] ?? s.airport;
  const runways = getRunways().filter((r) => r.airport === airport).map((r) => r.id);
  const active = activeRunways(s.atis.find((a) => a.airport === airport)?.content ?? "");
  const [choice, setChoice] = useState("");
  const runway = runways.includes(choice) ? choice : (active.find((r) => runways.includes(r)) ?? runways[0]);
  if (!runway) return <p>Keine Bahndaten für {airport}.</p>;
  const perNm = 6076 * Math.tan((s.settings.glideDeg * Math.PI) / 180);
  const list = onFinal(s.aircraft, getRunways(), airport).filter((f) => f.runway === runway);
  return (
    <>
      <select className="fld" value={runway} onChange={(e) => setChoice(e.target.value)}>{runways.map((r) => <option key={r} value={r}>{airport} {r}</option>)}</select>
      <span className="ml-2 text-gray-500">Gleitweg {s.settings.glideDeg}° (Annahme), Höhe wie von der API gemeldet</span>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        {[500, 1000, 1500, 2000, 2500, 3000].map((ft) => <g key={ft}><line x1={30} x2={W - 20} y1={y(ft)} y2={y(ft)} stroke="#24322f" /><text x={2} y={y(ft) + 3} fill="#7d8f8a" fontSize={9}>{ft}</text></g>)}
        {Array.from({ length: MAX_NM + 1 }, (_, i) => <g key={i}><line x1={x(i)} x2={x(i)} y1={y(0)} y2={y(0) + 4} stroke="#7d8f8a" /><text x={x(i)} y={H - 8} fill="#7d8f8a" fontSize={9} textAnchor="middle">{i}</text></g>)}
        <line x1={x(0)} x2={x(MAX_NM)} y1={y(0)} y2={y(0)} stroke="#b8c4c9" />
        <line x1={x(0)} y1={y(0)} x2={x(MAX_NM)} y2={y(Math.min(MAX_FT, perNm * MAX_NM))} stroke="#46d37a" strokeDasharray="6 4" />
        {list.filter((f) => f.nm <= MAX_NM).map((f) => {
          const dev = Math.round((f.a.altitude - f.nm * perNm) / 10) * 10;
          const color = Math.abs(dev) <= 100 ? "#e8eef0" : "#ffd21f";
          return (
            <g key={f.a.callsign} onClick={() => select(f.a.callsign)} cursor="pointer" fill={color}>
              <circle cx={x(f.nm)} cy={y(f.a.altitude)} r={s.selected === f.a.callsign ? 6 : 4} />
              <text x={x(f.nm)} y={y(f.a.altitude) - 17} fontSize={10} textAnchor="middle">{nameOf(s, f.a.callsign)}</text>
              <text x={x(f.nm)} y={y(f.a.altitude) - 7} fontSize={9} textAnchor="middle">{icaoType(f.a.aircraftType)}/{wake(f.a.aircraftType)} {Math.round(f.a.groundSpeed)}kt {dev > 0 ? "+" : ""}{dev}ft</text>
            </g>
          );
        })}
      </svg>
      {!list.length && <p className="text-gray-500">Niemand im Endanflug auf {runway}.</p>}
    </>
  );
}
