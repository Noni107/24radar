// Zwischenspeichernder Zugriff auf 24data (Browser dürfen dort wegen CORS nicht direkt anfragen).
// Netlifys CDN hält jede Antwort kurz vor, egal wie viele Nutzer fragen -> Rate-Limits bleiben eingehalten.
const ROUTES = {
  "/api/acft": ["/acft-data", 3],
  "/api/acft-event": ["/acft-data/event", 3],
  "/api/controllers": ["/controllers", 6],
  "/api/atis": ["/atis", 15],
};

export default async (req) => {
  const route = ROUTES[new URL(req.url).pathname];
  if (!route || req.method !== "GET") return new Response("Not found", { status: 404 });
  const [path, ttl] = route;
  try {
    const res = await fetch("https://24data.ptfs.app" + path, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`24data HTTP ${res.status}`);
    return new Response(await res.text(), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=0, must-revalidate",
        "Netlify-CDN-Cache-Control": `public, durable, max-age=${ttl}, stale-while-revalidate=${ttl}`,
        "X-Fetched-At": String(Date.now()),
      },
    });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 502, headers: { "Cache-Control": "no-store", "Netlify-CDN-Cache-Control": `public, max-age=${ttl}` } });
  }
};

export const config = { path: Object.keys(ROUTES) };
