import { expect, test, type Page } from "@playwright/test";
import { estimer } from "../src/scripts/estimateur";
import { typo } from "../src/scripts/texte";
import { commun, confidentialite, surveiller } from "./outils";

/** Distance entre le haut de l'écran et une section. */
const haut = (page: Page, section: string) => page.evaluate((s) => document.querySelector(s)!.getBoundingClientRect().top, section);
const clic = (page: Page, lien: string) => page.evaluate((l) => document.querySelector<HTMLAnchorElement>(l)!.click(), lien);

test("un grand nombre ne se coupe pas en fin de ligne", () => {
  expect(typo("1 500 000 €")).toBe("1\u202f500\u202f000\u00a0€");
  expect(typo("de 2 500 € à 12 000 €")).toBe("de 2\u202f500\u00a0€ à 12\u202f000\u00a0€");
});

test("l'estimateur calcule juste et ne se contredit pas", () => {
  const reperes = {
    semaineDeTravail: 35,
    premiereAnnee: 5500,
    suivantes: 3000,
    equivalent: "{semaines}, {montant}",
    tropPetit: "trop petit",
    aEtudier: "à étudier",
    prioritaire: "prioritaire",
    seuil: "{relecture} au lieu de {minutes}",
    seuilEnsuite: "puis {ensuite}",
    seuilTardif: "seulement ensuite, {ensuite}",
  };
  const calculer = (fois: number, minutes: number, heure: number) => estimer(fois, minutes, heure, reperes);
  expect(calculer(920, 15, 35)).toEqual({ heures: 230, equivalent: "environ 7 semaines, 8 050 €".replace("8 050 €", "8\u202f050\u00a0€"), seuil: "4 minutes au lieu de 15 puis 9 minutes", avis: "à étudier" });
  expect(calculer(920, 15, 90).avis).toBe("prioritaire");
  /* La première année coûte plus qu'elle ne rapporte : seules les suivantes ont un seuil. */
  expect(calculer(152, 15, 100)).toMatchObject({ heures: 38, avis: "trop petit", seuil: "seulement ensuite, 3 minutes" });
  /* Elle se rembourse tout juste : ni seuil à tenir, ni annonce qu'elle ne se rembourse pas. */
  expect(calculer(9200, 2, 35)).toMatchObject({ avis: "à étudier", seuil: "" });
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
  await clic(page, "#cas a[href*='renvoi-faux']");
  await expect(page).toHaveURL(/renvoi-faux/);
  await expect(page.locator(".heros .chapo")).toHaveCSS("opacity", "1");
  lacher();
  await expect(page.locator("[data-selecteur]")).not.toHaveAttribute("hidden");
  await page.waitForTimeout(500);
  expect(erreurs).toEqual([]);
});

test("Retour puis Suivant : la page affichée est celle de l'adresse", async ({ page }) => {
  await page.goto("/avocats/");
  await clic(page, ".pied a[href='/confidentialite/']");
  await expect(page.locator("h1")).toHaveText(confidentialite);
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
  await expect(page.locator("h1")).toHaveText(confidentialite);
});

