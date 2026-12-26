import { expect, test } from "@playwright/test";
import { cas } from "./outils";

/* Ce qui ne se voit pas dans Chromium : Safari, Firefox, l'éditeur en ligne. */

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
