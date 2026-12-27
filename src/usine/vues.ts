import type { Repere } from "../scripts/reperes";

/**
 * Une « vue » place la caméra dans l'usine pour une section de la page.
 * Les vues sont dans src/content/usine.json, et celles d'un cas concret (cas_...) dans src/content/scenes. Une section les appelle avec data-univers="nom"
 * (ou plusieurs noms à la suite, parcourus pendant son défilement).
 */
export interface Reglages {
  /** Ligne regardée, de -2 à 2 : une par métier. Ignorée hors des vues de métier : la page garde sa ligne. */
  voie: number;
  /** Caméra : écart au centre de la ligne, hauteur, avancée dans l'usine (mètres). */
  x: number;
  y: number;
  s: number;
  /** Point regardé, dans le même repère. */
  vers_x: number;
  vers_y: number;
  vers_s: number;
  /** Angle de champ vertical, en degrés. */
  champ: number;
  /** Décalage de l'image à l'écran : 0 = centre, 0.5 = bord. */
  decal_x: number;
  decal_y: number;
  /** Allure de la ligne : 0 = à l'arrêt. */
  cadence: number;
  /** Mise en lumière de la ligne regardée : à 1, les autres lignes s'éteignent. */
  foyer: number;
  /** Part des lampes allumées dans le hall sombre, de 0 à 1. */
  allumage: number;
  /** Épaisseur de la brume : elle efface le fond du hall. */
  brume: number;
  /** Fond uni posé sur l'image pour la lecture, de 0 à 1. */
  voile: number;
  /** Assemblage de l'emblème, de 0 à 1. */
  embleme: number;
  /** Scène d'un cas concret : 1 = telle qu'à la fin du film, 0 = elle suit le film. */
  rangement: number;
  /** Réponse prête d'un cas concret : elle monte de 0 à 1, puis suit le choix du visiteur de 1 à 2. */
  lettre: number;
}
/** Ces deux réglages ne servent qu'aux vues des cas concrets : ailleurs, ils valent 0. */
type DesCas = "rangement" | "lettre";
export interface Vue extends Omit<Reglages, DesCas | "voie">, Partial<Pick<Reglages, DesCas | "voie">> {
  nom: string;
  /** Valeurs différentes sur un écran en hauteur (téléphone). */
  telephone?: Partial<Reglages>;
}
export interface Etat extends Reglages {
  /** Ligne mise en lumière. C'est « voie », sauf quand un métier est survolé depuis l'accueil. */
  ligne: number;
  /** Quart de tour de la caméra : 1 quand l'usine est vue en plan, 0 ailleurs, entre les deux pendant un trajet. */
  quart: number;
}

export const LIMITES: Record<keyof Reglages, [min: number, max: number, pas: number, nom: string]> = {
  voie: [-2, 2, 1, "Ligne"],
  x: [-12, 12, 0.05, "Caméra x"],
  y: [0.2, 60, 0.05, "Caméra hauteur"],
  s: [-10, 220, 0.1, "Caméra avancée"],
  vers_x: [-12, 12, 0.05, "Regard x"],
  vers_y: [-2, 10, 0.05, "Regard hauteur"],
  vers_s: [-10, 240, 0.1, "Regard avancée"],
  champ: [8, 80, 0.5, "Champ (°)"],
  decal_x: [-1, 1, 0.01, "Décalage x"],
  decal_y: [-1, 1, 0.01, "Décalage y"],
  cadence: [0, 3, 0.01, "Cadence"],
  foyer: [0, 1, 0.01, "Une seule ligne éclairée"],
  allumage: [0, 1, 0.01, "Lampes allumées"],
  brume: [0, 0.08, 0.001, "Brume"],
  voile: [0, 1, 0.01, "Voile"],
  embleme: [0, 1, 0.01, "Assemblage"],
  rangement: [0, 1, 0.01, "Pièces rangées"],
  lettre: [0, 3, 0.01, "Réponse prête"],
};
const REGLAGES = Object.keys(LIMITES) as (keyof Reglages)[];
export const CLES: (keyof Etat)[] = [...REGLAGES, "ligne", "quart"];