test("d'une page à l'autre avec la 3D, on arrive et on revient au bon endroit", async ({ page, viewport }) => {
  test.slow();
  await page.setViewportSize({ width: Math.min(viewport!.width, 1000), height: 560 });
  /* Comme dans Safari, qui ne rattrape pas de lui-même un changement de hauteur. */
  await page.addInitScript(() => {
    const feuille = new CSSStyleSheet();
    feuille.replaceSync("html { overflow-anchor: none }");
    if (location.search.includes("safari")) document.adoptedStyleSheets = [feuille];
  });
  for (const ancrage of ["", "&safari"]) {
    await page.goto(`/syndics-de-copropriete/?forcer3d&photo${ancrage}`);
    await expect(page.locator("html")).toHaveClass(/univers/, { timeout: 30_000 });
    await page.evaluate(() => scrollTo({ top: document.querySelector("#contact")!.getBoundingClientRect().top + scrollY - 100, behavior: "instant" }));
    await clic(page, "a[href='/methode-et-prix/#engagements']");
    /* Sans carte graphique, le navigateur attend la fin de l'image 3D avant de suivre le lien : six secondes sur une machine chargée. */
    await expect(page).toHaveURL(/#engagements$/, { timeout: 30_000 });
    await page.waitForTimeout(800);
    expect(Math.abs(await haut(page, "#engagements")), `arrivée${ancrage}`).toBeLessThan(40);
    await page.goBack();
    await expect(page).toHaveURL(/syndics/);
    await page.waitForTimeout(800);
    expect(Math.abs((await haut(page, "#contact")) - 100), `retour${ancrage}`).toBeLessThan(40);
  }
});

/** La carte graphique ne finit sa première image qu'une fois `window.finie` posé. */
const retenirLaScene = () => {
  const lire = WebGL2RenderingContext.prototype.getSyncParameter;
  WebGL2RenderingContext.prototype.getSyncParameter = function (repere: WebGLSync, nom: number) {
    return nom === this.SYNC_STATUS && !(window as any).finie ? this.UNSIGNALED : lire.call(this, repere, nom);
  };
};

test("changer de page avant la première image 3D garde l'image fixe", async ({ page, viewport }) => {
  await page.setViewportSize({ width: Math.min(viewport!.width, 420), height: 560 });
  await page.addInitScript(retenirLaScene);
  await page.goto("/?forcer3d");
  await page.waitForFunction(() => (window as any).__slifer.univers, null, { timeout: 30_000 });
  await clic(page, "[data-choix] a");
  await expect(page).toHaveURL(/experts-comptables/);
  await page.waitForTimeout(600);
  await expect(page.locator("html")).not.toHaveClass(/univers/);
  await page.evaluate(() => ((window as any).finie = true));
  await expect(page.locator("html")).toHaveClass(/univers/, { timeout: 30_000 });
});

test("l'arrivée de la 3D pendant un trajet n'en change pas l'arrivée", async ({ page, viewport }) => {
  await page.setViewportSize({ width: Math.min(viewport!.width, 900), height: 300 });
  await page.addInitScript(retenirLaScene);
  await page.goto("/avocats/?forcer3d");
  await page.waitForFunction(() => (window as any).__slifer.univers, null, { timeout: 30_000 });
  await page.waitForTimeout(1500);
  /* Le visiteur clique, et la scène arrive pendant qu'il traverse la page. */
  await page.evaluate(() => {
    document.querySelector<HTMLAnchorElement>(".heros a[href='#cas']")!.click();
    setTimeout(() => ((window as any).finie = true), 250);
  });
  await expect(page.locator("html")).toHaveClass(/univers/, { timeout: 30_000 });
  await page.waitForTimeout(4500);
  expect(Math.abs(await haut(page, "#cas"))).toBeLessThan(20);
});

test("sur un appareil qui se fige un instant, un trajet va quand même jusqu'à sa section", async ({ page, viewport }) => {
  await page.setViewportSize({ width: Math.min(viewport!.width, 900), height: 300 });
  await page.addInitScript(retenirLaScene);
  await page.goto("/avocats/?forcer3d");
  await page.waitForFunction(() => (window as any).__slifer.univers, null, { timeout: 30_000 });
  await page.waitForTimeout(1500);
  /* L'appareil ne répond plus assez longtemps pour que la durée prévue du trajet soit passée, et la scène arrive au réveil. */
  await page.evaluate(() => {
    document.querySelector<HTMLAnchorElement>(".heros a[href='#cas']")!.click();
    setTimeout(() => {
      (window as any).finie = true;
      const reveil = performance.now() + 3500;
      while (performance.now() < reveil);
    }, 500);
  });
  await expect(page.locator("html")).toHaveClass(/univers/, { timeout: 30_000 });
  await page.waitForTimeout(4500);
  expect(Math.abs(await haut(page, "#cas"))).toBeLessThan(20);
});

test("un cas rouvert par Retour ou rechargé se retrouve à l'endroit quitté", async ({ page }) => {
  await page.goto("/avocats/renvoi-faux/");
  await expect(page.locator("[data-selecteur]")).not.toHaveAttribute("hidden");
  const suite = "main a[href='/avocats/pieces-numerotees/']";
  await page.evaluate((s) => scrollTo({ top: document.querySelector(s)!.getBoundingClientRect().top + scrollY - 200, behavior: "instant" }), suite);
  await page.waitForTimeout(300);
  await clic(page, suite);
  await expect(page).toHaveURL(/pieces-numerotees/);
  await page.waitForTimeout(800);
  await page.goBack();
  await expect(page).toHaveURL(/renvoi-faux/);
  await page.waitForTimeout(1000);
  expect(Math.abs((await haut(page, suite)) - 200), "retour").toBeLessThan(40);
  await page.reload();
  await page.waitForTimeout(1000);
  expect(Math.abs((await haut(page, suite)) - 200), "rechargement").toBeLessThan(40);
});

test("dans une fenêtre basse, le menu défile et la page derrière ne bouge pas", async ({ page }) => {
  /* Un ordinateur zoomé à 200 %. */
  await page.setViewportSize({ width: 720, height: 420 });
  await page.goto("/avocats/");
  await page.locator(".entete .ouvrir").click();
  await page.mouse.move(300, 200);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(80);
  }
  await expect(page.locator("#menu").getByRole("link", { name: commun.bouton })).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("#menu")).toBeHidden();
  await page.mouse.wheel(0, 200);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
});

