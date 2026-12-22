import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The reader is a static page. `public/data` holds the bundle that
// `frontier-reader build web/public/data` writes; it is copied into `dist` unchanged.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true, target: "es2022" },
  // The Argdown parser's package also holds its exports to Graphviz, HTML and highlighted source, which this page never calls.
  // Told that they do nothing by being loaded, the build leaves them out of the worker.
  worker: { format: "es", rolldownOptions: { treeshake: { moduleSideEffects: (id: string) => !/node_modules\/(@argdown|@hpcc-js|highlight\.js)\//.test(id) } } },
  server: { host: "127.0.0.1", strictPort: true },
});
