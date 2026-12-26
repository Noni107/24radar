import type { Strip } from "./types.ts";

/** Ausstehende eigene Änderungen (null = gelöscht) über den Stand des Raums legen. */
export function applyOps(room: Strip[], ops: Map<string, Strip | null>): Strip[] {
  const out = new Map(room.map((s) => [s.callsign, s]));
  for (const [callsign, strip] of ops) strip ? out.set(callsign, strip) : out.delete(callsign);
  return [...out.values()];
}
