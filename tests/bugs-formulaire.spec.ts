import { expect, test, type Page, type Route } from "@playwright/test";
import { typo } from "../src/scripts/texte";
import { commun, confidentialite, nomDe } from "./outils";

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

test("changer de page pendant l'envoi : la demande partie n'est ni proposée à nouveau, ni affichée ailleurs", async ({ page }) => {
  const erreurs: string[] = [];
  page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
  const { envois, repondre } = await retenir(page);
  await remplir(page);
  await patienter(page);
  await bouton(page).click();
  await expect.poll(() => envois.length).toBe(1);
  await suivre(page, "/confidentialite/");
  await expect(page.locator("h1")).toHaveText(confidentialite);
  await repondre(200);
  await page.waitForTimeout(300);
  expect(erreurs).toEqual([]);
  await page.goBack();
  await expect(page).toHaveURL(/avocats/);
  await expect(reponse(page)).toContainText("camille@example.com");
  await expect(page.locator("#tache")).toHaveValue("");
  /* La page suivante propose un formulaire neuf. */
  await suivre(page, "/syndics-de-copropriete/");
  await expect(page.locator("#metier")).toHaveValue(nomDe("syndics-de-copropriete"));
  await expect(reponse(page)).toBeEmpty();
  await expect(page.locator("#tache")).toHaveValue("");
});

test("changer de page pendant l'envoi : pas de second envoi, et la page lue ne saute pas", async ({ page }) => {
  const { envois, repondre } = await retenir(page);
  await remplir(page);
  await patienter(page);
  await bouton(page).click();
  await expect.poll(() => envois.length).toBe(1);
  await suivre(page, "/syndics-de-copropriete/");
  await expect(page.locator("#metier")).toHaveValue(nomDe("syndics-de-copropriete"));
  await expect(bouton(page)).toBeDisabled();
  await repondre(200);
  await expect(reponse(page)).toContainText("camille@example.com");
  await expect(page.locator("#tache")).toHaveValue("");
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(envois).toHaveLength(1);
});

test("changer de page pendant l'envoi : un échec se voit au retour, avec le texte", async ({ page }) => {
  const { envois, repondre } = await retenir(page);
  await remplir(page);
  await patienter(page);
  await bouton(page).click();
  await expect.poll(() => envois.length).toBe(1);
  await suivre(page, "/confidentialite/");
  await expect(page.locator("h1")).toHaveText(confidentialite);
  await repondre(500);
  await page.waitForTimeout(300);
  await page.goBack();
  await expect(page).toHaveURL(/avocats/);
  await expect(reponse(page).locator("a")).toHaveAttribute("href", /^mailto:/);
  await expect(page.locator("#tache")).toHaveValue(TACHE);
  await expect(bouton(page)).toBeEnabled();
});

test("un visiteur dont le champ caché a été rempli tout seul peut quand même écrire", async ({ page }) => {
  let envois = 0;
  await page.route(SERVICE, (r) => (envois++, r.fulfill({ status: 200, body: "OK" })));
  await remplir(page);
  await page.evaluate(() => ((document.querySelector("[name=site_web]") as HTMLInputElement).value = "https://exemple.fr"));
  await patienter(page);
  await bouton(page).click();
  await expect(reponse(page).locator("a")).toHaveAttribute("href", /^mailto:/);
  await expect(reponse(page)).toBeFocused();
  expect(envois).toBe(0);
  await bouton(page).click();
  await expect(reponse(page)).toContainText("camille@example.com");
  expect(envois).toBe(1);
});

test("revenir de la page Confidentialité et envoyer aussitôt", async ({ page }) => {
  await page.route(SERVICE, (r) => r.fulfill({ status: 200, body: "OK" }));
  await remplir(page);
  await patienter(page);
  await page.locator("[data-contact] a[href='/confidentialite/']").click();
  await expect(page.locator("h1")).toHaveText(confidentialite);
  await page.goBack();
  await expect(page.locator("#tache")).toHaveValue(TACHE);
  await bouton(page).click();
  await expect(reponse(page)).toContainText("camille@example.com");
});

