import { defineConfig, devices } from "@playwright/test";

/** PORT : pour contrôler deux copies du dépôt en même temps. */
const port = process.env.PORT ?? "4398";
const adresse = `http://localhost:${port}`;
/* Le navigateur sans fenêtre de Playwright, le même que sur GitHub : il révèle des lenteurs que Chrome complet ne montre pas. */
const lancement = {
  /** NAVIGATEUR : un autre programme, pour mesurer les textes comme sur GitHub (AGENTS.md). */
  executablePath: process.env.NAVIGATEUR,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
};

/* GitHub calcule la 3D environ trois fois plus lentement : les mêmes essais, avec trois fois plus de temps. */
const patience = process.env.CI ? 3 : 1;

export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  timeout: 45_000 * patience,
  expect: { timeout: 5_000 * patience },
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 3,
  reporter: [["list"]],
  use: { baseURL: adresse, launchOptions: lancement, screenshot: "only-on-failure" },
  webServer: {
    command: `npx astro preview --ignore-lock --port ${port}`,
    url: adresse,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: "ordinateur", use: { viewport: { width: 1440, height: 900 } } },
    { name: "telephone", use: { ...devices["Pixel 7"], launchOptions: lancement } },
  ],
});
