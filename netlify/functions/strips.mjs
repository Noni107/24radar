// Geteilte Flight Strips je Server und Flughafen (Netlify Blobs). Ohne Login: jeder mit Zugriff auf die Seite kann ändern.
import { getStore } from "@netlify/blobs";

const ROOM = /^(main|event)-[A-Z]{4}$/;
const BAYS = ["PENDING", "CLEARED", "TAXI", "DEPARTURE", "AIRBORNE", "ARRIVAL", "DONE"];
const TEXT = { squawk: 4, clearedFl: 5, runway: 5, procedure: 20, note: 200, req: 4, reqAt: 16, stand: 8, climb: 8, clrd: 1, status: 4, owner: 12, handoff: 12, spd: 4, ctl: 1 };
const TTL = 6 * 3600_000;

/** Nimmt nur bekannte Felder in erlaubter Länge an. */
export function clean(s) {
  if (!s || typeof s.callsign !== "string" || !s.callsign || s.callsign.length > 40 || !BAYS.includes(s.bay) || !Number.isFinite(s.order)) return null;
  const out = { callsign: s.callsign, bay: s.bay, order: s.order };
  for (const [k, max] of Object.entries(TEXT)) out[k] = typeof s[k] === "string" ? s[k].slice(0, max) : "";
  return out;
}

export function merge(strips, set, remove, now) {
  const all = new Map(strips.filter((s) => now - s.at < TTL).map((s) => [s.callsign, s]));
  for (const raw of set) { const s = clean(raw); if (s) all.set(s.callsign, { ...s, at: now }); }
  for (const c of remove) all.delete(c);
  return [...all.values()].slice(-500);
}

const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export default async (req) => {
  const room = new URL(req.url).searchParams.get("room") ?? "";
  if (!ROOM.test(room)) return json({ error: "room" }, 400);
  const store = getStore({ name: "strips", consistency: "strong" });
  if (req.method === "GET") return json({ strips: (await store.get(room, { type: "json" }))?.strips ?? [] });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const text = await req.text();
  if (text.length > 40_000) return json({ error: "size" }, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json({ error: "json" }, 400); }
  if (!Array.isArray(body?.set) || !Array.isArray(body?.remove)) return json({ error: "shape" }, 400);
  // Bei gleichzeitigem Schreiben neu lesen und erneut zusammenführen.
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await store.getWithMetadata(room, { type: "json" });
    const strips = merge(current?.data?.strips ?? [], body.set, body.remove, Date.now());
    const { modified } = await store.setJSON(room, { strips }, current ? { onlyIfMatch: current.etag } : { onlyIfNew: true });
    if (modified) return json({ strips });
  }
  return json({ error: "busy" }, 503);
};
