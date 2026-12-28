import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { euros, typo } from "../src/scripts/texte";
import { cas, commun, comparerPuce, contenu, lirePremierEcran, metiers, nomDe, surveiller } from "./outils";

const pages = ["/", ...metiers.map((m) => `/${m}/`), "/cas-concrets/", "/methode-et-prix/", ...cas, "/mentions-legales/", "/confidentialite/", "/404.html"];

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
      if (url.pathname.endsWith(".csv")) {
        /* Un tableau à télécharger : il existe, et chaque ligne a autant de colonnes que l'en-tête. */
        const fichier = await request.get(url.pathname);
        expect(fichier.ok(), `${chemin} → ${lien}`).toBe(true);
        const lignes = (await fichier.text()).replace(/^\ufeff/, "").trim().split("\r\n");
        const colonnes = lignes.map((l) => l.replace(/"(?:[^"]|"")*"/g, "").split(";").length);
        expect(lignes.length, `${chemin} → ${lien}`).toBeGreaterThan(2);
        expect(new Set(colonnes).size, `${chemin} → ${lien}`).toBe(1);
        continue;
      }
      if (url.pathname.endsWith(".zip")) {
        /* Un lot à télécharger : une vraie archive, assez légère pour un téléphone. */
        const fichier = await request.get(url.pathname);
        expect(fichier.ok(), `${chemin} → ${lien}`).toBe(true);
        const octets = await fichier.body();
        expect(octets.subarray(0, 2).toString(), `${chemin} → ${lien}`).toBe("PK");
        expect(octets.length, `${chemin} → ${lien}`).toBeLessThan(3_145_728);
        continue;
      }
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
  await aller("#metiers");
  const jour = await clarte();
  await aller("#contact");
  const retour = await clarte();
  /* Les dossiers blancs éclaircissent le hall sombre : ce qui compte est l'écart franc entre les deux halls. */
  expect(nuit).toBeLessThan(100);
  expect(jour).toBeGreaterThan(190);
  expect(retour).toBeLessThan(70);
  expect(erreurs).toEqual([]);
});

for (const chemin of ["/", "/cas-concrets/", "/methode-et-prix/", "/syndics-de-copropriete/"]) {
  test(`${chemin} : le texte du premier écran se lit devant la scène 3D`, async ({ page, viewport }) => {
    test.slow();
    await lirePremierEcran(page, viewport!.width, chemin);
  });

  test(`${chemin} : sans la 3D, le texte du premier écran se lit devant l'image`, async ({ page, viewport }) => {
    await lirePremierEcran(page, viewport!.width, chemin, false);
  });
}

test("la 3D s'affiche pareil sur une puce de téléphone", async ({ page, viewport }) => {
  await comparerPuce(page, viewport!.width, "/", [".heros", ".passage", "#metiers", "#contact"]);
});

