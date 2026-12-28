import { expect, test, type ConsoleMessage, type Page } from "@playwright/test";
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
  await page.route(/_astro\/(releve-manquant|trente-deux-reponses)\./, async (r) => {
    await new Promise((suite) => setTimeout(suite, r.request().url().includes("releve") ? 800 : 2500));
    await r.continue();
  });
  await page.goto("/?forcer3d");
  await avecScene(page);
  await aller(page, "/experts-comptables/releve-manquant/");
  await aller(page, "/experts-comptables/trente-deux-reponses/");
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

/** Le site dit en console qu'il se passe de la 3D. */
const annonce = (m: ConsoleMessage) => m.text().includes("Univers 3D indisponible");

/** Toutes les images dessinées par la page, à compter de maintenant. */
const compterDessins = () => {
  const s = window as any;
  s.dessins = 0;
  const dessiner = WebGL2RenderingContext.prototype.drawElements;
  WebGL2RenderingContext.prototype.drawElements = function (...a) {
    s.dessins++;
    return dessiner.apply(this, a);
  };
};

test("contexte 3D perdu pendant la préparation : les images fixes restent, page après page", async ({ page }) => {
  await page.addInitScript(() => {
    const lier = WebGL2RenderingContext.prototype.linkProgram;
    let coupe = false;
    WebGL2RenderingContext.prototype.linkProgram = function (programme) {
      lier.call(this, programme);
      if (coupe) return;
      coupe = true;
      setTimeout(() => {
        this.getExtension("WEBGL_lose_context")!.loseContext();
        (window as any).coupe = true;
      });
    };
  });
  /* La scène du cas arrive après la panne. */
  await page.route(/_astro\/trente-deux-reponses\./, async (r) => {
    await new Promise((suite) => setTimeout(suite, 1500));
    await r.continue();
  });
  const averti = page.waitForEvent("console", { predicate: annonce, timeout: 8000 }).catch(() => null);
  await page.goto("/experts-comptables/trente-deux-reponses/?forcer3d");
  await page.waitForFunction(() => (window as any).coupe, null, { timeout: 20_000 });
  await averti;
  await expect(page.locator("html")).not.toHaveClass(/univers/);
  await aller(page, "/avocats/");
  await page.waitForTimeout(500);
  await expect(page.locator("html")).not.toHaveClass(/univers/);
  await expect(page.locator(".affiche img").first()).toHaveCSS("opacity", "1");
});

test("scène qui ne se télécharge pas : le moteur 3D s'arrête et rend sa mémoire, même après un onglet repris", async ({ page }) => {
  await page.addInitScript(compterDessins);
  await page.route(/_astro\/trente-deux-reponses\./, (r) => r.abort());
  const averti = page.waitForEvent("console", { predicate: annonce, timeout: 30_000 });
  await page.goto("/experts-comptables/trente-deux-reponses/?forcer3d");
  await averti;
  await expect(page.locator("html")).not.toHaveClass(/univers/);
  const dessins = () => page.evaluate(() => (window as any).dessins as number);
  const avant = await dessins();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(1500);
  expect(await dessins()).toBe(avant);
  expect(await page.evaluate(() => document.querySelector<HTMLCanvasElement>(".toile")!.getContext("webgl2")!.isContextLost())).toBe(true);
});

test("carte graphique trop ancienne pour les images intermédiaires : pas d'écran noir", async ({ page }) => {
  await page.addInitScript(() => {
    const contexte = WebGL2RenderingContext.prototype as unknown as { getExtension(nom: string): unknown };
    const lire = contexte.getExtension;
    contexte.getExtension = function (nom) {
      return nom.startsWith("EXT_color_buffer") ? null : lire.call(this, nom);
    };
  });
  const averti = page.waitForEvent("console", { predicate: annonce, timeout: 10_000 }).catch(() => null);
  await page.goto("/?forcer3d");
  await averti;
  await expect(page.locator("html")).not.toHaveClass(/univers/);
});

