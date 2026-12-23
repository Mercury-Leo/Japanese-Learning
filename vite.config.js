import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/* The build's own version number, so the app can tell a returning device that it
   is running something newer than last time. package.json rather than the commit
   SHA on purpose: every push to main deploys, and a README fix is not news. */
const { version } = JSON.parse(readFileSync("./package.json", "utf8"));

/* The oldest browsers the build is written down for. Vite raises its own default
   with each major version — 8 would have asked for Safari 16.4 — and an app that
   lives on phones should not drop one because a build tool moved. */
const TARGET = ["es2020", "chrome87", "edge88", "firefox78", "safari14"];

/* Relative base so the build works at a domain root (*.pages.dev, Netlify) and
   under a subpath (GitHub Pages project sites) without a rebuild. */
export default defineConfig({
  base: "./",
  build: { target: TARGET },
  plugins: [react()],
  define: { __VERSION__: JSON.stringify(version) },
});