test("au clavier, sortir du menu le ferme", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/avocats/");
  const menu = page.locator("#menu");
  await page.locator(".entete .ouvrir").focus();
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await menu.locator("a").last().focus();
  await expect(menu).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(menu).toBeHidden();
  const foyer = page.locator(":focus");
  await expect(foyer).toBeInViewport();
  expect(await foyer.evaluate((e) => !!e.closest("main"))).toBe(true);
});

test("la molette fait défiler un long message dans son champ", async ({ page, viewport }) => {
  test.skip(viewport!.width < 900, "la molette est celle de l'ordinateur");
  await page.goto("/avocats/");
  const champ = page.locator("#tache");
  await champ.fill(Array.from({ length: 40 }, (_, i) => `ligne ${i + 1}`).join("\n"));
  await champ.evaluate((e) => {
    e.scrollIntoView({ block: "center", behavior: "instant" });
    e.scrollTop = 0;
  });
  await page.waitForTimeout(500);
  const avant = await page.evaluate(() => scrollY);
  await champ.hover();
  await page.mouse.wheel(0, 120);
  await expect.poll(() => champ.evaluate((e) => e.scrollTop)).toBeGreaterThan(50);
  expect(await page.evaluate(() => scrollY)).toBe(avant);
});

test("la liste des métiers tient dans un téléphone étroit", async ({ page }) => {
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 640 });
    await page.goto("/avocats/");
    await page.locator(".heros button[popovertarget]").click();
    await expect(page.locator("#metiers-choix")).toBeVisible();
    const droite = await page.locator("#metiers-choix a").evaluateAll((liens) =>
      Math.max(
        ...liens.map((a) => {
          const zone = document.createRange();
          zone.selectNodeContents(a);
          return zone.getBoundingClientRect().right;
        }),
      ),
    );
    expect(droite, `${width} px`).toBeLessThanOrEqual(width - 12);
  }
});

