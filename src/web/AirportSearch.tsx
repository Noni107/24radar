import { airportData } from "../shared/navdata/AirportData.ts";
import { lookupPoint } from "../shared/geo.ts";
import { centerOn, setState } from "./store.ts";

/** Strg+K: ICAO oder Name eingeben, Enter springt hin. */
export function AirportSearch() {
  const go = (text: string) => {
    const q = text.trim().toLowerCase();
    const a = q && (airportData.find((x) => x.code.toLowerCase() === q) ?? airportData.find((x) => x.name.toLowerCase().includes(q)));
    const p = a && lookupPoint(a.code);
    if (p) { setState({ airport: a.code, search: false }); centerOn(p, 0.06); }
  };
  return (
    <div className="search">
      <input autoFocus className="fld w-full" list="airports" placeholder="ICAO oder Flughafenname, Enter"
        onKeyDown={(e) => { if (e.key === "Enter") go(e.currentTarget.value); if (e.key === "Escape") setState({ search: false }); }}
        onBlur={() => setState({ search: false })} />
      <datalist id="airports">{airportData.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}</datalist>
    </div>
  );
}
