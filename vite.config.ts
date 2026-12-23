import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  root: projectRoot,
  plugins: [react()],

  // GitHub Pages Repository 名稱
  base: "/tarot2026/",

  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("@firebase/firestore") || id.includes("firebase/firestore")) return "vendor-firestore";
          if (id.includes("@firebase/") || id.includes("firebase/")) return "vendor-firebase-auth";
          if (id.includes("@fortawesome/")) return "vendor-icons";
          if (id.includes("react-dom") || id.includes("react/") || id.includes("scheduler")) return "vendor-react";
          return undefined;
        },
      },
    },
  },

  test: {
    environment: "jsdom",
    setupFiles: fileURLToPath(new URL("./src/test/setup.ts", import.meta.url)),
    exclude: ["_cleanup_backup/**", "node_modules/**", "dist/**"],
  },
});