test("la scène de « Méthode et prix » s'affiche pareil sur une puce de téléphone", async ({ page, viewport }) => {
  test.slow();
  await comparerPuce(page, viewport!.width, "/methode-et-prix/", [".heros", ".portes", ".suivi", "#engagements"]);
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

test("avec la 3D, aucune page ne dépasse en largeur", async ({ page, viewport }) => {
  test.slow();
  const largeur = Math.min(viewport!.width, 1440);
  for (const chemin of pages) {
    await page.goto(chemin);
    const depasse = await page.evaluate(() => {
      document.documentElement.classList.add("univers");
      return document.documentElement.scrollWidth;
    });
    expect(depasse, chemin).toBeLessThanOrEqual(largeur);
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
  await choix.and(page.locator("[href='/courtiers-assurance/']")).click();
  await expect(page).toHaveURL(/courtiers-assurance/);
  await expect(page.locator("#metier")).toHaveValue(nomDe("courtiers-assurance"));
});

test("le choix du métier garde sa place pour un sixième métier", async ({ page, viewport }) => {
  for (const [width, height] of viewport!.width > 900 ? [[1366, 768], [1280, 720]] : [[viewport!.width, viewport!.height]]) {
    await page.setViewportSize({ width: width!, height: height! });
    await page.goto("/");
    const choix = page.locator("[data-choix] li");
    /* Un métier de plus, ajouté dans l'éditeur en ligne. */
    if (metiers.length < 6) await choix.first().evaluate((li) => li.after(li.cloneNode(true)));
    await expect(choix.last()).toBeInViewport({ ratio: 1 });
  }
});

test("la page des cas concrets mène à chaque dossier", async ({ page, viewport }) => {
  const plan = page.locator(".lignes a.cas");
  if (viewport!.width > 900) {
    for (const [width, height] of [[1440, 900], [1100, 640]]) {
      await page.setViewportSize({ width: width!, height: height! });
      await page.goto("/cas-concrets/");
      await expect(plan).toHaveCount(cas.length);
      for (const lien of await plan.all()) await expect(lien).toBeInViewport({ ratio: 1 });
    }
  } else {
    await page.goto("/cas-concrets/");
    await expect(plan.first()).toBeHidden();
  }
  const liens = await page.locator(".galerie li a").evaluateAll((a) => a.map((x) => x.getAttribute("href")));
  expect(liens.sort()).toEqual([...cas].sort());
  await page.locator(".galerie li a").first().click();
  await expect(page).toHaveURL(new RegExp(cas.join("|")));
});

test("changer de métier est possible depuis une page métier", async ({ page }) => {
  await page.goto("/avocats/");
  await page.getByRole("button", { name: commun.metiers.changer }).click();
  await page.locator("#metiers-choix a[href='/syndics-de-copropriete/']").click();
  await expect(page).toHaveURL(/syndics-de-copropriete/);
});

test("le bouton Retour ramène à l'endroit quitté", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/avocats/");
  await page.locator(".heros a[href='#cas']").click();
  await expect(page).toHaveURL(/#cas$/);
  await expect(page.locator("#cas .titre")).toBeInViewport();
  await page.evaluate(() => ((document.querySelector("h1") as any).marque = true));
  await page.goBack();
  await expect(page).toHaveURL(/avocats\/$/);
  /* Le temps qu'un rechargement éventuel se termine : la page doit être restée la même, en haut. */
  await page.waitForTimeout(800);
  await expect(page.locator("h1")).toBeInViewport();
  expect(await page.evaluate(() => (document.querySelector("h1") as any).marque)).toBe(true);
});

test("chaque page métier mène à ses deux cas, au détail du prix et des engagements", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const metier of metiers) {
    await page.goto(`/${metier}/`);
    const liens = await page.locator("#cas a").evaluateAll((a) => a.map((x) => x.getAttribute("href")));
    expect(liens.sort()).toEqual(cas.filter((c) => c.startsWith(`/${metier}/`)).sort());
    await expect(page.locator("a[href='/methode-et-prix/#engagements']")).toBeVisible();
    await expect(page.locator("#prix a[href='/methode-et-prix/']")).toBeVisible();
  }
});

test("à la fin de chaque cas, le prix dit ce qu'il couvre", async ({ request }) => {
  for (const chemin of cas) {
    const { retenir } = contenu(`cas/${chemin.split("/")[2]}`);
    /* Vidé dans l'éditeur en ligne, le champ laisse la phrase commune. */
    expect(await (await request.get(chemin)).text(), chemin).toContain(`${typo(retenir.perimetre || commun.cas.tache)} `);
  }
});

test("la méthode dit à chaque étape ce qu'il y a à payer, même sans la 3D", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/methode-et-prix/");
  const etapes = page.locator("#methode .etape");
  await expect(etapes).toHaveCount(4);
  for (const etape of await etapes.all()) await expect(etape.locator(".payer")).toBeVisible();
  await expect(page.locator("#methode .dossier")).toHaveCount(4);
  await expect(page.locator("#prix")).toContainText(euros(commun.prix.installation.montant));
  await expect(page.locator("#prix")).toContainText(typo(commun.prix.suivi.condition));
});

test("la méthode : une étape à la fois, jamais coupée", async ({ page, viewport }) => {
  await page.setViewportSize(viewport!.width > 900 ? { width: 1366, height: 640 } : { width: 360, height: 560 });
  await page.goto("/methode-et-prix/");
  /* La mise en page de la 3D suffit ici : pas besoin de calculer la scène. */
  await page.evaluate(() => document.documentElement.classList.add("univers"));
  for (let i = 0; i < 4; i++) {
    await page.evaluate((i) => {
      const s = document.querySelector<HTMLElement>("#methode")!;
      scrollTo({ top: s.getBoundingClientRect().top + scrollY + ((s.offsetHeight - innerHeight) * i) / 3, behavior: "instant" });
    }, i);
    const etapes = page.locator("#methode .etape");
    /* Le fondu d'une étape à l'autre dure plus longtemps sur une machine chargée : on attend qu'il soit fini, pas un temps fixe. */
    const lues = () => etapes.evaluateAll((e) => e.map((x) => getComputedStyle(x).opacity === "1"));
    await expect.poll(lues, { message: `étape ${i + 1}` }).toEqual([0, 1, 2, 3].map((k) => k === i));
    const [barre, fin] = await Promise.all([page.locator(".entete .appel").boundingBox(), etapes.nth(i).locator(".payer").boundingBox()]);
    const limite = viewport!.width > 900 ? 640 : barre!.y;
    expect(fin!.y + fin!.height, `étape ${i + 1}`).toBeLessThanOrEqual(limite);
  }
});