/** « voie » vaut pour toute la page : le dossier suivi reste sur sa ligne. */
export function etatDe(vue: Vue, portrait: boolean, voie: number): Etat {
  const etat = {} as Etat;
  for (const cle of REGLAGES) etat[cle] = (portrait ? vue.telephone?.[cle] : undefined) ?? vue[cle] ?? 0;
  if (!/^(metier_|accueil$)/.test(vue.nom)) etat.voie = voie;
  etat.ligne = etat.voie;
  etat.quart = enPlan(etat) ? 1 : 0;
  return etat;
}

/** L'usine vue de haut, en plan : les lignes traversent l'écran, et les deux halls se voient ensemble. */
export const enPlan = (e: Etat) => e.y > 25;

export function melanger(a: Etat, b: Etat, k: number): Etat {
  const etat = {} as Etat;
  for (const cle of CLES) etat[cle] = a[cle] + (b[cle] - a[cle]) * k;
  return etat;
}

const pente = (d0: number, d1: number) => (d0 * d1 <= 0 ? 0 : (2 * d0 * d1) / (d0 + d1));

/** Trajet continu à travers plusieurs vues d'une même section : l'allure ne casse pas à chaque étape. */
function traverser(avant: Etat | null, a: Etat, b: Etat, apres: Etat | null, t: number): Etat {
  const etat = {} as Etat;
  const t2 = t * t;
  const t3 = t2 * t;
  for (const cle of CLES) {
    const d = b[cle] - a[cle];
    const ma = avant ? pente(a[cle] - avant[cle], d) : d;
    const mb = apres ? pente(d, apres[cle] - b[cle]) : d;
    etat[cle] = (2 * t3 - 3 * t2 + 1) * a[cle] + (t3 - 2 * t2 + t) * ma + (3 * t2 - 2 * t3) * b[cle] + (t3 - t2) * mb;
  }
  return etat;
}

/** Passage d'une ligne à l'autre : le temps de s'élancer ou de s'arrêter (secondes), et l'allure la plus vive (lignes par seconde). */
const ELAN_LIGNE = 0.75;
const ALLURE_LIGNE = 1.5;
/** Glisse vers une ligne : départ et arrivée en douceur, sans jamais traverser le hall à toute allure. `presse` : le visiteur défile, il ne faut pas traîner. */
export function glisser(place: number, vitesse: number, but: number, dt: number, presse = 0): [place: number, vitesse: number] {
  const duree = ELAN_LIGNE / (1 + 4 * presse);
  const loin = (ALLURE_LIGNE * ELAN_LIGNE) * (1 + 4 * presse);
  const ecart = Math.max(-loin, Math.min(loin, place - but));
  const elan = (vitesse + (2 / duree) * ecart) * dt;
  const reste = Math.exp((-2 / duree) * dt);
  return [place - ecart + (ecart + elan) * reste, (vitesse - (2 / duree) * elan) * reste];
}

/** Durée d'un changement de page, en millisecondes : plus la ligne du métier est loin, plus la caméra prend son temps. */
export const dureeTrajet = (a: Etat, b: Etat) => 1500 + 550 * Math.abs(a.voie - b.voie);

export const adoucir = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

export function etatAu(defilement: number, reperes: Repere[], etats: Map<string, Etat>): Etat | null {
  if (!reperes.length) return null;
  let i = reperes.length - 1;
  while (i > 0 && reperes[i]!.position > defilement) i--;
  const a = reperes[i]!;
  const b = reperes[i + 1];
  const etatA = etats.get(a.vue)!;
  if (!b || defilement <= a.position) return etatA;
  const t = Math.min(1, (defilement - a.position) / Math.max(1, b.position - a.position));
  const etatB = etats.get(b.vue)!;
  if (!a.interieur) return melanger(etatA, etatB, adoucir(t));
  const voisin = (r: Repere | undefined, lie: boolean | undefined) => (r && lie ? etats.get(r.vue)! : null);
  return traverser(voisin(reperes[i - 1], reperes[i - 1]?.interieur), etatA, etatB, voisin(reperes[i + 2], b.interieur), t);
}
