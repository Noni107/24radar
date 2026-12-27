import { bearing, lookupPoint } from "./geo.ts";
import { ALIASES, SIDS } from "./procedures.ts";
import type { FlightPlan, Strip } from "./types.ts";

export const depRunways = (atis: string) => atis.match(/DEP RWY ([0-9LCR/ ]+?)(?= ARR|\n|$)/)?.[1].split(/[/ ]+/).filter(Boolean) ?? [];

/** SID aus der gefileten Route, falls sie zum Startflughafen passt. */
export function filedSid(plan: FlightPlan) {
  return plan.route.toUpperCase().split(/[\s.,>\-/]+/).find((t) => {
    const m = t.match(/^([A-Z]+?)1[A-Z]?$/);
    return !!m && SIDS.some((s) => s.airport === plan.departing && s.name === (ALIASES[m[1]] ?? m[1]));
  }) ?? "";
}

/** Halbkreisregel: Kurs 000–179 ungerade, 180–359 gerade Flugfläche (in Tausendern). */
export function cruiseOk(plan: FlightPlan): boolean {
  const a = lookupPoint(plan.departing), b = lookupPoint(plan.arriving);
  const fl = Number(plan.flightlevel.replace(/\D/g, ""));
  if (!a || !b || !fl || plan.departing === plan.arriving) return true;
  return fl % 10 === 0 && (fl / 10) % 2 === (bearing(a, b) % 360 < 180 ? 1 : 0);
}

export function delhel(plan: FlightPlan, strip: Strip | undefined, atis: string): string[] {
  const issues: string[] = [];
  const runways = depRunways(atis);
  if (!strip?.climb) issues.push("CLMB");
  if (/IFR/i.test(plan.flightrules) && !cruiseOk(plan)) issues.push("CRZ");
  if (!strip?.runway || (runways.length && !runways.includes(strip.runway))) issues.push("RWY");
  const sid = strip?.procedure?.toUpperCase();
  if (sid && !SIDS.some((s) => s.airport === plan.departing && sid.startsWith(s.name + "1"))) issues.push("SID");
  return issues;
}

/** Freigabetext zum Kopieren in den Chat. */
export const clearance = (callsign: string, plan: FlightPlan, s: Strip) =>
  `${callsign}, cleared to ${plan.arriving}, ${s.procedure ? `${s.procedure} departure` : "radar vectors"}, runway ${s.runway}, ` +
  `initial climb ${s.climb}, squawk ${s.squawk || "----"}.`;
