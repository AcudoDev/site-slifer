import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readdirSync } from "node:fs";

const metiers = readdirSync("src/content/metiers").map((f) => f.replace(".yml", ""));
const pages = ["/", ...metiers.map((m) => `/${m}/`), "/mentions-legales/", "/confidentialite/", "/404.html"];

function surveiller(page: Page) {
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
  page.on("response", (r) => r.status() >= 400 && erreurs.push(`${r.status()} ${r.url()}`));
  return erreurs;
}

for (const chemin of pages) {
  test(`${chemin} : contenu, largeur, accessibilité`, async ({ page }) => {
    const erreurs = surveiller(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(chemin);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toBeVisible();
    const depassement = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(depassement).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page: page as never }).analyze();
    expect(violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    expect(erreurs).toEqual([]);
  });
}

test("tous les liens internes mènent quelque part", async ({ request, baseURL }) => {
  const contenus = new Map<string, string>();
  for (const chemin of pages) contenus.set(chemin, await (await request.get(chemin)).text());
  for (const [chemin, html] of contenus) {
    for (const [, lien] of html.matchAll(/<a[^>]*? href="([^"]+)"/g)) {
      const url = new URL(lien!, new URL(chemin, baseURL));
      if (url.origin !== baseURL) continue;
      const cible = contenus.get(url.pathname);
      expect(cible, `${chemin} → ${lien}`).toBeDefined();
      if (url.hash) expect(cible, `${chemin} → ${lien}`).toContain(`id="${url.hash.slice(1)}"`);
    }
  }
});

test("la scène 3D démarre et suit le défilement", async ({ page, viewport }) => {
  /* Fenêtre réduite : sans carte graphique, une grande image prend plusieurs secondes. */
  if (viewport!.width > 900) await page.setViewportSize({ width: 900, height: 560 });
  const erreurs = surveiller(page);
  await page.goto("/?forcer3d&photo");
  await expect(page.locator("html")).toHaveClass(/univers/, { timeout: 30_000 });
  const clarte = () =>
    page.evaluate(() => {
      const s = window as unknown as { __slifer: { univers: { rendreA(t: number): void } } };
      s.__slifer.univers.rendreA(40);
      const petite = document.createElement("canvas");
      petite.width = petite.height = 8;
      const c = petite.getContext("2d")!;
      c.drawImage(document.querySelector<HTMLCanvasElement>(".toile")!, 0, 0, 8, 8);
      const d = c.getImageData(0, 0, 8, 8).data;
      return d.reduce((t, v, i) => (i % 4 === 3 ? t : t + v), 0) / (64 * 3);
    });
  const aller = (s: string) =>
    page.evaluate((s) => scrollTo(0, document.querySelector(s)!.getBoundingClientRect().top + scrollY), s);
  const nuit = await clarte();
  await aller("#demonstration");
  const jour = await clarte();
  await aller("#contact");
  const retour = await clarte();
  /* Les dossiers blancs éclaircissent le hall sombre : ce qui compte est l'écart franc entre les deux halls. */
  expect(nuit).toBeLessThan(100);
  expect(jour).toBeGreaterThan(190);
  expect(retour).toBeLessThan(70);
  expect(erreurs).toEqual([]);
});

