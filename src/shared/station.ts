import { airportData } from "./navdata/AirportData.ts";
import type { FlightPlan } from "./types.ts";

/** Gemeldeter Callsign aus dem Flugplan, sonst der In-Game-Callsign. */
export const shownCallsign = (ingame: string, plan?: FlightPlan) => plan?.callsign.trim() || ingame;

/** Flughäfen einer Station: CTR deckt laut ptfs-navdata die Top-down-Plätze mit ab. */
export function stationAirports(station: string | null): string[] {
  if (!station) return [];
  const [icao, position] = station.split("_");
  const info = airportData.find((a) => a.code === icao);
  return position === "CTR" ? [icao, ...(info?.topDowns ?? [])] : [icao];
}

export const concernsStation = (airports: string[], plan?: FlightPlan) =>
  !!plan && (airports.includes(plan.departing) || airports.includes(plan.arriving));

/** Freier 4-stelliger Oktalcode; Notfall- und Sichtflugcodes werden ausgelassen. */
export function newSquawk(used: Set<string>, random = Math.random): string {
  for (;;) {
    const code = (512 + Math.floor(random() * 3072)).toString(8).padStart(4, "0");
    if (!used.has(code) && !["1200", "2000", "7000"].includes(code)) return code;
  }
}
