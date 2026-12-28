import { expect, test, type Page } from "@playwright/test";
import { cas, comparerPuce, lirePremierEcran } from "./outils";

for (const chemin of cas) {
  const bac = "[data-bac]";
  /** Une étape du bac, choisie par la hauteur défilée. */
  const etape = (page: Page, n: number) =>
    page.evaluate((k) => {
      const section = document.querySelector<HTMLElement>("[data-bac]")!;
      const course = section.offsetHeight - section.querySelector<HTMLElement>(".cadre")!.offsetHeight;
      scrollTo({ top: section.getBoundingClientRect().top + scrollY + (course * k) / (section.querySelectorAll("[data-cran]").length - 1), behavior: "instant" });
    }, n);

  const derniere = (page: Page) => page.locator(`${bac} [data-cran]`).count().then((n) => n - 1);

  test(`${chemin} : le texte du premier écran se lit devant la scène 3D`, async ({ page, viewport }) => {
    test.slow();
    await lirePremierEcran(page, viewport!.width, chemin);
  });

  test(`${chemin} : sans la 3D, le texte du premier écran se lit devant l'image`, async ({ page, viewport }) => {
    await lirePremierEcran(page, viewport!.width, chemin, false);
  });

  test(`${chemin} : la 3D s'affiche pareil sur une puce de téléphone`, async ({ page, viewport }) => {
    /* Dix images de la scène : près de 45 secondes sur une machine sans carte graphique. */
    test.slow();
    await comparerPuce(page, viewport!.width, chemin, [".heros", "#dossier", "#decision", ".passage", "#suite"]);
  });

  test(`${chemin} : le dossier tient dans l'écran à chaque étape`, async ({ page, viewport }) => {
    const tailles = viewport!.width < 800 ? [[390, 844], [360, 640], [360, 560]] : [[1440, 900], [1280, 640], [1024, 768]];
    for (const [width, height] of tailles) {
      await page.setViewportSize({ width: width!, height: height! });
      await page.goto(chemin);
      /* Le script est en place quand le bouton qui lance la ligne apparaît. */
      await expect(page.locator("[data-lancer], [data-revoir]").filter({ visible: true })).toHaveCount(1);
      const fin = await derniere(page);
      for (let n = 0; n <= fin; n++) {
        await etape(page, n);
        await expect(page.locator(bac)).toHaveAttribute("data-etape", String(n));
        const fautes = await page.evaluate(async () => {
          /* Chaque pièce est amenée tout de suite à sa place finale, une transition pouvant en lancer une autre. */
          for (let tour = 0; tour < 3; tour++) {
            for (const a of document.querySelector("[data-bac]")!.getAnimations({ subtree: true })) a.finish();
            await new Promise(requestAnimationFrame);
          }
          const visible = (e: Element) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
          const bas = [...document.querySelectorAll('a[href$="#contact"]')]
            .filter((a) => getComputedStyle(a.closest("header, nav, .barre") ?? a).position === "fixed" || getComputedStyle(a).position === "fixed")
            .map((a) => a.getBoundingClientRect())
            .filter((r) => r.top > innerHeight / 2);
          const sol = Math.min(innerHeight, ...bas.map((r) => r.top)) + 1;
          return [...document.querySelectorAll("[data-bac] :is(.piece, .commande > *, .crans .ici)")]
            .filter(visible)
            .flatMap((e) => {
              const r = e.getBoundingClientRect();
              const coupe = e.matches(".piece") && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1);
              return r.top < 0 || r.bottom > sol || r.left < 0 || r.right > innerWidth || coupe ? [`${e.className} ${e.textContent!.trim().slice(0, 40)}`] : [];
            });
        });
        expect(fautes, `${width} x ${height}, étape ${n}`).toEqual([]);
      }
    }
  });

  test(`${chemin} : le film avance seul, puis s'arrête à la décision`, async ({ page }) => {
    await page.goto(chemin);
    const lancer = page.locator("[data-lancer]");
    await etape(page, 0);
    const fin = String(await derniere(page));
    await lancer.click();
    await expect(page.locator(bac)).toHaveAttribute("data-etape", "2", { timeout: 8000 });
    /* La page a avancé sous le bac, qui n'a pas bougé d'un pixel. */
    expect(await page.locator(`${bac} .cadre`).evaluate((c) => Math.abs(c.getBoundingClientRect().top))).toBeLessThan(2);
    await lancer.click();
    await page.waitForTimeout(2800);
    await expect(page.locator(bac)).toHaveAttribute("data-etape", "2");
    await lancer.click();
    await expect(page.locator(bac)).toHaveAttribute("data-etape", fin, { timeout: 16_000 });
    await expect(page.locator("[data-decider]")).toBeFocused();
  });

  test(`${chemin} : une pièce s'ouvre, et le bouton Retour la ferme`, async ({ page }) => {
    await page.goto(chemin);
    await etape(page, 0);
    const y = await page.evaluate(() => scrollY);
    const liseuse = page.locator("[data-liseuse]");
    await page.locator(`${bac} a.piece`).first().click();
    await expect(liseuse).toBeVisible();
    await expect(liseuse.locator("[data-compte]")).toHaveText(/^1 sur /);
    /* Avant la lecture, rien ne souffle la réponse. */
    await expect(liseuse.locator(".lu:visible")).toHaveCount(0);
    await liseuse.getByRole("button", { name: "Suivante" }).click();
    await expect(liseuse.locator("[data-compte]")).toHaveText(/^2 sur /);
    await page.goBack();
    await expect(liseuse).toBeHidden();
    expect(new URL(page.url()).pathname).toBe(chemin);
    expect(Math.abs((await page.evaluate(() => scrollY)) - y)).toBeLessThan(3);

    const fin = await derniere(page);
    await etape(page, fin);
    await expect(page.locator(bac)).toHaveAttribute("data-etape", String(fin));
    await page.locator(`${bac} a.piece`).first().click();
    await expect(liseuse.locator("h3, .nom").first()).not.toHaveText(/\.\w{3,4}$/);
    await page.keyboard.press("Escape");
    await expect(liseuse).toBeHidden();
  });

  test(`${chemin} : la décision mène à sa réponse et accompagne la demande`, async ({ page }) => {
    await page.goto(chemin);
    await page.locator("#decision").scrollIntoViewIfNeeded();
    expect(await page.locator("#decision input:checked").count()).toBe(0);
    await page.locator("#decision label").nth(1).click();
    await expect(page).toHaveURL(/#issue-b$/);
    /* La scène 3D joue le geste de cette réponse. */
    await expect(page.locator(bac)).toHaveAttribute("data-choix", "1");
    await expect(page.locator("#issue-b")).toBeVisible();
    await expect(page.locator("#issue-a")).toBeHidden();
    await expect(page.locator("[data-choisir]").nth(1)).toHaveAttribute("aria-pressed", "true");
    await page.locator("[data-choisir]").nth(2).click();
    await expect(page.locator("#issue-c")).toBeVisible();
    const jointe = page.locator('[data-jointe="Cas essayé"]');
    await expect(jointe).toContainText("votre choix");
    await jointe.getByRole("button").click();
    await expect(jointe).toBeHidden();
  });

  test(`${chemin} : tout se lit sans script`, async ({ browser, baseURL }) => {
    const contexte = await browser.newContext({ javaScriptEnabled: false, baseURL: baseURL! });
    const page = await contexte.newPage();
    await page.goto(chemin);
    for (const s of ["#piece-1", "#piece-arrivee", "#issue-a", "#issue-b", "#issue-c", "#messages"]) await expect(page.locator(s)).toBeVisible();
    await expect(page.locator("dialog")).toBeHidden();
    /* Dans les tableaux reçus, deux cases d'une même ligne ne se recouvrent jamais. */
    const recouvertes = await page.locator(".papier tr").evaluateAll((lignes) =>
      lignes.flatMap((tr) => {
        const cases = [...tr.children].map((c) => ({ mot: c.textContent, r: c.getBoundingClientRect() })).filter((c) => c.r.width > 1 && c.r.height > 1);
        return cases.flatMap((a, i) =>
          cases.slice(i + 1).filter((b) => Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 1).map((b) => `${a.mot} / ${b.mot}`),
        );
      }),
    );
    expect(recouvertes, "cases qui se recouvrent").toEqual([]);
    await contexte.close();
  });
}
