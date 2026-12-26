import { expect, test, type Page } from "@playwright/test";
import { surveiller } from "./outils";

/* Le moteur 3D dans les situations rares : changement de page pendant un chargement, panne de la carte graphique, connexion lente. */

test.beforeEach(async ({ page, viewport }) => {
  /* Fenêtre réduite : sans carte graphique, une grande image prend plusieurs secondes. */
  await page.setViewportSize({ width: Math.min(viewport!.width, 420), height: 560 });
});

const avecScene = (page: Page) => expect(page.locator("html")).toHaveClass(/univers/, { timeout: 30_000 });

/** Change de page sans recharger, comme un clic sur un lien du site. */
async function aller(page: Page, chemin: string) {
  await page.evaluate((c) => {
    const lien = Object.assign(document.createElement("a"), { href: c });
    document.body.append(lien);
    lien.click();
    lien.remove();
  }, chemin);
  await expect(page).toHaveURL(new RegExp(`${chemin}$`));
}

test("quitter un cas pendant son chargement ne laisse pas de scène fantôme", async ({ page }) => {
  const erreurs = surveiller(page);
  await page.route(/_astro\/(releve-manquant|doublon)\./, async (r) => {
    await new Promise((suite) => setTimeout(suite, r.request().url().includes("releve") ? 800 : 2500));
    await r.continue();
  });
  await page.goto("/?forcer3d");
  await avecScene(page);
  await aller(page, "/experts-comptables/releve-manquant/");
  await aller(page, "/experts-comptables/doublon/");
  const scenes = () =>
    page.evaluate(() => {
      const u = (window as any).__slifer.univers;
      const posees = u.decor.monde.children.filter((o: any) => o.isGroup && o.visible);
      return { pose: !!u.cas?.pose, visibles: posees.length };
    });
  await expect.poll(scenes, { timeout: 20_000 }).toEqual({ pose: true, visibles: 1 });
  await aller(page, "/avocats/");
  await expect.poll(scenes).toEqual({ pose: false, visibles: 0 });
  expect(erreurs).toEqual([]);
});