test("quitter la vue en plan : la caméra tourne en chemin, sans basculer d'un coup", async ({ page }) => {
  await page.goto("/cas-concrets/?forcer3d");
  await avecScene(page);
  const sauts = await page.evaluate(() => {
    const u = (window as any).__slifer.univers;
    u.suspendre(true);
    /* Le trajet vers une page métier, rejoué image par image. */
    const plan = { ...u.etats.get("plan") };
    u.suivi = { ...u.etats.get("metier_1") };
    const angles: number[] = [];
    for (let t = 0; t <= 2600; t += 40) {
      u.depart = { etat: plan, debut: performance.now() - t };
      u.rendre();
      /* Le sens de la ligne, tel qu'il se voit à l'écran. */
      const [a, b] = [0, 1].map((d) => u.camera.localToWorld(u.camera.position.clone().set(d ? 1 : 0, 0, 0)));
      angles.push((Math.atan2(b.z - a.z, b.x - a.x) * 180) / Math.PI);
    }
    return angles.slice(1).map((v, i) => Math.abs(((v - angles[i]! + 540) % 360) - 180));
  });
  expect(sauts.length).toBeGreaterThan(50);
  expect(Math.max(...sauts)).toBeLessThan(25);
});

test("changer de finesse ne fait pas clignoter le sol", async ({ page }) => {
  await page.goto("/methode-et-prix/?forcer3d");
  await avecScene(page);
  const ecart = await page.evaluate(() => {
    const u = (window as any).__slifer.univers;
    u.suspendre(true);
    u.suivi = { ...u.etats.get("cas_porte_1") };
    const petite = document.createElement("canvas");
    [petite.width, petite.height] = [48, 64];
    const c = petite.getContext("2d", { willReadFrequently: true })!;
    const image = () => {
      u.rendre();
      c.drawImage(document.querySelector<HTMLCanvasElement>(".toile")!, 0, 0, 48, 64);
      return c.getImageData(0, 0, 48, 64).data;
    };
    /* Au palier 3, l'ombre et le reflet se refont à tour de rôle. */
    u.palier = 3;
    u.reglerFinesse();
    image();
    const stable = image();
    const ecarts = [0, 1].map((tour) => {
      u.tour = tour;
      u.palier = 4;
      u.reglerFinesse();
      u.palier = 3;
      u.reglerFinesse();
      const premiere = image();
      image();
      return stable.reduce((pire, v, i) => Math.max(pire, Math.abs(v - premiere[i]!)), 0);
    });
    return Math.max(...ecarts);
  });
  expect(ecart).toBeLessThan(12);
});

test("l'atelier s'ouvre aussi sur un cas atteint par un lien", async ({ page }) => {
  const erreurs = surveiller(page);
  await page.goto("/?forcer3d&atelier");
  await avecScene(page);
  await expect(page.locator("#atelier")).toBeVisible();
  await aller(page, "/experts-comptables/trente-deux-reponses/");
  /* Les réglages de la vue affichée, et ceux du cas gardés dans le moteur. */
  await expect(page.locator("#atelier")).toContainText("cas_", { timeout: 20_000 });
  await expect(page.locator("#atelier")).toContainText("Caméra avancée");
  expect(await page.evaluate(() => (window as any).__slifer.univers.cas.vues.length)).toBeGreaterThan(5);
  expect(erreurs).toEqual([]);
});

test("un à-coup ne fait pas perdre sa finesse à la 3D, une vraie lenteur si", async ({ page }) => {
  await page.goto("/?forcer3d");
  await avecScene(page);
  const paliers = await page.evaluate(() => {
    const u = (window as any).__slifer.univers;
    u.suspendre(true);
    u.palier = 0;
    u.reprendreMesure();
    const images = (combien: number, duree: number) => {
      for (let i = 0; i < combien; i++) u.adapter(duree);
      return u.palier as number;
    };
    /* Un écran à soixante images par seconde. Quatre pages de suite, l'arrivée de la scène en retient une ou deux. */
    images(120, 16.7);
    for (let i = 0; i < 4; i++) {
      images(1, 180);
      images(1, 90);
      images(300, 16.7);
    }
    const apresAcoups = u.palier as number;
    /* Puis chaque image demande quarante millisecondes. */
    return [apresAcoups, images(60, 40)];
  });
  expect(paliers[0]).toBe(0);
  expect(paliers[1]).toBeGreaterThan(0);
});