test("chaque curseur affiche le réglage de départ écrit pour le métier", async ({ page }) => {
  for (const metier of metiers) {
    await page.goto(`/${metier}/`);
    for (const champ of await page.locator("[data-estimateur] input[type=range]").all()) {
      const { valeur, ecrit } = await champ.evaluate((e: HTMLInputElement) => ({ valeur: e.value, ecrit: e.getAttribute("value") }));
      expect(valeur, `${metier}, ${await champ.getAttribute("name")}`).toBe(ecrit);
    }
  }
});

test("l'estimation se calcule et se joint à la demande", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/experts-comptables/");
  const { estimateur } = commun;
  const parAn = Number(await page.locator("[data-estimateur]").getAttribute("data-par-an"));
  /** Le calcul lui-même est contrôlé à part (bugs-navigation) : ici, la page suit ses curseurs. */
  const regler = async (bout: "min" | "max") => {
    let minutes = parAn;
    for (const cle of ["frequence", "minutes", "cout"]) {
      const curseur = page.locator(`#estimation-${cle}`);
      const valeur = (await curseur.getAttribute(bout))!;
      await curseur.fill(valeur);
      if (cle !== "cout") minutes *= Number(valeur);
    }
    const heures = euros(Math.round(minutes / 60));
    await expect(page.locator("[data-heures]")).toHaveText(heures);
    return heures;
  };
  await regler("max");
  await expect(page.locator("[data-avis]")).toHaveText(typo(estimateur.prioritaire));
  await expect(page.locator("[data-seuil-atteint]")).not.toBeEmpty();
  const heures = await regler("min");
  await expect(page.locator("[data-avis]")).toHaveText(typo(estimateur.trop_petit));
  await expect(page.locator("[data-seuil-atteint]")).toBeEmpty();
  await page.locator("[data-joindre]").click();
  await expect(page.locator("[data-jointe=Estimation]")).toContainText(`${heures} heures par an`);
});

test.describe("formulaire", () => {
  const remplir = async (page: Page) => {
    await page.goto("/avocats/");
    await expect(page.locator("#metier")).toHaveValue(nomDe("avocats"));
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
    await expect(page.locator("[data-invite] .titre")).toHaveText(typo(commun.contact.succes_titre));
    await expect(page.locator("[data-invite] .titre")).toBeInViewport({ ratio: 1 });
    expect(recu.template_params.name).toBe("Camille Essai");
    expect(recu.template_params.message).toContain(`Métier : ${nomDe("avocats")}`);
    expect(recu.template_params.message).toContain("Renommer les pièces");
  });

  test("garde le texte et propose l'e-mail si l'envoi échoue", async ({ page }) => {
    await page.route("https://api.emailjs.com/**", (r) => r.fulfill({ status: 500, body: "KO" }));
    await remplir(page);
    await page.locator("[data-contact] button[type=submit]").click();
    await expect(page.locator("[data-reponse] a")).toHaveAttribute("href", new RegExp(`^mailto:${contenu("site/entreprise").email}`));
    await expect(page.locator("#tache")).toHaveValue(/Renommer/);
  });

  test("la page Confidentialité dit tout ce que le formulaire envoie", async ({ page }) => {
    const mots: Record<string, string> = {
      nom: "Votre nom",
      email: "adresse e-mail",
      tache: "votre message",
      metier: "Votre métier",
      Estimation: "estimation de temps, seulement",
      "Cas essayé": "Le cas concret que vous avez essayé",
    };
    await page.goto("/");
    const envoyes = await page
      .locator("[data-contact]")
      .evaluate((f) => [...f.querySelectorAll<HTMLElement>("[name], [data-jointe]")].map((e) => e.dataset.jointe ?? e.getAttribute("name")!).filter((n) => n !== "site_web"));
    expect(envoyes.sort()).toEqual(Object.keys(mots).sort());
    await page.goto("/confidentialite/");
    for (const mot of Object.values(mots)) await expect(page.locator(".prose")).toContainText(mot);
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
    /* Les tâches se réécrivent souvent : le contrôle lit celles de la page. */
    for (const n of [0, 1]) {
      const tache = (await liens.nth(n).getAttribute("data-tache"))!;
      await liens.nth(n).click();
      expect(await page.locator("#tache").inputValue()).toContain(tache);
    }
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
  const accueil = (await page.locator("h1").textContent())!;
  await page.evaluate(() => document.querySelector<HTMLAnchorElement>("[data-choix] a")!.click());
  await expect(page).toHaveURL(new RegExp(metiers.join("|")));
  await expect(page.locator("h1")).not.toHaveText(accueil);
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
