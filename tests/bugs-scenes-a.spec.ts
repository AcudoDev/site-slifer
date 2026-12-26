import { expect, test, type Page } from "@playwright/test";
import type { Camera, Group, InstancedMesh, Mesh } from "three";

/** Ce que ces contrôles lisent du moteur 3D. */
interface Moteur {
  options: { fige: boolean };
  /** Hauteur suivie quand la scène n'est pas figée. */
  defilement: number;
  camera: Camera;
  courant: { voie: number };
  reperes: { vue: string; position: number }[];
  cas: { pose: boolean; scene: { groupe: Group; placer(x: number, etat: unknown, temps: number, page: DOMStringMap, fige: boolean): void } };
  rendreA(temps: number): void;
}

/** Ouvre un cas, scène figée, et donne aux contrôles de quoi viser une vue et lire l'image. */
async function ouvrir(page: Page, chemin: string) {
  await page.goto(`${chemin}?forcer3d&photo`);
  await page.waitForFunction(() => document.documentElement.classList.contains("univers") && (window as unknown as { __slifer: { univers?: Moteur } }).__slifer.univers?.cas?.pose, null, { timeout: 30_000 });
  await page.evaluate(() => {
    const u = (window as unknown as { __slifer: { univers: Moteur } }).__slifer.univers;
    const outils = {
      u,
      dossier: document.querySelector<HTMLElement>("[data-scene]")!,
      /** Défile jusqu'à une vue, à `ecart` pixels près. */
      aller(vue: string, ecart = 0) {
        scrollTo({ top: u.reperes.find((r) => r.vue === vue)!.position + ecart, behavior: "instant" });
        u.defilement = scrollY;
      },
      /** Clarté de l'image (0 à 255) aux points d'une feuille large de `l` et haute de `h`, vue à l'écran. `y0` : son bord bas. */
      clartes(feuille: Mesh, l: number, h: number, y0: number, n = 90) {
        const toile = document.querySelector<HTMLCanvasElement>(".toile")!;
        const copie = document.createElement("canvas");
        [copie.width, copie.height] = [toile.width, toile.height];
        const c = copie.getContext("2d", { willReadFrequently: true })!;
        c.drawImage(toile, 0, 0);
        const d = c.getImageData(0, 0, copie.width, copie.height).data;
        const sorties: number[] = [];
        feuille.updateWorldMatrix(true, false);
        for (let i = 1; i < n; i++)
          for (let k = 1; k < n; k++) {
            const p = feuille.position.clone().set((i / n - 0.5) * l, y0 + (k / n) * h, 0).applyMatrix4(feuille.matrixWorld).project(u.camera);
            const [px, py] = [Math.floor(((p.x + 1) / 2) * copie.width), Math.floor(((1 - p.y) / 2) * copie.height)];
            if (px < 0 || py < 0 || px >= copie.width || py >= copie.height) continue;
            const o = (py * copie.width + px) * 4;
            sorties.push(0.2126 * d[o]! + 0.7152 * d[o + 1]! + 0.0722 * d[o + 2]!);
          }
        return sorties.sort((a, b) => a - b);
      },
    };
    (window as unknown as { outils: typeof outils }).outils = outils;
    return true;
  });
}

interface Outils {
  u: Moteur;
  dossier: HTMLElement;
  aller(vue: string, ecart?: number): void;
  clartes(feuille: Mesh, l: number, h: number, y0: number, n?: number): number[];
}

test("assemblée générale : le bac arrive avec tout le dossier, le store ne saute pas", async ({ page }) => {
  await ouvrir(page, "/syndics-gestion-locative/assemblee-generale/");
  const r = await page.evaluate(() => {
    const { u, dossier, aller } = (window as unknown as { outils: Outils }).outils;
    /* Tous les objets répétés de la scène : leur nombre et leur place. */
    const lire = () => {
      const objets: { n: number; places: number[] }[] = [];
      u.cas.scene.groupe.traverse((o) => {
        const m = o as InstancedMesh;
        if (m.isInstancedMesh) objets.push({ n: m.count, places: [...m.instanceMatrix.array.slice(0, m.count * 16)] });
      });
      return objets;
    };
    const releve = (etape: string, ecart: number) => {
      aller("cas_rang", ecart);
      dossier.dataset.etape = etape;
      u.rendreA(40);
      return lire();
    };
    const derniere = String(document.querySelectorAll("[data-cran]").length - 1);
    return {
      pieces: (JSON.parse(dossier.dataset.pieces!) as { pieces: unknown[] }).pieces.length,
      /* Quatre pixels avant le dossier, puis quatre après : avant le film, et une fois le film fini (fenêtre basse, rien n'est épinglé). */
      paires: ["0", derniere].map((etape) => [releve(etape, -4), releve(etape, 4)] as const),
    };
  });
  /* Le corps des chemises tient en trois maillages, un par place d'onglet. */
  const chemises = (o: { n: number }[]) => o.slice(0, 3).reduce((t, m) => t + m.n, 0);
  expect(r.pieces).toBe(9);
  expect(chemises(r.paires[0]![0])).toBe(9);
  for (const [avant, apres] of r.paires) {
    expect(avant.map((m) => m.n)).toEqual(apres.map((m) => m.n));
    const ecart = Math.max(...avant.flatMap((m, i) => m.places.map((v, k) => Math.abs(v - apres[i]!.places[k]!))));
    expect(ecart).toBeLessThan(0.3);
  }
});

test("doublon : l'avoir recouvre la seconde facture", async ({ page }) => {
  await ouvrir(page, "/experts-comptables/doublon/");
  const { avant, apres } = await page.evaluate(() => {
    const { u, dossier, aller, clartes } = (window as unknown as { outils: Outils }).outils;
    u.options.fige = false;
    aller("cas_jour");
    delete dossier.dataset.arrive;
    u.rendreA(10);
    const feuille = (u.cas.scene.groupe.children.filter((o) => (o as Group).isGroup)[1] as Group).children[0] as Mesh;
    const milieu = () => {
      const c = clartes(feuille, 1.2, 1.7, -1.77);
      return c[Math.floor(c.length / 2)]!;
    };
    const avant = milieu();
    /* L'avoir met la moitié du geste à se poser, puis reste un moment avant d'emporter la facture. */
    dossier.dataset.arrive = "";
    let t = 10;
    for (let k = 0; k < 33; k++) u.cas.scene.placer(u.courant.voie * 7, u.courant, (t += 0.05), dossier.dataset, false);
    u.rendreA(t);
    return { avant, apres: milieu() };
  });
  expect(avant).toBeLessThan(215);
  expect(apres).toBeGreaterThan(230);
});

test("signature absente : la réponse prête se lit sous la lumière de la porte", async ({ page }) => {
  await ouvrir(page, "/organismes-de-formation/signature-absente/");
  const encres = await page.evaluate(() => {
    const { u, dossier, aller, clartes } = (window as unknown as { outils: Outils }).outils;
    return ["1", "2"].map((choix) => {
      aller("cas_devant");
      dossier.dataset.choix = choix;
      u.rendreA(40);
      const feuille = (u.cas.scene.groupe.children.at(-1) as Group).children[0] as Mesh;
      /* Les lignes de texte, sous le titre. */
      const c = clartes(feuille, 0.52, 0.28, 0.06);
      const blanc = c[Math.floor(c.length * 0.9)]!;
      return { points: c.length, part: c.filter((v) => v < blanc * 0.9).length / c.length };
    });
  });
  for (const { points, part } of encres) {
    expect(points).toBeGreaterThan(1000);
    expect(part).toBeGreaterThan(0.03);
  }
});
