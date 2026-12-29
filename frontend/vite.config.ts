import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import basicSsl from "@vitejs/plugin-basic-ssl";

/**
 * Emits .br (Brotli) and .gz (Gzip) pre-compressed sidecar files for static
 * text/bundle assets in dist/ while preserving uncompressed fallbacks.
 */
function precompressAssetsPlugin(): Plugin {
  const compressible = new Set([".js", ".css", ".html", ".svg", ".json"]);
  return {
    name: "exavya-precompress",
    apply: "build",
    closeBundle() {
      const distDir = path.resolve(process.cwd(), "dist");
      if (!fs.existsSync(distDir)) return;
      const walk = (dir: string): string[] =>
        fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
          const full = path.join(dir, entry.name);
          return entry.isDirectory() ? walk(full) : [full];
        });
      for (const file of walk(distDir)) {
        const ext = path.extname(file).toLowerCase();
        if (!compressible.has(ext)) continue;
        const buf = fs.readFileSync(file);
        if (buf.length < 1024) continue;
        fs.writeFileSync(`${file}.gz`, zlib.gzipSync(buf, { level: 9 }));
        fs.writeFileSync(`${file}.br`, zlib.brotliCompressSync(buf));
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), basicSsl(), precompressAssetsPlugin()],
  server: {
    host: true,
    port: 5173,
    allowedHosts: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
        ws: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom", "react-router-dom", "@tanstack/react-query"],
          "charts-vendor": ["recharts"],
          "genai-vendor": ["@google/genai"],
          "motion-vendor": ["gsap", "@gsap/react", "lenis"],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/tests/setup.ts",
    exclude: ["e2e/**", "node_modules/**"],
  },
});
