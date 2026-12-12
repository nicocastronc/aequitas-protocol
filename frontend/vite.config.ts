import { resolve } from "node:path";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { nodePolyfills } from "vite-plugin-node-polyfills";

export default defineConfig(({ mode }) => {
  // Load env from both `frontend/` and the monorepo root (`../`) so judges can
  // supply BLOCKFROST_API_KEY or KOIOS_API_KEY in either `.env` location.
  const rootEnv = loadEnv(mode, resolve(__dirname, ".."), "");
  const localEnv = loadEnv(mode, __dirname, "");
  const merged = { ...rootEnv, ...localEnv };

  const network =
    merged.VITE_CARDANO_NETWORK || merged.CARDANO_NETWORK || "preprod";
  const blockfrostKey =
    merged.VITE_BLOCKFROST_API_KEY || merged.BLOCKFROST_API_KEY || "";
  const koiosKey = merged.VITE_KOIOS_API_KEY || merged.KOIOS_API_KEY || "";
  const demeterKey =
    merged.VITE_DEMETER_API_KEY || merged.DEMETER_API_KEY || "";
  const apiBase = merged.VITE_API_BASE_URL || "http://localhost:8090";

  return {
    resolve: {
      dedupe: ["@meshsdk/core", "@contracts-library/meshjs", "react", "react-dom"],
      alias: {
        "vite-plugin-node-polyfills/shims/buffer": resolve(
          __dirname,
          "node_modules/vite-plugin-node-polyfills/shims/buffer",
        ),
        "vite-plugin-node-polyfills/shims/global": resolve(
          __dirname,
          "node_modules/vite-plugin-node-polyfills/shims/global",
        ),
        "vite-plugin-node-polyfills/shims/process": resolve(
          __dirname,
          "node_modules/vite-plugin-node-polyfills/shims/process",
        ),
      },
    },
    plugins: [
      {
        // Breaks circular CJS require in @harmoniclabs/cbor (`CborString` -> `Cbor` -> `SubCborRef extends CborString`)
        // which causes `Class extends value undefined` in Rollup production builds.
        name: "fix-harmoniclabs-cbor-cycle",
        enforce: "pre",
        transform(code, id) {
          if (
            id.replace(/\\/g, "/").endsWith("@harmoniclabs/cbor/dist/CborString/index.js") &&
            code.includes('var Cbor_1 = require("../Cbor/index.js");')
          ) {
            return code
              .replace('var Cbor_1 = require("../Cbor/index.js");', "")
              .replace(
                "Cbor_1.Cbor.encode(jsonCbor)",
                'require("../Cbor/index.js").Cbor.encode(jsonCbor)',
              );
          }
          return null;
        },
      },
      react(),
      nodePolyfills({
        include: ["buffer", "crypto", "stream", "util", "events", "process"],
        globals: {
          Buffer: true,
          global: true,
          process: true,
        },
      }),
    ],
    define: {
      __AEQUITAS_DEFAULT_NETWORK__: JSON.stringify(network),
      __AEQUITAS_BLOCKFROST_KEY__: JSON.stringify(blockfrostKey),
      __AEQUITAS_KOIOS_KEY__: JSON.stringify(koiosKey),
      __AEQUITAS_DEMETER_KEY__: JSON.stringify(demeterKey),
      __AEQUITAS_API_BASE__: JSON.stringify(apiBase),
    },
    optimizeDeps: {
      include: ["scalus"],
    },
    server: {
      port: 5173,
      strictPort: false,
      proxy: {
        "/api/koios": {
          target: "https://preprod.koios.rest/api/v1",
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/koios/, ""),
        },
      },
      fs: {
        allow: [resolve(__dirname, "..")],
      },
    },
    build: {
      target: "es2022",
      commonjsOptions: {
        strictRequires: true,
        transformMixedEsModules: true,
      },
    },
  };
});