test("après un passage lent, la 3D retrouve sa finesse sur un écran ordinaire", async ({ page }) => {
  await page.goto("/?forcer3d");
  await avecScene(page);
  const [apresLenteur, plusTard, changements] = await page.evaluate(() => {
    const u = (window as any).__slifer.univers;
    u.suspendre(true);
    u.palier = 0;
    u.patience = 0.5;
    u.reprendreMesure();
    for (let i = 0; i < 38; i++) u.adapter(40);
    const apresLenteur = u.palier as number;
    /* Une minute à soixante images par seconde. */
    for (let i = 0; i < 3600; i++) u.adapter(16.7);
    const plusTard = u.palier as number;
    /* Un appareil qui ne tient ce rythme qu'à une finesse plus basse n'hésite pas sans fin : dix minutes, quelques essais. */
    let changements = 0;
    for (let i = 0, avant = u.palier; i < 36_000; i++) {
      u.adapter(u.palier ? 16.7 : 30);
      if (u.palier !== avant) changements++;
      avant = u.palier;
    }
    return [apresLenteur, plusTard, changements];
  });
  expect(apresLenteur).toBeGreaterThan(0);
  expect(plusTard).toBe(0);
  expect(changements).toBeLessThan(14);
});

test("derrière une page unie, la 3D ne dessine rien et revient aussitôt", async ({ page }) => {
  await page.goto("/avocats/renvoi-faux/?forcer3d");
  await avecScene(page);
  await page.waitForFunction(() => (window as any).__slifer.univers.cas?.pose);
  const dessins = await page.evaluate(async () => {
    const u = (window as any).__slifer.univers;
    u.suspendre(true);
    u.depart = u.suivi = null;
    let dessins = 0;
    const { render } = u.renderer;
    u.renderer.render = (...a: unknown[]) => (dessins++, render.apply(u.renderer, a));
    const compter = (voile: number, images: number) => {
      for (const e of u.etats.values()) e.voile = voile;
      dessins = 0;
      for (let i = 0; i < images; i++) {
        u.temps += 0.016;
        u.rendre();
      }
      return dessins;
    };
    const uneImage = compter(0.5, 1);
    const unies = compter(1, 5);
    const temps = u.temps;
    const encore = compter(1, 5);
    const retour = compter(0.5, 1);
    /* Une fenêtre redimensionnée vide la toile : l'image unie se refait. */
    compter(1, 1);
    u.largeur = 0;
    u.dimensionner();
    return { uneImage, unies, encore, avance: u.temps > temps, retour, redimensionnee: compter(1, 1) };
  });
  expect(dessins.uneImage).toBeGreaterThan(0);
  expect(dessins.unies).toBe(dessins.uneImage);
  expect(dessins.encore).toBe(0);
  expect(dessins.avance).toBe(true);
  expect(dessins.retour).toBe(dessins.uneImage);
  expect(dessins.redimensionnee).toBe(dessins.uneImage);
});

test("un téléphone qui ménage sa batterie garde une image nette", async ({ page }) => {
  await page.goto("/?forcer3d");
  await avecScene(page);
  const [bride, lent] = await page.evaluate(() => {
    const u = (window as any).__slifer.univers;
    u.suspendre(true);
    const images = (duree: (palier: number) => number) => {
      u.palier = 0;
      u.seuil = 23;
      u.reprendreMesure();
      for (let i = 0; i < 1500; i++) u.adapter(duree(u.palier));
      return u.palier as number;
    };
    /* Trente images par seconde, quelle que soit la finesse. Puis un appareil qui ne tient ce rythme qu'au plus flou. */
    return [images(() => 33.4), images((palier) => (palier === 4 ? 33.4 : 70))];
  });
  expect(bride).toBe(0);
  expect(lent).toBe(4);
});

