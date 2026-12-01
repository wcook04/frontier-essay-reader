import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The reader is a static page. `public/data` holds the bundle that
// `frontier-reader build web/public/data` writes; it is copied into `dist` unchanged.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true, target: "es2022" },
  server: { host: "127.0.0.1", strictPort: true },
});