test("le métier choisi suit le visiteur d'une page à l'autre", async ({ page }) => {
  let message = "";
  await page.route(SERVICE, (r) => ((message = r.request().postDataJSON().template_params.message), r.fulfill({ status: 200, body: "OK" })));
  await remplir(page, "/");
  await page.locator("#metier").selectOption(nomDe("avocats"));
  await suivre(page, "/methode-et-prix/");
  await expect(page.locator("#tache")).toHaveValue(TACHE);
  await expect(page.locator("#metier")).toHaveValue(nomDe("avocats"));
  /* Une page métier lue par curiosité ne remplace pas ce qu'il a dit de lui. */
  await suivre(page, "/syndics-de-copropriete/");
  await expect(page.locator("#tache")).toHaveValue(TACHE);
  await patienter(page);
  await bouton(page).click();
  await expect(reponse(page)).toContainText("camille@example.com");
  expect(message).toContain(`Métier : ${nomDe("avocats")}`);
});

test("le métier de la page suit la tâche écrite sur cette page", async ({ page }) => {
  await remplir(page, "/avocats/");
  await suivre(page, "/methode-et-prix/");
  await expect(page.locator("#tache")).toHaveValue(TACHE);
  await expect(page.locator("#metier")).toHaveValue(nomDe("avocats"));
});

test("une adresse e-mail incomplète est signalée", async ({ page }) => {
  let envois = 0;
  await page.route(SERVICE, (r) => (envois++, r.fulfill({ status: 200, body: "OK" })));
  await remplir(page);
  await patienter(page);
  await page.locator("#email").fill("camille@example");
  await bouton(page).click();
  await expect(page.locator(".faute")).toContainText("adresse e-mail valide");
  expect(envois).toBe(0);
  await page.locator("#email").fill("camille.essai+devis@cabinet-essai.example.fr");
  await expect(page.locator(".faute")).toHaveCount(0);
});

test("les fautes sont lues avec leur champ, et s'effacent quand un lien écrit la tâche", async ({ page }) => {
  await page.goto("/avocats/");
  await bouton(page).click();
  await expect(page.locator("#nom")).toHaveAccessibleDescription("Indiquez votre nom.");
  await expect(page.locator("#tache")).toHaveAccessibleDescription(/Décrivez la tâche.*Exemple/s);
  await page.locator("[data-tache]").first().click();
  await expect(page.locator("#tache")).not.toHaveValue("");
  await expect(page.locator("#tache")).not.toHaveAttribute("aria-invalid");
  await expect(page.locator("#tache")).toHaveAccessibleDescription(/^Exemple/);
});

test("l'e-mail de secours s'ouvre même pour un long texte", async ({ page }) => {
  await page.route(SERVICE, (r) => r.fulfill({ status: 500, body: "KO" }));
  await remplir(page);
  await page.locator("#tache").fill(`${"Vérifier l'échéance é😀 et relancer. ".repeat(90)}`);
  await patienter(page);
  await bouton(page).click();
  const lien = await reponse(page).locator("a").getAttribute("href");
  /* Au-delà de 2 048 signes, Chrome sous Windows n'ouvre rien. */
  expect(lien!.length).toBeLessThan(2000);
  const corps = decodeURIComponent(lien!.split("&body=")[1]!);
  expect(corps).toContain("Camille Essai");
  expect(corps).toContain(`Métier : ${nomDe("avocats")}`);
  expect(corps).toContain("Vérifier l'échéance é😀");
  expect(corps).toContain("Copiez ici la suite");
  expect(corps).not.toMatch(/[^\r]\n/);
});

