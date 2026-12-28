import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { parse, stringify } from "yaml";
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

type Champ = { name: string; type?: string; component?: string; required?: boolean; list?: boolean | { min?: number; max?: number }; fields?: Champ[]; options?: { maxlength?: number } };
type Fiche = { name: string; path: string; fields?: Champ[] };
type Valeurs = Record<string, unknown>;
type Schema = { safeParse(v: unknown): { success: boolean; data?: unknown; error?: { issues: { path: PropertyKey[]; message: string }[] } } };

test("l'éditeur en ligne peut enregistrer chaque fichier sans casser le site", async () => {
  /* Les règles sont celles du site, pas une copie. Hors d'Astro, il manque seulement le module qui les enregistre. */
  registerHooks({ resolve: (nom, contexte, suite) => (nom === "astro:content" ? { url: "data:text/javascript,export const defineCollection = (c) => c;", shortCircuit: true } : suite(nom, contexte)) });
  const { collections } = (await import("../src/content.config")) as unknown as { collections: Record<string, { schema: Schema }> };
  const regles = (chemin: string) => {
    const [, dossier, nom] = chemin.match(/^src\/content\/(?:(\w+)\/)?(.+)\.yml$/)!;
    const cle = !dossier || dossier === "site" ? nom!.replace(/-(\w)/g, (_, l: string) => l.toUpperCase()) : dossier;
    return collections[cle]!.schema;
  };
  const editeur = parse(readFileSync(".pages.yml", "utf8")) as { components: Record<string, Champ>; content: { items: Fiche[] }[] };
  const soucis: string[] = [];
  for (const { path, fields } of editeur.content.flatMap((g) => g.items)) {
    const fichiers = (statSync(path).isDirectory() ? readdirSync(path).map((f) => `${path}/${f}`) : [path]).filter((f) => f.endsWith(".yml"));
    for (const f of fields ? fichiers : []) {
      const schema = regles(f);
      const texte = readFileSync(f, "utf8");
      const valeurs = parse(texte, { merge: true }) as Valeurs;
      const verifier = (ici: string, quoi: string) => {
        const { error } = schema.safeParse(valeurs);
        if (error) soucis.push(`${ici} : ${quoi}, ${error.issues[0]!.message}`);
      };
      /* L'éditeur réécrit tout le fichier et retire les guillemets qu'il juge inutiles : une date entre guillemets n'en a plus. */
      const relu = parse(stringify(valeurs), { customTags: ["timestamp"] });
      expect(schema.safeParse(relu).data, f).toEqual(schema.safeParse(valeurs).data);
      /** Ce qu'un champ laissé de côté devient dans le fichier. */
      const vide = (c: Champ): unknown => (c.list ? [] : c.type === "object" ? Object.fromEntries(c.fields!.map((x) => [x.name, vide({ ...editeur.components[x.component ?? ""], ...x })])) : c.type === "boolean" ? false : "");
      const parcourir = (champs: Champ[], bloc: Valeurs, ou: string) => {
        for (const champ of champs) {
          const c = { ...editeur.components[champ.component ?? ""], ...champ };
          const v = bloc[c.name];
          const ici = `${ou}.${c.name}`;
          const bornes = typeof c.list === "object" ? c.list : {};
          const absent = v === undefined || v === null || v === "";
          if (absent && c.required) soucis.push(`${ici} : obligatoire dans l'éditeur, absent du fichier`);
          if (c.list && !absent && !Array.isArray(v)) soucis.push(`${ici} : une liste est attendue`);
          if (Array.isArray(v) && (v.length < (bornes.min ?? 0) || v.length > (bornes.max ?? Infinity))) soucis.push(`${ici} : ${v.length} éléments refusés`);
          if (!c.required && (absent || c.type !== "object")) {
            bloc[c.name] = vide(c);
            verifier(ici, "laissé vide");
          }
          if (["string", "text"].includes(c.type!) && !/^(#|https?:)/.test(String(v))) {
            const long = "x".repeat(c.options?.maxlength ?? 400);
            bloc[c.name] = c.list ? [long] : long;
            verifier(ici, `${long.length} caractères`);
          }
          bloc[c.name] = v;
          if (v === undefined) delete bloc[c.name];
          if (c.fields && !absent) for (const o of (c.list ? v : [v]) as Valeurs[]) parcourir(c.fields, o, ici);
        }
      };
      parcourir(fields!, valeurs, f);
    }
  }
  expect([...new Set(soucis)]).toEqual([]);
});
