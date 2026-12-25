import { defineConfig, devices } from "@playwright/test";

/* DIRECTION=usine contrôle la seconde direction artistique, construite dans dist-usine. */
const usine = process.env.DIRECTION === "usine";
const adresse = `http://localhost:${usine ? 4397 : 4398}`;
/* Le navigateur sans fenêtre de Playwright, le même que sur GitHub : il révèle des lenteurs que Chrome complet ne montre pas. */
const lancement = {
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
};

export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 3,
  reporter: [["list"]],
  use: { baseURL: adresse, launchOptions: lancement, screenshot: "only-on-failure" },
  webServer: {
    command: `npx astro preview --ignore-lock --port ${usine ? "4397 --outDir dist-usine" : "4398"}`,
    url: adresse,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: "ordinateur", use: { viewport: { width: 1440, height: 900 } } },
    { name: "telephone", use: { ...devices["Pixel 7"], launchOptions: lancement } },
  ],
});
