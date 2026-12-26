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
