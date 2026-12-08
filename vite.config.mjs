import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { createMarketApi } from "./market-api.mjs";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, ["APCA_", "SIGNAL_DESK_"]);
  const service = {
    host: "127.0.0.1",
    port: Number(env.SIGNAL_DESK_PORT || 8765),
    strictPort: true
  };
  const marketApi = createMarketApi({ key: env.APCA_API_KEY_ID, secret: env.APCA_API_SECRET_KEY });
  return {
    plugins: [
      react(),
      {
        name: "signal-desk-market-api",
        configureServer(server) { server.middlewares.use(marketApi); },
        configurePreviewServer(server) { server.middlewares.use(marketApi); }
      }
    ],
    server: service,
    preview: service
  };
});
