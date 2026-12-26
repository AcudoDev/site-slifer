import { defineConfig, fontProviders } from "astro/config";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://www.slifer.fr",
  trailingSlash: "always",
  compressHTML: true,
  integrations: [sitemap()],
  prefetch: { prefetchAll: false, defaultStrategy: "hover" },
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
