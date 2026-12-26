import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

// Lokal übernimmt Vite die Rolle der Netlify-Funktion.
const target = process.env.DATA_URL ?? "https://24data.ptfs.app";
const route = (path: string) => ({ target, changeOrigin: true, rewrite: () => path, configure: (p: any) => p.on("proxyReq", (r: any) => r.removeHeader("origin")) });

export default defineConfig({
  root: "src/web",
  plugins: [react(), tailwind()],
  build: { outDir: "../../dist", emptyOutDir: true },
  server: {
    port: 5173,
    proxy: {
      "^/api/acft$": route("/acft-data"),
      "^/api/acft-event$": route("/acft-data/event"),
      "^/api/controllers$": route("/controllers"),
      "^/api/atis$": route("/atis"),
    },
  },
});
