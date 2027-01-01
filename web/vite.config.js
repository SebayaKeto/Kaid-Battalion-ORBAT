import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `npm run build` writes the site into PocketBase's public folder, so
// PocketBase serves the site and the API from one address (port 8090).
export default defineConfig({
  plugins: [react()],
  build: { outDir: process.env.OUT_DIR || "../pocketbase/pb_public", emptyOutDir: true },
  server: {
    port: 5173,
    strictPort: true,
    // xfwd passes on who is really asking, so the admin lock still works through
    // the dev server. The dashboard isn't proxied: open http://127.0.0.1:8090/_/
    proxy: { "/api": { target: "http://127.0.0.1:8090", xfwd: true } },
  },
});