for (const chemin of ["/", "/syndics-gestion-locative/"]) {
  test(`${chemin} : le texte du premier écran se lit devant la scène 3D`, async ({ page, viewport }) => {
    test.slow();
    const tailles = viewport!.width > 900 ? [{ width: 1440, height: 900 }] : [{ width: 390, height: 844 }, { width: 360, height: 640 }];
    for (const taille of tailles) {
      await page.setViewportSize(taille);
      await page.goto(`${chemin}?forcer3d&photo`);
      await expect(page.locator("html")).toHaveClass(/univers/, { timeout: 30_000 });
      /* Le texte est entièrement arrivé avant la mesure. */
      await page.addStyleTag({ content: "*{transition:none!important;animation:none!important}" });
      const lignes = await page.evaluate(() => {
        (window as unknown as { __slifer: { univers: { rendreA(t: number): void } } }).__slifer.univers.rendreA(41.85);
        const textes = document.createTreeWalker(document.querySelector("main section")!, NodeFilter.SHOW_TEXT);
        const sorties = [];
        while (textes.nextNode()) {
          const n = textes.currentNode;
          const parent = n.parentElement!;
          if (!n.textContent!.trim() || parent.closest(".bouton")) continue;
          const zone = document.createRange();
          zone.selectNodeContents(n);
          for (const b of zone.getClientRects())
            if (b.width > 8 && b.top > 0 && b.bottom < innerHeight)
              sorties.push({ texte: n.textContent!.trim().slice(0, 30), x: b.x, y: b.y, l: b.width, h: b.height, couleur: getComputedStyle(parent).color });
        }
        return sorties;
      });
      expect(lignes.length).toBeGreaterThan(3);
      /* Le fond seul est photographié, puis comparé à la couleur de chaque ligne. */
      await page.addStyleTag({ content: "main section *{color:transparent!important;text-decoration-color:transparent!important}" });
      const fond = (await page.screenshot({ scale: "css" })).toString("base64");
      const contrastes = await page.evaluate(
        async ([fond, lignes]) => {
          const image = new Image();
          image.src = `data:image/png;base64,${fond}`;
          await image.decode();
          const toile = document.createElement("canvas");
          toile.width = image.width;
          toile.height = image.height;
          const c = toile.getContext("2d", { willReadFrequently: true })!;
          const lineaire = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
          const luminance = (d: Uint8ClampedArray, i: number) =>
            0.2126 * lineaire(d[i]!) + 0.7152 * lineaire(d[i + 1]!) + 0.0722 * lineaire(d[i + 2]!);
          return lignes.map((o) => {
            c.fillStyle = o.couleur;
            c.fillRect(0, 0, 1, 1);
            const encre = luminance(c.getImageData(0, 0, 1, 1).data, 0);
            c.drawImage(image, 0, 0);
            const d = c.getImageData(o.x, o.y, o.l, o.h).data;
            const clartes = Array.from({ length: d.length / 4 }, (_, i) => luminance(d, i * 4)).sort((a, b) => a - b);
            const pire = clartes[Math.floor(clartes.length * 0.98)]!;
            return { texte: o.texte, contraste: (Math.max(encre, pire) + 0.05) / (Math.min(encre, pire) + 0.05) };
          });
        },
        [fond, lignes] as const,
      );
      expect(contrastes.filter((o) => o.contraste < 4.5), `${chemin} en ${taille.width} x ${taille.height}`).toEqual([]);
    }
  });
}

