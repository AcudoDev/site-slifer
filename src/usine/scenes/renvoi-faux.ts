import { BoxGeometry, CylinderGeometry, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { matiere, partages, piece, PORTE_1 } from "../matieres";
import { allume, borne, bref, creerFilm, creerHorloge, doux, instances, police, RAD, toile, va, type Donnees, type Scene } from "../scene";
import type { Etat } from "../vues";

/*
  Le renvoi faux : à gauche, la page des conclusions ; à droite, les douze pièces. Un fil va de chaque phrase à la pièce qu'elle cite,
  devant le jour de la porte. Un fil juste est tendu. Un numéro faux laisse le sien pendre, une pièce qui dit autre chose le détend.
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
  releve: string;
  fils: Phrase[];
  /** Rang, compté de 1, de la phrase qui reste à trancher. */
  doute: number;
  lettre: { titre: string; mots: string[] };
  issues: Phrase[];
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
const HR = 1.72;
/** Une pièce. Chacune recouvre le bas de la précédente et ne montre que sa bande. */
const LP = 0.72;
const HP = 0.5;
const XP = 1.05;
const BANDE = 0.155;
const HAUT_PIECES = 2.36;
const E = 0.008;

/** Fin de chaque étape du film, en secondes : les fils pendent, ils cherchent leur pièce, six sont justes, la page 11, le bon numéro, la lettre. */
const FIN = [0, 2.2, 4.4, 5.7, 7.5, 9.6];

/* La planche : trois colonnes. Les lignes de la page, les bandes des pièces, la lettre. */
const PLANCHE = 2048;
const TL = 620;
const TLIGNE = 116;
const TBANDE = 133;
const TLETTRE = 430;
/** Rangs des lignes qui suivent les neuf phrases. */
const CORRIGE = 9;
const ISSUE = 11;
const VIDE = 13;
const TITRE = 14;
const SIGNATURE = 15;
const RELEVE = 16;

const SEG = 22;
const FILS = 9;
const RAYON = 0.0052;

export default function creer(leger: boolean): Scene {
  const groupe = new Group();
  /** Tout le montage, vu de face. Le lendemain, il est retourné vers le visiteur. */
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
    SEG,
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
    const ligne = (k: number, p: Phrase | null, n?: number, page?: string) => {
      const y = k * TLIGNE;
      c.fillStyle = "#c3ccd1";
      c.fillRect(0, y + TLIGNE - 4, TL, 3);
      if (!p) return;
      c.fillStyle = ENCRE;
      texte(p.mots[0], 14, y + 48, 45, 560, 420);
      texte(p.mots[1], 14, y + 96, 45, 560, 420);
      texte(`${d.numero} ${n ?? p.n}`, TL - 12, page ? y + 60 : y + 76, page ? 58 : 66, 680, 180, "right");
      if (page) texte(page, TL - 12, y + 100, 38, 600, 180, "right");
    };
    d.fils.forEach((p, k) => ligne(k, p));
    d.fils.filter((p) => p.corrige).forEach((p, k) => ligne(CORRIGE + k, p, p.corrige, p.page));
    d.issues.forEach((p, k) => ligne(ISSUE + k, p));
    ligne(VIDE, null);
    c.fillStyle = ENCRE;
    texte(d.feuille, 14, TITRE * TLIGNE + 82, 74, 660, TL - 28);
    c.fillRect(0, (TITRE + 1) * TLIGNE - 7, TL, 5);
    c.fillStyle = "#5f6b73";
    texte(d.signature, 14, SIGNATURE * TLIGNE + 60, 42, 540, 330);
    c.fillRect(350, SIGNATURE * TLIGNE + 62, TL - 364, 3);
    c.fillStyle = "#0d1216";
    c.fillRect(0, RELEVE * TLIGNE, TL, TLIGNE);
    c.fillStyle = "#ffffff";
    texte(d.releve, 24, RELEVE * TLIGNE + 78, 58, 640, TL - 48);
    /* Les bandes des pièces : leur numéro, leur nom. */
    d.pieces
      .filter((p) => p.place)
      .forEach((p) => {
        const x = TL + 4;
        const y = (p.place - 1) * TBANDE;
        c.fillStyle = "#0d1216";
        c.fillRect(x, y, 150, TBANDE);
        c.fillStyle = "#ffffff";
        texte(String(p.place), x + 75, y + 96, 86, 680, 130, "center");
        c.fillStyle = ENCRE;
        texte(p.mot, x + 176, y + 88, 62, 580, TL - 196);
      });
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
    casesLignes.setXYZ(lignes.count, 0, (-rang * TLIGNE) / PLANCHE, 0);
    lignes.setMatrixAt(lignes.count++, M);
  }

  /** Tend un fil de A à B. `tenu` : 0, il pend du bord de la page ; 1, il est accroché. `fleche` : de combien il fléchit. */
  function tendre(vers: InstancedMesh, tenu: number, fleche: number, long: number, chute: number) {
    for (let k = 0; k <= SEG; k++) {
      const t = k / SEG;
      const u = 1 - t;
      const lx = A[0]! + 0.17 * (1 - u * u * u);
      const ly = A[1]! - long * t * (0.4 + 0.6 * t);
      const ax = A[0]! + (B[0]! - A[0]!) * t;
      const ay = A[1]! + (B[1]! - A[1]!) * t - fleche * 4 * t * u;
      const vol = Math.sin(Math.PI * tenu) * 0.2 * t;
      P[k * 3] = lx + (ax - lx) * tenu;
      P[k * 3 + 1] = Math.max(0.012, ly + (ay - ly) * tenu + vol - chute * (0.75 + 0.5 * t));
      P[k * 3 + 2] = A[2]! + (B[2]! - A[2]!) * t * tenu + 0.05 * t * (1 - tenu) + 0.12 * Math.min(1, chute);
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

  const hautPiece = (n: number) => HAUT_PIECES - BANDE * (n - 1);
  const fondPiece = (n: number) => 0.013 * n;

  function placer(x: number, etat: Etat, temps: number, page: DOMStringMap, fige: boolean): number | null {
    const s0 = etat.s;
    const dt = horloge(temps);
    const retourne = s0 > PORTE_1 + 4;
    /* Le premier écran montre la fin de la lecture, avec la phrase qui reste à trancher. */
    const film = retourne ? FIN.at(-1)! : pellicule.avancer(dt, etat.lettre > 0.02 || etat.rangement > 0.5 ? FIN.length - 1 : Number(page.etape), fige || etat.rangement === 1);
    if (page.arrive === undefined) arrivee = 0;
    else if (fige) arrivee = 1;
    else if (retourne && etat.voile < 0.25) arrivee = Math.min(1, arrivee + dt / 2.6);
    for (const m of maillages) m.count = 0;
    montage.visible = retourne || s0 < NUIT + 1.2;
    montage.position.set(x, 0, -(retourne ? JOUR : NUIT));
    montage.rotation.y = retourne ? Math.PI : 0;

    const choix = Number(page.choix ?? 0) % 3;
    const g = retourne ? 1 : borne(etat.lettre - 1);
    const entre = (t0: number, duree: number) => doux(borne((film - t0) / duree));
    const phase = (t0: number, duree: number) => doux(borne((g - t0) / duree));
    const doute = d!.doute - 1;

    /* La lettre du bailleur sort de la pile et se retourne. Une fois la décision prise, elle y retourne. */
    const sortie = entre(7.7, 1.5) * (1 - phase(0.36, 0.36));
    /* La nouvelle phrase, puis le fil qui se raccroche. */
    const reecrit = borne((g - 0.52) / 0.16);
    const retendu = phase(0.55, 0.38);
    const tombe = choix === 2 ? phase(0.42, 0.5) : 0;
    /* Un seul fil est signalé à la fois : celui qui ne mène à rien, puis celui de la lettre. L'échange se fait quand les deux sont gris. */
    const cherche = film < 7.6;
    alerte.value = cherche ? entre(1.3, 0.6) * (1 - entre(6.7, 0.6)) : entre(8.1, 0.8) * (1 - phase(0.62, 0.3));

    /* Les pièces, en cascade. */
    for (let n = 1; n <= 12; n++) {
      const o = n === d!.fils[doute]!.piece ? sortie : 0;
      const avance = n === d!.issues[0]!.piece && choix === 0 ? phase(0.6, 0.3) * 0.1 : 0;
      const lacet = va(-OUVERT, 180 - 8, o);
      const px = va(XP - avance * C, 0.2, o);
      const py = va(hautPiece(n), 1.56, o) + Math.sin(Math.PI * o) * 0.06;
      const pz = va(fondPiece(n), 0.42, Math.min(1, o * 1.6)) - avance * S;
      if (n === d!.fils[doute]!.piece) {
        /* Le fil reste accroché au bord gauche de la lettre, même quand elle se retourne. */
        const cos = Math.cos(lacet * RAD);
        accroche[0] = px - (Math.abs(cos) * LP) / 2;
        accroche[1] = py - va(BANDE / 2, 0.16, o);
        accroche[2] = pz + ((Math.sin(lacet * RAD) * LP) / 2) * Math.max(-1, Math.min(1, cos * 3)) + 0.004;
      }
      M.makeRotationY(lacet * RAD).setPosition(px, py, pz);
      pieces.setMatrixAt(pieces.count++, M);
      casesBandes.setXYZ(bandes.count, 0, (-(n - 1) * TBANDE) / PLANCHE, 0);
      bandes.setMatrixAt(bandes.count++, M);
      /* Lue : quand son fil arrive, puis quand elle est comparée à sa phrase. */
      const i = d!.fils.findIndex((p) => p.piece === n);
      const p = d!.fils[i];
      const comparee = p && !p.corrige && i !== doute ? 2.4 + i * 0.2 : p?.page ? 4.5 : p?.corrige ? 6.4 : p ? 7.6 : 99;
      if ((!retourne && bref(film - comparee, 0.55)) || (avance > 0.005 && g < 0.97)) lues.setMatrixAt(lues.count++, M);
      if (o > 0.4) {
        R.makeRotationY(Math.PI);
        M.multiply(R);
        lettre.setMatrixAt(lettre.count++, M);
      }
    }

    /* La page, ses neuf phrases, et les fils. */
    const pose = retourne ? doux(borne(arrivee / 0.62)) : 0;
    M.makeRotationY(OUVERT * RAD).setPosition(XF, 0.03 + HF / 2, 0);
    M.scale(echelle.set(1, HF, 1));
    feuilles.setMatrixAt(feuilles.count++, M);
    ligne(TITRE, XF, HAUT_LIGNES + LIGNE, 0, 0);
    ligne(SIGNATURE, XF, 0.34, 0, 0);
    let corrige = 0;
    for (let i = 0; i < FILS; i++) {
      const p = d!.fils[i]!;
      const y = HAUT_LIGNES - i * LIGNE;
      let rang = i;
      let tour = 0;
      const bascule = (t: number, apres: number) => {
        if (t >= 0.5) rang = apres;
        tour = t <= 0 || t >= 1 ? 0 : t < 0.5 ? t * 180 : t * 180 - 180;
      };
      if (p.corrige) bascule(borne((film - (p.page ? 4.9 : 6.7)) / 0.5), CORRIGE + corrige++);
      if (i === doute) bascule(reecrit, choix === 2 ? VIDE : ISSUE + choix);
      ligne(rang, XF, y, 0, tour);

      A[0] = XF + (LF / 2) * C;
      A[1] = y;
      A[2] = -(LF / 2) * S + 0.01;
      const but = i === doute && choix === 0 ? va(p.piece, d!.issues[0]!.piece, retendu) : p.piece;
      B[0] = XP - (LP / 2) * C;
      B[1] = hautPiece(but) - BANDE / 2;
      B[2] = fondPiece(but) - (LP / 2) * S;
      /* 1. Les fils partent l'un après l'autre. Celui du numéro 14 ne trouve rien : il pend, jusqu'à ce que sa pièce soit trouvée. */
      const perdu = p.corrige && !p.page;
      const tenu = perdu ? entre(5.9, 1.1) : entre(0.1 + i * 0.13, 0.9);
      /* 2 à 4. Une fois la pièce lue, le fil se tend. */
      const juste = perdu ? entre(6.8, 0.5) : p.page ? entre(4.6, 0.6) : entre(2.5 + i * 0.2, 0.5);
      let fleche = va(0.13, 0.003, juste);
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
        fleche = va(va(0.13, 0.06, juste), 0.46, sortie);
        if (choix < 2) fleche = va(fleche, 0.003, retendu);
        if (tombe < 1) tendre(cherche ? fils : filDoute, tenu, fleche, 0.62, tombe * tombe * 1.6);
      } else tendre(perdu && cherche ? filDoute : fils, tenu, fleche, 0.5 + 0.28 * Math.abs(Math.sin(i * 5.3)), 0);
    }

    /* Le lendemain, le relevé de contrôle vient du visiteur et se pose devant la page. */
    lisere.visible = retourne && arrivee > 0;
    if (lisere.visible) {
      const recul = 1 - pose;
      const z = va(3.6, 0.05, pose);
      const rx = XF + va(0.9, 0, pose);
      const ry = 0.68 + va(-0.5, 0, pose) + Math.sin(Math.PI * pose) * 0.1;
      M.makeRotationY(OUVERT * RAD).setPosition(rx + S * z, ry + HR / 2 + 0.03, C * z);
      M.scale(echelle.set(1, HR, 1));
      feuilles.setMatrixAt(feuilles.count++, M);
      const dy = ry - 0.68;
      ligne(RELEVE, rx, HAUT_LIGNES + LIGNE + dy, z, 0);
      for (let i = 0; i < FILS; i++) {
        const p = d!.fils[i]!;
        const rang = i === doute ? (choix === 2 ? VIDE : ISSUE + choix) : p.corrige ? CORRIGE + d!.fils.filter((q) => q.corrige).indexOf(p) : i;
        ligne(rang, rx, HAUT_LIGNES - i * LIGNE + dy, z, 0);
      }
      lisere.rotation.y = OUVERT * RAD;
      lisere.position.set(rx + S * z, ry + HR + 0.036, C * z);
      force.value = 0.9 * (1 - borne((arrivee - 0.8) / 0.2) * 0.4) * (recul < 1 ? 1 : 0);
    }
    for (const m of maillages) m.instanceMatrix.needsUpdate = true;
    casesLignes.needsUpdate = casesBandes.needsUpdate = true;
    if (!retourne && s0 < PORTE_1) partages.uPasse.value.set(1, 1);
    return null;
  }

  return { groupe, charger, placer };
}
