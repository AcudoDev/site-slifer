/*
  Atelier de réglage : ajouter ?atelier à l'adresse d'une page.
  Les changements se voient tout de suite, mais ne sont enregistrés nulle part :
  on copie le résultat, puis on le colle dans le fichier indiqué.
*/
import { Pane } from "tweakpane";
import type { FolderApi } from "@tweakpane/core";
import vuesUnivers from "../content/univers.json";
import vuesUsine from "../content/usine.json";
import { direction } from "../direction";
import type { Reglages } from "../univers/vues";
import { LIMITES as LIMITES_USINE } from "../usine/vues";

const DEPOT = "https://github.com/AcudoDev/site-slifer/edit/main/src/content";

type Limite = [min: number, max: number, pas: number, nom: string];
const LIMITES_UNIVERS: Record<keyof Reglages, Limite> = {
  distance: [1.2, 180, 0.1, "Distance"],
  elevation: [-60, 60, 0.5, "Hauteur (°)"],
  azimut: [-360, 360, 1, "Rotation (°)"],
  roulis: [-90, 90, 1, "Inclinaison (°)"],
  x: [-1.5, 1.5, 0.01, "Position x"],
  y: [-1.5, 1.5, 0.01, "Position y"],
  disque: [0, 1, 0.01, "Disque"],
  passage: [0, 1, 0.01, "Passage ouvert"],
  etoiles: [0, 1.5, 0.01, "Étoiles"],
  vitesse: [0, 1, 0.01, "Vitesse"],
  bandes: [1, 20, 0.5, "Anneaux, nombre"],
  bandes_force: [0, 1, 0.01, "Anneaux, force"],
  coupes: [1, 40, 1, "Coupes, nombre"],
  coupes_force: [0, 1, 0.01, "Coupes, force"],
  embleme: [0, 1, 0.01, "Assemblage"],
  embleme_x: [-1, 1, 0.01, "Emblème x"],
  embleme_y: [-1.5, 1.5, 0.01, "Emblème y"],
  embleme_taille: [0.1, 1.5, 0.01, "Emblème taille"],
  embleme_angle: [-180, 180, 1, "Emblème angle (°)"],
};

/* L'atelier règle l'une ou l'autre direction : il ne connaît que des noms de réglages et leurs bornes. */
type Vue = { nom: string; telephone?: Record<string, number> } & Record<string, unknown>;
const usine = direction === "usine";
const LIMITES: Record<string, Limite> = usine ? LIMITES_USINE : LIMITES_UNIVERS;
const donnees = usine ? vuesUsine : vuesUnivers;

type Dossier = FolderApi & Pane;

export function ouvrirAtelier() {
  if (document.querySelector("#atelier")) return;
  const boite = document.createElement("div");
  boite.id = "atelier";
  boite.setAttribute("data-lenis-prevent", "");
  boite.style.cssText = "position:fixed;top:76px;right:12px;width:320px;max-height:calc(100vh - 92px);overflow:auto;z-index:50";
  document.body.append(boite);
  const panneau = new Pane({ container: boite, title: "Atelier" }) as Dossier;
  const vues = structuredClone(donnees.vues) as unknown as Vue[];
  const appliquer = () => window.__slifer?.univers?.definirVues(vues as never);

  /* Vue affichée à l'écran au moment de l'ouverture. */
  const visible = [...document.querySelectorAll<HTMLElement>("[data-univers]")].find(
    (s) => s.getBoundingClientRect().bottom > innerHeight * 0.5,
  );
  const choix = { vue: visible?.dataset.univers?.split(" ")[0] ?? vues[0]!.nom, telephone: false };

  const dossierVues = panneau.addFolder({ title: usine ? "Usine 3D" : "Univers 3D" }) as Dossier;
  dossierVues.addBinding(choix, "vue", { label: "Vue", options: Object.fromEntries(vues.map((v) => [v.nom, v.nom])) }).on("change", () => montrer());
  dossierVues.addBinding(choix, "telephone", { label: "Téléphone" }).on("change", () => montrer());
  let reglages: Dossier | null = null;
  const montrer = () => {
    reglages?.dispose();
    const vue = vues.find((v) => v.nom === choix.vue)!;
    reglages = dossierVues.addFolder({ title: choix.telephone ? `${vue.nom} (téléphone)` : vue.nom, index: 2 }) as Dossier;
    if (!choix.telephone && !usine) {
      reglages.addBinding(vue, "monde", { label: "Côté", options: { Sombre: "sombre", Clair: "clair" } }).on("change", appliquer);
      reglages.addBinding(vue, "trou", { label: "Trou noir" }).on("change", appliquer);
    }
    const valeurs = choix.telephone ? { ...vue, ...vue.telephone } : vue;
    for (const [cle, [min, max, step, label]] of Object.entries(LIMITES)) {
      reglages.addBinding(valeurs, cle, { min, max, step, label }).on("change", ({ value }) => {
        if (choix.telephone) (vue.telephone ??= {})[cle] = value as number;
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
  const titreVues = "Copier les vues";
  const copieVues = dossierVues.addButton({ title: titreVues });
  copieVues.on("click", () => copier(copieVues, titreVues, JSON.stringify({ vues }, (_, v) => (typeof v === "number" ? Number(v.toFixed(3)) : v), 2) + "\n"));
  dossierVues.addButton({ title: `Ouvrir ${direction}.json sur GitHub` }).on("click", () => open(`${DEPOT}/${direction}.json`, "_blank"));

  const dossierCouleurs = panneau.addFolder({ title: "Couleurs", expanded: false }) as Dossier;
  const NOMS = {
    nuit: "Nuit, fond",
    nuit_texte: "Nuit, texte",
    nuit_discret: "Nuit, discret",
    cyan: "Cyan (nuit)",
    jour: "Jour, fond",
    jour_texte: "Jour, texte",
    jour_discret: "Jour, discret",
    cyan_jour: "Cyan (jour)",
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
