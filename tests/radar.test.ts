import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { bearing, distanceNm, findConflicts, resolveRoute, STUDS_PER_NM } from "../src/shared/geo.ts";
import { airportPositions } from "../src/shared/navdata/Fixes.ts";
import { parseAircraft, parsePlans } from "../src/web/parse.ts";
import { activeRunways, opposite, type Runway } from "../src/web/layers.ts";

const doc = { heading: 290, playerName: "PTC_Helper", altitude: 3069, aircraftType: "Airbus A380", position: { y: -23349, x: -10906 }, speed: 299, wind: "357/15", isOnGround: false, groundSpeed: 208.66, isEmergencyOccuring: false };
const runways: Runway[] = JSON.parse(readFileSync("src/web/public/data/runways.json", "utf8"));

describe("Radar", () => {
  it("Geometrie und Konflikte", () => {
    expect(bearing({ x: 0, y: 0 }, { x: 0, y: -10 })).toBe(360);
    const a = { ...doc, callsign: "A", position: { x: 0, y: 0 }, heading: 90 };
    const b = { ...a, callsign: "B", position: { x: STUDS_PER_NM, y: 0 }, heading: 270 };
    expect(findConflicts([a, b], { horizontalNm: 3, verticalFt: 1000, lookaheadSec: 60, floorFt: 500 })[0].level).toBe("critical");
  });
  it("Parser verwirft Ungültiges", () => {
    expect(parseAircraft({ "Shamrock-1337": doc, Kaputt: {} }).map((x) => x.callsign)).toEqual(["Shamrock-1337"]);
    expect(parsePlans([{ robloxName: "x" }, null])).toEqual([]);
    expect(resolveRoute({ robloxName: "x", callsign: "c", realcallsign: "c", aircraft: "A", flightrules: "IFR", departing: "IRFD", arriving: "ITKO", route: "XYZ1 BLANK", flightlevel: "1" }).unresolved).toEqual(["XYZ1"]);
  });
  it("jede Schwelle liegt am Flughafen und hat eine Gegenschwelle", () => {
    for (const r of runways) {
      const apt = airportPositions.find((p) => p.icao === r.airport);
      if (apt) expect(distanceNm(apt, r), `${r.airport} ${r.id}`).toBeLessThan(1);
      const o = opposite(r, runways);
      expect(o, `${r.airport} ${r.id}`).toBeDefined();
      const diff = Math.abs(((bearing(r, o!) - r.hdg + 540) % 360) - 180);
      expect(diff, `Kurs ${r.airport} ${r.id}`).toBeLessThan(6);
    }
  });
  it("liest aktive Runways aus dem ATIS", () => {
    expect(activeRunways("DEP RWY 25C ARR RWY 25R\n270/10")).toEqual(["25R"]);
    expect(activeRunways("ARR RWY 7L/7R\n")).toEqual(["07L", "07R"]);
  });
});
