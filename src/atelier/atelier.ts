/*
  Atelier de réglage : ajouter ?atelier à l'adresse d'une page.
  Les changements se voient tout de suite, mais ne sont enregistrés nulle part :
  on copie le résultat, puis on le colle dans le fichier indiqué.
*/
import { Pane } from "tweakpane";
import type { FolderApi } from "@tweakpane/core";
import { LIMITES, type Vue } from "../usine/vues";

const DEPOT = "https://github.com/AcudoDev/site-slifer/edit/main/src/content";

type Dossier = FolderApi & Pane;

export async function ouvrirAtelier() {
  await window.__slifer?.univers?.enPlace();
  if (document.querySelector("#atelier")) return;
  const boite = document.createElement("div");
  boite.id = "atelier";
  boite.setAttribute("data-lenis-prevent", "");
  boite.style.cssText = "position:fixed;top:76px;right:12px;width:320px;max-height:calc(100vh - 92px);overflow:auto;z-index:50";
  document.body.append(boite);
  const panneau = new Pane({ container: boite, title: "Atelier" }) as Dossier;
  const vues: Vue[] = structuredClone(window.__slifer?.univers?.vues ?? []);
  if (!vues.length) return;
  const appliquer = () => window.__slifer?.univers?.definirVues(vues);

  /* Vue affichée à l'écran au moment de l'ouverture. */
  const visible = [...document.querySelectorAll<HTMLElement>("[data-univers]")].find(
    (s) => s.getBoundingClientRect().bottom > innerHeight * 0.5,
  );
  const choix = { vue: visible?.dataset.univers?.split(" ")[0] ?? vues[0]!.nom, telephone: false };

  const dossierVues = panneau.addFolder({ title: "Usine 3D" }) as Dossier;
  dossierVues.addBinding(choix, "vue", { label: "Vue", options: Object.fromEntries(vues.map((v) => [v.nom, v.nom])) }).on("change", () => montrer());
  dossierVues.addBinding(choix, "telephone", { label: "Téléphone" }).on("change", () => montrer());
  let reglages: Dossier | null = null;
  const montrer = () => {
    reglages?.dispose();
    const vue = vues.find((v) => v.nom === choix.vue)!;
    reglages = dossierVues.addFolder({ title: choix.telephone ? `${vue.nom} (téléphone)` : vue.nom, index: 2 }) as Dossier;
    const valeurs = choix.telephone ? { ...vue, ...vue.telephone } : vue;
    for (const [cle, [min, max, step, label]] of Object.entries(LIMITES)) {
      if (!(cle in valeurs)) continue;
      reglages.addBinding(valeurs, cle as keyof typeof LIMITES, { min, max, step, label }).on("change", ({ value }) => {
        if (choix.telephone) (vue.telephone ??= {})[cle as keyof typeof LIMITES] = value as number;
        appliquer();
      });
    }
  };
  montrer();

  const copier = async (bouton: { title: string }, titre: string, texte: string) => {
    await navigator.clipboard.writeText(texte);
    bouton.title = "Copié";
    setTimeout(() => (bouton.title = titre), 1500);
  };
  /* Les vues d'un cas concret ont leur propre fichier. */
  const ducas = (v: Vue) => v.nom.startsWith("cas_");
  const fichier = () => (choix.vue.startsWith("cas_") ? `scenes/${document.querySelector<HTMLElement>("[data-scene]")!.dataset.scene}.json` : "usine.json");
  const titreVues = "Copier les vues";
  const copieVues = dossierVues.addButton({ title: titreVues });
  copieVues.on("click", () => {
    const liste = vues.filter((v) => ducas(v) === choix.vue.startsWith("cas_"));
    void copier(copieVues, titreVues, JSON.stringify({ vues: liste }, (_, v) => (typeof v === "number" ? Number(v.toFixed(3)) : v), 2) + "\n");
  });
  dossierVues.addButton({ title: "Ouvrir leur fichier sur GitHub" }).on("click", () => open(`${DEPOT}/${fichier()}`, "_blank"));

  const dossierCouleurs = panneau.addFolder({ title: "Couleurs", expanded: false }) as Dossier;
  const NOMS = {
    nuit: "Nuit, fond",
    nuit_texte: "Nuit, texte",
    nuit_discret: "Nuit, discret",
    cyan: "Nuit, cyan",
    nuit_bouton: "Nuit, bouton",
    nuit_mur: "Nuit, mur",
    nuit_sol: "Nuit, sol",
    jour: "Jour, fond",
    jour_texte: "Jour, texte",
    jour_discret: "Jour, discret",
    cyan_jour: "Jour, cyan",
    jour_bouton: "Jour, bouton",
    jour_mur: "Jour, mur",
    jour_sol: "Jour, sol",
  };
  const style = getComputedStyle(document.documentElement);
  const couleurs = Object.fromEntries(
    Object.keys(NOMS).map((c) => [c, style.getPropertyValue(`--${c.replaceAll("_", "-")}`).trim()]),
  );
  for (const [cle, label] of Object.entries(NOMS)) {
    dossierCouleurs.addBinding(couleurs, cle, { label }).on("change", ({ value }) => {
      document.documentElement.style.setProperty(`--${cle.replaceAll("_", "-")}`, value as string);
      window.__slifer?.univers?.actualiser();
    });
  }
  const titreCouleurs = "Copier les couleurs";
  const copieCouleurs = dossierCouleurs.addButton({ title: titreCouleurs });
  copieCouleurs.on("click", () =>
    copier(copieCouleurs, titreCouleurs, Object.entries(couleurs).map(([c, v]) => `${c}: "${v}"`).join("\n") + "\n"),
  );
  dossierCouleurs.addButton({ title: "Ouvrir apparence.yml sur GitHub" }).on("click", () => open(`${DEPOT}/apparence.yml`, "_blank"));
}