test("sur une tablette, le bouton du bas ne couvre pas l'élément atteint au clavier", async ({ page }) => {
  await page.setViewportSize({ width: 860, height: 700 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/avocats/");
  const lien = page.locator("main a[href='/methode-et-prix/#engagements']");
  const barre = page.locator(".entete .appel");
  await lien.evaluate((a) => scrollBy({ top: a.getBoundingClientRect().top - innerHeight + 40, behavior: "instant" }));
  await expect(barre).toBeVisible();
  await lien.focus();
  await page.waitForTimeout(300);
  const [bas, haut] = [(await lien.boundingBox())!, (await barre.boundingBox())!];
  expect(bas.y + bas.height).toBeLessThanOrEqual(haut.y);
});

test("sur un téléphone sans menu « popover », les boutons mènent toujours à leur section", async ({ page }) => {
  /* Comme sur un iPhone arrêté à iOS 16 : ni la propriété, ni le sélecteur. */
  await page.addInitScript(() => {
    delete (HTMLElement.prototype as { popover?: unknown }).popover;
    const lire = Document.prototype.querySelectorAll;
    Document.prototype.querySelectorAll = function (this: Document, s: string) {
      if (s.includes(":popover-open")) throw new DOMException("sélecteur inconnu", "SyntaxError");
      return lire.call(this, s);
    } as typeof lire;
  });
  const erreurs = surveiller(page);
  await page.goto("/avocats/");
  await page.locator(".heros a[href='#contact']").click();
  await expect(page.locator("#contact .titre").first()).toBeInViewport({ timeout: 10_000 });
  expect(erreurs).toEqual([]);
});

test("la page des prix s'imprime en entier", async ({ page }) => {
  await page.goto("/methode-et-prix/");
  await page.waitForTimeout(500);
  await page.emulateMedia({ media: "print" });
  const manquants = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("main .suit, main .revele .mot > span")]
        .filter((e) => getComputedStyle(e).opacity !== "1" || getComputedStyle(e).transform !== "none")
        .map((e) => e.textContent!.trim().slice(0, 30)),
    );
  await expect.poll(manquants).toEqual([]);
  await expect(page.locator(".evitement")).toBeHidden();
  await expect(page.locator(".entete")).toBeHidden();
});

test("avec la 3D, une adresse qui vise une section et une page rechargée mènent au bon endroit", async ({ page }) => {
  test.slow();
  const cas = "/syndics-de-copropriete/assemblee-generale/";
  await page.goto(`${cas}?forcer3d#suite`);
  await expect(page.locator("html")).toHaveClass(/univers/, { timeout: 30_000 });
  await expect(page.locator("[data-selecteur]")).not.toHaveAttribute("hidden");
  await page.waitForTimeout(800);
  expect(Math.abs(await haut(page, "#suite")), "adresse").toBeLessThan(20);
  await page.evaluate(() => scrollBy({ top: -120, behavior: "instant" }));
  await page.waitForTimeout(500);
  const quitte = await haut(page, "#suite");
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/univers/, { timeout: 30_000 });
  await page.waitForTimeout(800);
  expect(Math.abs((await haut(page, "#suite")) - quitte), "rechargement").toBeLessThan(20);
});

test("le réglage « moins d'animations » recharge la page s'il change, pas s'il vacille au départ", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const lire = window.matchMedia;
    const suivis: MediaQueryList[] = ((window as any).suivis = []);
    window.matchMedia = (question) => {
      const suivi = lire.call(window, question);
      if (question.includes("reduced-motion")) suivis.push(suivi);
      return suivi;
    };
  });
  await page.goto("/mentions-legales/");
  const marque = () => page.evaluate(() => !!(window as any).marque).catch(() => null);
  /* Au départ d'une page, le navigateur annonce un changement déjà passé : recharger ramenait le visiteur sur la page qu'il quittait. */
  const annonces = await page.evaluate(() => {
    (window as any).marque = true;
    const suivis: MediaQueryList[] = (window as any).suivis;
    suivis.forEach((s) => s.dispatchEvent(new Event("change")));
    return suivis.length;
  });
  expect(annonces).toBeGreaterThan(0);
  await page.waitForTimeout(1000);
  expect(await marque()).toBe(true);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(marque).toBe(false);
});

test("le bouton Retour ramène à l'endroit quitté, pas au début de la section", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/avocats/");
  await page.locator(".heros a[href='#cas']").click();
  await expect(page).toHaveURL(/#cas$/);
  /* Le visiteur poursuit sa lecture, une section plus bas. */
  await page.locator("#estimation").evaluate((s) => scrollTo({ top: s.getBoundingClientRect().top + scrollY + 200, behavior: "instant" }));
  const quitte = await page.evaluate(() => scrollY);
  await clic(page, "#estimation [data-joindre]");
  await expect(page).toHaveURL(/#contact$/);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(quitte + 300);
  await page.goBack();
  await expect(page).toHaveURL(/#cas$/);
  await expect.poll(async () => Math.abs((await page.evaluate(() => scrollY)) - quitte)).toBeLessThan(5);
  await page.goForward();
  await expect(page).toHaveURL(/#contact$/);
  await expect.poll(async () => Math.abs(await haut(page, "#contact"))).toBeLessThan(20);
});
