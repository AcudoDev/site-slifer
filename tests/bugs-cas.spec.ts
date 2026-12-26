import { expect, test, type Page } from "@playwright/test";
import { cas } from "./outils";

/* Le script est commun aux dix cas : un seul suffit ici. */
const chemin = cas[0]!;
const liseuse = "[data-liseuse]";
const lancer = (page: Page) => page.locator("[data-lancer]");

test.beforeEach(({ context }) => context.route("https://api.emailjs.com/**", (r) => r.abort()));

const ouvrir = async (page: Page) => {
  await page.goto(chemin);
  await expect(page.locator("[data-lancer], [data-revoir]").filter({ visible: true })).toHaveCount(1);
};
/** Une étape du bac, choisie par la hauteur défilée. */
const etape = async (page: Page, n: number) => {
  await page.evaluate((k) => {
    const section = document.querySelector<HTMLElement>("[data-bac]")!;
    const course = section.offsetHeight - section.querySelector<HTMLElement>(".cadre")!.offsetHeight;
    scrollTo({ top: section.getBoundingClientRect().top + scrollY + (course * k) / (section.querySelectorAll("[data-cran]").length - 1), behavior: "instant" });
  }, n);
  await expect(page.locator("[data-bac]")).toHaveAttribute("data-etape", String(n));
};
/** Le film tourne : le bouton propose la pause. */
const filmer = async (page: Page) => {
  await etape(page, 0);
  await lancer(page).click();
  await expect(lancer(page)).toHaveText((await lancer(page).getAttribute("data-pause"))!);
};
const haut = (page: Page, cible: string) => page.locator(cible).evaluate((e) => Math.abs(e.getBoundingClientRect().top) < innerHeight / 2);
/** La section est là et la page ne bouge plus. */
const arriver = (page: Page, cible: string) =>
  expect
    .poll(async () => {
      const y = await page.evaluate(() => scrollY);
      await page.waitForTimeout(200);
      return (await page.evaluate(() => scrollY)) === y && (await haut(page, cible));
    }, { timeout: 10_000 })
    .toBe(true);

test("pendant le film, un lien vers une section y mène et y reste", async ({ page }) => {
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await ouvrir(page);
  await filmer(page);
  await page.locator('header a[href$="#contact"]').filter({ visible: true }).first().click();
  await arriver(page, "#contact");
  /* Plus que la pause la plus longue entre deux étapes. */
  await page.waitForTimeout(3000);
  expect(await haut(page, "#contact")).toBe(true);
  expect(erreurs).toEqual([]);
});

test("pendant le film, la barre de défilement emmène où l'on veut", async ({ page }) => {
  await ouvrir(page);
  await filmer(page);
  /* Aucun geste reconnu : ni molette, ni doigt, ni touche. */
  await page.evaluate(() => document.querySelector("#contact")!.scrollIntoView({ behavior: "instant" }));
  await page.waitForTimeout(3000);
  expect(await haut(page, "#contact")).toBe(true);
});
