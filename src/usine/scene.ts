import {
  BoxGeometry,
  CanvasTexture,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  SRGBColorSpace,
  type BufferGeometry,
  type Group,
  type Material,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { matiere, piece } from "./matieres";
import type { Etat } from "./vues";

/*
  Ce que partagent les scènes des cas concrets : le contrat à remplir, le film des étapes, et les chemises de papier.
  Une scène par cas, dans src/usine/scenes, sous le nom du cas. Ses vues sont dans src/content/scenes, sous le même nom.
*/

export interface Scene {
  groupe: Group;
  /** Prend le contenu de data-pieces : ce que la page montre, avec ses mots. Appelée une seule fois, avant tout le reste. */
  charger(texte: string): void;
  /**
   * Pose tout pour cette image, d'après la vue et ce que dit la page (etape, choix, arrive).
   * `fige` : image unique, sans animation. Rend la place du bac sur la ligne (en mètres), ou null s'il n'y en a pas.
   */
  placer(x: number, etat: Etat, temps: number, page: DOMStringMap, fige: boolean): number | null;
  /** Longueur de ligne sans bac après la porte, en mètres. 12 si rien n'est dit. */
  libre?: number;
}

/** Ce que la page écrit dans data-pieces, pour toutes les scènes. Un cas y ajoute ses propres données (champ « scene »). */
export interface Donnees {
  /** Dans l'ordre d'arrivée. */
  pieces: { mot: string; place: number; apart: boolean; pale: boolean }[];
  /** La pièce qui arrive à la fin, puis le document prêt pour chaque choix. */
  arrivee: string;
  lettres: string[];
}

export const RAD = Math.PI / 180;
export const borne = (v: number) => Math.min(1, Math.max(0, v));
export const doux = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
export const va = (de: number, a: number, t: number) => de + (a - de) * doux(borne(t));
export const lisse = (a: number, b: number, v: number) => {
  const t = borne((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Allumé brièvement, puis éteint. */
export const bref = (t: number, duree: number) => t > 0 && t < duree;

/**
 * Le film d'un cas, en secondes. `fins` : fin de chaque étape de la page. Avancer d'une étape le joue à sa vitesse. Si la page
 * avance avant la fin d'une étape longue, il presse un peu le pas pour la rejoindre. Tout autre saut le parcourt en 0,7 s.
 * Toutes les positions d'une scène se déduisent de ce seul nombre.
 */
export function creerFilm(fins: number[]) {
  const SAUT = 0.7;
  /* Un peu moins que le temps laissé pour lire une étape (LECTURE, dans cas.ts). */
  const RATTRAPAGE = 2;
  let film = 0;
  let etape = -1;
  let vitesse = 1;
  return {
    avancer(dt: number, voulue: number, net: boolean) {
      const n = Math.min(voulue, fins.length - 1);
      const but = fins[n]!;
      if (net || etape < 0) film = but;
      else if (n !== etape) {
        const reste = Math.abs(but - film);
        const suite = n === etape + 1 && film >= (fins[etape - 1] ?? 0);
        vitesse = !suite ? reste / SAUT : film >= fins[etape]! - 0.05 ? 1 : Math.max(1, reste / RATTRAPAGE);
      }
      etape = n;
      film = film < but ? Math.min(but, film + dt * vitesse) : Math.max(but, film - dt * vitesse);
      return film;
    },
  };
}

/**
 * La pièce du lendemain, de 0 à 1 en `duree` secondes, une fois le visiteur devant (`la`). Elle attend que le voile du texte soit
 * passé sous `voile`, et la page dit si elle est arrivée.
 */
export function creerArrivee(duree: number, voile = 0.25) {
  let t = 0;
  return (page: DOMStringMap, fige: boolean, la: boolean, etat: Etat, dt: number) => {
    if (page.arrive === undefined) t = 0;
    else if (fige) t = 1;
    else if (la && etat.voile < voile) t = Math.min(1, t + dt / duree);
    return t;
  };
}

/** Durée d'une image, sans jamais dépasser un dixième de seconde. */
export function creerHorloge() {
  let dernier = 0;
  return (temps: number) => {
    const dt = Math.min(0.1, Math.max(0, temps - dernier));
    dernier = temps;
    return dt;
  };
}

export function instances(g: BufferGeometry, m: Material, n: number) {
  const i = new InstancedMesh(g, m, n);
  i.instanceMatrix.setUsage(DynamicDrawUsage);
  i.castShadow = i.receiveShadow = true;
  return i;
}

/** Le cyan de ce qui est lu. `force` : de 0 à 1. */
export const allume = (force = { value: 1 }) =>
  matiere({ teintes: [["#000000", "#000000"]], reflets: 0, entete: "uniform float uForce;", uniformes: { uForce: force }, fin: `outgoingLight = mix(uCyan * 1.5, uCyanJour * 1.1, jour) * uForce;` });

/** Le blanc satiné des meubles et des machines. */
export const laque = () =>
  matiere({
    teintes: [
      ["#dfe6ea", "#cfd8dd"],
      ["#8d989f", "#aeb9bf"],
    ],
    metal: [0.1, 0],
    rugosite: 0.45,
    contour: 0.5,
    fin: `outgoingLight = min(outgoingLight, vec3(0.8));`,
  });

export const police = () => getComputedStyle(document.documentElement).getPropertyValue("--police") || "sans-serif";

/** Une image dessinée au pinceau du navigateur, `l` sur `h` points, affichée `echelle` fois plus fine. */
export function toile(l: number, h: number, echelle: number) {
  const t = document.createElement("canvas");
  t.width = l * echelle;
  t.height = h * echelle;
  const c = t.getContext("2d")!;
  c.scale(echelle, echelle);
  const texture = new CanvasTexture(t);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return { c, texture };
}

/** Prend la plus grande police, jusqu'à `corps`, qui fait tenir le texte dans `large`. Rend la largeur qu'il prendra. */
export function ajuster(c: CanvasRenderingContext2D, texte: string, graisse: number, corps: number, large: number) {
  c.font = `${graisse} ${corps}px ${police()}`;
  const l = c.measureText(texte).width;
  if (l > large) c.font = `${graisse} ${(corps * large) / l}px ${police()}`;
  return Math.min(l, large);
}

/** Écrit sans jamais dépasser `large`. Rend la largeur prise. */
export const plume = (c: CanvasRenderingContext2D) => (texte: string, x: number, y: number, corps: number, graisse: number, large: number, cote: CanvasTextAlign = "left") => {
  c.textAlign = cote;
  const l = ajuster(c, texte, graisse, corps, large);
  c.fillText(texte, x, y);
  return l;
};

/** Une page de chemise, en points : son titre, puis des lignes grises. */
export const CASE = 512;
export const HAUT = 427;
export function dessinerPage(c: CanvasRenderingContext2D, mot: string, x: number, y: number, bande = false) {
  let graine = 77 + mot.length * 31 + x + y;
  const hasard = () => ((graine = (graine * 16807) % 2147483647), graine / 2147483647);
  c.save();
  c.translate(x, y);
  c.beginPath();
  c.rect(0, 0, CASE, HAUT);
  c.clip();
  c.fillStyle = "#fbfcfc";
  c.fillRect(0, 0, CASE, HAUT);
  c.fillStyle = "#12181d";
  ajuster(c, mot, 640, 58, 432);
  c.fillText(mot, 40, 92);
  c.fillRect(40, 118, 432, 5);
  if (bande) c.fillRect(0, 0, CASE, 22);
  c.fillStyle = "#9aa6ae";
  for (let k = 0; k < 7; k++) {
    c.fillRect(40, 156 + k * 36, 120 + hasard() * 150, 8);
    c.fillRect(400 + hasard() * 20, 156 + k * 36, 52, 8);
  }
  c.restore();
}

export interface Pose {
  /** Place de sa page dans la planche. */
  image: number;
  x: number;
  y: number;
  /** Avancée dans l'usine, en mètres. */
  s: number;
  /** Inclinaison vers l'arrière, puis rotation sur la verticale, en degrés. */
  angle?: number;
  lacet?: number;
  /** Le bord s'allume : la pièce est en train d'être lue. */
  lue?: boolean;
  /** Ce que la page a perdu de blanc, de 0 à 1. */
  pale?: number;
  /** Position de l'onglet : 0, 1 ou 2. */
  onglet?: number;
}

/** Le plus clair qu'un papier puisse être. Sans cette limite, la lumière de la porte efface l'encre et confond les chemises. */
const ENCRE = "min(diffuseColor.rgb * 1.22, vec3(0.98))";

/** Chemises debout, à onglet, avec leur page : `n` au plus, seize pages différentes. Origine d'une chemise : le milieu de son bord bas. */
export function creerChemises(leger: boolean, n = 16, l = 0.6, h = 0.5, e = 0.012) {
  const chemise = matiere({
    teintes: [
      ["#f4f7f8", "#ffffff"],
      ["#c3ccd1", "#dbe3e7"],
      ["#8796a0", "#5f717b"],
    ],
    rugosite: 0.8,
    reflets: 0.5,
    fin: `outgoingLight = min(outgoingLight * mix(1.75, 1.3, jour), ${ENCRE});`,
  });
  const onglet = (c: number) => new BoxGeometry(0.13, 0.036, e).translate((c - 1) * 0.2, h + 0.018, 0);
  const corps = [0, 1, 2].map((c) => instances(mergeGeometries([piece(new BoxGeometry(l, h, e).translate(0, h / 2, 0), 0), piece(onglet(c), 2)])!, chemise, n));
  /* Une planche de quatre pages sur quatre : un seul dessin pour toutes les pièces. */
  const planche = toile(CASE * 4, CASE * 4, leger ? 0.5 : 1);
  const formePage = pageDe(l, h, e);
  const uv = formePage.attributes.uv!;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * (CASE - 4) + 2) / (CASE * 4), 1 - ((1 - uv.getY(k)) * (HAUT - 4) + 2) / (CASE * 4));
  const pages = instances(
    formePage,
    matiere({
      teintes: [["#e9eef0", "#ffffff"]],
      rugosite: 0.82,
      reflets: 0.4,
      carte: planche.texture,
      planche: true,
      fin: `outgoingLight = min(outgoingLight * mix(1.75, 1.3, jour), ${ENCRE}) * (1.0 - vPale);`,
    }),
    n,
  );
  /** Pour chaque page : sa place dans la planche, et ce qu'elle a perdu de blanc. */
  const cases = new InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage);
  formePage.setAttribute("iCase", cases);
  const lues = instances(piece(new BoxGeometry(l, 0.012, e + 0.006).translate(0, h, 0), 0), allume(), n);
  const maillages = [...corps, pages, lues];
  const M = new Matrix4();
  const R = new Matrix4();
  return {
    maillages,
    /** Écrit un titre sur chaque page, dans l'ordre. */
    ecrire(mots: string[]) {
      mots.forEach((mot, i) => dessinerPage(planche.c, mot, (i % 4) * CASE, Math.floor(i / 4) * CASE));
      planche.texture.needsUpdate = true;
    },
    vider() {
      for (const m of maillages) m.count = 0;
    },
    poser({ image, x, y, s, angle = 0, lacet = 0, lue = false, pale = 0, onglet = image % 3 }: Pose) {
      M.makeRotationX(-angle * RAD).premultiply(R.makeRotationY(lacet * RAD));
      M.setPosition(x, y, -s);
      const c = corps[onglet]!;
      c.setMatrixAt(c.count++, M);
      cases.setXYZ(pages.count, (image % 4) / 4, -Math.floor(image / 4) / 4, pale);
      pages.setMatrixAt(pages.count++, M);
      if (lue) lues.setMatrixAt(lues.count++, M);
    },
    finir() {
      for (const m of maillages) m.instanceMatrix.needsUpdate = true;
      cases.needsUpdate = true;
    },
  };
}

/** La face imprimée d'une chemise, un cheveu devant elle. */
export function pageDe(l: number, h: number, e: number) {
  const lp = l - 0.03;
  return piece(new PlaneGeometry(lp, (lp * HAUT) / CASE).translate(0, h / 2, e / 2 + 0.002), 0);
}

/** Une feuille seule, assez claire pour se lire dans le noir. */
export const papierClair = (carte: CanvasTexture) =>
  matiere({ teintes: [["#ffffff", "#ffffff"]], rugosite: 0.9, reflets: 0.1, carte, fin: `outgoingLight = max(outgoingLight, diffuseColor.rgb * mix(0.62, 0.95, jour));` });
