import { useSyncExternalStore } from "react";
import type { Aircraft, Atis, FlightPlan, GameServer, Position, Strip, StripBay } from "../shared/types.ts";
import { findConflicts, planFor, type Conflict } from "../shared/geo.ts";
import { parseAircraft, parseAtis, parsePlans, parsePositions } from "./parse.ts";
import { newSquawk, shownCallsign, stationAirports } from "../shared/station.ts";
import { applyOps } from "../shared/strips.ts";
import { DEFAULT_SETTINGS, type Settings } from "./settings.ts";

export type Win = "ils" | "atis" | "list" | "sequence" | "strips" | "controllers" | "log" | "flight" | "airport" | "tools" | "settings" | "station" | "help";
export const AWDEV_URL = "https://ws.awdevsoftware.org/fpls";

export interface State {
  server: GameServer;
  aircraft: Aircraft[];
  at: number | null;
  error: string | null;
  vs: Record<string, number>; // ft/min, aus Höhenänderung berechnet
  plans: FlightPlan[];
  plansState: string;
  manual: Record<string, FlightPlan>;
  history: Record<string, [number, number][]>;
  positions: Position[];
  atis: Atis[];
  strips: Strip[];
  log: { at: number; text: string }[];
  conflicts: Conflict[];
  selected: string | null;
  station: string | null;
  assumed: string[];
  split: boolean;
  search: boolean;
  seps: [string, string][];
  sepFrom: string | null;
  marked: string[];
  sync: "aus" | "ok" | "fehler";
  menu: { callsign: string; x: number; y: number } | null;
  airport: string;
  windows: Partial<Record<Win, boolean>>;
  settings: Settings;
  measuring: boolean;
  focus: { x: number; y: number; scale?: number; n: number } | null;
}

// localStorage ist nur Komfort: Fehler dürfen das Radar nicht stoppen.
function load<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(`atc24:${key}`) ?? "null") ?? fallback; } catch { return fallback; }
}
function save(key: string, value: unknown) {
  try { localStorage.setItem(`atc24:${key}`, JSON.stringify(value)); } catch { /* voll oder gesperrt */ }
}

let state: State = {
  server: "main", aircraft: [], at: null, error: null, vs: {}, plans: [], plansState: "", manual: load("manual", {}), history: {}, positions: [], atis: [],
  strips: load("strips", []), log: [], conflicts: [], selected: null, search: false, seps: [], sepFrom: null, marked: [], split: load("split", false), sync: "aus", menu: null, station: load("station", null), assumed: load("assumed", []), airport: load<string | null>("station", null)?.split("_")[0] ?? "IRFD",
  windows: load("station", null) ? { atis: true, strips: true } : { station: true, list: true }, settings: { ...DEFAULT_SETTINGS, ...load<Partial<Settings>>("settings", {}) }, measuring: false, focus: null,
};
const subs = new Set<() => void>();
export const getState = () => state;
export function setState(patch: Partial<State>) {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
}
export const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));
export const useStore = () => useSyncExternalStore(subscribe, getState);

/** Split an: schwebende Fenster schließen, damit beide Ansichten frei sind. */
export function toggleSplit() {
  const split = !state.split;
  save("split", split);
  setState({ split, menu: null, windows: split ? {} : { atis: !!state.station, strips: !!state.station, list: !state.station } });
}

export const toggle = (w: Win, open?: boolean) => setState({ windows: { ...state.windows, [w]: open ?? !state.windows[w] } });
export const select = (callsign: string | null) =>
  setState({ selected: callsign, windows: callsign ? { ...state.windows, flight: true } : state.windows });
export const centerOn = (p: { x: number; y: number }, scale?: number) => setState({ focus: { x: p.x, y: p.y, scale, n: (state.focus?.n ?? 0) + 1 } });
export const system = (text: string) => setState({ log: [...state.log, { at: Date.now(), text }].slice(-200) });

export const planOf = (s: State, callsign: string): FlightPlan | undefined => {
  const a = s.aircraft.find((x) => x.callsign === callsign);
  if (!a) return undefined;
  const manual = s.manual[callsign];
  return manual && manual.robloxName === a.playerName ? manual : planFor(a, s.plans);
};

export const nameOf = (s: State, callsign: string) => shownCallsign(callsign, planOf(s, callsign));

export const stripOf = (s: State, callsign: string) => s.strips.find((x) => x.callsign === callsign);
/** Mit Station gilt der geteilte Besitzer im Strip, ohne Station nur die lokale Liste. */
export const isAssumed = (s: State, callsign: string) => (s.station ? stripOf(s, callsign)?.owner === s.station : s.assumed.includes(callsign));

