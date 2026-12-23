import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));

/** SYS-08: Stamp dist/sw.js with a fresh build version on every production build */
function swVersionPlugin(): Plugin {
  return {
    name: "tarot2026-sw-version-stamp",
    apply: "build",
    closeBundle() {
      const swPath = path.resolve(projectRoot, "dist", "sw.js");
      if (!fs.existsSync(swPath)) return;
      const content = fs.readFileSync(swPath, "utf8");
      const version = Date.now().toString(36);
      fs.writeFileSync(swPath, content.replace(/__SW_BUILD_VERSION__/g, version), "utf8");
    },
  };
}

export default defineConfig({
  root: projectRoot,
  plugins: [react(), swVersionPlugin()],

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
