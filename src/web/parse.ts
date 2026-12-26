import type { Aircraft, Atis, FlightPlan, Position } from "../shared/types.ts";

/** Prüft fremde Daten; Ungültiges wird verworfen statt repariert. */
type Kind = "string" | "number" | "boolean";
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const has = (v: Record<string, unknown>, shape: Record<string, Kind>) =>
  Object.entries(shape).every(([k, t]) => typeof v[k] === t && (t !== "number" || Number.isFinite(v[k])));
const list = (v: unknown) => (Array.isArray(v) ? v.filter(obj) : []);

export function parseAircraft(data: unknown): Aircraft[] {
  if (!obj(data)) return [];
  return Object.entries(data).flatMap(([callsign, v]) => {
    if (!obj(v) || !obj(v.position) || !has(v.position, { x: "number", y: "number" })) return [];
    if (!has(v, { heading: "number", playerName: "string", altitude: "number", aircraftType: "string", speed: "number", groundSpeed: "number" })) return [];
    return [{ ...(v as unknown as Aircraft), callsign, wind: String(v.wind ?? ""), isEmergencyOccuring: v.isEmergencyOccuring === true }];
  });
}
const PLAN = ["robloxName", "callsign", "realcallsign", "aircraft", "flightrules", "departing", "arriving", "route", "flightlevel"];
export const parsePlans = (data: unknown) =>
  list(data).filter((v) => PLAN.every((k) => typeof v[k] === "string")) as unknown as FlightPlan[];
export const parsePositions = (data: unknown) =>
  list(data).filter((v) => has(v, { airport: "string", position: "string", claimable: "boolean" }) && Array.isArray(v.queue)) as unknown as Position[];
export const parseAtis = (data: unknown) =>
  list(data).filter((v) => has(v, { airport: "string", letter: "string", content: "string" })) as unknown as Atis[];
