import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import electron from "vite-plugin-electron";
import rendererPlugin from "vite-plugin-electron-renderer";
import { defineConfig, loadEnv } from "vite";
import { createMarketApi } from "./electron/system/market-api";
import path from "node:path"

const root = fileURLToPath(new URL(".", import.meta.url));

const sharedAlias = {
  '@': path.resolve(import.meta.dirname, 'src'),
  '@shared': path.resolve(import.meta.dirname, 'shared'),
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, ["APCA_", "SIGNAL_DESK_"]);
  const marketApi = createMarketApi({ key: env.APCA_API_KEY_ID, secret: env.APCA_API_SECRET_KEY });
  return {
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
              sourcemap: false
            }
          },
        },
      ]),
      rendererPlugin(),
      {
        name: "signal-desk-market-api",
        configureServer(server) { server.middlewares.use(marketApi); },
        configurePreviewServer(server) { server.middlewares.use(marketApi); }
      }
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
        '@shared': path.resolve(__dirname, 'shared'),
      },
    },
    server: {
      port: 3000,
      strictPort: true
    },
    clearScreen: false,
  };
});