test("la 3D s'affiche pareil sur une puce de téléphone", async ({ page, viewport }) => {
  /* Sur ces puces, un calcul indéfini (racine ou puissance d'un nombre négatif) donne une tache noire cernée de blanc. La machine de test
     le tolère : on compare donc la scène normale à la même scène où pow() refuse les nombres négatifs. */
  await page.setViewportSize({ width: Math.min(viewport!.width, 420), height: 560 });
  const images = async (strict: boolean) => {
    await page.goto(strict ? "/?forcer3d&photo&strict" : "/?forcer3d&photo");
    await expect(page.locator("html")).toHaveClass(/univers/, { timeout: 30_000 });
    return page.evaluate(() => {
      const s = window as unknown as { __slifer: { univers: { rendreA(t: number): void } } };
      return [".heros", ".passage", "#demonstration", "#contact"].map((cible) => {
        scrollTo({ top: document.querySelector(cible)!.getBoundingClientRect().top + scrollY, behavior: "instant" });
        s.__slifer.univers.rendreA(40);
        const petite = document.createElement("canvas");
        [petite.width, petite.height] = [36, 48];
        const c = petite.getContext("2d")!;
        c.drawImage(document.querySelector<HTMLCanvasElement>(".toile")!, 0, 0, 36, 48);
        return [...c.getImageData(0, 0, 36, 48).data];
      });
    });
  };
  await page.addInitScript(() => {
    if (!location.search.includes("strict")) return;
    const lire = WebGL2RenderingContext.prototype.shaderSource;
    WebGL2RenderingContext.prototype.shaderSource = function (nuanceur: WebGLShader, code: string) {
      const composantes = ["x", "y", "z", "w"];
      const puissances = [
        "float powStrict(float x, float y) { return x < 0.0 ? uintBitsToFloat(0x7fc00000u) : pow(x, y); }",
        ...[2, 3, 4].map((n) => {
          const parts = composantes.slice(0, n).map((c) => `powStrict(x.${c}, y.${c})`);
          return `vec${n} powStrict(vec${n} x, vec${n} y) { return vec${n}(${parts.join(", ")}); }`;
        }),
      ];
      const lignes = code.split("\n");
      const debut = lignes.findLastIndex((l) => /^\s*(#version|#extension|precision)/.test(l)) + 1;
      const corps = lignes.slice(debut).map((l) => l.replace(/\bpow\s*\(/g, "powStrict("));
      lire.call(this, nuanceur, [...lignes.slice(0, debut), ...puissances, ...corps].join("\n"));
    };
  });
  const normales = await images(false);
  const strictes = await images(true);
  const ecarts = normales.map((image, i) => image.reduce((pire, v, k) => Math.max(pire, Math.abs(v - strictes[i]![k]!)), 0));
  expect(Math.max(...ecarts), `écarts par section : ${ecarts.join(", ")}`).toBeLessThan(12);
});

test("sur téléphone, le bouton reste en bas et rien n'est coupé", async ({ page, viewport }) => {
  test.skip(viewport!.width > 900, "propre au téléphone");
  /* Le plus petit écran courant, barre d'adresse affichée. */
  await page.setViewportSize({ width: 360, height: 560 });
  for (const chemin of pages.slice(0, metiers.length + 1)) {
    await page.goto(chemin);
    /* La mise en page de la 3D suffit ici : pas besoin de calculer la scène. */
    await page.evaluate(() => {
      document.documentElement.classList.add("univers");
      const p = document.querySelector<HTMLElement>(".passage")!;
      scrollTo({ top: p.getBoundingClientRect().top + scrollY + (p.offsetHeight - innerHeight) * 0.97, behavior: "instant" });
    });
    await expect(page.locator(".entete .appel")).toBeInViewport({ ratio: 1 });
    await page.waitForTimeout(700);
    const [bouton, bloc] = await Promise.all([page.locator(".entete .appel").boundingBox(), page.locator(".rapide .contenu").boundingBox()]);
    expect(bouton!.y + bouton!.height, chemin).toBeCloseTo(560, 0);
    expect(bloc!.y, chemin).toBeGreaterThanOrEqual(0);
    expect(bloc!.y + bloc!.height, chemin).toBeLessThanOrEqual(bouton!.y + 1);
  }
});

test("l'arrivée de la 3D ne déplace pas ce que le visiteur lit", async ({ page, viewport }) => {
  await page.setViewportSize({ width: Math.min(viewport!.width, 420), height: 560 });
  /* Le moteur 3D arrive en retard, comme sur une connexion mobile. */
  await page.route(/usine\./, async (r) => {
    await new Promise((suite) => setTimeout(suite, 2500));
    await r.continue();
  });
  await page.goto("/?forcer3d&photo");
  /* Comme dans Safari, qui ne rattrape pas de lui-même ces déplacements. */
  await page.addStyleTag({ content: "html { overflow-anchor: none }" });
  await page.evaluate(() => scrollTo({ top: document.querySelector("#prix .titre")!.getBoundingClientRect().top + scrollY - 120, behavior: "instant" }));
  await expect(page.locator("html")).not.toHaveClass(/univers/);
  await expect(page.locator("html")).toHaveClass(/univers/, { timeout: 30_000 });
  const haut = await page.evaluate(() => document.querySelector("#prix .titre")!.getBoundingClientRect().top);
  expect(Math.abs(haut - 120)).toBeLessThan(40);
});

test("une carte graphique débordée ne fige pas la page", async ({ page, viewport }) => {
  /* La carte graphique ne finit jamais son travail : le moteur ne doit pas empiler d'images derrière la première. */
  await page.addInitScript(() => {
    const lire = WebGL2RenderingContext.prototype.getSyncParameter;
    WebGL2RenderingContext.prototype.getSyncParameter = function (repere: WebGLSync, nom: number) {
      return nom === this.SYNC_STATUS ? this.UNSIGNALED : lire.call(this, repere, nom);
    };
  });
  await page.setViewportSize({ width: Math.min(viewport!.width, 420), height: 560 });
  await page.goto("/?forcer3d");
  const temps = () => page.evaluate(() => ((window as any).__slifer.univers?.temps as number) ?? 0);
  await expect.poll(temps, { timeout: 20_000 }).toBeGreaterThan(0);
  /* Le temps de la scène avance à chaque image envoyée : après les toutes premières, il doit rester arrêté. */
  await page.waitForTimeout(1000);
  const arret = await temps();
  await page.waitForTimeout(1500);
  expect(await temps()).toBe(arret);
  await expect(page.locator("html"), "l'image fixe reste en place").not.toHaveClass(/univers/);
  await page.evaluate(() => document.querySelector<HTMLAnchorElement>("[data-choix] a")!.click());
  await expect(page).toHaveURL(/experts-comptables/);
});

test("sans 3D, le site reste lisible", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("html")).not.toHaveClass(/univers|anime/);
  await page.locator(".rapide .titre").scrollIntoViewIfNeeded();
  await expect(page.locator(".rapide .titre")).toBeVisible();
  await expect(page.locator(".affiche img")).toHaveJSProperty("complete", true);
});

test("sans carte graphique, la 3D ne se lance pas", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/anime/);
  await page.waitForTimeout(1500);
  await expect(page.locator("html")).not.toHaveClass(/univers/);
});

