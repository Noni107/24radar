import type { State } from "./store.ts";
import { stationAirports } from "../shared/station.ts";

/** Kartenebenen aus public/data (erzeugt von tools/build-map.py). Koordinaten in Studs. */
interface SvgPath { m: [number, number, number, number, number, number]; d: string; path?: Path2D }
interface Shape { p: [number, number][]; c: boolean }
export interface Runway { airport: string; id: string; x: number; y: number; hdg: number }
interface Ground { pavements: Shape[]; aprons: Shape[]; taxiways: Shape[]; labels: { k: string; t: string; p: [number, number] }[] }
export interface Screen { x: (v: number) => number; y: (v: number) => number; scale: number; w: number; h: number; dpr: number }

let map: { coast: SvgPath[]; boundaries: SvgPath[]; labels: { t: string; x: number; y: number; r: number }[] } = { coast: [], boundaries: [], labels: [] };
let runways: Runway[] = [];
let ground: Record<string, Ground> = {};

export const getRunways = () => runways;

/** Startausschnitt der Split-Ansicht: Boden = Rollflächen, Anflug = Endanflug der aktiven Bahn. */
export function frameFor(kind: "gnd" | "app", airport: string, atisText: string, w: number, h: number) {
  const mine = runways.filter((r) => r.airport === airport);
  if (kind === "gnd") {
    const g = ground[airport];
    const pts: [number, number][] = g ? [...g.pavements, ...g.taxiways].flatMap((s) => s.p) : [];
    if (!pts.length) pts.push(...mine.map((r): [number, number] => [r.x, r.y]));
    if (!pts.length) return null;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, scale: Math.min(w / (x1 - x0 + 800), h / (y1 - y0 + 800)) };
  }
  const active = activeRunways(atisText);
  const r = mine.find((x) => active.includes(x.id)) ?? mine[0];
  if (!r) return null;
  const rad = (r.hdg * Math.PI) / 180, nm = 3307.14286;
  return { x: r.x - Math.sin(rad) * 4 * nm, y: r.y + Math.cos(rad) * 4 * nm, scale: Math.min(w, h) / (10 * nm) };
}

export const maps = {
  async load() {
    const get = async (n: string) => (await fetch(`/data/${n}.json`)).json();
    try {
      [map, runways, ground] = await Promise.all([get("map"), get("runways"), get("ground")]);
      for (const p of [...map.coast, ...map.boundaries]) p.path = new Path2D(p.d);
    } catch (e) { console.error("Kartendaten nicht ladbar", e); }
  },
};

/** Gegenschwelle: Bahnnummer ±18, L<->R. */
export function opposite(r: Runway, all: Runway[]) {
  const n = ((parseInt(r.id, 10) + 17) % 36) + 1;
  const side = { L: "R", R: "L", C: "C" }[r.id.slice(2)] ?? "";
  return all.find((o) => o.airport === r.airport && parseInt(o.id, 10) === n && o.id.slice(2) === side);
}

/** Aktive Runways laut ATIS-Text ("ARR RWY 25R"). */
export function activeRunways(content: string): string[] {
  const m = content.match(/ARR RWY ([0-9LCR/ ,&]+)/);
  return (m?.[1].match(/\d{1,2}[LCR]?/g) ?? []).map((r) => r.replace(/^(\d)(?!\d)/, "0$1"));
}

