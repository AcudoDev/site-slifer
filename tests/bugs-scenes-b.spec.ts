import { expect, test, type Page } from "@playwright/test";
import type { InstancedMesh, Object3D } from "three";
import type { Repere } from "../src/scripts/reperes";
import { creerFilm, type Scene } from "../src/usine/scene";
import type { Etat } from "../src/usine/vues";
import { cas } from "./outils";

/* La scène d'un cas se pose ici à la main, sans dessiner : chaque moment est contrôlé, pas seulement ceux qu'une capture attrape. */
type Univers = { cas: { scene: Scene; pose: boolean } | null; reperes: Repere[]; etats: Map<string, Etat> };
type Fenetre = { __slifer: { univers?: Univers } };

async function ouvrirScene(page: Page, chemin: string) {
  await page.goto(`${chemin}?forcer3d&photo`);
  await page.waitForFunction(() => (window as unknown as Fenetre).__slifer.univers?.cas?.pose, null, { timeout: 30_000 });
}

/* Les dix cas. Une série d'objets a un nombre de places fixe. Au-delà, l'objet en trop n'est pas écrit et la puce lit n'importe quoi à sa place. */
for (const chemin of cas)
  test(`${chemin} : aucune série d'objets ne dépasse sa réserve, du premier écran au lendemain`, async ({ page }) => {
    await ouvrirScene(page, chemin);
    const trop = await page.evaluate(() => {
      const { cas, reperes, etats } = (window as unknown as Fenetre).__slifer.univers!;
      const { scene } = cas!;
      const donnees = document.querySelector<HTMLElement>("[data-scene]")!.dataset;
      const etapes = document.querySelectorAll("[data-cran]").length;
      const series: InstancedMesh[] = [];
      scene.groupe.traverse((o: Object3D) => (o as InstancedMesh).isInstancedMesh && series.push(o as InstancedMesh));
      const trop = new Set<string>();
      let temps = 1000;
      const poser = (etat: Etat, etape: number, choix: number, arrive: boolean) => {
        const dit: DOMStringMap = { ...donnees, etape: String(etape), choix: String(choix) };
        if (arrive) dit.arrive = "";
        scene.placer(0, etat, (temps += 0.1), dit, false);
        series.forEach((m, i) => m.count > m.instanceMatrix.count && trop.add(`série ${i} : ${m.count} objets pour ${m.instanceMatrix.count} places`));
        /* Une position qui n'est plus un nombre fait disparaître l'objet, ou le tire à travers l'écran. */
        series.forEach((m, i) => {
          let somme = 0;
          for (let k = 0; k < m.count * 16; k++) somme += m.instanceMatrix.array[k]!;
          if (!Number.isFinite(somme)) trop.add(`série ${i} : position impossible`);
        });
      };
      for (const choix of [0, 1, 2]) {
        let etape = 0;
        for (let i = 1; i < reperes.length; i++) {
          const [a, b] = [etats.get(reperes[i - 1]!.vue)!, etats.get(reperes[i]!.vue)!];
          /* Le film des étapes se joue devant la vue immobile. */
          if (a === b && reperes[i]!.vue === "cas_rang") for (; etape < etapes; etape++) for (let k = 0; k < 30; k++) poser(a, etape, choix, false);
          for (let k = 0; k <= 20; k++) {
            const etat = { ...a };
            for (const cle of Object.keys(a) as (keyof Etat)[]) etat[cle] += ((b[cle] - a[cle]) * k) / 20;
            poser(etat, Math.min(etape, etapes - 1), choix, /jour|dos|sortie/.test(reperes[i]!.vue));
          }
        }
      }
      return { series: series.length, trop: [...trop] };
    });
    expect(trop.series).toBeGreaterThan(0);
    expect(trop.trop).toEqual([]);
  });