test("après un envoi, « Commencer par là » rouvre le formulaire", async ({ page }) => {
  await page.route(SERVICE, (r) => r.fulfill({ status: 200, body: "OK" }));
  await remplir(page);
  await patienter(page);
  await bouton(page).click();
  await expect(reponse(page)).toContainText("camille@example.com");
  const lien = page.locator("#gains [data-tache]").first();
  await lien.click();
  await expect(page.locator("#tache")).toBeVisible();
  await expect(page.locator("#tache")).toHaveValue(`${await lien.getAttribute("data-tache")}.\n`);
  await expect(page.locator("[data-invite] .titre")).toHaveText(typo(commun.contact.titre));
  await expect(page.locator("[data-invite] .chapo")).toBeVisible();
  await expect(reponse(page)).toBeEmpty();
});

test("sans script, le formulaire passe par la messagerie au lieu de se perdre dans l'adresse", async ({ browser, baseURL }) => {
  const contexte = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await contexte.newPage();
  await page.goto("/avocats/");
  const form = page.locator("[data-contact]");
  await expect(form).toHaveAttribute("action", /^mailto:solutions@slifer\.fr/);
  await page.locator("#nom").fill("Camille Essai");
  await page.locator("#email").fill("camille@example.com");
  await page.locator("#tache").fill(TACHE);
  await bouton(page).click();
  await page.waitForTimeout(500);
  expect(page.url()).toBe(`${baseURL}/avocats/`);
  await expect(page.locator("#tache")).toHaveValue(TACHE);
  await contexte.close();
});

/** La mise en page de la 3D, sans calculer la scène. */
async function ouvrirAvecMiseEnPage3d(page: Page, chemin: string, width: number, height: number) {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width, height });
  await page.goto(chemin);
  /* La page précédente répond parfois encore juste après `goto`. */
  await page.waitForFunction((c) => location.pathname === c && "__slifer" in window, chemin);
  await page.evaluate(() => document.documentElement.classList.add("univers"));
}
const defiler = (page: Page, cible: string, part: number) =>
  page.evaluate(
    ([cible, part]) => {
      const s = document.querySelector<HTMLElement>(cible)!;
      scrollTo({ top: s.getBoundingClientRect().top + scrollY + (s.offsetHeight - innerHeight) * part, behavior: "instant" });
    },
    [cible, part] as const,
  );

for (const [l, h] of [[844, 390], [667, 375], [1024, 768], [1180, 820]] as const) {
  test(`la méthode en ${l} x ${h} : le prix de chaque étape se lit, et le grand dossier ne passe pas sous le texte`, async ({ page }) => {
    await ouvrirAvecMiseEnPage3d(page, "/methode-et-prix/", l, h);
    const barre = (await page.locator(".entete .appel").boundingBox())!;
    const limite = l <= 896 ? h - barre.height : h;
    for (let i = 0; i < 4; i++) {
      await defiler(page, "#methode", i / 3);
      await page.waitForTimeout(700);
      const etape = page.locator("#methode .etape").nth(i);
      const payer = (await etape.locator(".payer").boundingBox())!;
      expect(payer.y + payer.height, `étape ${i + 1}`).toBeLessThanOrEqual(limite);
      /* Bord gauche du grand dossier, relevé dans la scène. Sous 48 rem, le texte est posé sur un voile. */
      if (l > 768) expect(payer.x + payer.width, `étape ${i + 1}`).toBeLessThanOrEqual(0.7156 * l - 0.33 * h);
    }
  });
}

for (const [l, h] of [[1366, 640], [1280, 720], [1024, 768]] as const) {
  test(`l'histoire en ${l} x ${h} : le document ne couvre pas l'étape où le visiteur valide`, async ({ page }) => {
    for (const chemin of ["/", "/avocats/", "/organismes-de-formation/"]) {
      await ouvrirAvecMiseEnPage3d(page, chemin, l, h);
      await defiler(page, ".passage", 1);
      await expect(page.locator(".passage")).toHaveClass(/traverse/);
      const feuille = (await page.locator(".piste .feuille").boundingBox())!;
      const etape = (await page.locator(".rapide .humain .moment").boundingBox())!;
      expect(feuille.y + feuille.height, chemin).toBeLessThanOrEqual(etape.y);
      const titre = (await page.locator(".rapide .intitule").boundingBox())!;
      expect(titre.y, chemin).toBeGreaterThanOrEqual(0);
    }
  });
}

