import { expect, test, type Page, type Route } from "@playwright/test";

/* Aucun message ne part : le service d'envoi est toujours remplacé. */
const SERVICE = "https://api.emailjs.com/**";
const TACHE = "Renommer les pièces reçues chaque lundi.";

const bouton = (page: Page) => page.locator("[data-contact] button[type=submit]");
const reponse = (page: Page) => page.locator("[data-reponse]");

async function remplir(page: Page, chemin = "/avocats/") {
  await page.goto(chemin);
  await page.locator("#nom").fill("Camille Essai");
  await page.locator("#email").fill("camille@example.com");
  await page.locator("#tache").fill(TACHE);
}
/** Le formulaire tient pour un robot un envoi fait dans les trois secondes qui suivent l'arrivée. */
const patienter = (page: Page) => page.waitForFunction(() => performance.now() > 3100);
/** Un lien du pied de page, suivi sans recharger. */
const suivre = async (page: Page, chemin: string) => {
  await page.evaluate((c) => document.querySelector<HTMLAnchorElement>(`.pied a[href='${c}'], .bande a[href='${c}'], .menu a[href='${c}']`)!.click(), chemin);
  await page.waitForURL(`**${chemin}`);
};
/** Le service répond quand on le décide. */
async function retenir(page: Page) {
  const envois: Route[] = [];
  await page.route(SERVICE, (r) => void envois.push(r));
  return { envois, repondre: (status: number) => envois[0]!.fulfill({ status, body: status === 200 ? "OK" : "KO" }) };
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("un envoi sans réponse finit par rendre la main", async ({ page }) => {
  await page.clock.install();
  const { envois } = await retenir(page);
  await remplir(page);
  await page.clock.fastForward(3100);
  await bouton(page).click();
  await expect(reponse(page)).toContainText("Envoi en cours");
  await expect.poll(() => envois.length).toBe(1);
  await page.clock.fastForward(60_000);
  await expect(reponse(page).locator("a")).toHaveAttribute("href", /^mailto:/);
  await expect(bouton(page)).toBeEnabled();
  await expect(page.locator("#tache")).toHaveValue(TACHE);
});
