import { BoxGeometry, CylinderGeometry, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { matiere, partages, piece, PORTE_1 } from "../matieres";
import { allume, borne, bref, creerFilm, creerHorloge, doux, instances, police, RAD, toile, va, type Donnees, type Scene } from "../scene";
import type { Etat } from "../vues";

/*
  Le renvoi faux : à gauche, la page des conclusions ; à droite, les douze pièces. Un fil va de chaque phrase à la pièce qu'elle cite,
  devant le jour de la porte. Un fil juste est tendu. Un numéro faux mène le sien à une autre pièce, une pièce qui dit moins le détend.
  Ensuite, les conclusions d'en face prennent la même place : une citation coupée, une affirmation sans pièce, un devis qui ne dit pas cela, puis la réponse.
*/

interface Phrase {
  mots: [string, string];
  /** Le numéro écrit, puis la pièce où le fil arrive. */
  n: number;
  piece: number;
  corrige?: number;
  page?: string;
}
interface Renvois extends Donnees {
  numero: string;
  feuille: string;
  signature: string;
  fils: Phrase[];
  /** Rang, compté de 1, de la phrase qui reste à trancher. */
  doute: number;
  lettre: { titre: string; mots: string[] };
  /** Les deux issues qui changent la phrase. La troisième la supprime. */
  issues: Phrase[];
  /** Les conclusions d'en face : cinq pièces, huit affirmations. Sans `n`, aucune pièce citée ; `ecart`, la pièce citée ne dit pas cela. */
  en_face: { feuille: string; pieces: string[]; fils: { mots: [string, string]; n?: number; ecart?: boolean }[]; reponse: { titre: string; fils: Phrase[] } };
}

/** Côté nuit, juste avant la porte. Côté jour, juste après. */
const NUIT = PORTE_1 - 0.95;
const JOUR = PORTE_1 + 1.5;
/** Les deux côtés s'ouvrent comme un livre, de part et d'autre de la porte. */
const OUVERT = 24;
const C = Math.cos(OUVERT * RAD);
const S = Math.sin(OUVERT * RAD);
/** La page des conclusions, en mètres, et ses lignes. */
const LF = 0.96;
const HF = 2.42;
const XF = -1.02;
const LIGNE = 0.17;
const HAUT_LIGNES = 2.15;
/** La réponse, posée au bas de la page d'en face. */
const HR = 0.74;
const BAS_REPONSE = 0.12;
/** Une pièce. Chacune recouvre le bas de la précédente et ne montre que sa bande. */
const LP = 0.72;
const HP = 0.5;
const XP = 1.05;
const BANDE = 0.155;
const HAUT_PIECES = 2.36;
const E = 0.008;

/** Fin de chaque étape du film, en secondes : les fils pendent, chacun trouve son numéro, six sont justes, la page 11, le bon numéro, la lettre. */
const FIN = [0, 2.2, 4.4, 5.7, 7.5, 9.6];

/* La planche : trois colonnes. Les lignes de la page, les bandes des pièces, puis la lettre et la suite des lignes et des bandes. */
const PLANCHE = 2048;
const TL = 620;
const TLIGNE = 116;
const TBANDE = 133;
const TLETTRE = 430;
/** Rangs des lignes qui suivent les neuf phrases. À partir de `SUITE`, elles sont sous la lettre. */
const CORRIGE = 9;
const ISSUE = 11;
/** La phrase supprimée : sa ligne bascule et il n'en reste rien. */
const SANS = -1;
const TITRE = 14;
const SIGNATURE = 15;
const SUITE = 17;
const TITRE_FACE = SUITE + 8;
const TITRE_REPONSE = SUITE + 9;
const REPONSE = [13, 16, SUITE + 10];
const NP = 12;
/** Où commencent une ligne et une bande sur la planche. */
const placeLigne = (k: number) => (k < SUITE ? [0, k * TLIGNE] : [2 * (TL + 4), TLETTRE + (k - SUITE) * TLIGNE]) as [number, number];
const placeBande = (k: number) => (k < 15 ? [TL + 4, k * TBANDE] : [2 * (TL + 4), TLETTRE + 11 * TLIGNE + (k - 15) * TBANDE]) as [number, number];

const SEG = 22;
const FILS = 9;
const RAYON = 0.0052;

export default function creer(leger: boolean): Scene {
  const groupe = new Group();
  /** Tout le montage, vu de face. Côté jour, il est retourné vers le visiteur. */
  const montage = new Group();
  const planche = toile(PLANCHE, PLANCHE, leger ? 0.5 : 1);
  const papier = `outgoingLight = min(outgoingLight * mix(1.5, 1.7, jour), min(diffuseColor.rgb * 1.22, vec3(mix(0.92, 0.98, jour)))) * mix(mix(0.5, 0.95, smoothstep(0.0, 2.2, vMonde.y)), mix(0.88, 1.0, smoothstep(0.0, 1.4, vMonde.y)), jour);`;
  const carton = matiere({
    teintes: [
      ["#e6ebee", "#ffffff"],
      ["#6f7b83", "#8d989f"],
    ],
    rugosite: 0.85,
    reflets: 0.3,
    fin: papier,
  });
  const imprime = matiere({ teintes: [["#ffffff", "#ffffff"]], rugosite: 0.85, reflets: 0.2, carte: planche.texture, planche: true, fin: `${papier} outgoingLight *= 1.0 - vPale;` });
  /** Une face imprimée, réglée sur la première case de sa colonne. */
  const face = (l: number, h: number, colonne: number, th: number) => {
    const g = piece(new PlaneGeometry(l, h), 0);
    const uv = g.attributes.uv!;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (colonne * (TL + 4) + 1.5 + uv.getX(k) * (TL - 3)) / PLANCHE, 1 - ((1 - uv.getY(k)) * (th - 3) + 1.5) / PLANCHE);
    return g;
  };
  const planchees = (m: InstancedMesh, n: number) => {
    const cases = new InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage);
    m.geometry.setAttribute("iCase", cases);
    return cases;
  };
  const NL = 24;
  const feuilles = instances(piece(new BoxGeometry(LF, 1, E), 0), carton, 2);
  const lignes = instances(face(LF - 0.03, LIGNE - 0.012, 0, TLIGNE), imprime, NL);
  const pieces = instances(piece(new BoxGeometry(LP, HP, E).translate(0, -HP / 2, 0), 0), carton, 12);
  const bandes = instances(face(LP - 0.012, BANDE - 0.008, 1, TBANDE).translate(0, -BANDE / 2, E / 2 + 0.0015), imprime, 12);
  const lettre = instances(face(LP - 0.012, HP - 0.012, 2, TLETTRE).translate(0, -HP / 2, E / 2 + 0.0015), imprime, 1);
  const lues = instances(piece(new BoxGeometry(LP, 0.012, E + 0.006), 0), allume(), 12);
  lues.castShadow = false;
  const casesLignes = planchees(lignes, NL);
  const casesBandes = planchees(bandes, 12);
  planchees(lettre, 1);
  /* Un fil : un tube fin et mat, en petits tronçons. Celui qui est en cause prend la couleur du système. */
  const troncon = () => piece(new CylinderGeometry(RAYON, RAYON, 1, 7, 1, true), 0);
  const alerte = { value: 0 };
  const matFil = "outgoingLight = min(outgoingLight * mix(1.5, 1.0, jour), diffuseColor.rgb * mix(0.62, 1.0, jour));";
  const fils = instances(troncon(), matiere({ teintes: [["#c9d1d6", "#39454d"]], rugosite: 0.95, reflets: 0.1, fin: matFil }), SEG * FILS);
  const filDoute = instances(
    troncon(),
    matiere({ teintes: [["#c9d1d6", "#39454d"]], rugosite: 0.95, reflets: 0.1, entete: "uniform float uAlerte;", uniformes: { uAlerte: alerte }, fin: `${matFil} outgoingLight = mix(outgoingLight, mix(uCyan * 0.95, uCyanJour, jour), uAlerte);` }),
    SEG * 3,
  );
  const epingles = instances(piece(new CylinderGeometry(0.015, 0.015, 0.02, 14).rotateX(Math.PI / 2), 1), carton, FILS * 2);
  /* Ce qui porte les pièces : deux montants fins. La page, elle, tient sur un pied. */
  const pied = new Mesh(
    mergeGeometries([
      ...[-1, 1].map((c) => piece(new BoxGeometry(0.022, 2.44, 0.022).translate(XP + c * 0.27 * C, 1.22, -0.05 + c * 0.27 * S), 1)),
      piece(new BoxGeometry(LF * 0.9, 0.02, 0.24).rotateY(OUVERT * RAD).translate(XF, 0.01, -0.02), 1),
      piece(new BoxGeometry(LP * 0.95, 0.02, 0.24).rotateY(-OUVERT * RAD).translate(XP, 0.01, -0.05), 1),
    ])!,
    carton,
  );
  pied.castShadow = pied.receiveShadow = true;
  const force = { value: 0 };
  const lisere = new Mesh(piece(new BoxGeometry(LF, 0.016, E + 0.006), 0), allume(force));
  const maillages = [feuilles, lignes, pieces, bandes, lettre, lues, fils, filDoute, epingles];
  montage.add(...maillages, pied, lisere);
  groupe.add(montage);
  groupe.traverse((m) => (m.frustumCulled = false));

  const pellicule = creerFilm(FIN);
  const horloge = creerHorloge();
  let d: Renvois | null = null;
  let source = "";
  let arrivee = 0;

  function ecrire(d: Renvois) {
    const { c, texture } = planche;
    const f = police();
    const cyan = getComputedStyle(document.documentElement).getPropertyValue("--cyan").trim() || "#45c4d8";
    const texte = (t: string, x: number, y: number, corps: number, graisse: number, large: number, a: CanvasTextAlign = "left") => {
      c.textAlign = a;
      c.font = `${graisse} ${corps}px ${f}`;
      const l = c.measureText(t).width;
      if (l > large) c.font = `${graisse} ${(corps * large) / l}px ${f}`;
      c.fillText(t, x, y);
      return Math.min(l, large);
    };
    c.fillStyle = "#f7f9fa";
    c.fillRect(0, 0, PLANCHE, PLANCHE);
    const ENCRE = "#12181d";
    const ligne = (k: number, mots: [string, string], n?: number, page?: string) => {
      const [x, y] = placeLigne(k);
      c.fillStyle = "#c3ccd1";
      c.fillRect(x, y + TLIGNE - 4, TL, 3);
      c.fillStyle = ENCRE;
      texte(mots[0], x + 14, y + 48, 45, 560, n ? 420 : TL - 28);
      texte(mots[1], x + 14, y + 96, 45, 560, n ? 420 : TL - 28);
      if (n) texte(`${d.numero} ${n}`, x + TL - 12, page ? y + 60 : y + 76, page ? 58 : 66, 680, 180, "right");
      if (page) texte(page, x + TL - 12, y + 100, 38, 600, 180, "right");
    };
    const titre = (k: number, mot: string) => {
      const [x, y] = placeLigne(k);
      c.fillStyle = ENCRE;
      texte(mot, x + 14, y + 82, 74, 660, TL - 28);
      c.fillRect(x, y + TLIGNE - 7, TL, 5);
    };
    d.fils.forEach((p, k) => ligne(k, p.mots, p.n));
    d.fils.filter((p) => p.corrige).forEach((p, k) => ligne(CORRIGE + k, p.mots, p.corrige, p.page));
    d.issues.forEach((p, k) => ligne(ISSUE + k, p.mots, p.n));
    const { en_face: face } = d;
    face.fils.forEach((p, k) => ligne(SUITE + k, p.mots, p.n));
    face.reponse.fils.forEach((p, k) => ligne(REPONSE[k]!, p.mots, p.n, p.page));
    titre(TITRE, d.feuille);
    titre(TITRE_FACE, face.feuille);
    c.fillStyle = "#5f6b73";
    texte(d.signature, 14, SIGNATURE * TLIGNE + 60, 42, 540, 330);
    c.fillRect(350, SIGNATURE * TLIGNE + 62, TL - 364, 3);
    const [xr, yr] = placeLigne(TITRE_REPONSE);
    c.fillStyle = "#0d1216";
    c.fillRect(xr, yr, TL, TLIGNE);
    c.fillStyle = "#ffffff";
    texte(face.reponse.titre, xr + 24, yr + 78, 58, 640, TL - 48);
    /* Les bandes des pièces : leur numéro, leur nom. */
    const bande = (k: number, n: number, mot: string) => {
      const [x, y] = placeBande(k);
      c.fillStyle = "#0d1216";
      c.fillRect(x, y, 150, TBANDE);
      c.fillStyle = "#ffffff";
      texte(String(n), x + 75, y + 96, 86, 680, 130, "center");
      c.fillStyle = ENCRE;
      texte(mot, x + 176, y + 88, 62, 580, TL - 196);
    };
    d.pieces.filter((p) => p.place).forEach((p) => bande(p.place - 1, p.place, p.mot));
    face.pieces.forEach((mot, k) => bande(NP + k, k + 1, mot));
    /* La lettre, une fois retournée : les mots que la phrase oubliait. */
    const x = (TL + 4) * 2;
    c.fillStyle = ENCRE;
    texte(d.lettre.titre, x + 30, 66, 46, 600, TL - 60);
    c.fillRect(x + 30, 88, TL - 60, 4);
    d.lettre.mots.forEach((mot, k) => {
      const y = 208 + k * 118;
      c.font = `640 96px ${f}`;
      const l = Math.min(c.measureText(mot).width, TL - 76);
      c.fillStyle = cyan;
      c.fillRect(x + 20, y - 84, l + 34, 110);
      c.fillStyle = ENCRE;
      texte(mot, x + 36, y, 96, 640, TL - 76);
    });
    texture.needsUpdate = true;
  }

  function charger(source2: string) {
    if (source2 === source) return;
    source = source2;
    d = JSON.parse(source2) as Renvois;
    pellicule.recommencer();
    arrivee = 0;
    ecrire(d);
  }

  const M = new Matrix4();
  const R = new Matrix4();
  const echelle = new Vector3();
  /** Points d'un fil, puis ses deux bouts. */
  const P = new Float32Array((SEG + 1) * 3);
  const A = [0, 0, 0];
  const B = [0, 0, 0];
  const accroche = [0, 0, 0];

  function ligne(rang: number, x: number, y: number, z: number, tour: number) {
    /* Une ligne qui change bascule sur elle-même, comme sur un tableau de gare. */
    M.makeRotationX(tour * RAD).premultiply(R.makeRotationY(OUVERT * RAD));
    M.setPosition(x + S * (z + E / 2 + 0.002), y, C * (z + E / 2 + 0.002));
    const [cx, cy] = placeLigne(rang);
    casesLignes.setXYZ(lignes.count, cx / PLANCHE, -cy / PLANCHE, 0);
    lignes.setMatrixAt(lignes.count++, M);
  }

  /** Tend un fil de A à B. `tenu` : 0, il pend du bord de la page ; 1, il est accroché. `fleche` : de combien il fléchit. */
  function tendre(vers: InstancedMesh, tenu: number, fleche: number, long: number) {
    for (let k = 0; k <= SEG; k++) {
      const t = k / SEG;
      const u = 1 - t;
      const lx = A[0]! + Math.min(0.17, long) * (1 - u * u * u);
      const ly = A[1]! - long * t * (0.4 + 0.6 * t);
      const ax = A[0]! + (B[0]! - A[0]!) * t;
      const ay = A[1]! + (B[1]! - A[1]!) * t - fleche * 4 * t * u;
      const vol = Math.sin(Math.PI * tenu) * 0.2 * t;
      P[k * 3] = lx + (ax - lx) * tenu;
      P[k * 3 + 1] = Math.max(0.012, ly + (ay - ly) * tenu + vol);
      P[k * 3 + 2] = A[2]! + (B[2]! - A[2]!) * t * tenu + 0.05 * t * (1 - tenu);
    }
    for (let k = 0; k < SEG; k++) {
      const o = k * 3;
      const dx = P[o + 3]! - P[o]!;
      const dy = P[o + 4]! - P[o + 1]!;
      const dz = P[o + 5]! - P[o + 2]!;
      const l = Math.hypot(dx, dy, dz) || 1;
      const n = Math.hypot(dx, dy) || 1;
      const ux = dy / n;
      const uy = -dx / n;
      /* Un rien plus long que son tronçon : les joints ne se voient pas. */
      const g = 1.03;
      M.set(ux, dx * g, (uy * dz) / l, (P[o]! + P[o + 3]!) / 2, uy, dy * g, (-ux * dz) / l, (P[o + 1]! + P[o + 4]!) / 2, 0, dz * g, (ux * dy - uy * dx) / l, (P[o + 2]! + P[o + 5]!) / 2, 0, 0, 0, 1);
      vers.setMatrixAt(vers.count++, M);
    }
    for (const k of [0, SEG]) epingles.setMatrixAt(epingles.count++, M.makeTranslation(P[k * 3]!, P[k * 3 + 1]!, P[k * 3 + 2]! + 0.006));
  }

  /** La page de gauche : sa feuille, son titre, sa dernière ligne. */
  function poserPage(titre: number) {
    M.makeRotationY(OUVERT * RAD).setPosition(XF, 0.03 + HF / 2, 0);
    M.scale(echelle.set(1, HF, 1));
    feuilles.setMatrixAt(feuilles.count++, M);
    ligne(titre, XF, HAUT_LIGNES + LIGNE, 0, 0);
  }
  /** Le fil part du bord de la page, à la hauteur de sa phrase, et vise le bord de la pièce `n`, qui peut être entre deux. */
  function viser(y: number, n: number) {
    A[0] = XF + (LF / 2) * C;
    A[1] = y;
    A[2] = -(LF / 2) * S + 0.01;
    B[0] = XP - (LP / 2) * C;
    B[1] = hautPiece(n) - BANDE / 2;
    B[2] = fondPiece(n) - (LP / 2) * S;
  }
  /** Pose une pièce et sa bande imprimée, à la place donnée par M. */
  function poserPiece(bande: number) {
    pieces.setMatrixAt(pieces.count++, M);
    const [bx, by] = placeBande(bande);
    casesBandes.setXYZ(bandes.count, (bx - TL - 4) / PLANCHE, -by / PLANCHE, 0);
    bandes.setMatrixAt(bandes.count++, M);
  }

  const hautPiece = (n: number) => HAUT_PIECES - BANDE * (n - 1);
  const fondPiece = (n: number) => 0.013 * n;

  /** La nuit : nos conclusions. `film` en secondes, `g` : le geste de la décision, de 0 à 1. */
  function relire(choix: number, film: number, g: number) {
    const entre = (t0: number, duree: number) => doux(borne((film - t0) / duree));
    const phase = (t0: number, duree: number) => doux(borne((g - t0) / duree));
    const doute = d!.doute - 1;
    const lettreDe = d!.fils[doute]!.piece;

    /* La lettre du bailleur sort de la pile et se retourne. Une fois la décision prise, elle y retourne. */
    const sortie = entre(7.7, 1.5) * (1 - phase(0.36, 0.36));
    /* La nouvelle phrase, puis le fil qui se raccroche. Supprimée, elle lâche son fil d'abord, puis le texte se referme sur sa place. */
    const supprime = choix === 2;
    const reecrit = borne((g - 0.52) / 0.16);
    const retendu = supprime ? 0 : phase(0.55, 0.38);
    const lache = supprime ? phase(0.3, 0.3) : 0;
    const rentre = supprime ? phase(0.52, 0.26) : 0;
    const referme = supprime ? phase(0.66, 0.3) : 0;
    /* Le fil du mauvais numéro quitte sa pièce et trouve la bonne. */
    const deplace = entre(6, 0.75);
    /* Un seul fil est signalé à la fois : celui du mauvais numéro, puis celui de la lettre. L'échange se fait quand les deux sont gris. */
    const cherche = film < 7.6;
    alerte.value = cherche ? entre(5.7, 0.35) * (1 - entre(6.95, 0.5)) : entre(8.1, 0.8) * (1 - phase(0.62, 0.3));

    /* Les pièces, en cascade. */
    for (let n = 1; n <= NP; n++) {
      const o = n === lettreDe ? sortie : 0;
      const avance = n === d!.issues[0]!.piece && choix === 0 ? phase(0.6, 0.3) * 0.1 : 0;
      const lacet = va(-OUVERT, 180 - 8, o);
      const px = va(XP - avance * C, 0.2, o);
      const py = va(hautPiece(n), 1.56, o) + Math.sin(Math.PI * o) * 0.06;
      const pz = va(fondPiece(n), 0.42, Math.min(1, o * 1.6)) - avance * S;
      if (n === lettreDe) {
        /* Le fil reste accroché au bord gauche de la lettre, même quand elle se retourne. */
        const cos = Math.cos(lacet * RAD);
        accroche[0] = px - (Math.abs(cos) * LP) / 2;
        accroche[1] = py - va(BANDE / 2, 0.16, o);
        accroche[2] = pz + ((Math.sin(lacet * RAD) * LP) / 2) * Math.max(-1, Math.min(1, cos * 3)) + 0.004;
      }
      M.makeRotationY(lacet * RAD).setPosition(px, py, pz);
      poserPiece(n - 1);
      /* Lue : quand elle est comparée à sa phrase. Celle du mauvais numéro l'est une seconde fois, avant que le fil ne parte. */
      const i = d!.fils.findIndex((p) => p.piece === n);
      const p = d!.fils[i];
      const comparee = p && !p.corrige && i !== doute ? 2.4 + i * 0.2 : p?.page ? 4.5 : p?.corrige ? 6.7 : p ? 7.6 : 99;
      const relue = d!.fils.some((q) => q.n === n && q.piece !== n) && bref(film - 5.7, 0.5);
      if (bref(film - comparee, 0.55) || relue || (avance > 0.005 && g < 0.97)) lues.setMatrixAt(lues.count++, M);
      if (o > 0.4) {
        R.makeRotationY(Math.PI);
        M.multiply(R);
        lettre.setMatrixAt(lettre.count++, M);
      }
    }

    /* La page, ses neuf phrases, et les fils. */
    poserPage(TITRE);
    ligne(SIGNATURE, XF, 0.34, 0, 0);
    let corrige = 0;
    for (let i = 0; i < FILS; i++) {
      const p = d!.fils[i]!;
      const y = HAUT_LIGNES - (i > doute ? i - referme : i) * LIGNE;
      let rang = i;
      let tour = 0;
      const bascule = (t: number, apres: number) => {
        if (t >= 0.5) rang = apres;
        tour = t <= 0 || t >= 1 ? 0 : t < 0.5 ? t * 180 : t * 180 - 180;
      };
      if (p.corrige) bascule(borne((film - (p.page ? 4.9 : 6.7)) / 0.5), CORRIGE + corrige++);
      if (i === doute) bascule(reecrit, supprime ? SANS : ISSUE + choix);
      if (rang !== SANS) ligne(rang, XF, y, 0, tour);

      const ailleurs = p.n !== p.piece;
      viser(y, i === doute && choix === 0 ? va(p.piece, d!.issues[0]!.piece, retendu) : ailleurs ? va(p.n, p.piece, deplace) : p.piece);
      /* 1. Les fils partent l'un après l'autre. Les neuf numéros existent : les neuf fils trouvent une pièce. */
      const tenu = entre(0.1 + i * 0.13, 0.9);
      /* 2 à 4. Une fois la pièce lue, le fil se tend. */
      const juste = ailleurs ? entre(6.8, 0.5) : p.page ? entre(4.6, 0.6) : entre(2.5 + i * 0.2, 0.5);
      let fleche = va(0.13, 0.003, juste);
      if (ailleurs) {
        /* Deux fils arrivent à la même pièce : celui-ci un peu plus haut, pour que les deux se voient. */
        B[1] = B[1]! + 0.035 * (1 - deplace);
        fleche += Math.sin(Math.PI * deplace) * 0.16;
      }
      if (i === doute) {
        /* 5. La lettre s'avance, son fil n'a plus de tension. */
        const suit = choix === 0 ? 1 - retendu : 1;
        /* La pièce du couvreur s'avance d'un pas : le fil arrive à son bord. */
        if (choix === 0) {
          const pas = phase(0.6, 0.3) * 0.1;
          B[0] = B[0]! - pas * C;
          B[2] = B[2]! - pas * S;
        }
        for (const a of [0, 1, 2]) B[a] = B[a]! + (accroche[a]! - B[a]!) * suit;
        /* Une phrase changée retend son fil. Supprimée, elle n'en a plus : il tombe de la lettre et rentre dans la page. */
        fleche = va(va(va(0.13, 0.06, juste), 0.46, sortie), 0.003, retendu);
        if (rentre < 0.96) tendre(cherche ? fils : filDoute, tenu * (1 - lache), fleche, 0.62 * (1 - rentre));
      } else tendre(ailleurs && cherche ? filDoute : fils, tenu, fleche, 0.5 + 0.28 * Math.abs(Math.sin(i * 5.3)));
    }
  }

  /** Le jour : les conclusions d'en face, leurs cinq pièces, puis la réponse. */
  function enFace() {
    const { en_face: face } = d!;
    const phase = (t0: number, duree: number) => doux(borne((arrivee - t0) / duree));
    alerte.value = 1;
    face.pieces.forEach((_, k) => {
      M.makeRotationY(-OUVERT * RAD).setPosition(XP, hautPiece(k + 1), fondPiece(k + 1));
      poserPiece(NP + k);
      const i = face.fils.findIndex((p) => p.n === k + 1);
      if (bref(arrivee - 0.13 - i * 0.045, 0.09)) lues.setMatrixAt(lues.count++, M);
    });
    poserPage(TITRE_FACE);
    face.fils.forEach((p, i) => {
      const y = HAUT_LIGNES - i * LIGNE;
      ligne(SUITE + i, XF, y, 0, 0);
      const depart = i * 0.045;
      const long = 0.34 + 0.2 * Math.abs(Math.sin(i * 5.3));
      /* Sans pièce citée, le fil part comme les autres, n'arrive nulle part et retombe. */
      viser(y, p.n ?? 4.6);
      if (!p.n) return tendre(filDoute, 0.5 * phase(depart, 0.16) * (1 - phase(depart + 0.16, 0.2)), 0, 0.46);
      if (p.ecart) B[1] = B[1]! - 0.04;
      tendre(p.ecart ? filDoute : fils, phase(depart, 0.18), p.ecart ? 0.24 : va(0.13, 0.003, phase(depart + 0.16, 0.1)), long);
    });

    /* La réponse vient du visiteur et se pose au bas de la page d'en face. */
    const pose = doux(borne((arrivee - 0.5) / 0.38));
    lisere.visible = pose > 0;
    if (!lisere.visible) return;
    const z = va(3.6, 0.05, pose);
    const rx = XF + va(0.9, 0, pose);
    const bas = BAS_REPONSE + va(-0.3, 0, pose) + Math.sin(Math.PI * pose) * 0.1;
    M.makeRotationY(OUVERT * RAD).setPosition(rx + S * z, bas + HR / 2, C * z);
    M.scale(echelle.set(1, HR, 1));
    feuilles.setMatrixAt(feuilles.count++, M);
    [TITRE_REPONSE, ...REPONSE].forEach((rang, k) => ligne(rang, rx, bas + HR - LIGNE * (k + 0.5) - 0.006, z, 0));
    lisere.rotation.y = OUVERT * RAD;
    lisere.position.set(rx + S * z, bas + HR + 0.006, C * z);
    force.value = 0.9 * (1 - borne((arrivee - 0.88) / 0.12) * 0.4);
  }

  function placer(x: number, etat: Etat, temps: number, page: DOMStringMap, fige: boolean): number | null {
    const s0 = etat.s;
    const dt = horloge(temps);
    const retourne = s0 > PORTE_1 + 4;
    /* Le premier écran montre la fin de la lecture, avec la phrase qui reste à trancher. */
    const film = retourne ? FIN.at(-1)! : pellicule.avancer(dt, etat.lettre > 0.02 || etat.rangement > 0.5 ? FIN.length - 1 : Number(page.etape), fige || etat.rangement === 1);
    if (page.arrive === undefined) arrivee = 0;
    else if (fige) arrivee = 1;
    else if (retourne && etat.voile < 0.25) arrivee = Math.min(1, arrivee + dt / 3.6);
    for (const m of maillages) m.count = 0;
    montage.visible = retourne || s0 < NUIT + 1.2;
    montage.position.set(x, 0, -(retourne ? JOUR : NUIT));
    montage.rotation.y = retourne ? Math.PI : 0;

    lisere.visible = false;
    if (retourne) enFace();
    else relire(Number(page.choix ?? 0) % 3, film, borne(etat.lettre - 1));
    for (const m of maillages) m.instanceMatrix.needsUpdate = true;
    casesLignes.needsUpdate = casesBandes.needsUpdate = true;
    if (!retourne && s0 < PORTE_1) partages.uPasse.value.set(1, 1);
    return null;
  }

  return { groupe, charger, placer };
}