test("d'un métier à l'autre, le regard glisse sans traverser le hall à toute allure", async ({ page }) => {
  await page.goto("/?forcer3d");
  await avecScene(page);
  const { survols, retour, clic } = await page.evaluate(() => {
    const u = (window as any).__slifer.univers;
    u.suspendre(true);
    const dt = 1 / 60;
    /* L'allure du moment, gardée d'un métier au suivant : changer d'avis en chemin ne doit pas donner d'à-coup non plus. */
    let avant = 0;
    const suivre = (nom: string | null, secondes: number) => {
      u.viser(nom);
      let [plusVite, aCoup, arrivee] = [0, 0, 0];
      const but = nom ? u.etats.get(nom).voie : u.etats.get("accueil").voie;
      for (let t = 0; t < secondes; t += dt) {
        const ici = u.suivi.voie;
        u.rejoindreVisee(dt);
        const vitesse = ((u.suivi?.voie ?? but) - ici) / dt;
        plusVite = Math.max(plusVite, Math.abs(vitesse));
        aCoup = Math.max(aCoup, Math.abs(vitesse - avant));
        avant = vitesse;
        if (!u.suivi) break;
        if (Math.abs(u.suivi.voie - but) > 0.05) arrivee = t;
      }
      return { plusVite, aCoup, arrivee, reste: Math.abs((u.suivi?.voie ?? but) - but) };
    };
    /* Le voisin, tout au bout du hall, puis un changement d'avis en chemin. */
    const survols = [suivre("metier_2", 4), suivre("metier_5", 8), suivre("metier_1", 1), suivre("metier_4", 8)];
    const retour = suivre(null, 10);
    /* Le clic, sans survol, comme sur un téléphone : de la première ligne à la dernière. */
    const depart = { ...u.courant, voie: 2, ligne: 2 };
    const voies: number[] = [];
    for (let t = 0; t <= 5000; t += 100) {
      u.depart = { etat: depart, debut: performance.now() - t };
      u.rendre();
      voies.push(u.courant.voie);
    }
    const clic = Math.max(...voies.slice(1).map((v, i) => Math.abs(v - voies[i]!) / 0.1));
    return { survols, retour, clic };
  });
  /* En lignes par seconde. Avant : seize, dès la première image. */
  for (const s of [...survols, retour]) {
    expect(s.plusVite).toBeLessThan(1.6);
    /* D'une image à la suivante : même un demi-tour en pleine course reste souple. */
    expect(s.aCoup).toBeLessThan(0.3);
  }
  for (const s of [survols[0]!, survols[1]!, survols[3]!, retour]) expect(s.reste).toBeLessThan(0.02);
  /* Le voisin ne se fait pas attendre pour autant. */
  expect(survols[0]!.arrivee).toBeLessThan(2.2);
  expect(survols[1]!.arrivee).toBeLessThan(4.5);
  expect(clic).toBeLessThan(3);
});

test("en arrivant sur un cas depuis une autre ligne, aucun bac ne passe devant sa scène", async ({ page }) => {
  await page.goto("/avocats/renvoi-faux/?forcer3d");
  await avecScene(page);
  await page.waitForFunction(() => (window as any).__slifer.univers.cas?.pose);
  const releves = await page.evaluate(() => {
    const u = (window as any).__slifer.univers;
    u.suspendre(true);
    const voie = u.etats.get("cas_face").voie;
    const [, bacs] = u.decor.monde.children.filter((o: any) => o.isInstancedMesh);
    /* La fin du trajet depuis l'accueil : la caméra est là, la lumière pas encore tout à fait. */
    return [0.6, 0.8, 0.95].map((part) => {
      const depart = { ...u.etats.get("accueil"), s: 40 };
      u.depart = { etat: depart, debut: performance.now() - part * (1500 + 550 * Math.abs(depart.voie - voie)) };
      u.rendre();
      let [devant, ailleurs] = [0, 0];
      const a = bacs.instanceMatrix.array;
      for (let i = 0; i < bacs.count; i++) {
        const surSaLigne = Math.abs(a[i * 16 + 12] - voie * 7) < 0.1;
        const s = -a[i * 16 + 14];
        if (surSaLigne && s > 42 && s < 72) devant++;
        else ailleurs++;
      }
      return { devant, ailleurs, enChemin: u.courant.ligne !== voie };
    });
  });
  expect(releves.every((r) => r.enChemin)).toBe(true);
  expect(releves[0]!.ailleurs).toBeGreaterThan(0);
  expect(releves.map((r) => r.devant)).toEqual([0, 0, 0]);
});