test("les engagements en 320 x 568 : aucun texte ne passe sous le bouton", async ({ page }) => {
  await ouvrirAvecMiseEnPage3d(page, "/methode-et-prix/", 320, 568);
  const barre = await page.locator(".entete .appel").evaluate((e) => e.getBoundingClientRect().height);
  const etapes = page.locator("#engagements .etape");
  /* La dernière étape défile normalement : elle finit toujours par se montrer. */
  for (let i = 0; i < 3; i++) {
    const place = await etapes.nth(i).evaluate((e) => parseFloat(getComputedStyle(e).top) + (e as HTMLElement).offsetHeight);
    expect(place, `engagement ${i + 1}`).toBeLessThanOrEqual(568 - barre);
  }
});

test.describe("sans script", () => {
  test.use({ javaScriptEnabled: false });
  test("l'estimation affichée est complète, avec le même avis qu'avec le script", async ({ page, browser, baseURL }) => {
    const avec = await browser.newPage({ baseURL: baseURL!, javaScriptEnabled: true });
    for (const chemin of ["/avocats/", "/experts-comptables/"]) {
      await page.goto(chemin);
      await avec.goto(chemin);
      await avec.waitForFunction(() => (window as unknown as { __slifer?: object }).__slifer);
      for (const bloc of ["[data-montant]", "[data-avis]", "[data-heures]", "[data-seuil-atteint]"]) {
        const texte = await avec.locator(bloc).textContent();
        expect(texte).toBeTruthy();
        expect(await page.locator(bloc).textContent()).toBe(texte);
      }
    }
    await avec.close();
  });
});

test("une nouvelle version mise en ligne pendant la visite : la demande ne part qu'une fois", async ({ page }) => {
  let envois = 0;
  await page.route(SERVICE, (r) => (envois++, r.fulfill({ status: 200, body: "OK" })));
  /* La page suivante vient de la nouvelle version : son script porte un autre nom. */
  await page.route("**/avocats/", async (r) => {
    const reponse = await r.fetch();
    const neuf = (await reponse.text()).replace(/(<script type="module" src="[^"]+Page\.astro[^"]+\.js)"/, '$1?neuf"');
    expect(neuf).toContain("?neuf");
    await r.fulfill({ response: reponse, body: neuf });
  });
  await page.goto("/");
  await page.locator("#tache").fill(TACHE);
  await page.evaluate(() => ((window as any).avant = true));
  await suivre(page, "/avocats/");
  await expect.poll(() => page.evaluate(() => !(window as any).avant && !!window.__slifer).catch(() => false)).toBe(true);
  /* Ce qui était écrit est toujours là. */
  await expect(page.locator("#tache")).toHaveValue(TACHE);
  await page.locator("#nom").fill("Camille Essai");
  await page.locator("#email").fill("camille@example.com");
  await patienter(page);
  await bouton(page).click();
  await expect(reponse(page)).toContainText("camille@example.com");
  await page.waitForTimeout(300);
  expect(envois).toBe(1);
});

test("changer le réglage « moins d'animations » n'efface pas le message en cours", async ({ page }) => {
  await remplir(page, "/");
  await page.locator("#metier").selectOption(nomDe("avocats"));
  await page.evaluate(() => ((window as any).avant = true));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => page.evaluate(() => !(window as any).avant && !!window.__slifer).catch(() => false)).toBe(true);
  await expect(page.locator("#tache")).toHaveValue(TACHE);
  await expect(page.locator("#nom")).toHaveValue("Camille Essai");
  await expect(page.locator("#metier")).toHaveValue(nomDe("avocats"));
});
