import { STUDS_PER_NM, secondsToFly } from "./geo.ts";
import type { Aircraft } from "./types.ts";

export interface Threshold { airport: string; id: string; x: number; y: number; hdg: number }
export interface OnFinal { a: Aircraft; runway: string; nm: number; offNm: number; eta: number | null }

const MAX_NM = 12, MAX_ALT = 4000, MAX_HDG = 25;

/**
 * Wer ist im Endanflug? Aus Position, Kurs und Höhe BERECHNET – die API liefert kein ILS-Signal.
 * Korridor: bis 12 NM vor der Schwelle, seitlich 0,15 NM bzw. ca. ±5°, unter 4000 ft.
 */
export function onFinal(aircraft: Aircraft[], runways: Threshold[], airport: string): OnFinal[] {
  return aircraft.flatMap((a) => {
    if (a.isOnGround || a.altitude > MAX_ALT) return [];
    let best: OnFinal | null = null;
    for (const r of runways) {
      if (r.airport !== airport) continue;
      if (Math.abs(((a.heading - r.hdg + 540) % 360) - 180) > MAX_HDG) continue;
      const rad = (r.hdg * Math.PI) / 180, ux = -Math.sin(rad), uy = Math.cos(rad); // von der Schwelle nach außen
      const dx = a.position.x - r.x, dy = a.position.y - r.y;
      const nm = (dx * ux + dy * uy) / STUDS_PER_NM;
      const offNm = Math.abs(dx * uy - dy * ux) / STUDS_PER_NM;
      if (nm < 0 || nm > MAX_NM || offNm > Math.max(0.15, nm * 0.09)) continue;
      if (!best || offNm < best.offNm) best = { a, runway: r.id, nm, offNm, eta: secondsToFly(nm, a.groundSpeed) };
    }
    return best ? [best] : [];
  }).sort((x, y) => x.runway.localeCompare(y.runway) || x.nm - y.nm);
}