export function toggleAssume(callsign: string) {
  const on = isAssumed(state, callsign);
  const strip = stripOf(state, callsign);
  if (state.station) {
    if (!on && strip?.owner && strip.handoff !== state.station) return system(`${nameOf(state, callsign)} gehört ${strip.owner} – dort TRANSFER anfragen`);
    saveStrip(callsign, { owner: on ? "" : state.station, handoff: "" });
  } else {
    const assumed = on ? state.assumed.filter((c) => c !== callsign) : [...state.assumed, callsign].slice(-100);
    save("assumed", assumed);
    setState({ assumed });
  }
  if (!on && !strip?.squawk) assignSquawk(callsign);
}

/** Status/Freigabe setzen: erfüllte Anfragen verschwinden, der Strip wandert in die passende Spalte. */
export function setStatus(callsign: string, patch: Partial<Strip>) {
  const next = { ...stripOf(state, callsign), ...patch };
  const rank = ["CLR", "SU", "PB", "TX", "ALU", "DEP"];
  const now = next.status ? rank.indexOf(next.status) : next.clrd ? 0 : -1;
  const bay: StripBay | undefined = next.status === "DEP" ? "AIRBORNE" : next.status === "ALU" ? "DEPARTURE" : next.status === "TX" ? "TAXI" : next.status || next.clrd ? "CLEARED" : undefined;
  saveStrip(callsign, { ...patch, ...(bay && { bay }), ...(next.req && now >= rank.indexOf(next.req) && { req: "", reqAt: "" }) });
}

/** Stationen für eine Übergabe: im Spiel besetzte, sonst alle am eigenen Flughafen. */
export function handoffTargets(s: State) {
  const online = s.positions.filter((p) => p.holder).map((p) => `${p.airport}_${p.position}`);
  const own = ["CTR", "TWR", "GND"].map((p) => `${s.station?.split("_")[0]}_${p}`);
  return [...new Set([...online, ...own])].filter((id) => id !== s.station);
}

export const assignSquawk = (callsign: string) =>
  saveStrip(callsign, { squawk: newSquawk(new Set(state.strips.map((x) => x.squawk))) });

/* Geteilte Strips: eigene Änderungen sammeln, senden, Stand des Raums übernehmen. */
const outbox = new Map<string, Strip | null>();
let syncing = false;
// Ein Raum je Server, damit Übergaben auch zwischen Flughäfen ankommen.
const room = () => (state.station ? `${state.server}-PTFS` : null);

