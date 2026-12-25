import {
  BoxGeometry,
  CanvasTexture,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type BufferGeometry,
  type Material,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { matiere, partages, piece, PORTE_1 } from "./matieres";
import type { Etat } from "./vues";

/*
  Le mur de casiers d'un cas concret, posé dans la porte du hall clair. Chaque pièce rangée ferme une fenêtre de jour :
  quand tout est rangé, la lumière ne passe plus que par la place de la pièce qui manque.
*/

/** Ce que la page écrit dans data-mur. */
export interface Mur {
  /** Dans l'ordre d'arrivée. `place` : de 1 à 12, trois colonnes. 0 : la pièce reste au bac. */
  pieces: { mot: string; place: number; apart: boolean; pale: boolean }[];
  /** La pièce attendue, puis le document prêt pour chaque choix. */
  manque: string;
  lettres: string[];
}

const RAD = Math.PI / 180;
const COLONNES = 3;
const RANGEES = 4;
const PLACES = COLONNES * RANGEES;
/** Meuble, en mètres : épaisseur des planches, ouverture d'une place, socle, profondeur. Il remplit l'ouverture de la porte. */
const E = 0.03;
const L = 0.62;
const H = 0.55;
const SOCLE = 0.08;
const PROF = 0.3;
const xDe = (c: number) => (c - 1) * (L + E);
const yDe = (r: number) => SOCLE + E + H / 2 + r * (H + E);
/** Colonne et rangée (comptée du bas) d'une place. La place vide est au milieu, à hauteur d'yeux. */
const lieuDe = (place: number) => [(place - 1) % COLONNES, RANGEES - 1 - Math.floor((place - 1) / COLONNES)] as const;
const TROU = 5;
const [CT, RT] = lieuDe(TROU);
/** Chemise de casier. */
const LC = 0.6;
const HC = 0.5;
const EC = 0.012;
/** Le bac s'arrête ici, devant le mur. Il arrive de derrière le visiteur. */
const BAC = 56.5;
const VRAC = [14, 22, 27, 12, 28, 15, 24, 10, 22, 8, 30, 14, 26, 18];

/**
 * Le film du rangement, en secondes : fin de chaque étape de la page. Avancer d'une étape le joue à sa vitesse,
 * tout autre saut le parcourt en 0,7 s. Toutes les positions se déduisent de ce seul nombre.
 */
const FIN = [0, 1.2, 3.3, 3.8, 5.4, 5.9];
const SAUT = 0.7;

const borne = (v: number) => Math.min(1, Math.max(0, v));
const doux = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const va = (de: number, a: number, t: number) => de + (a - de) * doux(borne(t));
const lisse = (a: number, b: number, v: number) => {
  const t = borne((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Allumé brièvement, puis éteint. */
const bref = (t: number, duree: number) => t > 0 && t < duree;

/* Une planche de quatre pages sur quatre, 512 points chacune : un seul dessin pour toutes les pièces. */
const CASE = 512;
const HAUT = 427;
const police = () => getComputedStyle(document.documentElement).getPropertyValue("--police") || "sans-serif";
function dessiner(c: CanvasRenderingContext2D, mot: string, x: number, y: number, bande = false) {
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
  c.font = `640 58px ${police()}`;
  c.font = `640 ${Math.min(58, (58 * 432) / c.measureText(mot).width)}px ${police()}`;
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
function toile(l: number, h: number, echelle: number) {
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

export function creerCasier(leger: boolean) {
  const groupe = new Group();
  const instances = (g: BufferGeometry, m: Material, n: number) => {
    const i = new InstancedMesh(g, m, n);
    i.instanceMatrix.setUsage(DynamicDrawUsage);
    i.castShadow = i.receiveShadow = true;
    return i;
  };
  const allume = (force = { value: 1 }) =>
    matiere({ teintes: [["#000000", "#000000"]], reflets: 0, entete: "uniform float uForce;", uniformes: { uForce: force }, fin: `outgoingLight = mix(uCyan * 1.5, uCyanJour * 1.1, jour) * uForce;` });

  /* Le meuble : quatre montants, cinq tablettes, un socle. Origine au centre du bas, face vers le visiteur. */
  const large = COLONNES * L + (COLONNES + 1) * E;
  const haut = RANGEES * H + (RANGEES + 1) * E;
  const barres = [
    ...Array.from({ length: COLONNES + 1 }, (_, i) => piece(new BoxGeometry(E, haut, PROF).translate(-large / 2 + E / 2 + i * (L + E), SOCLE + haut / 2, 0), 0)),
    ...Array.from({ length: RANGEES + 1 }, (_, i) => piece(new BoxGeometry(large, E, PROF - 0.004).translate(0, SOCLE + E / 2 + i * (H + E), 0), 0)),
    piece(new BoxGeometry(large, SOCLE, PROF).translate(0, SOCLE / 2, 0), 1),
  ];
  const habillage = matiere({
    teintes: [
      ["#dfe6ea", "#cfd8dd"],
      ["#8d989f", "#aeb9bf"],
    ],
    metal: [0.1, 0],
    rugosite: 0.45,
    contour: 0.5,
    fin: `outgoingLight = min(outgoingLight, vec3(0.8));`,
  });
  const meuble = new Mesh(mergeGeometries(barres)!, habillage);
  meuble.castShadow = meuble.receiveShadow = true;

  /* Les pièces : une chemise à onglet, sa page, et le bord qui s'allume quand on la lit. */
  const N = 16;
  const chemise = matiere({
    teintes: [
      ["#f4f7f8", "#ffffff"],
      ["#c3ccd1", "#dbe3e7"],
      ["#8796a0", "#5f717b"],
    ],
    rugosite: 0.8,
    reflets: 0.5,
    fin: `outgoingLight = min(outgoingLight * mix(1.75, 1.3, jour), vec3(0.96));`,
  });
  const onglet = (c: number) => new BoxGeometry(0.13, 0.036, EC).translate((c - 1) * 0.2, HC + 0.018, 0);
  const corps = [0, 1, 2].map((c) => instances(mergeGeometries([piece(new BoxGeometry(LC, HC, EC).translate(0, HC / 2, 0), 0), piece(onglet(c), 2)])!, chemise, N));
  const planche = toile(CASE * 4, CASE * 4, leger ? 0.5 : 1);
  const lp = LC - 0.03;
  const page = () => piece(new PlaneGeometry(lp, (lp * HAUT) / CASE).translate(0, HC / 2, EC / 2 + 0.002), 0);
  const formePage = page();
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
      fin: `outgoingLight = min(outgoingLight * mix(1.75, 1.3, jour), vec3(0.98)) * (1.0 - vPale);`,
    }),
    N,
  );
  /** Pour chaque page : sa place dans la planche, et ce qu'elle a perdu de blanc. */
  const cases = new InstancedBufferAttribute(new Float32Array(N * 3), 3).setUsage(DynamicDrawUsage);
  formePage.setAttribute("iCase", cases);
  const lues = instances(piece(new BoxGeometry(LC, 0.012, EC + 0.006).translate(0, HC, 0), 0), allume(), N);
  /* Le fond d'une place se ferme derrière la pièce posée : sans lui, un filet de jour l'entourerait. */
  const volets = instances(piece(new PlaneGeometry(L + 0.01, H + 0.01), 0), matiere({ teintes: [["#1a2025", "#e6eaec"]], rugosite: 0.9, reflets: 0.1 }), PLACES);
  volets.castShadow = false;
  const mobiles = [...corps, pages, lues, volets];

  /* La place vide : son cadre, le trait qui lit la pièce trompeuse, et la nuit vue depuis le hall clair. */
  const e = 0.013;
  const force = { value: 0 };
  const cadre = new Mesh(
    mergeGeometries([
      ...[-1, 1].map((c) => piece(new BoxGeometry(L, e, e).translate(0, (c * (H - e)) / 2, 0), 0)),
      ...[-1, 1].map((c) => piece(new BoxGeometry(e, H, e).translate((c * (L - e)) / 2, 0, 0), 0)),
    ])!,
    allume(force),
  );
  const trait = new Mesh(piece(new BoxGeometry(LC + 0.06, 0.012, 0.012), 0), allume());
  const nuit = new Mesh(new PlaneGeometry(L, H), new MeshBasicMaterial());

  /* La réponse déjà écrite. */
  const papier = toile(CASE, HAUT, leger ? 1 : 1.5);
  const lettre = new Mesh(
    page(),
    matiere({
      teintes: [["#ffffff", "#ffffff"]],
      rugosite: 0.9,
      reflets: 0.1,
      carte: papier.texture,
      fin: `outgoingLight = max(outgoingLight, diffuseColor.rgb * mix(0.62, 0.95, jour));`,
    }),
  );
  groupe.add(meuble, ...mobiles, cadre, trait, nuit, lettre);
  groupe.traverse((m) => (m.frustumCulled = false));

  const M = new Matrix4();
  const R = new Matrix4();
  let mur: Mur | null = null;
  let source = "";
  let ecrite = -1;
  /** Rang de départ de chaque pièce : du bord vers le centre, la lumière se resserre d'elle-même. La trompeuse ferme le mur. */
  let departs: number[] = [];
  let film = 0;
  let etape = -1;
  let vitesse = 1;
  let arrivee = 0;
  let dernier = 0;

  /** Pose les pièces d'un cas. `texte` : le contenu de data-mur. */
  function charger(texte: string) {
    if (texte === source) return;
    source = texte;
    mur = JSON.parse(texte) as Mur;
    ecrite = -1;
    etape = -1;
    arrivee = 0;
    [...mur.pieces.map((p) => p.mot), mur.manque].forEach((mot, i) => dessiner(planche.c, mot, (i % 4) * CASE, Math.floor(i / 4) * CASE));
    planche.texture.needsUpdate = true;
    const loin = (place: number) => {
      const [c, r] = lieuDe(place);
      return place === TROU ? -1 : Math.hypot((c - CT) * 0.9, r - RT);
    };
    const ordre = mur.pieces.map((p, i) => ({ i, d: loin(p.place) })).filter(({ i }) => mur!.pieces[i]!.place);
    ordre.sort((a, b) => b.d - a.d);
    departs = mur.pieces.map((_, i) => ordre.findIndex((o) => o.i === i));
  }

  /** Où en est le film, d'après l'étape affichée par la page. */
  function avancer(dt: number, voulue: number, net: boolean) {
    const but = FIN[Math.min(voulue, FIN.length - 1)]!;
    if (net || etape < 0) film = but;
    else if (voulue !== etape) vitesse = voulue === etape + 1 && film >= FIN[etape]! - 0.05 ? 1 : Math.abs(but - film) / SAUT;
    etape = voulue;
    film = film < but ? Math.min(but, film + dt * vitesse) : Math.max(but, film - dt * vitesse);
  }

  /** Remplit le mur pour cette image. Rend la place du bac sur la ligne, ou null tant qu'il n'est pas arrivé. */
  function placer(x: number, etat: Etat, temps: number, page: DOMStringMap, fige: boolean): number | null {
    const s0 = etat.s;
    const dt = Math.min(0.1, Math.max(0, temps - dernier));
    dernier = temps;
    const jour = s0 >= PORTE_1;
    /* Dans l'épaisseur de la porte, le visiteur traverse : ni mur derrière lui, ni mur retourné. */
    const la = !jour || s0 > PORTE_1 + 4;
    /* Sur le premier écran, le film ne se voit pas : il se remet au début d'un coup. À la décision, tout est rangé, même si le visiteur n'a pas lancé la ligne. */
    avancer(dt, etat.lettre > 0.02 ? FIN.length - 1 : Number(page.etape), fige || etat.rangement === 1);
    if (page.arrive === undefined) arrivee = 0;
    else if (fige) arrivee = 1;
    else if (jour && etat.voile < 0.25) arrivee = Math.min(1, arrivee + dt / 1.1);
    for (const m of mobiles) m.count = 0;
    for (const m of [meuble, cadre, trait, nuit, ...mobiles]) m.visible = la;

    /* Côté nuit : dans l'épaisseur du mur. Côté jour : le même meuble, retourné, juste après la porte. */
    const face = jour ? PORTE_1 + 0.68 : PORTE_1 - 0.34;
    const sens = jour ? -1 : 1;
    meuble.position.set(x, 0, -(face + (sens * PROF) / 2));
    meuble.rotation.y = jour ? Math.PI : 0;

    const poser = (i: number, image: number, px: number, py: number, s: number, angle: number, lacet: number, lue: boolean, pale = 0) => {
      M.makeRotationX(-angle * RAD).premultiply(R.makeRotationY(lacet * RAD + (jour ? Math.PI : 0)));
      M.setPosition(x + px, py, -s);
      const c = corps[i % 3]!;
      c.setMatrixAt(c.count++, M);
      cases.setXYZ(pages.count, (image % 4) / 4, -Math.floor(image / 4) / 4, pale);
      pages.setMatrixAt(pages.count++, M);
      if (lue) lues.setMatrixAt(lues.count++, M);
    };
    const fermer = (c: number, r: number) => {
      M.makeRotationY(jour ? Math.PI : 0).setPosition(x + xDe(c) * sens, yDe(r), -(face + sens * (PROF - 0.02)));
      volets.setMatrixAt(volets.count++, M);
    };
    const ranger = (i: number, place: number, pale: number) => {
      const [c, r] = lieuDe(place);
      poser(i, i, xDe(c) * sens, yDe(r) - H / 2 + 0.002, face + sens * 0.05, 5, 0, false, pale);
      fermer(c, r);
    };

    /* Le premier écran montre le mur rangé. En descendant, tout revient au bac, qui arrive de derrière le visiteur. */
    const range = borne(etat.rangement);
    const venue = borne((0.7 - range) / 0.7);
    const sBac = venue > 0.02 ? va(51.2, BAC, venue) : null;
    const vol = film - FIN[1]!;
    const lecture = (film - FIN[3]!) / 0.65;
    const retrait = borne((film - FIN[3]! - 0.75) / 0.85);
    const palir = borne((film - FIN[2]!) / 0.4);
    let ouvertes = PLACES;
    if (la)
      mur!.pieces.forEach((p, i) => {
        const trompe = p.place === TROU;
        const pale = p.pale ? (jour ? 0.14 : 0.45 * palir) : 0;
        if (jour) return void (p.place && !trompe && ranger(i, p.place, pale));
        const bs = (sBac ?? 51.2) - 0.76 + 0.115 * i;
        const desordre = venue * (1 - borne(vol * 3));
        const angle = 20 + (VRAC[i % VRAC.length]! - 20) * desordre;
        const lacet = Math.sin(i * 7.1) * 7 * desordre;
        const bx = Math.sin(i * 4.3) * 0.05 * desordre;
        const by = 0.066 + Math.max(0, Math.sin(i * 3.7)) * 0.05 * desordre;
        /* Lecture : le bord de chaque chemise s'allume, de l'arrière vers l'avant. Puis celui des pièces mises à part. */
        const lue = bref(film - (mur!.pieces.length - 1 - i) * 0.045, 0.5) || (p.apart && !p.place && bref(film - FIN[2]!, 0.45));
        if (!p.place) return void (sBac !== null && poser(i, i, bx, by, bs, angle, lacet, lue, pale));
        const parFilm = borne((vol - departs[i]! * 0.11) / 0.78) * (trompe ? 1 - retrait : 1);
        const parDefilement = trompe ? 0 : borne(range * 1.6 - departs[i]! * 0.05);
        const t = Math.max(parFilm, parDefilement);
        ouvertes -= lisse(0.8, 1, t);
        if (t >= 1) return ranger(i, p.place, pale);
        if (t === 0 && sBac === null) return;
        /* Départ droit vers le haut, arrivée de face : une pièce ne traverse jamais une tablette. */
        const [c, r] = lieuDe(p.place);
        const v = doux(t);
        const q = 1 - v;
        const courbe = (a: number, b: number, c1: number, d: number) => q * q * q * a + 3 * q * q * v * b + 3 * q * v * v * c1 + v * v * v * d;
        const [fx, fy, fs] = [xDe(c), yDe(r) - H / 2 + 0.002, face + 0.05];
        poser(i, i, courbe(bx, bx, fx, fx), courbe(by, by + 0.7, fy, fy), courbe(bs, bs, fs - 0.9, fs), angle + (5 - angle) * v, lacet * q, lue || (vol > 0 && t > 0 && !retrait), pale);
      });

    /* La pièce attendue arrive enfin. Elle vient du visiteur, par le bas de l'image : depuis le noir, le fond de la place la cacherait. */
    const recue = doux(arrivee);
    if (jour && la && arrivee > 0) {
      poser(1, mur!.pieces.length, 0, va(-0.1, yDe(RT) - H / 2 + 0.002, arrivee / 0.7), va(s0 - 1.6, face - 0.05, (arrivee - 0.1) / 0.9), 5, 0, arrivee < 1);
      if (recue > 0.98) fermer(CT, RT);
    }
    if (!jour) {
      const part = Math.max(0, ouvertes - 1) / (PLACES - 1);
      partages.uPasse.value.set((0.34 + 0.12 * part) * borne(ouvertes), part ** 0.8);
    }
    for (const m of mobiles) m.instanceMatrix.needsUpdate = true;
    cases.needsUpdate = true;

    force.value = jour ? 1 - recue : Math.max(lisse(0.8, 1, range), borne((film - FIN[4]!) / 0.5));
    cadre.visible &&= force.value > 0.02;
    cadre.position.set(x, yDe(RT), -(face + sens * 0.01));
    trait.visible &&= !jour && lecture > 0 && lecture < 1;
    trait.position.set(x, yDe(RT) + 0.24 - 0.48 * lecture, -(face + 0.02));
    nuit.material.color.copy(partages.uNuit.value);
    nuit.visible &&= jour && recue < 0.99;
    nuit.rotation.y = Math.PI;
    nuit.position.set(x, yDe(RT), -(face - PROF + 0.01));

    /*
      La réponse prête : elle monte sous la place vide pendant la décision, puis suit le choix du visiteur.
      Relancer : elle passe par la place et part devant. Avancer : elle s'y pose, puis précède le visiteur. Appeler : elle vient à lui, puis dans sa main.
    */
    const choix = Number(page.choix ?? 0) % 3;
    const g = borne(etat.lettre - 1);
    lettre.visible = etat.lettre > 0.02 && etat.voile < 0.98 && s0 < PORTE_1 + 4 && !(jour && choix === 2);
    if (lettre.visible) {
      if (ecrite !== choix) {
        ecrite = choix;
        dessiner(papier.c, mur!.lettres[choix] ?? "", 0, 0, true);
        papier.texture.needsUpdate = true;
      }
      const pret = 0.3 + 0.46 * doux(borne(etat.lettre));
      let [y, s, droite] = [pret, PORTE_1 - 0.8, 0];
      if (choix === 0) [y, s, droite] = [va(pret, yDe(RT) - 0.24, g / 0.45), va(s, PORTE_1 + 6, (g - 0.4) / 0.6), g];
      if (choix === 1) [y, s, droite] = [va(pret, yDe(RT) - 0.27, g / 0.55), va(s, PORTE_1 - 0.44, (g - 0.4) / 0.6), g];
      if (choix === 2) [y, s, droite] = [g < 0.5 ? va(pret, yDe(RT) - 0.33, g / 0.5) : va(yDe(RT) - 0.33, 0, (g - 0.5) / 0.5), va(s, s0 + 1.5, g / 0.55), g];
      if (choix !== 2) s = Math.max(s, s0 + 2.4);
      lettre.position.set(x, y, -s);
      lettre.rotation.x = -10 * (1 - doux(droite)) * RAD;
      lettre.scale.setScalar(doux(borne(etat.lettre * 3)) * (choix === 1 ? 1 - 0.2 * doux(g) : 1));
    }
    return jour ? null : sBac;
  }

  return { groupe, charger, placer };
}
