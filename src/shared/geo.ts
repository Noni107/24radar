import type { Aircraft, FlightPlan } from "./types.ts";
import { fixes, airportPositions } from "./navdata/Fixes.ts";
import { ALIASES, SIDS, STARS } from "./procedures.ts";

/** Konstanten aus der 24data-Doku. */
export const STUDS_PER_NM = 3307.14286;
export const STUDS_PER_SEC_PER_KT = 0.5442765;

export interface Point { x: number; y: number }

export const distanceNm = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y) / STUDS_PER_NM;

/** 360 = Norden; -y ist Norden. */
export function bearing(a: Point, b: Point): number {
  const deg = (Math.atan2(b.x - a.x, a.y - b.y) * 180) / Math.PI;
  return Math.round((deg + 360) % 360) || 360;
}

export function project(p: Point, heading: number, groundSpeed: number, seconds: number): Point {
  const d = groundSpeed * STUDS_PER_SEC_PER_KT * seconds;
  const r = (heading * Math.PI) / 180;
  return { x: p.x + Math.sin(r) * d, y: p.y - Math.cos(r) * d };
}

/** Flugzeit in Sekunden bei gegebener Groundspeed, null im Stand. */
export function secondsToFly(nm: number, groundSpeed: number): number | null {
  return groundSpeed > 30 ? (nm * STUDS_PER_NM) / (groundSpeed * STUDS_PER_SEC_PER_KT) : null;
}

export interface Conflict {
  a: string;
  b: string;
  level: "warning" | "critical";
  horizontalNm: number;
  verticalFt: number;
  inSeconds: number;
}

export interface ConflictLimits {
  horizontalNm: number;
  verticalFt: number;
  lookaheadSec: number;
  floorFt: number;
}

/**
 * Unterstützende Simulation, kein Sicherheitssystem.
 * critical = Staffelung jetzt unterschritten, warning = bei gleichbleibendem Kurs/GS/Höhe in Kürze.
 */
export function findConflicts(list: Aircraft[], lim: ConflictLimits): Conflict[] {
  const air = list.filter((a) => !a.isOnGround && a.altitude >= lim.floorFt);
  const out: Conflict[] = [];
  for (let i = 0; i < air.length; i++) {
    for (let j = i + 1; j < air.length; j++) {
      const a = air[i], b = air[j];
      const verticalFt = Math.abs(a.altitude - b.altitude);
      if (verticalFt >= lim.verticalFt) continue;
      for (let t = 0; t <= lim.lookaheadSec; t += 5) {
        const h = distanceNm(
          project(a.position, a.heading, a.groundSpeed, t),
          project(b.position, b.heading, b.groundSpeed, t),
        );
        if (h < lim.horizontalNm) {
          out.push({ a: a.callsign, b: b.callsign, level: t === 0 ? "critical" : "warning", horizontalNm: h, verticalFt, inSeconds: t });
          break;
        }
      }
    }
  }
  return out;
}

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Zuordnung Flugplan -> Flugzeug: erst In-Game-Callsign, dann Roblox-Name. */
export function planFor(a: Aircraft, plans: FlightPlan[]): FlightPlan | undefined {
  const cs = norm(a.callsign);
  return (
    plans.findLast((p) => norm(p.realcallsign) === cs && p.robloxName === a.playerName) ??
    plans.findLast((p) => p.robloxName === a.playerName) ??
    plans.findLast((p) => norm(p.realcallsign) === cs)
  );
}

export function lookupPoint(id: string): (Point & { id: string }) | undefined {
  const key = id.toUpperCase();
  const apt = airportPositions.find((p) => p.icao === key);
  if (apt) return { id: key, x: apt.x, y: apt.y };
  const fix = fixes.find((f) => f.identifier === key);
  return fix && { id: key, x: fix.x, y: fix.y };
}

type Named = Point & { id: string };
const points = (ids: string) => ids.split(" ").flatMap((id) => lookupPoint(id) ?? []);

/**
 * Löst Route gegen bekannte Fixes und SIDs/STARs auf. Unbekannte Tokens werden gemeldet, nie geraten.
 * Ohne Waypoints (N/A, Radar Vectors) bleibt die direkte Linie zwischen den Flughäfen.
 */
export function resolveRoute(plan: FlightPlan, runway = "") {
  const tokens = plan.route && plan.route !== "N/A"
    ? plan.route.toUpperCase().split(/[\s.,>\-\/]+/).filter((t) => t && !/^(RADAR|VECTORS?|RV|DCT|DIRECT|SID|STAR)$/.test(t)) : [];
  const out: Named[] = [];
  const unresolved: string[] = [];
  const procedures: string[] = [];
  const add = (...list: Named[]) => { for (const p of list) if (out.at(-1)?.id !== p.id) out.push(p); };
  const departing = lookupPoint(plan.departing);
  if (departing) add(departing);
  else if (plan.departing) unresolved.push(plan.departing);

  for (const token of tokens) {
    const m = token.match(/^([A-Z]+?)1([A-Z])?$/);
    const name = m && (ALIASES[m[1]] ?? m[1]);
    const sid = SIDS.find((p) => p.name === name && p.airport === plan.departing);
    const star = STARS.find((p) => p.name === name && p.airport === plan.arriving);
    if (sid) {
      const variant = sid.variants[sid.byRunway ? runway.slice(0, 2) : (m![2] ?? "")];
      add(...points(variant ?? sid.exit));
      procedures.push(`SID ${token}${variant ? "" : " (Variante offen)"}`);
    } else if (star) {
      const paths = star.paths.map(points);
      const last = out.at(-1);
      const entry = paths.filter((p) => p[0].id === last?.id).sort((a, b) => b.length - a.length)[0]
        ?? paths.sort((a, b) => (last ? distanceNm(last, a[0]) - distanceNm(last, b[0]) : 0))[0];
      add(...entry);
      procedures.push(`STAR ${token}`);
    } else {
      const p = lookupPoint(token);
      if (p) add(p); else unresolved.push(token);
    }
  }
  const arriving = lookupPoint(plan.arriving);
  if (arriving) add(arriving);
  else if (plan.arriving) unresolved.push(plan.arriving);
  return { points: out, unresolved, procedures };
}