export function drawBase(ctx: CanvasRenderingContext2D, t: Screen, s: State) {
  const c = s.settings;
  // Weltkoordinaten: SVG-Pfade liegen in Studs/100.
  const world = (p: SvgPath) => {
    ctx.setTransform(t.dpr, 0, 0, t.dpr, t.x(0) * t.dpr, t.y(0) * t.dpr);
    ctx.scale(t.scale * 100, t.scale * 100);
    ctx.transform(...p.m);
  };
  ctx.save();
  if (c.showCoast) for (const p of map.coast) if (p.path) { world(p); ctx.fillStyle = c.landColor; ctx.fill(p.path); }
  if (c.showBoundaries)
    for (const p of map.boundaries) if (p.path) {
      world(p);
      ctx.strokeStyle = c.boundaryColor;
      ctx.lineWidth = 1 / (t.scale * 100 * Math.hypot(p.m[0], p.m[1]));
      ctx.stroke(p.path);
    }
  ctx.restore();
  ctx.setTransform(t.dpr, 0, 0, t.dpr, 0, 0);
  if (c.showBoundaries && t.scale < 0.03) {
    ctx.fillStyle = c.boundaryColor; ctx.font = "11px Consolas, monospace";
    for (const l of map.labels) {
      ctx.save(); ctx.translate(t.x(l.x), t.y(l.y)); ctx.rotate(l.r); ctx.fillText(l.t, 0, 0); ctx.restore();
    }
  }
  if (c.showGroundMap && t.scale > 0.05)
    for (const g of Object.values(ground)) {
      const first = g.pavements[0]?.p[0] ?? g.taxiways[0]?.p[0];
      if (!first || Math.abs(t.x(first[0]) - t.w / 2) > t.w * 2 || Math.abs(t.y(first[1]) - t.h / 2) > t.h * 2) continue;
      const shape = (sh: Shape) => {
        ctx.beginPath();
        sh.p.forEach(([x, y], i) => (i ? ctx.lineTo(t.x(x), t.y(y)) : ctx.moveTo(t.x(x), t.y(y))));
        if (sh.c) ctx.closePath();
      };
      ctx.fillStyle = "#1c2429"; for (const sh of g.pavements) { shape(sh); ctx.fill(); }
      ctx.fillStyle = "#252f35"; for (const sh of g.aprons) { shape(sh); ctx.fill(); }
      ctx.strokeStyle = "#8a7a2e"; ctx.lineWidth = 1; for (const sh of g.taxiways) { shape(sh); ctx.stroke(); }
      if (t.scale > 0.15) {
        ctx.fillStyle = "#c9b458"; ctx.font = "10px Consolas, monospace";
        for (const l of g.labels) if (l.k !== "runway") ctx.fillText(l.t, t.x(l.p[0]) - 4, t.y(l.p[1]) + 3);
      }
    }
}

export function drawRunways(ctx: CanvasRenderingContext2D, t: Screen, s: State) {
  const c = s.settings;
  if (!c.showRunways || t.scale < 0.012) return;
  const done = new Set<Runway>();
  const mine = s.station ? stationAirports(s.station) : s.split ? [s.airport] : [];
  ctx.font = `${c.tagSize}px Consolas, monospace`;
  for (const r of runways) {
    const o = opposite(r, runways);
    if (o && !done.has(o)) {
      done.add(r);
      ctx.strokeStyle = c.runwayColor; ctx.lineWidth = Math.max(1.5, 75 * t.scale);
      ctx.beginPath(); ctx.moveTo(t.x(r.x), t.y(r.y)); ctx.lineTo(t.x(o.x), t.y(o.y)); ctx.stroke();
      ctx.lineWidth = 1;
    }
    const atis = s.atis.find((a) => a.airport === r.airport);
    const active = !!atis && activeRunways(atis.content).includes(r.id);
    if (t.scale > 0.04) {
      ctx.fillStyle = active ? "#6dff8f" : "#8b979d";
      const rad = (r.hdg * Math.PI) / 180;
      ctx.fillText(r.id, t.x(r.x) - Math.sin(rad) * 18 - 8, t.y(r.y) + Math.cos(rad) * 18 + 4);
    }
    // Anfluglinien nur für die eingeloggte Station: die aktiven Bahnen laut ATIS, ohne Angabe alle.
    if (!mine.includes(r.airport)) continue;
    const inUse = atis ? activeRunways(atis.content) : [];
    if (!c.allCenterlines && inUse.length && !active) continue;
    const rad = (r.hdg * Math.PI) / 180, dx = -Math.sin(rad), dy = Math.cos(rad), nm = 3307.14286;
    ctx.strokeStyle = active ? "#46d37a" : "#4d6472"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(t.x(r.x), t.y(r.y)); ctx.lineTo(t.x(r.x + dx * nm * c.finalNm), t.y(r.y + dy * nm * c.finalNm));
    for (let i = 1; i <= c.finalNm; i++) {
      const px = r.x + dx * nm * i, py = r.y + dy * nm * i, half = 0.12 * nm;
      ctx.moveTo(t.x(px - dy * half), t.y(py + dx * half)); ctx.lineTo(t.x(px + dy * half), t.y(py - dx * half));
    }
    ctx.stroke();
  }
}