test("audit : la date de 2026 s'éclaire sur la grille, pas au-dessus", async ({ page }) => {
  await ouvrirScene(page, "/organismes-de-formation/audit/");
  const { lignes, dehors } = await page.evaluate(() => {
    const { cas, etats } = (window as unknown as Fenetre).__slifer.univers!;
    const { scene } = cas!;
    const donnees = document.querySelector<HTMLElement>("[data-scene]")!.dataset;
    const series: InstancedMesh[] = [];
    scene.groupe.traverse((o: Object3D) => (o as InstancedMesh).isInstancedMesh && series.push(o as InstancedMesh));
    for (const { geometry } of series) geometry.computeBoundingBox();
    const boite = (m: InstancedMesh) => m.geometry.boundingBox!;
    /* Les traits de lecture sont longs d'un mètre. Les feuilles sont les seuls objets de moins d'un centimètre d'épaisseur, les pages imprimées n'en ont pas. */
    const mesure = (m: InstancedMesh, axe: "x" | "z") => boite(m).max[axe] - boite(m).min[axe];
    const traits = series.find((m) => Math.abs(mesure(m, "x") - 1) < 0.001)!;
    const feuilles = series.find((m) => mesure(m, "z") > 0.001 && mesure(m, "z") < 0.01)!;
    const { max } = boite(feuilles);
    const M = feuilles.matrixWorld.clone();
    const point = max.clone();
    let lignes = 0;
    const dehors: string[] = [];
    const etat = etats.get("cas_rang")!;
    let temps = 1000;
    scene.placer(0, etat, temps, { ...donnees, etape: "4" }, true);
    for (let k = 1; k <= 30; k++) {
      scene.placer(0, etat, (temps += 0.1), { ...donnees, etape: "5" }, false);
      for (let i = 0; i < traits.count; i++) {
        lignes++;
        traits.getMatrixAt(i, M);
        const { x, y, z } = point.setFromMatrixPosition(M);
        const sur = Array.from({ length: feuilles.count }, (_, j) => {
          feuilles.getMatrixAt(j, M);
          point.set(x, y, z).applyMatrix4(M.invert());
          return Math.abs(point.x) < max.x && point.y > 0 && point.y < max.y + 0.02 && Math.abs(point.z) < 0.03;
        });
        if (!sur.includes(true)) dehors.push(`image ${k}, trait ${i}`);
      }
    }
    return { lignes, dehors };
  });
  expect(lignes).toBeGreaterThan(5);
  expect(dehors).toEqual([]);
});

test("audit : les grilles levées passent la porte sans retomber d'un coup", async ({ page }) => {
  await ouvrirScene(page, "/organismes-de-formation/audit/");
  const hauteurs = await page.evaluate(() => {
    const { cas, etats } = (window as unknown as Fenetre).__slifer.univers!;
    const { scene } = cas!;
    const donnees = document.querySelector<HTMLElement>("[data-scene]")!.dataset;
    const series: InstancedMesh[] = [];
    scene.groupe.traverse((o: Object3D) => (o as InstancedMesh).isInstancedMesh && series.push(o as InstancedMesh));
    /* La porte est à 60 m : le même instant de la traversée, un millimètre avant et un millimètre après. */
    const lire = (s: number, choix: number) => {
      scene.placer(0, { ...etats.get("cas_trou")!, s }, 1000, { ...donnees, choix: String(choix) }, true);
      return series.map((m) => Array.from({ length: m.count }, (_, i) => m.instanceMatrix.array[i * 16 + 13]!));
    };
    return [0, 1, 2].map((choix) => ({ avant: lire(59.999, choix), apres: lire(60.001, choix) }));
  });
  for (const [choix, { avant, apres }] of hauteurs.entries())
    avant.forEach((serie, i) => serie.forEach((y, k) => expect(Math.abs(y - (apres[i]![k] ?? 99)), `choix ${choix}, série ${i}, objet ${k}`).toBeLessThan(0.01)));
});

test("une étape longue ne passe pas en accéléré quand la page avance avant sa fin", () => {
  /* Les étapes 1 et 2 durent 3 et 1,6 secondes, le film de la page n'en laisse que 2,2 à la première. */
  const film = creerFilm([0, 3, 4.6, 5.6]);
  const jouer = (etape: number, images: number) => {
    let plus = 0;
    let ici = film.avancer(0, etape, false);
    for (let i = 0; i < images; i++) {
      const suivant = film.avancer(0.05, etape, false);
      plus = Math.max(plus, Math.abs(suivant - ici) / 0.05);
      ici = suivant;
    }
    return { ici, plus };
  };
  jouer(0, 1);
  expect(jouer(1, 44)).toEqual({ ici: expect.closeTo(2.2, 5), plus: expect.closeTo(1, 5) });
  const rattrape = jouer(2, 44);
  expect(rattrape.ici).toBeCloseTo(4.6, 5);
  expect(rattrape.plus).toBeLessThan(1.5);
  /* Le visiteur qui défile vite n'attend pas : la scène le rejoint en 0,7 seconde, dans les deux sens. */
  expect(jouer(0, 15).ici).toBeCloseTo(0, 5);
  expect(jouer(3, 15).ici).toBeCloseTo(5.6, 5);
});