export async function syncStrips() {
  const here = room();
  if (!here || syncing) return;
  syncing = true;
  const sent = [...outbox];
  try {
    const res = await fetch(`/.netlify/functions/strips?room=${here}`, {
      signal: AbortSignal.timeout(8000),
      ...(sent.length && {
        method: "POST",
        body: JSON.stringify({ set: sent.flatMap(([, s]) => s ?? []), remove: sent.flatMap(([c, s]) => (s ? [] : [c])) }),
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { strips } = (await res.json()) as { strips: Strip[] };
    if (here !== room()) return;
    for (const [c, s] of sent) if (outbox.get(c) === s) outbox.delete(c);
    const next = applyOps(strips, outbox);
    save("strips", next);
    setState({ strips: next, sync: "ok" });
  } catch (e) {
    if (state.sync !== "fehler") system(`Strip-Sync nicht erreichbar (${(e as Error).message}). Strips bleiben nur auf diesem Gerät.`);
    setState({ sync: "fehler" });
  } finally {
    syncing = false;
  }
}

function changeStrip(callsign: string, strip: Strip | null) {
  if (room()) { outbox.set(callsign, strip); window.setTimeout(() => void syncStrips(), 100); }
}

/** Beim Wechsel des Raums dürfen keine Strips in den neuen wandern. */
export function leaveRoom() {
  outbox.clear();
  save("strips", []);
  setState({ strips: [], sync: "aus" });
}

export function login(station: string | null) {
  if (!station) leaveRoom();
  save("station", station);
  setState({
    station,
    ...(station && { airport: station.split("_")[0] }),
    windows: { ...state.windows, station: false, atis: !!station, strips: !!station },
  });
  void syncStrips();
}

export function setManualPlan(a: Aircraft, patch: Partial<FlightPlan>) {
  const base = planOf(state, a.callsign) ?? {
    robloxName: a.playerName, callsign: a.callsign, realcallsign: a.callsign, aircraft: a.aircraftType,
    flightrules: "n/v", departing: "", arriving: "", route: "N/A", flightlevel: "n/v",
  };
  const manual = { ...state.manual, [a.callsign]: { ...base, robloxName: a.playerName, ...patch } };
  save("manual", manual);
  setState({ manual });
}

export function saveStrip(callsign: string, patch: Partial<Strip>) {
  const plan = planOf(state, callsign), mine = stationAirports(state.station);
  const arrival = !!plan && mine.includes(plan.arriving) && !mine.includes(plan.departing);
  const base = state.strips.find((x) => x.callsign === callsign) ??
    { callsign, bay: (arrival ? "ARRIVAL" : "PENDING") as StripBay, order: Date.now(), squawk: "", clearedFl: "", runway: "", procedure: "", note: "" };
  const next = { ...base, ...patch };
  if (!/^([0-7]{4})?$/.test(next.squawk)) return system("Squawk: 4 Ziffern von 0 bis 7");
  const strips = [...state.strips.filter((x) => x.callsign !== callsign), next].slice(-500);
  save("strips", strips);
  setState({ strips });
  changeStrip(callsign, next);
}
export function removeStrip(callsign: string) {
  const strips = state.strips.filter((x) => x.callsign !== callsign);
  save("strips", strips);
  setState({ strips });
  changeStrip(callsign, null);
}

export function updateSettings(patch: Partial<Settings>) {
  const settings = { ...state.settings, ...patch };
  save("settings", settings);
  setState({ settings });
}

let audio: AudioContext | undefined;
function beep() {
  audio ??= new AudioContext();
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = 880; g.gain.value = 0.05;
  o.connect(g).connect(audio.destination);
  o.start(); o.stop(audio.currentTime + 0.15);
}

const vsRef = new Map<string, { at: number; alt: number }>();
function applyAircraft(aircraft: Aircraft[], at: number) {
  const vs: State["vs"] = {};
  const history = { ...state.history };
  for (const a of aircraft) {
    const ref = vsRef.get(a.callsign);
    if (!ref) vsRef.set(a.callsign, { at, alt: a.altitude });
    else if (at - ref.at >= 6000) {
      vs[a.callsign] = Math.round(((a.altitude - ref.alt) / (at - ref.at)) * 60000 / 50) * 50;
      vsRef.set(a.callsign, { at, alt: a.altitude });
    } else if (a.callsign in state.vs) vs[a.callsign] = state.vs[a.callsign];
    const h = history[a.callsign] ?? [];
    const last = h[h.length - 1];
    if (!last || Math.hypot(a.position.x - last[0], a.position.y - last[1]) > 150)
      history[a.callsign] = [...h, [a.position.x, a.position.y] as [number, number]].slice(-40);
  }
  const s = state.settings;
  const conflicts = s.conflicts
    ? findConflicts(aircraft, { horizontalNm: s.conflictNm, verticalFt: s.conflictFt, lookaheadSec: s.conflictLookSec, floorFt: s.conflictFloorFt })
    : [];
  const known = new Set(state.conflicts.filter((c) => c.level === "critical").map((c) => c.a + c.b));
  if (s.sound && conflicts.some((c) => c.level === "critical" && !known.has(c.a + c.b))) beep();
  const emergency = aircraft.filter((a) => a.isEmergencyOccuring && !state.aircraft.find((o) => o.callsign === a.callsign)?.isEmergencyOccuring);
  setState({ aircraft, at, vs, history, conflicts, error: null });
  for (const a of emergency) { system(`NOTFALL: ${nameOf(state, a.callsign)}`); if (s.sound) beep(); }
}

async function json(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return { data: (await res.json()) as unknown, at: Number(res.headers.get("X-Fetched-At")) || Date.now() };
}

/** Polling im Takt der 24data-Doku; im Hintergrund-Tab 5x seltener (spart Netlify-Kontingent). */
export function openStream(server: GameServer) {
  let closed = false;
  const timers: number[] = [];
  vsRef.clear();
  const every = (ms: number, job: () => Promise<void>) => {
    const slot = timers.push(0) - 1;
    const run = async () => {
      try { await job(); } catch (e) { if (!closed) setState({ error: (e as Error).message }); }
      if (!closed) timers[slot] = window.setTimeout(run, document.hidden ? ms * 5 : ms);
    };
    void run();
  };
  every(3000, async () => {
    const { data, at } = await json(server === "main" ? "/api/acft" : "/api/acft-event");
    if (!closed && at !== state.at) applyAircraft(parseAircraft(data), at);
  });
  every(6000, async () => { const { data } = await json("/api/controllers"); if (!closed) setState({ positions: parsePositions(data) }); });
  every(30000, async () => { const { data } = await json("/api/atis"); if (!closed) setState({ atis: parseAtis(data) }); });
  every(4000, syncStrips);
  // Flugpläne: Drittanbieter, Ausfall darf den Rest nicht stören. Nur Main Server.
  every(20000, async () => {
    if (!state.settings.awdevPlans || server !== "main") return setState({ plansState: "Flugplanabruf aus", plans: [] });
    try {
      const { data } = await json(AWDEV_URL);
      const incoming = parsePlans(data);
      // Leere Antworten nie übernehmen, alte Pläne je Pilot ersetzen.
      const merged = new Map(state.plans.map((p) => [p.robloxName, p]));
      for (const p of incoming) merged.set(p.robloxName, p);
      if (!closed) setState({ plans: [...merged.values()].slice(-600), plansState: `AWDEV: ${incoming.length} empfangen` });
    } catch {
      if (!closed) setState({ plansState: "AWDEV nicht erreichbar" });
    }
  });
  setState({ plans: [] });
  return () => { closed = true; timers.forEach(clearTimeout); };
}
