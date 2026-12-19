import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The browser only ever talks to /api (proxied to the Express server).
// The OpenAI key lives in server/.env and never reaches the client.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { "/api": "http://localhost:4000" } },
});
