import { expect, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";

export const metiers = readdirSync("src/content/metiers").map((f) => f.replace(".yml", ""));
export const cas = readdirSync("src/content/cas").map((f) => {
  const metier = readFileSync(`src/content/cas/${f}`, "utf8").match(/^metier: (.+)$/m)![1];
  return `/${metier}/${f.replace(".yml", "")}/`;
});

/**
 * Ouvre une page après une autre. Au départ de la première, le site note l'endroit lu dans l'historique : `goto` peut alors se croire arrivé
 * trop tôt, et `waitForURL` manquer la vraie arrivée. On interroge donc la page elle-même.
 */
export async function allerSur(page: Page, chemin: string) {
  await page.goto(chemin);
  await page.waitForFunction((c) => location.pathname === c && document.readyState === "complete", chemin);
}

export function surveiller(page: Page) {
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
  page.on("response", (r) => r.status() >= 400 && erreurs.push(`${r.status()} ${r.url()}`));
  return erreurs;
}

/** Le texte du premier écran garde un contraste de 4,5 devant la vraie image 3D. */
export async function lirePremierEcran(page: Page, largeur: number, chemin: string) {
  const tailles = largeur > 900 ? [{ width: 1440, height: 900 }] : [{ width: 390, height: 844 }, { width: 360, height: 640 }];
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
}

/** La scène s'affiche pareil sur une puce de téléphone, à chaque endroit donné de la page. */
export async function comparerPuce(page: Page, largeur: number, chemin: string, cibles: string[]) {
  /* Sur ces puces, un calcul indéfini (racine ou puissance d'un nombre négatif) donne une tache noire cernée de blanc. La machine de test
     le tolère : on compare donc la scène normale à la même scène où pow() refuse les nombres négatifs. */
  await page.setViewportSize({ width: Math.min(largeur, 420), height: 560 });
  const images = async (strict: boolean) => {
    await page.goto(`${chemin}?forcer3d&photo${strict ? "&strict" : ""}`);
    await expect(page.locator("html")).toHaveClass(/univers/, { timeout: 30_000 });
    return page.evaluate((cibles) => {
      const s = window as unknown as { __slifer: { univers: { rendreA(t: number): void } } };
      return cibles.map((cible) => {
        scrollTo({ top: document.querySelector(cible)!.getBoundingClientRect().top + scrollY, behavior: "instant" });
        s.__slifer.univers.rendreA(40);
        const petite = document.createElement("canvas");
        [petite.width, petite.height] = [36, 48];
        const c = petite.getContext("2d")!;
        c.drawImage(document.querySelector<HTMLCanvasElement>(".toile")!, 0, 0, 36, 48);
        return [...c.getImageData(0, 0, 36, 48).data];
      });
    }, cibles);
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
}
