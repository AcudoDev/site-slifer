/**
 * Une « vue » décrit ce que montre l'univers derrière une section.
 * Les vues sont dans src/content/univers.json. Une section les appelle avec data-univers="nom"
 * (ou data-univers="nom1 nom2 nom3" pour enchaîner plusieurs vues pendant son défilement).
 */
export interface Reglages {
  /** Distance de la caméra, en rayons du trou noir. */
  distance: number;
  /** Hauteur de la caméra au-dessus du disque, en degrés. */
  elevation: number;
  /** Rotation autour du trou noir, en degrés. */
  azimut: number;
  /** Inclinaison de l'image, en degrés. */
  roulis: number;
  /** Position à l'écran : 0 = centre, 0.5 = bord. */
  x: number;
  y: number;
  /** Intensité du disque, de 0 à 1. */
  disque: number;
  /** Ouverture du passage vers l'autre face, de 0 à 1. */
  passage: number;
  /** Intensité des étoiles, de 0 à 1. */
  etoiles: number;
  /** Étirement permanent des poussières, de 0 à 1. */
  vitesse: number;
  /** Assemblage de l'emblème, de 0 (dispersé, hors champ) à 1 (complet). */
  embleme: number;
  embleme_x: number;
  embleme_y: number;
  embleme_taille: number;
  /** Rotation de l'emblème, en degrés. */
  embleme_angle: number;
}

export interface Vue extends Reglages {
  nom: string;
  monde: "sombre" | "clair";
  /** Présence du trou dans l'image. Sans lui, seul le ciel est calculé (très léger). */
  trou: boolean;
  /** Valeurs différentes sur un écran en hauteur (téléphone). */
  telephone?: Partial<Reglages>;
}

export const CLES: (keyof Reglages)[] = [
  "distance",
  "elevation",
  "azimut",
  "roulis",
  "x",
  "y",
  "disque",
  "passage",
  "etoiles",
  "vitesse",
  "embleme",
  "embleme_x",
  "embleme_y",
  "embleme_taille",
  "embleme_angle",
];

export interface Etat extends Reglages {
  monde: 0 | 1;
  trou: boolean;
}

export function etatDe(vue: Vue, portrait: boolean): Etat {
  const etat = { monde: vue.monde === "clair" ? 1 : 0, trou: vue.trou } as Etat;
  for (const cle of CLES) etat[cle] = (portrait ? vue.telephone?.[cle] : undefined) ?? vue[cle];
  return etat;
}

export function melanger(a: Etat, b: Etat, k: number): Etat {
  const etat = { monde: k < 0.5 ? a.monde : b.monde, trou: k < 0.5 ? a.trou : b.trou } as Etat;
  /* Deux vues du même côté : le trou reste calculé tant que l'une des deux le montre. */
  if (a.monde === b.monde) etat.trou = k <= 0 ? a.trou : k >= 1 ? b.trou : a.trou || b.trou;
  for (const cle of CLES) etat[cle] = a[cle] + (b[cle] - a[cle]) * k;
  /* Pendant un changement de côté, on reste plaqué au trou : ses bords ne doivent jamais apparaître. */
  etat.distance =
    a.monde !== b.monde
      ? (k < 0.5 ? a : b).distance
      : Math.exp(Math.log(a.distance) * (1 - k) + Math.log(b.distance) * k);
  return etat;
}

export const adoucir = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

interface Repere {
  position: number;
  vue: string;
  /** Vrai si le trajet vers le repère suivant se fait à l'intérieur d'une même section. */
  interieur: boolean;
}

/** Lit la page et place chaque vue à la hauteur de défilement où elle doit être atteinte. */
export function lireReperes(hauteur: number, noms: Set<string>): Repere[] {
  const reperes: Repere[] = [];
  let precedent = 0;
  for (const section of document.querySelectorAll<HTMLElement>("[data-univers]")) {
    const vues = (section.dataset.univers ?? "").split(/\s+/).filter((nom) => noms.has(nom));
    if (!vues.length) continue;
    const boite = section.getBoundingClientRect();
    const haut = Math.max(precedent, boite.top + window.scrollY);
    const bas = Math.max(haut, boite.bottom + window.scrollY - hauteur);
    if (vues.length === 1) vues.push(vues[0]!);
    vues.forEach((vue, i) => {
      reperes.push({
        position: haut + ((bas - haut) * i) / (vues.length - 1),
        vue,
        interieur: i < vues.length - 1,
      });
    });
    precedent = bas;
  }
  return reperes;
}

export function etatAu(defilement: number, reperes: Repere[], etats: Map<string, Etat>): Etat | null {
  if (!reperes.length) return null;
  let i = reperes.length - 1;
  while (i > 0 && reperes[i]!.position > defilement) i--;
  const a = reperes[i]!;
  const b = reperes[i + 1];
  const etatA = etats.get(a.vue)!;
  if (!b || defilement <= a.position) return etatA;
  const t = Math.min(1, (defilement - a.position) / Math.max(1, b.position - a.position));
  return melanger(etatA, etats.get(b.vue)!, a.interieur ? t : adoucir(t));
}
