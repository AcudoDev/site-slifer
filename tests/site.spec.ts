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
  expect(nuit).toBeLessThan(70);
  expect(jour).toBeGreaterThan(190);
  expect(retour).toBeLessThan(70);
  expect(erreurs).toEqual([]);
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
  expect(erreurs).toEqual([]);
});
