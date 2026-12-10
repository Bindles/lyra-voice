import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** Allow a subpath build (`VITE_BASE=docs`) without editing the app. */
function normalizeBase(raw: string | undefined): string {
  if (!raw || raw === "/") return "/";
  if (/^https?:\/\//.test(raw)) return raw.endsWith("/") ? raw : `${raw}/`;
  const withLeading = raw.startsWith("/") ? raw : `/${raw}`;
  return withLeading.endsWith("/") ? withLeading : `${withLeading}/`;
}

export default defineConfig({
  base: normalizeBase(process.env.VITE_BASE),
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5188,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 5188,
    strictPort: true,
  },
});