test("un appareil trop lent revient aux images fixes, au même endroit", async ({ page }) => {
  /* La machine de test se fait passer pour une vraie carte graphique, mais n'affiche que six images par seconde. */
  await page.addInitScript(() => {
    const lire = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (nom: number) {
      return nom === 0x9246 ? "Carte graphique ancienne" : lire.call(this, nom);
    };
    const image = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (suite) => image(() => setTimeout(() => image(suite), 150));
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/univers/, { timeout: 30_000 });
  await page.evaluate(() => document.querySelector("#prix")!.scrollIntoView({ behavior: "instant" }));
  let sens = 1;
  await expect(async () => {
    await page.evaluate((d) => scrollBy(0, d), 30 * (sens = -sens));
    expect(await page.locator("html").getAttribute("class")).not.toContain("univers");
  }).toPass({ timeout: 30_000, intervals: [400] });
  await expect(page.locator("#prix .titre")).toBeInViewport();
});

test("le choix du métier tient dans le premier écran et mène à sa page", async ({ page, viewport }) => {
  if (viewport!.width > 900) await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/");
  const choix = page.locator("[data-choix] a");
  await expect(choix).toHaveCount(metiers.length + 1);
  for (const lien of await choix.all()) await expect(lien).toBeInViewport({ ratio: 1 });
  await choix.filter({ hasText: "Courtiers" }).click();
  await expect(page).toHaveURL(/courtiers-assurance/);
  await expect(page.locator("#metier")).toHaveValue("Courtiers en assurance");
});

test("changer de métier est possible depuis une page métier", async ({ page }) => {
  await page.goto("/avocats/");
  await page.getByRole("button", { name: "Changer de métier" }).click();
  await page.locator("#metiers-choix").getByRole("link", { name: /Syndics/ }).click();
  await expect(page).toHaveURL(/syndics-gestion-locative/);
});

test("le bouton Retour ramène à l'endroit quitté", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/avocats/");
  await page.locator(".heros a[href='#demonstration']").click();
  await expect(page).toHaveURL(/#demonstration$/);
  await expect(page.locator("#demonstration .titre")).toBeInViewport();
  await page.evaluate(() => ((document.querySelector("h1") as any).marque = true));
  await page.goBack();
  await expect(page).toHaveURL(/avocats\/$/);
  /* Le temps qu'un rechargement éventuel se termine : la page doit être restée la même, en haut. */
  await page.waitForTimeout(800);
  await expect(page.locator("h1")).toBeInViewport();
  expect(await page.evaluate(() => (document.querySelector("h1") as any).marque)).toBe(true);
});

test("la démonstration attend l'accord, puis confirme", async ({ page }) => {
  await page.goto("/");
  await page.locator("#onglet-avocats").scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await page.locator("#onglet-avocats").click();
  const poste = page.locator("#demo-avocats");
  await expect(poste).toBeVisible();
  await expect(page.locator("#demo-experts-comptables")).toBeHidden();
  const valider = poste.locator("[data-valider]");
  await expect(valider).toBeEnabled({ timeout: 15_000 });
  await valider.click();
  await expect(poste.locator("[data-etat]")).toContainText("Demande partie");
  await expect(poste.locator("[data-rejouer]")).toBeVisible();
});

test("l'estimation se calcule et se joint à la demande", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/experts-comptables/");
  await expect(page.locator("[data-heures]")).toHaveText("230");
  await page.locator("#estimation-frequence").fill("5");
  await page.locator("#estimation-minutes").fill("10");
  await expect(page.locator("[data-heures]")).toHaveText("38");
  await expect(page.locator("[data-avis]")).toContainText("plus cher");
  await page.locator("[data-joindre]").click();
  await expect(page.locator("[data-estimation]")).toContainText("38 heures par an");
});

