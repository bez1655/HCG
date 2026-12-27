import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "path";
import { defineConfig } from "vite";
import { standaloneStartupCss, standaloneStartupHtml } from "./src/config/standaloneStartupHtml";

export default defineConfig(({ mode }) => {
  return {
    plugins: [
      {
        name: "hcg-standalone-startup",
        enforce: "pre",
        transform(code, id) {
          if (
            mode === "standalone" &&
            id.split("?")[0] === path.resolve(__dirname, "src/index.css")
          ) {
            return { code: standaloneStartupCss(code, mode), map: null };
          }
        },
        transformIndexHtml: {
          order: "pre",
          handler: (html) => standaloneStartupHtml(html, mode),
        },
      },
      react(),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "."),
      },
    },
    build: {
      // Split vendor code into cacheable chunks so a UI change does not force
      // clients to re-download React/motion on every deploy.
      rollupOptions: {
        output: {
          manualChunks: {
            react: ["react", "react-dom"],
            motion: ["motion"],
            socket: ["socket.io-client"],
          },
        },
      },
      chunkSizeWarningLimit: 700,
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== "true",
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === "true" ? null : {},
    },
  };
});
