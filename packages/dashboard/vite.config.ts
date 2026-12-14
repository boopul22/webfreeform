import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Dashboard SPA (app.webfreeform.com). In dev, API calls are proxied to the Worker (Astro dev server),
// so the browser sees one origin and the session cookie stays first-party.
const WORKER_DEV = process.env.WORKER_DEV_URL ?? "http://localhost:4322";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": { target: WORKER_DEV, changeOrigin: false },
      "/submit": { target: WORKER_DEV, changeOrigin: false },
      "/mcp": { target: WORKER_DEV, changeOrigin: false },
      // MCP OAuth (src/server/oauth): with these, http://localhost:5173/mcp runs the whole sign-in on one origin.
      "/oauth": { target: WORKER_DEV, changeOrigin: false },
      "/.well-known/oauth-protected-resource": { target: WORKER_DEV, changeOrigin: false },
      "/.well-known/oauth-authorization-server": { target: WORKER_DEV, changeOrigin: false },
    },
  },
  // No public source maps: smaller deploys; the code is open source anyway.
  build: { outDir: "dist", sourcemap: false },
});