test.describe("formulaire", () => {
  const remplir = async (page: Page) => {
    await page.goto("/avocats/");
    await expect(page.locator("#metier")).toHaveValue("Avocats");
    await page.locator("#nom").fill("Camille Essai");
    await page.locator("#email").fill("camille@example.com");
    await page.locator("#tache").fill("Renommer les pièces reçues chaque lundi.");
    await page.waitForTimeout(3100);
  };

  test("signale les champs manquants sans rien envoyer", async ({ page }) => {
    let envois = 0;
    await page.route("https://api.emailjs.com/**", (r) => (envois++, r.abort()));
    await page.goto("/");
    await page.locator("[data-contact] button[type=submit]").click();
    await expect(page.locator(".faute")).toHaveCount(3);
    await expect(page.locator("#nom")).toBeFocused();
    expect(envois).toBe(0);
  });

  test("envoie le message", async ({ page }) => {
    let recu: Record<string, any> = {};
    await page.route("https://api.emailjs.com/**", (r) => {
      recu = r.request().postDataJSON();
      return r.fulfill({ status: 200, body: "OK" });
    });
    await remplir(page);
    await page.locator("[data-contact] button[type=submit]").click();
    await expect(page.locator("[data-reponse]")).toContainText("camille@example.com");
    await expect(page.locator("[data-reponse]")).toBeInViewport({ ratio: 1 });
    await expect(page.locator("[data-invite] .titre")).toContainText("bien partie");
    await expect(page.locator("[data-invite] .titre")).toBeInViewport({ ratio: 1 });
    expect(recu.template_params.name).toBe("Camille Essai");
    expect(recu.template_params.message).toContain("Métier : Avocats");
    expect(recu.template_params.message).toContain("Renommer les pièces");
  });

  test("garde le texte et propose l'e-mail si l'envoi échoue", async ({ page }) => {
    await page.route("https://api.emailjs.com/**", (r) => r.fulfill({ status: 500, body: "KO" }));
    await remplir(page);
    await page.locator("[data-contact] button[type=submit]").click();
    await expect(page.locator("[data-reponse] a")).toHaveAttribute("href", /^mailto:solutions@slifer\.fr/);
    await expect(page.locator("#tache")).toHaveValue(/Renommer/);
  });

  test("garde ce qui est écrit pendant la lecture d'une autre page", async ({ page }) => {
    await remplir(page);
    await page.locator("[data-contact] a[href='/confidentialite/']").click();
    await expect(page).toHaveURL(/confidentialite/);
    await page.goBack();
    await expect(page).toHaveURL(/avocats/);
    await expect(page.locator("#tache")).toHaveValue("Renommer les pièces reçues chaque lundi.");
    await expect(page.locator("#nom")).toHaveValue("Camille Essai");
  });

  test("« Commencer par là » écrit la tâche, sans effacer celle du visiteur", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/avocats/");
    const liens = page.locator("[data-tache]");
    await liens.nth(0).click();
    await expect(page.locator("#tache")).toHaveValue(/Dater, nommer/);
    await liens.nth(1).click();
    await expect(page.locator("#tache")).toHaveValue(/chronologie/);
    await page.locator("#tache").fill("Ma propre tâche");
    await liens.nth(2).click();
    await expect(page.locator("#tache")).toHaveValue("Ma propre tâche");
  });
});

test("passer d'une page à l'autre garde la scène", async ({ page, viewport }) => {
  /* Fenêtre réduite : sans carte graphique, une grande image prend plusieurs secondes. */
  await page.setViewportSize({ width: Math.min(viewport!.width, 900), height: 560 });
  const erreurs = surveiller(page);
  await page.goto("/?forcer3d");
  await expect(page.locator("html")).toHaveClass(/univers/, { timeout: 30_000 });
  await page.evaluate(() => ((document.querySelector(".toile") as any).marque = true));
  await page.evaluate(() => document.querySelector<HTMLAnchorElement>("[data-choix] a")!.click());
  await expect(page).toHaveURL(/experts-comptables/);
  await expect(page.locator("h1")).toContainText("pièces");
  expect(await page.evaluate(() => (document.querySelector(".toile") as any).marque)).toBe(true);
  await expect(page.locator("html")).toHaveClass(/univers/);
  /* La scène s'arrête pendant l'échange et sur les pages qui n'en ont pas : elle doit repartir ensuite. */
  const temps = () => page.evaluate(() => (window as any).__slifer.univers.temps as number);
  const repart = async () => {
    const avant = await temps();
    await expect.poll(temps, { timeout: 15_000 }).toBeGreaterThan(avant);
  };
  await repart();
  await page.evaluate(() => document.querySelector<HTMLAnchorElement>(".pied a[href*='mentions-legales']")!.click());
  await expect(page).toHaveURL(/mentions-legales/);
  await page.goBack();
  await expect(page).toHaveURL(/experts-comptables/);
  await expect(page.locator("html")).toHaveClass(/univers/);
  await repart();
  expect(erreurs).toEqual([]);
});
