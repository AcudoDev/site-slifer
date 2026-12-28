import { expect, test } from "@playwright/test";
import { cas, commun, contenu, metiers, nomDe } from "./outils";

const histoires = ["/", ...metiers.map((m) => `/${m}/`)];
const pages = [...histoires, "/cas-concrets/", "/methode-et-prix/", ...cas, "/mentions-legales/", "/confidentialite/"];

/* Un cadre qui coupe ce qui dépasse cache le défaut à la mesure de la page : chaque ligne de texte est donc mesurée. */
test("aucun texte ne sort de l'écran, avec ou sans la 3D", async ({ page, isMobile }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const largeurs = isMobile ? [360, 412, 740] : [1920, 1366, 1024, 860];
  for (const chemin of pages) {
    await page.goto(chemin);
    for (const univers of [false, true])
      for (const width of largeurs) {
        await page.setViewportSize({ width, height: width === 740 ? 360 : 768 });
        const coupes = await page.evaluate((univers) => {
          document.documentElement.classList.toggle("univers", univers);
          /* Fin de lecture : les textes qui glissent sont arrivés à leur place. */
          document.querySelectorAll<HTMLElement>("[data-progression]").forEach((s) => {
            s.classList.add("traverse");
            s.style.setProperty("--p", "1");
          });
          const defile = (e: Element | null): boolean => !!e && (/auto|scroll/.test(getComputedStyle(e).overflowX) || defile(e.parentElement));
          const textes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          const sorties: string[] = [];
          while (textes.nextNode()) {
            const parent = textes.currentNode.parentElement!;
            if (!textes.currentNode.textContent!.trim() || parent.closest("script, style, [aria-hidden=true]")) continue;
            /* Un point d'un pixel porte un texte réservé aux lecteurs d'écran. */
            if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || parent.getBoundingClientRect().width < 2) continue;
            const zone = document.createRange();
            zone.selectNodeContents(textes.currentNode);
            const { left, right, width } = zone.getBoundingClientRect();
            if (width > 1 && (left < -1 || right > innerWidth + 1) && !defile(parent))
              sorties.push(`${textes.currentNode.textContent!.trim().slice(0, 40)} : de ${Math.round(left)} à ${Math.round(right)}`);
          }
          return sorties;
        }, univers);
        expect(coupes, `${chemin} en ${width}, ${univers ? "avec" : "sans"} la 3D`).toEqual([]);
      }
  }
});

test("le moment du début et celui de la fin tiennent à côté du document", async ({ page, isMobile }) => {
  test.slow();
  const tailles = isMobile
    ? [[390, 844], [360, 560], [740, 360]]
    : [[1920, 1080], [1440, 900], [1024, 768], [860, 600]];
  for (const chemin of histoires) {
    await page.goto(chemin);
    for (const [width, height] of tailles as [number, number][]) {
      await page.setViewportSize({ width, height });
      const lire = () =>
        page.evaluate(() => {
          document.documentElement.classList.add("univers");
          const passage = document.querySelector(".passage")!;
          scrollTo({ top: scrollY + passage.getBoundingClientRect().bottom - innerHeight - 2, behavior: "instant" });
          const boite = (q: string) => document.querySelector(q)!.getBoundingClientRect();
          const titre = boite(".duree");
          const texte = document.createRange();
          texte.selectNodeContents(document.querySelector(".duree")!);
          const { right } = texte.getBoundingClientRect();
          const feuille = boite(".vol .feuille");
          const bouton = boite(".entete .appel");
          const bas = bouton.top > innerHeight / 2 ? bouton.top : innerHeight;
          return {
            lu: passage.classList.contains("traverse"),
            dansLEcran: right <= innerWidth && boite(".intitule").top >= 0 && boite(".rapide .mention").bottom <= bas,
            degage: !feuille.width || feuille.left >= right || feuille.top >= titre.bottom || feuille.bottom <= titre.top,
          };
        });
      await expect.poll(lire, { message: `${chemin} en ${width} x ${height}` }).toEqual({ lu: true, dansLEcran: true, degage: true });
    }
  }
});

test("chaque page finit par un pied de page complet, que rien ne recouvre", async ({ page, viewport }) => {
  test.slow();
  const { email } = contenu("site/entreprise");
  const attendus = ["/", `mailto:${email}`, ...metiers.map((m) => `/${m}/`), ...commun.menu.map((m: { lien: string }) => m.lien), "/mentions-legales/", "/confidentialite/"];
  for (const chemin of ["/", `/${metiers[0]}/`, cas[0]!, "/methode-et-prix/", "/mentions-legales/"]) {
    await page.goto(chemin);
    const pied = page.locator("body > .pied");
    const liens = await pied.locator("a").evaluateAll((l) => l.map((a) => a.getAttribute("href")));
    expect([...liens].sort(), chemin).toEqual([...attendus].sort());
    await expect(pied).toContainText(nomDe(metiers[0]!));
    /* Compact : il laisse voir la fin de la page. */
    expect((await pied.boundingBox())!.height, chemin).toBeLessThan(viewport!.height * 0.75);
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
            const caches = [...document.querySelectorAll(".pied a")].filter((a) => {
              const { left, top, width, height } = a.getBoundingClientRect();
              return !a.contains(document.elementFromPoint(left + width / 2, top + height / 2));
            });
            return caches.map((a) => a.textContent!.trim());
          }),
        { message: chemin },
      )
      .toEqual([]);
  }
});
