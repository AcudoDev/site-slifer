import { expect, test, type Page } from "@playwright/test";
import type { InstancedMesh, Object3D } from "three";
import type { Repere } from "../src/scripts/reperes";
import type { Scene } from "../src/usine/scene";
import type { Etat } from "../src/usine/vues";

/* La scène d'un cas se pose ici à la main, sans dessiner : chaque moment est contrôlé, pas seulement ceux qu'une capture attrape. */
type Univers = { cas: { scene: Scene; pose: boolean } | null; reperes: Repere[]; etats: Map<string, Etat> };
type Fenetre = { __slifer: { univers?: Univers } };

async function ouvrirScene(page: Page, chemin: string) {
  await page.goto(`${chemin}?forcer3d&photo`);
  await page.waitForFunction(() => (window as unknown as Fenetre).__slifer.univers?.cas?.pose, null, { timeout: 30_000 });
}

/* Une série d'objets a un nombre de places fixe. Au-delà, l'objet en trop n'est pas écrit et la puce lit n'importe quoi à sa place. */
for (const chemin of [
  "/organismes-de-formation/audit/",
  "/courtiers-assurance/devis-incomplet/",
  "/courtiers-assurance/deux-contrats/",
  "/avocats/pieces-numerotees/",
  "/avocats/renvoi-faux/",
])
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
