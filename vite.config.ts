import react from "@vitejs/plugin-react";
import electron from "vite-plugin-electron";
import rendererPlugin from "vite-plugin-electron-renderer";
import { defineConfig } from "vite";
import path from "node:path";

export default defineConfig({
  plugins: [
    react(),
    electron([
      {
        entry: "electron/main.ts",
        vite: {
          build: {
            outDir: "electron/dist",
            sourcemap: false,
          },
        },
      },
      {
        entry: "electron/preload.ts",
        onstart(options) {
          options.reload();
        },
        vite: {
          build: {
            outDir: "electron/dist",
            sourcemap: false,
          },
        },
      },
    ]),
    rendererPlugin(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "@shared": path.resolve(__dirname, "shared"),
    },
  },
  server: {
    port: 3000,
    strictPort: true,
  },
  clearScreen: false,
});
