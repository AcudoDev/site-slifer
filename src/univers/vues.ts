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
  /** Bandes du disque : combien d'anneaux séparés, et à quel point on les voit (de 0 à 1). */
  bandes: number;
  bandes_force: number;
  /** Coupes du disque : en combien de parts, et à quel point on les voit (de 0 à 1). */
  coupes: number;
  coupes_force: number;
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
  "bandes",
  "bandes_force",
  "coupes",
  "coupes_force",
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
  /* Le trou n'existe que d'un côté du trajet : il garde sa place, sinon il glisserait par le centre et couvrirait le texte. */
  const cadre = a.monde === b.monde && a.trou !== b.trou ? (a.trou ? a : b) : null;
  if (cadre) return { ...etat, x: cadre.x, y: cadre.y, distance: cadre.distance };
  /* Pendant un changement de côté, on reste plaqué au trou : ses bords ne doivent jamais apparaître. */
  etat.distance =
    a.monde !== b.monde
      ? (k < 0.5 ? a : b).distance
      : Math.exp(Math.log(a.distance) * (1 - k) + Math.log(b.distance) * k);
  return etat;
}

const pente = (d0: number, d1: number) => (d0 * d1 <= 0 ? 0 : (2 * d0 * d1) / (d0 + d1));

/** Trajet continu à travers plusieurs vues d'une même section : l'allure ne casse pas à chaque étape. */
function traverser(avant: Etat | null, a: Etat, b: Etat, apres: Etat | null, t: number): Etat {
  const etat = melanger(a, b, t);
  if (a.monde !== b.monde || a.trou !== b.trou) return etat;
  const meme = (e: Etat | null) => (e && e.monde === a.monde && e.trou === a.trou ? e : null);
  const [p, s] = [meme(avant), meme(apres)];
  const t2 = t * t;
  const t3 = t2 * t;
  for (const cle of CLES) {
    const lire = (e: Etat) => (cle === "distance" ? Math.log(e.distance) : e[cle]);
    const [va, vb] = [lire(a), lire(b)];
    const d = vb - va;
    const ma = p ? pente(va - lire(p), d) : d;
    const mb = s ? pente(d, lire(s) - vb) : d;
    const v = (2 * t3 - 3 * t2 + 1) * va + (t3 - 2 * t2 + t) * ma + (3 * t2 - 2 * t3) * vb + (t3 - t2) * mb;
    etat[cle] = cle === "distance" ? Math.exp(v) : v;
  }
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
  const etatB = etats.get(b.vue)!;
  if (!a.interieur) return melanger(etatA, etatB, adoucir(t));
  const voisin = (r: Repere | undefined, lie: boolean | undefined) => (r && lie ? etats.get(r.vue)! : null);
  return traverser(voisin(reperes[i - 1], reperes[i - 1]?.interieur), etatA, etatB, voisin(reperes[i + 2], b.interieur), t);
}
