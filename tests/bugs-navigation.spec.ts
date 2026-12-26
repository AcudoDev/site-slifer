import { expect, test } from "@playwright/test";
import { typo } from "../src/scripts/texte";
import { surveiller } from "./outils";

test("un grand nombre ne se coupe pas en fin de ligne", () => {
  expect(typo("1 500 000 €")).toBe("1\u202f500\u202f000\u00a0€");
  expect(typo("de 2 500 € à 12 000 €")).toBe("de 2\u202f500\u00a0€ à 12\u202f000\u00a0€");
});

test("sur une connexion lente, le texte n'attend pas l'image", async ({ page }) => {
  const erreurs = surveiller(page);
  let lacher = () => {};
  const image = new Promise<void>((suite) => (lacher = suite));
  await page.route(/\/usine\/.*\.webp/, async (r) => {
    await image;
    await r.continue().catch(() => {});
  });
  await page.goto("/avocats/", { waitUntil: "commit" });
  await expect(page.locator(".heros .chapo")).toHaveCSS("opacity", "1", { timeout: 8000 });
  expect(await page.evaluate(() => document.readyState)).toBe("interactive");
  /* Un cas ouvert avant la fin du chargement ne se met en route qu'une fois, et entièrement. */
  await page.evaluate(() => document.querySelector<HTMLAnchorElement>("#cas a[href*='renvoi-faux']")!.click());
  await expect(page).toHaveURL(/renvoi-faux/);
  await expect(page.locator(".heros .chapo")).toHaveCSS("opacity", "1");
  lacher();
  await expect(page.locator("[data-selecteur]")).not.toHaveAttribute("hidden");
  await page.waitForTimeout(500);
  expect(erreurs).toEqual([]);
});

test("Retour puis Suivant : la page affichée est celle de l'adresse", async ({ page }) => {
  await page.goto("/avocats/");
  await page.evaluate(() => document.querySelector<HTMLAnchorElement>(".pied a[href='/confidentialite/']")!.click());
  await expect(page.locator("h1")).toHaveText("Confidentialité");
  await page.waitForTimeout(600);
  /* La page demandée par Retour tarde : le visiteur change d'avis avant qu'elle arrive. */
  await page.route(/\/avocats\/$/, async (r) => {
    await new Promise((suite) => setTimeout(suite, 1200));
    await r.continue().catch(() => {});
  });
  await page.evaluate(() => history.back());
  await page.waitForTimeout(200);
  await page.evaluate(() => history.forward());
  await page.waitForTimeout(2500);
  await expect(page).toHaveURL(/confidentialite/);
  await expect(page.locator("h1")).toHaveText("Confidentialité");
});
