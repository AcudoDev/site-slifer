import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { parse } from "yaml";
import { cas } from "./outils";

/* Ce qui ne se voit pas dans Chromium : Safari, Firefox, l'éditeur en ligne. */

test("Safari : un choix touché du doigt mène au résultat, les flèches du clavier non", async ({ page }) => {
  /* Safari ramène un bouton radio sans taille écrite à 13 px dans son coin (WebKit, RenderTheme). Le doigt touche alors l'étiquette, et le clic
     qu'elle relaie porte un « detail » à 0, comme au clavier (SimulatedClick.cpp). */
  await page.addInitScript(() => {
    let relais = false;
    addEventListener("pointerdown", () => (relais = false), true);
    addEventListener("click", (e) => (relais ||= !(e.target instanceof HTMLInputElement)), true);
    const lire = Object.getOwnPropertyDescriptor(UIEvent.prototype, "detail")!.get!;
    Object.defineProperty(UIEvent.prototype, "detail", {
      get(this: UIEvent) {
        return relais && this.target instanceof HTMLInputElement ? 0 : lire.call(this);
      },
    });
  });
  await page.goto(cas[0]!);
  await page.addStyleTag({ content: "@layer safari { input[type=radio] { width: 13px; height: 13px } }" });
  const choix = page.locator("#decision label");
  await choix.first().scrollIntoViewIfNeeded();
  await page.locator("#decision input").first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#decision input").nth(1)).toBeChecked();
  await expect(page.locator("#decision form")).toHaveClass(/clavier/);
  await page.waitForTimeout(600);
  expect(new URL(page.url()).hash).toBe("");
  await choix.nth(2).click();
  await expect(page).toHaveURL(/#issue-c$/);
});

test("Firefox : après un rechargement, la réponse montrée est celle de la case cochée", async ({ page }) => {
  /* Firefox recoche de lui-même le choix d'avant le rechargement (nsContentUtils::GenerateStateKey), avant que le script de la page ne parte. */
  await page.addInitScript(() => {
    new MutationObserver((_, vue) => {
      const champ = document.querySelectorAll<HTMLInputElement>("#decision input[type=radio]")[1];
      if (!champ) return;
      vue.disconnect();
      champ.checked = true;
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(cas[0]!);
  await expect(page.locator("#decision input").nth(1)).toBeChecked();
  await expect(page.locator("[data-choisir]").nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-issue]").nth(1)).toBeVisible();
  await expect(page.locator("[data-issue]").first()).toBeHidden();
});

test("Safari : les liens restent soulignés", async ({ page, request }) => {
  /* Safari n'accepte l'épaisseur dans « text-decoration » que depuis la version 26.2 : avant, il ignore toute la ligne. */
  const reunies: string[] = [];
  for (const chemin of ["/", "/methode-et-prix/", "/mentions-legales/", ...cas]) {
    const html = await (await request.get(chemin)).text();
    const feuilles = await Promise.all([...html.matchAll(/href="([^"]+\.css)"/g)].map(async ([, f]) => (await request.get(f!)).text()));
    for (const [ligne] of [html, ...feuilles].join("\n").matchAll(/[;{\s]text-decoration:[^;}]*\d[^;}]*/g)) reunies.push(`${chemin} ${ligne}`);
  }
  expect(reunies).toEqual([]);
  /* L'épaisseur voulue est toujours là. */
  await page.goto("/mentions-legales/");
  const lien = page.locator("main a").first();
  await expect(lien).toHaveCSS("text-decoration-line", "underline");
});

type Champ = { name: string; type?: string; component?: string; required?: boolean; list?: boolean | { min?: number; max?: number }; fields?: Champ[] };
type Fiche = { name: string; path: string; fields?: Champ[] };

test("l'éditeur en ligne peut enregistrer chaque fichier sans casser le site", () => {
  const editeur = parse(readFileSync(".pages.yml", "utf8")) as { components: Record<string, Champ>; content: { items: Fiche[] }[] };
  const soucis: string[] = [];
  const lire = (champs: Champ[], valeur: Record<string, unknown>, ou: string) => {
    for (const c of champs) {
      const { name, type, required, list, fields } = { ...editeur.components[c.component ?? ""], ...c };
      const v = valeur[name];
      const ici = `${ou}.${name}`;
      if (v === undefined || v === null || v === "") {
        if (required) soucis.push(`${ici} : obligatoire dans l'éditeur, absent du fichier`);
        /* L'éditeur écrit une liste ou un bloc vide à la place de ce qui manque. Seuls ces trois champs l'acceptent. */
        else if ((list || type === "object") && !["deja_la", "preuve", "curseur"].includes(name)) soucis.push(`${ici} : serait écrit vide`);
        continue;
      }
      const bornes = typeof list === "object" ? list : {};
      if (list && !Array.isArray(v)) soucis.push(`${ici} : une liste est attendue`);
      if (Array.isArray(v) && (v.length < (bornes.min ?? 0) || v.length > (bornes.max ?? Infinity))) soucis.push(`${ici} : ${v.length} éléments refusés`);
      if (fields) for (const o of (list ? v : [v]) as Record<string, unknown>[]) lire(fields, o, ici);
    }
  };
  for (const { path, fields } of editeur.content.flatMap((g) => g.items)) {
    const fichiers = statSync(path).isDirectory() ? readdirSync(path).map((f) => `${path}/${f}`) : [path];
    if (fields) for (const f of fichiers.filter((f) => f.endsWith(".yml"))) lire(fields, parse(readFileSync(f, "utf8"), { merge: true }) as Record<string, unknown>, f);
  }
  expect(soucis).toEqual([]);
});
