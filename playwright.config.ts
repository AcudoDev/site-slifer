import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

const chromium = "/opt/pw-browsers/chromium";
const lancement = {
  ...(existsSync(chromium) ? { executablePath: chromium } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
};

export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 3,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:4398", launchOptions: lancement, screenshot: "only-on-failure" },
  webServer: {
    command: "npx astro preview --port 4398 --ignore-lock",
    url: "http://localhost:4398",
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: "ordinateur", use: { viewport: { width: 1440, height: 900 } } },
    { name: "telephone", use: { ...devices["Pixel 7"], launchOptions: lancement } },
  ],
});
