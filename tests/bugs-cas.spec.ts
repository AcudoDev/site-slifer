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

test("une pièce ouverte puis fermée ne laisse pas de Retour sans effet", async ({ page }) => {
  await page.goto("/cas-concrets/");
  await ouvrir(page);
  await etape(page, 0);
  const pieces = page.locator("[data-bac] a.piece");
  for (const i of [0, 1]) {
    await pieces.nth(i).click();
    await expect(page.locator(liseuse)).toBeVisible();
    /* Un double appui ne ferme qu'une fois. */
    await Promise.all([page.keyboard.press("Escape"), page.keyboard.press("Escape")]);
    await expect(page.locator(liseuse)).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`${chemin}$`));
  }
  /* Un seul Retour quitte la page. */
  await page.goBack();
  await expect(page).toHaveURL(/\/cas-concrets\/$/);
});

test("une pièce rechargée puis fermée au clavier rend la page", async ({ page, viewport }) => {
  await ouvrir(page);
  await etape(page, 0);
  await page.locator("[data-bac] a.piece").first().click();
  await expect(page.locator(liseuse)).toBeVisible();
  await page.reload();
  /* Aucun geste depuis le rechargement : le navigateur ferme alors la fenêtre lui-même. Les attentes de Playwright compteraient pour un geste. */
  await new Promise((r) => setTimeout(r, 3000));
  const clavier = await page.context().newCDPSession(page);
  const touche = { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 };
  await clavier.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...touche });
  await clavier.send("Input.dispatchKeyEvent", { type: "keyUp", ...touche });
  await new Promise((r) => setTimeout(r, 800));
  await expect(page.locator(liseuse)).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${chemin}$`));
  /* La page défile de nouveau. */
  await expect(page.locator("html")).not.toHaveClass(/fige/);
  if (viewport!.width < 800) return;
  const avant = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 700);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(avant + 300);
});

test("de retour d'un autre site, la page suit le choix gardé par le navigateur", async ({ page }) => {
  await ouvrir(page);
  await page.locator("#decision input").first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#decision input").nth(1)).toBeChecked();
  /* Une page que le navigateur ne garde pas en mémoire : elle est rechargée au retour, et lui recoche la case. */
  await page.evaluate(() => addEventListener("unload", () => {}));
  await page.goto("about:blank");
  await page.goBack();
  await expect(page.locator("#decision input").nth(1)).toBeChecked();
  await expect(page.locator("[data-choisir]").nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-issue]").nth(1)).toBeVisible();
  await expect(page.locator("[data-issue]").first()).toBeHidden();
});

test("le bouton Retour ramène à la réponse quittée, même après un changement d'avis", async ({ page }) => {
  const reponse = (i: number) => page.locator("[data-issue]").nth(i);
  await ouvrir(page);
  await page.locator("#decision label").nth(1).click();
  await expect(page).toHaveURL(/#issue-b$/);
  await arriver(page, "#resultat");
  /* Changement d'avis par l'onglet, puis départ vers une autre section. */
  await page.locator("[data-choisir]").nth(2).click();
  await expect(reponse(2)).toBeVisible();
  await page.locator('header a[href$="#contact"]').filter({ visible: true }).first().click();
  await arriver(page, "#contact");
  await page.goBack();
  await arriver(page, "#resultat");
  await expect(reponse(2)).toBeVisible();
  /* Changement d'avis par la décision : le Retour rouvre la réponse que nomme l'adresse. */
  const revenir = page.locator(".revenir").filter({ visible: true }).first();
  /* Le défilement et le clic dans la même image : un visiteur ne le fait pas, et le défilement adouci partirait d'une hauteur périmée. */
  await revenir.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await revenir.click();
  await expect(page).toHaveURL(/#decision$/);
  await arriver(page, "#decision");
  await page.locator("#decision label").first().click();
  await expect(page).toHaveURL(/#issue-a$/);
  await expect(reponse(0)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/#decision$/);
  await page.goBack();
  await expect(page).toHaveURL(/#issue-c$/);
  await expect(reponse(2)).toBeVisible();
  await expect(page.locator("#decision input").nth(2)).toBeChecked();
  /* Là où il l'a quittée : devant le lien qu'il a suivi. */
  await expect(revenir).toBeInViewport();
});

test("le clavier garde sa place quand le bouton utilisé disparaît", async ({ page }) => {
  await ouvrir(page);
  const fin = (await page.locator("[data-bac] [data-cran]").count()) - 1;
  await etape(page, fin);
  await page.locator("[data-decider]").focus();
  await etape(page, fin - 1);
  await expect(lancer(page)).toBeFocused();
  await page.locator("[data-bac] a.second").focus();
  await etape(page, fin);
  await expect(page.locator("[data-decider]")).toBeFocused();
});

test("un cas se lit d'un trait : 1 300 mots visibles au plus", async ({ page, viewport }) => {
  test.skip(viewport!.width < 800, "Les mêmes mots sur téléphone, où les feuilles sont coupées plus court");
  const longs: string[] = [];
  for (const chemin of cas) {
    await page.goto(chemin);
    await page.waitForTimeout(400);
    const mots = await page.evaluate(() => {
      /* Un mot replié, masqué ou coupé par le bas d'une feuille ne compte pas. */
      const visibles = (texte: Text) => {
        const parent = texte.parentElement!;
        if (!parent.checkVisibility({ visibilityProperty: true })) return 0;
        const cadres: DOMRect[] = [];
        for (let e: HTMLElement | null = parent; e && e !== document.body; e = e.parentElement) {
          const s = getComputedStyle(e);
          if (s.clipPath !== "none" && e.getBoundingClientRect().width <= 2) return 0;
          if (s.overflowY !== "visible") cadres.push(e.getBoundingClientRect());
        }
        let n = 0;
        for (const mot of texte.data.matchAll(/\S+/g)) {
          const place = document.createRange();
          place.setStart(texte, mot.index);
          place.setEnd(texte, mot.index + mot[0].length);
          const b = place.getBoundingClientRect();
          const milieu = (b.top + b.bottom) / 2;
          if (b.width && cadres.every((c) => milieu >= c.top && milieu <= c.bottom)) n++;
        }
        return n;
      };
      const marche = document.createTreeWalker(document.querySelector("main")!, NodeFilter.SHOW_TEXT);
      let total = 0;
      while (marche.nextNode()) if (!marche.currentNode.parentElement!.closest("script, style")) total += visibles(marche.currentNode as Text);
      return total;
    });
    if (mots > 1300) longs.push(`${chemin} : ${mots} mots`);
  }
  expect(longs).toEqual([]);
});

test("raccourcir ne cache rien : la feuille coupée s'ouvre, et toutes les erreurs annoncées sont là", async ({ page }) => {
  for (const chemin of cas) {
    await page.goto(chemin);
    for (const feuille of await page.locator("[data-issue]:not([hidden]) [data-feuille]").all()) {
      const coupee = () => feuille.locator(".extrait").evaluate((e) => e.scrollHeight - e.clientHeight > 2);
      const ouvrir = feuille.locator("[data-entier]");
      /* Une feuille coupée a son bouton, une feuille entière n'en a pas. */
      expect(await ouvrir.isVisible(), chemin).toBe(await coupee());
      if (await ouvrir.isVisible()) await ouvrir.click();
      expect(await coupee(), chemin).toBe(false);
    }
    const relecture = page.locator("#volume .relecture");
    const annonce = Number((await relecture.locator("> .bilan").innerText()).match(/^\d+/)?.[0] ?? NaN);
    if (annonce) await expect(relecture.locator("> ul > li, > .autres li"), chemin).toHaveCount(annonce);
  }
});

/** Les textes d'un bac que le visiteur ne peut pas lire en entier : coupés, hors de l'écran, ou recouverts par un autre. */
const illisibles = (bac: Element) => {
  const lignes: { texte: string; parent: Element; b: DOMRect }[] = [];
  const mauvais: string[] = [];
  const marche = document.createTreeWalker(bac, NodeFilter.SHOW_TEXT);
  while (marche.nextNode()) {
    const [noeud, parent] = [marche.currentNode, marche.currentNode.parentElement!];
    const texte = noeud.textContent!.trim();
    if (!texte || parent.closest(".visuellement-cache") || !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const zone = document.createRange();
    zone.selectNodeContents(noeud);
    for (const b of zone.getClientRects()) {
      if (b.width < 2) continue;
      let coupe = b.left < -1 || b.right > innerWidth + 1;
      for (let a = parent; a !== bac.parentElement; a = a.parentElement!) {
        const { overflowX } = getComputedStyle(a);
        const c = a.getBoundingClientRect();
        coupe ||= overflowX === "hidden" && (b.left < c.left - 1.5 || b.right > c.right + 1.5 || b.top < c.top - 3 || b.bottom > c.bottom + 3);
      }
      if (coupe) mauvais.push(`coupé : ${texte}`);
      else lignes.push({ texte, parent, b });
    }
  }
  /* Deux exemplaires du même texte, posés l'un sur l'autre, sont voulus. */
  for (const [i, x] of lignes.entries())
    for (const y of lignes.slice(i + 1)) {
      const large = Math.min(x.b.right, y.b.right) - Math.max(x.b.left, y.b.left);
      const haute = Math.min(x.b.bottom, y.b.bottom) - Math.max(x.b.top, y.b.top);
      if (x.parent !== y.parent && x.texte !== y.texte && large > 3 && haute > 13) mauvais.push(`recouvert : ${x.texte} / ${y.texte}`);
    }
  return [...new Set(mauvais)];
};

for (const [width, height] of [[320, 568], [390, 844], [844, 390], [1024, 768], [1210, 800], [1280, 800], [1440, 900]] as const)
  test(`sans la 3D, tout se lit dans les bacs à ${width} x ${height}`, async ({ page }, info) => {
    test.skip(info.project.name !== "ordinateur", "la taille est donnée par le test");
    /* Sans animation, un clic montre la dernière étape, et le lendemain est déjà là. */
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    for (const adresse of cas) {
      /* Les noms de ce cas sont écrits debout sur des tranches étroites. */
      if (adresse.includes("pieces-numerotees")) continue;
      await page.goto(adresse);
      await page.evaluate(() => document.fonts.ready);
      const bacs = page.locator("[data-poste]");
      await expect(bacs).toHaveCount(2);
      await lancer(page).click();
      await expect(page.locator("[data-decider]")).toBeVisible();
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
      for (const i of [0, 1]) expect.soft(await bacs.nth(i).evaluate(illisibles), `${adresse} ${i ? "le lendemain" : "dernière étape"}`).toEqual([]);
    }
  });

test("sans animation, les bacs changent d'étape sans mouvement", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const adresse of cas) {
    await page.goto(adresse);
    await expect(lancer(page)).toBeVisible();
    /* Juste après le clic, rien ne bouge encore : tout est déjà à sa place. */
    const mouvements = await page.evaluate(() => {
      document.querySelector<HTMLElement>("[data-lancer]")!.click();
      const poste = document.querySelector("[data-bac] [data-poste]")!;
      return poste.getAnimations({ subtree: true }).map((a) => (a as CSSTransition).transitionProperty);
    });
    expect.soft([...new Set(mouvements)], adresse).toEqual([]);
  }
});

test.describe("sans script", () => {
  test.use({ javaScriptEnabled: false });
  test("la pièce choisie dans le bac s'ouvre sous l'en-tête", async ({ page }) => {
    await page.goto(chemin);
    await page.locator("[data-bac] a.piece").first().click();
    const titre = (await page.locator(".feuillet:target h3").boundingBox())!;
    const logo = (await page.locator("header .barre > a").first().boundingBox())!;
    expect(titre.y).toBeGreaterThanOrEqual(logo.y + logo.height);
    expect(titre.y).toBeLessThan(page.viewportSize()!.height / 2);
  });

  /* Une feuille qui défile de côté cache sa dernière colonne sans le dire. */
  test("dans une feuille, un intitulé et son montant ne se recouvrent pas", async ({ page }) => {
    const recouverts: string[] = [];
    for (const adresse of cas) {
      await page.goto(adresse);
      recouverts.push(
        ...(await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>(".feuillet .compte > div, .feuillet .groupe li")].flatMap((ligne) => {
            const nom = ligne.querySelector("dt, .nom");
            const montant = ligne.querySelector(".montant")?.getBoundingClientRect();
            if (!nom || !montant?.width) return [];
            const texte = document.createRange();
            texte.selectNodeContents(nom);
            const touche = [...texte.getClientRects()].some(
              (r) => r.right > montant.left + 1 && r.left < montant.right - 1 && r.bottom > montant.top + 1 && r.top < montant.bottom - 1,
            );
            return touche ? [`${location.pathname} ${ligne.closest(".feuillet")!.id} : ${nom.textContent!.trim()}`] : [];
          }),
        )),
      );
    }
    expect(recouverts).toEqual([]);
  });

  test("aucun tableau ni nom de fichier ne sort de sa feuille", async ({ page }) => {
    const dehors: string[] = [];
    for (const adresse of cas) {
      await page.goto(adresse);
      dehors.push(
        ...(await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>(".feuillet .document")]
            .filter((d) => d.scrollWidth > d.clientWidth + 1)
            .map((d) => `${location.pathname} ${d.closest(".feuillet")!.id} : ${d.scrollWidth} px dans ${d.clientWidth}`),
        )),
      );
    }
    expect(dehors).toEqual([]);
  });
});

test("sélectionner une phrase d'une pièce ne ferme pas la fenêtre de lecture", async ({ page, viewport }) => {
  test.skip(viewport!.width < 800, "Sur téléphone, la fenêtre prend tout l'écran.");
  await ouvrir(page);
  await etape(page, 0);
  await page.locator("[data-bac] a.piece").first().click();
  const texte = page.locator(`${liseuse} .corps`).first();
  await expect(texte).toBeVisible();
  await page.waitForTimeout(500);
  const b = (await texte.boundingBox())!;
  await page.mouse.move(b.x + 200, b.y + 20);
  await page.mouse.down();
  await page.mouse.move(b.x + 20, b.y + 40, { steps: 5 });
  await page.mouse.move(60, b.y + 60, { steps: 5 });
  await page.mouse.up();
  expect(await page.evaluate(() => getSelection()!.toString().length)).toBeGreaterThan(5);
  await page.waitForTimeout(300);
  await expect(page.locator(liseuse)).toBeVisible();
  await page.mouse.click(60, 300);
  await expect(page.locator(liseuse)).toBeHidden();
});

test("une pièce ouverte s'imprime en entier, et elle seule", async ({ page }) => {
  await ouvrir(page);
  await etape(page, 0);
  await page.locator("[data-bac] a.piece").first().click();
  await expect(page.locator(liseuse)).toBeVisible();
  await page.emulateMedia({ media: "print" });
  /* Une fenêtre fixe se répète sur chaque page, coupée au même endroit. */
  await expect(page.locator(liseuse)).toHaveCSS("position", "absolute");
  await expect(page.locator(`${liseuse} [data-page]`)).toHaveCSS("overflow-y", "visible");
  for (const autre of [".heros", "[data-bac]", "#decision", "#contact", "body > .pied", `${liseuse} [data-fermer]`]) await expect(page.locator(autre).first()).toBeHidden();
  /* La feuille contient tout son texte, et rien ne la suit : une page n'est jamais plus courte que la fenêtre. */
  const { haut, texte, reste } = await page.locator(liseuse).evaluate((d) => ({
    haut: d.getBoundingClientRect().height,
    texte: d.querySelector("[data-page]")!.getBoundingClientRect().bottom - d.getBoundingClientRect().top,
    reste: document.documentElement.scrollHeight - Math.max(d.getBoundingClientRect().height, innerHeight),
  }));
  expect(texte).toBeLessThanOrEqual(haut + 1);
  expect(reste).toBeLessThan(60);
});

test("la page d'un cas s'imprime avec toutes ses étapes", async ({ page }) => {
  await ouvrir(page);
  await page.emulateMedia({ media: "print" });
  const etapes = page.locator("[data-cran]");
  for (let i = 0; i < (await etapes.count()); i++) {
    await expect(etapes.nth(i)).toBeVisible();
    await expect(etapes.nth(i)).toHaveCSS("opacity", "1");
    await expect(etapes.nth(i).locator("span")).toBeVisible();
  }
});
