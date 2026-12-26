import { defineConfig, fontProviders } from "astro/config";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://www.slifer.fr",
  trailingSlash: "always",
  compressHTML: true,
  integrations: [sitemap()],
  prefetch: { prefetchAll: false, defaultStrategy: "hover" },
  /* Sans cette liste, la feuille de style livrée réunit « text-decoration » et son épaisseur : Safari 18 à 26.1 ignore alors le soulignement. */
  vite: { build: { cssTarget: ["chrome111", "edge111", "firefox114", "safari16.4", "ios16.4"] } },
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Mona Sans",
      cssVariable: "--police",
      fallbacks: ["system-ui", "sans-serif"],
      options: {
        variants: [
          {
            src: ["./node_modules/@fontsource-variable/mona-sans/files/mona-sans-latin-standard-normal.woff2"],
            weight: "200 900",
            stretch: "75% 125%",
            style: "normal",
          },
        ],
      },
    },
  ],
});
