import { useEffect, useRef } from "react";
import { airportPositions, fixes } from "../shared/navdata/Fixes.ts";
import { STUDS_PER_NM, bearing, distanceNm, project, resolveRoute, type Point } from "../shared/geo.ts";
import { getState, isAssumed, nameOf, planOf, saveStrip, select, setState, subscribe, toggleAssume } from "./store.ts";
import { stationAirports } from "../shared/station.ts";
import { icaoType, wake } from "../shared/aircraft.ts";
import { drawBase, drawRunways, frameFor, maps } from "./layers.ts";

export interface SectorLine { name?: string; color?: string; closed?: boolean; points: [number, number][] }
export function parseSectorFile(text: string): SectorLine[] {
  if (!text) return [];
  const data = JSON.parse(text) as { lines?: SectorLine[] };
  if (!Array.isArray(data.lines) || !data.lines.every((l) => Array.isArray(l.points) && l.points.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))))
    throw new Error('Format: {"lines":[{"name":"..","closed":true,"points":[[x,y],..]}]}');
  return data.lines;
}

const mainView = { x: 0, y: 0, scale: 0.008 };
export const cursor: { p: Point } = { p: { x: 0, y: 0 } };
const tagOffset = new Map<string, Point>();

export function Scope({ kind = "main", airport = "" }: { kind?: "main" | "gnd" | "app"; airport?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    // Jede Ansicht hat ihren eigenen Ausschnitt; die Hauptansicht behält ihren beim Umschalten.
    const view = kind === "main" ? mainView : { x: 0, y: 0, scale: 0.02 };
    let framed = kind === "main";
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    let dirty = true, frame = 0, sectorSrc = "", sectors: SectorLine[] = [], focusN = kind === "main" ? 0 : (getState().focus?.n ?? 0);
    let measure: { a: Point; b: Point } | null = null;
    let qdm: { a: Point; b: Point; keep: boolean } | null = null;
    const fixed: { a: Point; b: Point }[] = [];
    let hover: string | null = null, ctrl = false;
    let drag: { kind: "pan" | "measure" | "tag"; x: number; y: number; moved: boolean; id?: string; menu?: boolean } | null = null;
    let tags: { id: string; x: number; y: number; w: number; h: number }[] = [];

    const W = () => canvas.clientWidth, H = () => canvas.clientHeight;
    const sx = (x: number) => (x - view.x) * view.scale + W() / 2;
    const sy = (y: number) => (y - view.y) * view.scale + H() / 2;
    const world = (px: number, py: number): Point => ({ x: (px - W() / 2) / view.scale + view.x, y: (py - H() / 2) / view.scale + view.y });
    const line = (pts: Point[]) => {
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(sx(p.x), sy(p.y)) : ctx.moveTo(sx(p.x), sy(p.y))));
      ctx.stroke();
    };
    const circle = (x: number, y: number, r: number) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); };

    function draw() {
      const s = getState(), c = s.settings;
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(W() * dpr) || canvas.height !== Math.round(H() * dpr)) {
        canvas.width = Math.round(W() * dpr); canvas.height = Math.round(H() * dpr);
      }
      if (!framed && W() > 0) {
        const f = frameFor(kind as "gnd" | "app", airport, s.atis.find((a) => a.airport === airport)?.content ?? "", W(), H());
        if (f) { Object.assign(view, f); framed = true; }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = c.background; ctx.fillRect(0, 0, W(), H());
      ctx.lineWidth = 1;
      ctx.font = `${c.tagSize}px Consolas, monospace`;

      const toScreen = { x: sx, y: sy, scale: view.scale, w: W(), h: H(), dpr };
      drawBase(ctx, toScreen, s);
      ctx.lineWidth = 1;
      ctx.font = `${c.tagSize}px Consolas, monospace`;

      if (c.sectorFile !== sectorSrc) {
        sectorSrc = c.sectorFile;
        try { sectors = parseSectorFile(sectorSrc); } catch { sectors = []; }
      }
      if (c.showSectors)
        for (const l of sectors) {
          ctx.strokeStyle = l.color ?? "#34424a";
          line([...l.points, ...(l.closed ? [l.points[0]] : [])].map(([x, y]) => ({ x, y })));
          if (l.name && l.points[0]) { ctx.fillStyle = ctx.strokeStyle; ctx.fillText(l.name, sx(l.points[0][0]), sy(l.points[0][1])); }
        }

      ctx.strokeStyle = ctx.fillStyle = c.mapColor;
      if (c.showFixes)
        for (const f of fixes) {
          if (!f.enroute && view.scale < 0.025) continue;
          const navaid = f.type !== "waypoint";
          if (navaid && !c.showNavaids) continue;
          const x = sx(f.x), y = sy(f.y);
          if (x < -50 || y < -50 || x > W() + 50 || y > H() + 50) continue;
          if (navaid) { ctx.strokeRect(x - 3, y - 3, 6, 6); }
          else { ctx.beginPath(); ctx.moveTo(x, y - 3); ctx.lineTo(x + 3, y + 3); ctx.lineTo(x - 3, y + 3); ctx.closePath(); ctx.stroke(); }
          if (c.showFixNames || view.scale > 0.015) ctx.fillText(f.identifier, x + 5, y + (navaid ? -3 : 9));
        }

      if (c.showAirports)
        for (const a of airportPositions) {
          const x = sx(a.x), y = sy(a.y);
          const online = s.positions.some((p) => p.airport === a.icao && p.holder);
          ctx.strokeStyle = ctx.fillStyle = online ? "#c8ffd0" : "#9aa7ae";
          circle(x, y, 5);
          ctx.fillText(a.icao, x + 7, y - 6);
        }

      drawRunways(ctx, toScreen, s);

      const sel = s.aircraft.find((a) => a.callsign === s.selected);
      if (c.showRings) {
        const o = sel?.position ?? airportPositions.find((a) => a.icao === s.airport);
        if (o) {
          ctx.strokeStyle = ctx.fillStyle = "#2f4a3a";
          for (let i = 1; i <= c.ringCount; i++) {
            const r = i * c.ringNm * STUDS_PER_NM * view.scale;
            circle(sx(o.x), sy(o.y), r);
            ctx.fillText(`${i * c.ringNm}`, sx(o.x) + 2, sy(o.y) - r - 2);
          }
        }
      }

      const routed = ctrl && hover ? s.aircraft.find((a) => a.callsign === hover) : sel;
      const plan = routed && planOf(s, routed.callsign);
      if (plan) {
        const { points } = resolveRoute(plan, s.strips.find((z) => z.callsign === routed!.callsign)?.runway);
        ctx.strokeStyle = ctx.fillStyle = c.routeColor;
        ctx.setLineDash([8, 5]); line(points); ctx.setLineDash([]);
        for (const p of points) ctx.fillText(p.id, sx(p.x) + 5, sy(p.y) + 14);
      }

      const level = new Map<string, "warning" | "critical">();
      for (const k of s.conflicts) {
        for (const id of [k.a, k.b]) if (level.get(id) !== "critical") level.set(id, k.level);
        const a = s.aircraft.find((x) => x.callsign === k.a), b = s.aircraft.find((x) => x.callsign === k.b);
        if (a && b) {
          ctx.strokeStyle = k.level === "critical" ? c.criticalColor : c.warningColor;
          ctx.setLineDash([3, 3]); line([a.position, b.position]); ctx.setLineDash([]);
        }
      }

      tags = [];
      const mine = stationAirports(s.station);
      // Ausgewählte und übernommene Boxen zuletzt zeichnen, damit sie oben liegen.
      const rank = (id: string) => (id === hover ? 3 : id === s.selected ? 2 : isAssumed(s, id) ? 1 : 0);
      for (const a of [...s.aircraft].sort((x, y) => rank(x.callsign) - rank(y.callsign))) {
        if (a.isOnGround && !c.showGround) continue;
        const x = sx(a.position.x), y = sy(a.position.y);
        if (x < -100 || y < -100 || x > W() + 100 || y > H() + 100) continue;
        const lv = level.get(a.callsign);
        const p = planOf(s, a.callsign);
        const assumed = isAssumed(s, a.callsign);
        const strip = s.strips.find((z) => z.callsign === a.callsign);
        const incoming = !!s.station && strip?.handoff === s.station;
        const alarm = a.isEmergencyOccuring || lv === "critical" ? c.criticalColor : lv === "warning" ? c.warningColor : null;
        // EuroScope-Schema: übernommene Abflüge blau, Ankünfte gelb; nicht übernommene grau.
        const arriving = !!p && mine.includes(p.arriving) && !mine.includes(p.departing);
        const base = assumed ? (arriving ? "#ffd84a" : "#5ab0ff") : "#9fb0b8";
        const accent = alarm ?? (s.marked.includes(a.callsign) ? "#e58bff" : base);
        ctx.strokeStyle = ctx.fillStyle = accent;
        const h = (s.history[a.callsign] ?? []).slice(-c.historyDots - 1, -1);
        h.forEach(([hx, hy], i) => { ctx.globalAlpha = 0.25 + (0.55 * (i + 1)) / h.length; ctx.fillRect(sx(hx) - 1, sy(hy) - 1, 2, 2); });
        ctx.globalAlpha = 1;
        const r = c.symbolSize / 2;
        ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
        if (assumed) ctx.fill();
        ctx.stroke();
        if (c.vectorSec) line([a.position, project(a.position, a.heading, a.groundSpeed, c.vectorSec)]);
        if (lv) circle(x, y, c.symbolSize + 3);
        if (!c.showTags) continue;
        // Bodenlabels erst beim Heranzoomen, sonst überdecken sie den Flughafen.
        if (a.isOnGround && view.scale < 0.04 && a.callsign !== s.selected && !assumed) continue;

        const vs = s.vs[a.callsign] ?? 0;
        const arrow = vs > 200 ? " ↑" : vs < -200 ? " ↓" : "";
        const alt = `FL${String(Math.round(a.altitude / 100)).padStart(3, "0")}${arrow}`;
        const altColor = vs > 200 ? "#6fd3ff" : vs < -200 ? "#ffa861" : "#e8eef0";
        type Cell = [string, string];
        const rows: Cell[][] = [[[alt, altColor], [`${Math.round(a.groundSpeed)}kt`, "#b9f2a1"]]];
        const open = assumed || incoming || a.callsign === s.selected || a.callsign === hover;
        const owner = strip?.owner?.split("_")[1];
        if (open) {
          const st = strip;
          if (a.isOnGround) {
            rows.push([[icaoType(a.aircraftType), "#c4ced3"], [wake(a.aircraftType), "#c4ced3"], [st?.status || "STS", "#7fe0d0"]]);
            rows.push([[`STD ${st?.stand || "–"}`, "#ffe36b"], [`RW ${st?.runway || "–"}`, "#6dff8f"], ...(st?.procedure ? [[st.procedure, "#7fe0d0"] as Cell] : [])]);
          } else {
            rows[0].push([`CFL ${st?.clearedFl || "–"}`, "#ffe36b"], [`ASP ${st?.spd || "–"}`, "#b9f2a1"]);
            rows.push([[`${String(Math.round(a.heading)).padStart(3, "0")}°`, "#d9b8ff"], [`${icaoType(a.aircraftType)}/${wake(a.aircraftType)}`, "#c4ced3"], [p?.arriving || "????", "#ffb74a"]]);
            const procs = p ? resolveRoute(p, st?.runway).procedures : [];
            if (procs.length) rows.push(procs.map((t): Cell => [t.replace(" (Variante offen)", ""), "#7fe0d0"]));
          }
          if (st?.squawk) rows.push([[`SQ ${st.squawk}`, "#ff9ad5"]]);
        }
        if (strip?.note) rows.push([[`/${strip.note}`, "#e8eef0"]]);
        const flags: Cell[] = [];
        if (strip?.ctl) flags.push(["CTL", "#4dff6a"]);
        if (incoming) flags.push([`ÜBERGABE von ${strip!.owner || "?"}`, "#ffa326"]);
        else if (strip?.handoff && assumed) flags.push([`→ ${strip.handoff}`, "#ffa326"]);
        if (flags.length) rows.push(flags);

        const title = nameOf(s, a.callsign) + (owner ? `  ${owner}` : "") + (a.isEmergencyOccuring ? "  EMG" : "");
        const bold = `bold ${c.tagSize + 1}px Consolas, monospace`, plain = `${c.tagSize}px Consolas, monospace`;
        const lh = c.tagSize + 3, gap = 6, pad = 5;
        ctx.font = plain;
        const widths = rows.map((row) => row.reduce((n, [t]) => n + ctx.measureText(t).width + gap, -gap));
        ctx.font = bold;
        const w = Math.ceil(Math.max(ctx.measureText(title).width, ...widths)) + pad * 2;
        const height = (rows.length + 1) * lh + 4;
        const off = tagOffset.get(kind + a.callsign) ?? { x: 18, y: -34 };
        const tx = Math.round(x + off.x), ty = Math.round(y + off.y);

        ctx.strokeStyle = accent; ctx.globalAlpha = 0.6;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx + (off.x < 0 ? w : 0), ty + lh / 2); ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = "rgba(13,20,26,0.9)"; ctx.fillRect(tx, ty, w, height);
        ctx.fillStyle = accent; ctx.fillRect(tx, ty, w, lh + 1);
        ctx.lineWidth = a.callsign === s.selected ? 2 : 1;
        ctx.strokeStyle = a.callsign === s.selected ? c.selectedColor : accent;
        ctx.strokeRect(tx, ty, w, height);
        if (incoming) { ctx.strokeStyle = "#ffa326"; ctx.lineWidth = 2; ctx.strokeRect(tx - 3, ty - 3, w + 6, height + 6); }
        ctx.lineWidth = 1;
        ctx.fillStyle = "#06121a"; ctx.fillText(title, tx + pad, ty + lh - 3);
        ctx.font = plain;
        rows.forEach((row, i) => {
          let cx = tx + pad;
          for (const [t, color] of row) { ctx.fillStyle = color; ctx.fillText(t, cx, ty + (i + 2) * lh - 2); cx += ctx.measureText(t).width + gap; }
        });
        tags.push({ id: a.callsign, x: tx, y: ty, w, h: height });
      }
      ctx.font = `${c.tagSize}px Consolas, monospace`;

      // Abstandsverbindungen folgen beiden Flugzeugen und enden bei der Landung.
      ctx.strokeStyle = ctx.fillStyle = "#7fe0d0";
      for (const [i, j] of s.seps) {
        const a = s.aircraft.find((x) => x.callsign === i), b = s.aircraft.find((x) => x.callsign === j);
        if (!a || !b || a.isOnGround || b.isOnGround) continue;
        line([a.position, b.position]);
        ctx.fillText(`${distanceNm(a.position, b.position).toFixed(1)} NM`, (sx(a.position.x) + sx(b.position.x)) / 2 + 4, (sy(a.position.y) + sy(b.position.y)) / 2 - 4);
      }
      ctx.strokeStyle = ctx.fillStyle = "#e8eef0";
      for (const q of [...fixed, ...(qdm ? [qdm] : [])]) {
        line([q.a, q.b]);
        const brg = (Math.round(bearing(q.a, q.b) / 5) * 5) % 360, deg = (v: number) => String(v || 360).padStart(3, "0");
        ctx.fillText(`${distanceNm(q.a, q.b).toFixed(1)} NM  ${deg(brg)}° / ${deg((brg + 180) % 360)}°`, sx(q.b.x) + 8, sy(q.b.y));
      }
      if (measure) {
        ctx.strokeStyle = ctx.fillStyle = "#fff";
        line([measure.a, measure.b]);
        ctx.fillText(`${String(bearing(measure.a, measure.b)).padStart(3, "0")}°  ${distanceNm(measure.a, measure.b).toFixed(1)} NM`, sx(measure.b.x) + 8, sy(measure.b.y));
      }
    }

    const loop = () => {
      if (dirty) { dirty = false; draw(); }
      frame = requestAnimationFrame(loop);
    };
    const redraw = () => { dirty = true; };
    const unsub = subscribe(() => {
      const f = getState().focus;
      if (f && f.n !== focusN && kind !== "gnd") { focusN = f.n; view.x = f.x; view.y = f.y; view.scale = f.scale ?? Math.max(view.scale, 0.02); }
      if (!getState().measuring && !drag) measure = null;
      redraw();
    });
    const at = (e: { clientX: number; clientY: number }) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const hit = (p: Point) => {
      const tag = tags.findLast((t) => p.x >= t.x && p.x <= t.x + t.w && p.y >= t.y && p.y <= t.y + t.h);
      if (tag) return { id: tag.id, tag: true };
      const a = getState().aircraft.find((a) => Math.hypot(sx(a.position.x) - p.x, sy(a.position.y) - p.y) < 9);
      return a && { id: a.callsign, tag: false };
    };
    const down = (e: PointerEvent) => {
      const p = at(e), h = hit(p);
      if (getState().menu) setState({ menu: null });
      canvas.setPointerCapture(e.pointerId);
      if (e.button === 2 || getState().measuring) {
        const w = h ? getState().aircraft.find((a) => a.callsign === h.id)!.position : world(p.x, p.y);
        measure = { a: w, b: w };
        drag = { kind: "measure", ...p, moved: false, id: h?.id, menu: e.button === 2 };
      } else drag = { kind: h?.tag ? "tag" : "pan", ...p, moved: false, id: h?.id };
      redraw();
    };
    const move = (e: PointerEvent) => {
      const p = at(e);
      cursor.p = world(p.x, p.y);
      const over = drag ? hover : (hit(p)?.id ?? null);
      if (over !== hover || ctrl !== e.ctrlKey) { hover = over; ctrl = e.ctrlKey; redraw(); }
      if (qdm) { qdm.b = cursor.p; redraw(); }
      window.dispatchEvent(new Event("scope-cursor"));
      if (!drag) return;
      const dx = p.x - drag.x, dy = p.y - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      drag.moved = true;
      if (drag.kind === "measure") measure!.b = cursor.p;
      else if (drag.kind === "tag") {
        const o = tagOffset.get(kind + drag.id!) ?? { x: 18, y: -34 };
        tagOffset.set(kind + drag.id!, { x: o.x + dx, y: o.y + dy });
        drag.x = p.x; drag.y = p.y;
      } else { view.x -= dx / view.scale; view.y -= dy / view.scale; drag.x = p.x; drag.y = p.y; }
      redraw();
    };
    const up = (e: PointerEvent) => {
      if (drag && !drag.moved && drag.kind !== "measure") {
        const id = hit(at(e))?.id ?? null, from = getState().sepFrom;
        if (from && id && id !== from) setState({ seps: [...getState().seps, [from, id] as [string, string]], sepFrom: null });
        else select(id);
      }
      if (drag?.kind === "measure") {
        if (!drag.moved) measure = null;
        // Rechtsklick ohne Ziehen auf ein Flugzeug öffnet das Menü.
        setState({ measuring: false, menu: drag.menu && !drag.moved && drag.id ? { callsign: drag.id, x: drag.x + canvas.parentElement!.offsetLeft, y: drag.y + canvas.parentElement!.offsetTop } : null });
      }
      drag = null;
      redraw();
    };
    const zoom = (factor: number, px = W() / 2, py = H() / 2) => {
      const before = world(px, py);
      view.scale = Math.min(1.5, Math.max(0.002, view.scale * factor));
      const after = world(px, py);
      view.x += before.x - after.x; view.y += before.y - after.y;
      redraw();
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = at(e), h = hit(p), st = getState();
      // Mausrad über der Box eines übernommenen Flugzeugs: Höhe, mit Shift Geschwindigkeit.
      const a = h?.tag ? st.aircraft.find((x) => x.callsign === h.id) : undefined;
      if (a && !a.isOnGround && isAssumed(st, a.callsign)) {
        const z = st.strips.find((x) => x.callsign === a.callsign);
        const up = (e.deltaY || e.deltaX) < 0 ? 1 : -1;
        if (e.shiftKey) {
          const spd = Number(z?.spd) || Math.round(a.speed / 10) * 10;
          saveStrip(a.callsign, { spd: String(Math.max(100, Math.min(600, spd + up * 10))) });
        } else {
          const fl = Number(z?.clearedFl) || Math.round(a.altitude / 1000) * 10;
          const step = fl < 30 || (fl === 30 && up < 0) ? 5 : 10;
          saveStrip(a.callsign, { clearedFl: String(Math.max(5, Math.min(500, fl + up * step))).padStart(3, "0") });
        }
        return;
      }
      const step = st.settings.zoomStep;
      zoom(e.deltaY < 0 ? step : 1 / step, p.x, p.y);
    };
    const key = (e: Event) => { if (kind !== "gnd") zoom((e as CustomEvent<number>).detail); };
    const menu = (e: Event) => e.preventDefault();
    const dbl = (e: MouseEvent) => {
      const p = at(e), h = hit(p);
      if (h) return toggleAssume(h.id);
      // QDM: Doppelklick startet, der nächste beendet; mit Shift bleibt die Linie stehen.
      if (qdm) { if (qdm.keep) fixed.push({ a: qdm.a, b: qdm.b }); qdm = null; }
      else { const w = world(p.x, p.y); qdm = { a: w, b: w, keep: e.shiftKey }; }
      redraw();
    };
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Control") { ctrl = e.type === "keydown"; redraw(); }
      if (e.key === "Escape") { qdm = null; fixed.length = 0; redraw(); }
    };
    window.addEventListener("keydown", keys);
    window.addEventListener("keyup", keys);
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("wheel", wheel, { passive: false });
    canvas.addEventListener("contextmenu", menu);
    canvas.addEventListener("dblclick", dbl);
    window.addEventListener("scope-zoom", key);
    const ro = new ResizeObserver(redraw);
    ro.observe(canvas);
    void maps.load().then(redraw);
    loop();
    return () => {
      cancelAnimationFrame(frame); unsub(); ro.disconnect();
      canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up); canvas.removeEventListener("wheel", wheel);
      canvas.removeEventListener("contextmenu", menu); canvas.removeEventListener("dblclick", dbl); window.removeEventListener("scope-zoom", key);
      window.removeEventListener("keydown", keys); window.removeEventListener("keyup", keys);
    };
  }, [kind, airport]);

  return <canvas ref={ref} className="absolute inset-0 h-full w-full cursor-crosshair touch-none" />;
}
