import { BoxGeometry, CircleGeometry, CylinderGeometry, ExtrudeGeometry, Group, InstancedBufferAttribute, Matrix4, Mesh, Path, Shape, SphereGeometry, type BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { matiere, partages, piece, PORTE_1, type Sorte } from "../matieres";
import { allume, borne, creerFilm, creerHorloge, doux, instances, lisse, police, RAD, toile, va, type Donnees, type Scene } from "../scene";
import type { Etat } from "../vues";

/*
  La fuite : la maquette blanche de l'immeuble, en coupe, debout dans la lumière de la porte. Un message lu éclaire son logement de
  l'intérieur. La colonne d'eau relie ceux qui ont écrit. Celui du dernier étage reste sombre : la question passe par lui, le visiteur aussi.
*/

interface Message {
  escalier: "A" | "B";
  etage: number;
}
interface Fuite extends Donnees {
  /** Dans l'ordre des pièces : le logement d'où vient chaque message. */
  messages: Message[];
  /** Ce que l'on lit dans le logement muet, une fois la réponse reçue. */
  reponse: string;
}

/** La maquette, en mètres. Origine au milieu du bas, sur sa face coupée. L'intérieur s'enfonce vers les z négatifs. */
const MUR = 0.022;
const SOCLE = 0.05;
const ETAGE = 0.355;
const PROF = 0.46;
/** Milieu et largeur : les logements de gauche, la colonne, l'escalier, l'immeuble voisin, plus haut d'un étage. */
const LOGIS = { x: -0.468, l: 0.7 };
const GAINE = { x: -0.041, l: 0.11 };
const MARCHES = { x: 0.141, l: 0.21 };
const VOISIN = { x: 0.543, l: 0.55 };
const BORD = 0.84;
const sol = (e: number) => SOCLE + e * ETAGE;
const milieu = (e: number) => sol(e + 0.5);
const TOIT_A = sol(5);
const TOIT_B = sol(6);
/** Le logement par lequel on passe, et celui d'où viendra peut-être la question suivante. */
const FERME = 4;
/** Le bout de colonne que personne n'a vu : derrière sa trappe, du milieu du 3e au milieu du 4e. */
const [BAS, HAUT] = [milieu(3), milieu(4)];

/** Un message, une fois ouvert : une feuille large, avec son mot. */
const LARGE = 0.5;
const HAUTE = 0.19;
const POINTS = [500, 190] as const;
const PLACES = 5;

/** Face coupée de la maquette, côté nuit puis côté jour. */
const NUIT = PORTE_1 - 0.6;
const JOUR = PORTE_1 + 0.8;
const BAC = 57.95;
/** Fin de chaque étape du film, en secondes : les messages arrivent, la colonne, le toit, la flaque, les muets, la question. */
const FIN = [0, 3, 4.9, 5.7, 6.7, 8, 8.9];

const boite = (x: number, y: number, z: number, l: number, h: number, p: number, sorte: Sorte = 0) => piece(new BoxGeometry(l, h, p).translate(x, y, z), sorte);
const n = (v: number) => v.toFixed(4);

/* La lampe de chaque logement : au plafond, blanche et à peine chaude. Elle n'éclaire que sa pièce, les cloisons l'arrêtent. */
const LAMPES = /* glsl */ `
  uniform vec3 uFace; uniform float uLampes[7];
  vec3 dansMaquette(vec3 m) { return vec3((m.x - uFace.x) * uFace.z, m.y, (m.z - uFace.y) * uFace.z); }
  int logement(vec3 p) {
    float e = floor((p.y - ${n(SOCLE)}) / ${n(ETAGE)});
    if (p.z > -0.0005 || e < 0.0) return -1;
    if (abs(p.x - ${n(LOGIS.x)}) < ${n(LOGIS.l / 2 + 0.004)} && e < 5.0) return int(e);
    if (abs(p.x - ${n(VOISIN.x)}) < ${n(VOISIN.l / 2 + 0.004)} && e == 5.0) return 5;
    if (abs(p.x - ${n(GAINE.x)}) < ${n(GAINE.l / 2 + 0.004)} && p.y > ${n(BAS - 0.02)} && p.y < ${n(HAUT + 0.02)}) return 6;
    return -1;
  }
  float lampeSur(vec3 p, vec3 normale, int k) {
    vec3 l = k == 6 ? vec3(${n(GAINE.x)}, ${n((BAS + HAUT) / 2)}, 0.03) : vec3(k == 5 ? ${n(VOISIN.x)} : ${n(LOGIS.x)}, ${n(SOCLE)} + float(k + 1) * ${n(ETAGE)} - 0.05, -0.2);
    vec3 v = l - p;
    float d = dot(v, v) + 0.0004;
    return uLampes[k] * (0.42 + 0.72 * max(0.0, dot(normale, v) * inversesqrt(d))) / (1.0 + d * 3.2);
  }
  const vec3 CHAUD = vec3(1.0, 0.955, 0.885);
`;

/** Les pleins et les vides de la maquette. Sortes : 0, murs et planchers ; 1, marches ; 2, meubles. */
function formeMaquette() {
  const p: BufferGeometry[] = [];
  const mur = (x: number, bas: number, haut: number) => p.push(boite(x, (bas + haut) / 2, -PROF / 2, MUR, haut - bas, PROF));
  const plancher = (e: number, x0: number, x1: number) => p.push(boite((x0 + x1) / 2, sol(e), -PROF / 2, x1 - x0, MUR, PROF - 0.002));
  const [g0, g1] = [LOGIS.x - LOGIS.l / 2 - MUR / 2, LOGIS.x + LOGIS.l / 2 + MUR / 2];
  const [m0, m1] = [MARCHES.x - MARCHES.l / 2 - MUR / 2, MARCHES.x + MARCHES.l / 2 + MUR / 2];
  p.push(boite(0, SOCLE / 2, -PROF / 2, BORD * 2 + 0.06, SOCLE, PROF + 0.06));
  for (const x of [g0, g1, m0]) mur(x, SOCLE, TOIT_A);
  for (const x of [m1, BORD - MUR / 2]) mur(x, SOCLE, TOIT_B);
  for (let e = 0; e <= 5; e++) plancher(e, -BORD, g1 + MUR / 2);
  for (let e = 0; e <= 6; e++) plancher(e, m1 - MUR / 2, BORD);
  /* Fonds : un seul panneau par immeuble, sauf au logement fermé, dont le volet se lève. L'escalier, lui, laisse passer le jour. */
  p.push(boite(LOGIS.x, (SOCLE + sol(FERME)) / 2, -PROF + 0.006, LOGIS.l + MUR, sol(FERME) - SOCLE, 0.012));
  p.push(boite(GAINE.x, (SOCLE + TOIT_A) / 2, -0.13, GAINE.l + MUR, TOIT_A - SOCLE, 0.012));
  p.push(boite(VOISIN.x, (SOCLE + TOIT_B) / 2, -PROF + 0.006, VOISIN.l + MUR, TOIT_B - SOCLE, 0.012));
  /* La façade du voisin, fermée jusqu'au dernier étage : une porte, puis des fenêtres. */
  for (let e = 0; e < 5; e++) {
    const s = new Shape();
    const [x, y, l, h] = [VOISIN.x, sol(e) + MUR / 2, VOISIN.l / 2, ETAGE - MUR];
    s.moveTo(x - l, y).lineTo(x + l, y).lineTo(x + l, y + h).lineTo(x - l, y + h).closePath();
    for (const c of [-1, 1]) {
      const t = new Path();
      const [f, a, b] = e || c > 0 ? [0.062, 0.075, 0.27] : [0.062, 0.004, 0.27];
      const cx = x + c * 0.13;
      t.moveTo(cx - f, y + a).lineTo(cx + f, y + a).lineTo(cx + f, y + b).lineTo(cx - f, y + b).closePath();
      s.holes.push(t);
    }
    p.push(piece(new ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: false }).translate(0, 0, -0.03), 0));
  }
  /* Deux pans pour l'immeuble de gauche, un seul pour l'autre. */
  const pan = (x0: number, y0: number, x1: number, y1: number) => {
    const [dx, dy] = [x1 - x0, y1 - y0];
    const g = new BoxGeometry(Math.hypot(dx, dy) + 0.02, MUR, PROF + 0.05).rotateZ(Math.atan2(dy, dx));
    p.push(piece(g.translate((x0 + x1) / 2, (y0 + y1) / 2, -PROF / 2), 0));
  };
  const faite = (-BORD - 0.03 + m1) / 2;
  pan(-BORD - 0.03, TOIT_A + 0.01, faite, TOIT_A + 0.2);
  pan(faite, TOIT_A + 0.2, m1 - MUR / 2, TOIT_A + 0.01);
  pan(m1 - 0.03, TOIT_B + 0.13, BORD + 0.03, TOIT_B + 0.015);
  p.push(boite(m1, TOIT_B + 0.06, -PROF / 2, MUR, 0.12, PROF));
  p.push(boite(LOGIS.x - 0.09, TOIT_A + 0.177, -PROF / 2, 0.06, 0.13, 0.1));
  /* Fond des combles. */
  const comble = new Shape();
  comble.moveTo(-BORD, TOIT_A - 0.005).lineTo(m1, TOIT_A - 0.005).lineTo(m1, TOIT_A + 0.02).lineTo(faite, TOIT_A + 0.2).lineTo(-BORD, TOIT_A + 0.02).closePath();
  p.push(piece(new ExtrudeGeometry(comble, { depth: 0.01, bevelEnabled: false }).translate(0, 0, -PROF + 0.01), 0));
  /* L'escalier monte en lacet, sept marches par étage. */
  for (let e = 0; e < 4; e++)
    for (let k = 0; k < 7; k++) {
      const [l, h] = [MARCHES.l / 7, ETAGE / 7];
      p.push(boite(MARCHES.x + (e % 2 ? -1 : 1) * (k - 3) * l, sol(e) + (k + 0.5) * h, -PROF / 2, l + 0.001, h + 0.018, 0.2, 1));
    }
  /* Des meubles de carton. La baignoire est toujours du côté de la colonne d'eau. */
  for (let e = 1; e < 5; e++) {
    const y = sol(e) + MUR / 2;
    const [x, z] = [LOGIS.x + 0.235, -0.24];
    p.push(boite(x, y + 0.008, z, 0.2, 0.016, 0.12, 2), boite(x, y + 0.042, z + 0.056, 0.2, 0.084, 0.008, 2), boite(x, y + 0.042, z - 0.056, 0.2, 0.084, 0.008, 2));
    for (const c of [-1, 1]) p.push(boite(x + c * 0.096, y + 0.042, z, 0.008, 0.084, 0.104, 2));
  }
  const lit = (e: number, x: number) => {
    const y = sol(e) + MUR / 2;
    p.push(boite(x, y + 0.028, -0.2, 0.25, 0.035, 0.15, 2), boite(x - 0.1, y + 0.053, -0.2, 0.045, 0.016, 0.12, 2), boite(x - 0.129, y + 0.045, -0.2, 0.01, 0.09, 0.15, 2));
  };
  lit(3, LOGIS.x - 0.17);
  lit(4, LOGIS.x - 0.17);
  lit(5, VOISIN.x - 0.08);
  for (const [e, x] of [
    [1, LOGIS.x - 0.17],
    [2, LOGIS.x - 0.17],
  ] as const) {
    const y = sol(e) + MUR / 2;
    p.push(boite(x, y + 0.075, -0.2, 0.18, 0.008, 0.12, 2));
    for (const c of [-1, 1]) p.push(boite(x + c * 0.075, y + 0.036, -0.2, 0.01, 0.072, 0.09, 2), boite(x + c * 0.13, y + 0.024, -0.2, 0.045, 0.048, 0.05, 2), boite(x + c * 0.15, y + 0.06, -0.2, 0.006, 0.07, 0.05, 2));
  }
  /* Le local du rez-de-chaussée : les compteurs, sur le mur de gauche. */
  for (let k = 0; k < 3; k++) p.push(boite(LOGIS.x - LOGIS.l / 2 + 0.018, sol(0) + 0.21, -0.1 - k * 0.12, 0.036, 0.13, 0.08, 2));
  return mergeGeometries(p)!;
}

/** Le tuyau, son départ vers chaque logement, et le robinet du bas. */
function formeColonne() {
  const haut = HAUT + 0.03;
  const tube = (r: number, h: number) => new CylinderGeometry(r, r, h, 14).toNonIndexed();
  return mergeGeometries([
    piece(tube(0.013, haut - SOCLE).translate(GAINE.x, (haut + SOCLE) / 2, -0.055), 0),
    ...[1, 2, 3, 4].map((e) => piece(tube(0.007, 0.06).rotateZ(Math.PI / 2).translate(GAINE.x - 0.035, sol(e) + 0.075, -0.055), 0)),
    ...[1, 2, 3, 4].map((e) => piece(tube(0.018, 0.02).translate(GAINE.x, sol(e) + 0.075, -0.055), 0)),
  ])!;
}

export default function creer(leger: boolean): Scene {
  const groupe = new Group();
  const maquette = new Group();
  const lampes = { value: [0, 0, 0, 0, 0, 0, 0] };
  const face = { value: [0, 0, 1] };
  const uniformes = { uLampes: lampes, uFace: face };
  /* Du carton plume : mat, clair sur la tranche, presque noir au fond d'une pièce éteinte. */
  const carton = (tranche: [string, string] = ["#eef2f4", "#ffffff"]) =>
    matiere({
      teintes: [
        tranche,
        ["#c9d1d6", "#dfe5e8"],
        ["#f4f6f7", "#ffffff"],
      ],
      rugosite: 0.9,
      reflets: 0.25,
      entete: LAMPES,
      uniformes,
      fin: /* glsl */ `
        vec3 lieu = dansMaquette(vMonde);
        vec3 normale = vec3(debout.x * uFace.z, debout.y, debout.z * uFace.z);
        int piece = logement(lieu);
        float lampe = piece < 0 ? 0.0 : lampeSur(lieu, normale, piece);
        float ombre = lieu.z > -0.0005 ? 1.0 : mix(0.34, 0.1, clamp(-lieu.z / 0.3, 0.0, 1.0));
        float ombreJour = lieu.z > -0.0005 ? 1.0 : mix(0.86, piece < 0 ? 0.7 : 0.42, clamp(-lieu.z / 0.4, 0.0, 1.0));
        vec3 nuitee = outgoingLight * (lieu.z > -0.0005 ? 1.05 : 0.72 * ombre) + diffuseColor.rgb * CHAUD * lampe * 1.12;
        vec3 journee = outgoingLight * mix(vec3(ombreJour * 1.2), vec3(1.0, 0.985, 0.95) * 1.42, clamp(lampe * 1.05, 0.0, 1.0));
        outgoingLight = min(mix(nuitee, journee, jour), vec3(0.98));`,
    });
  const blanc = carton();
  const corps = new Mesh(formeMaquette(), blanc);
  corps.castShadow = corps.receiveShadow = true;
  /* Le volet du logement fermé, tenu par le haut. */
  const volet = new Mesh(boite(0, -(ETAGE - MUR) / 2, 0, LOGIS.l + 0.004, ETAGE - MUR + 0.004, 0.012), blanc);
  volet.position.set(LOGIS.x, sol(FERME + 1) - MUR / 2, -PROF + 0.006);
  /* La trappe du tronçon suspect, tenue par son côté droit. */
  const trappe = new Mesh(boite(-GAINE.l / 2, 0, 0, GAINE.l - 0.004, HAUT - BAS, 0.008), carton(["#79858d", "#dfe6e9"]));
  trappe.position.set(GAINE.x + GAINE.l / 2, (BAS + HAUT) / 2, 0.001);

  /* La colonne d'eau : blanche quand elle est connue, cyan pendant la lecture. */
  const eau = { value: [0, 0, 0] };
  const lecture = { value: [0, 0, 0] };
  const colonne = new Mesh(
    formeColonne(),
    matiere({
      teintes: [["#8a969d", "#8f9ca4"]],
      rugosite: 0.5,
      reflets: 0.6,
      entete: `${LAMPES} uniform vec3 uEau; uniform vec3 uLecture; float entre(vec3 r, float y) { return smoothstep(r.x - 0.006, r.x + 0.006, y) * (1.0 - smoothstep(r.y - 0.006, r.y + 0.006, y)) * r.z; }`,
      uniformes: { ...uniformes, uEau: eau, uLecture: lecture },
      fin: /* glsl */ `
        vec3 lieu = dansMaquette(vMonde);
        int piece = logement(lieu);
        outgoingLight = outgoingLight * mix(0.5, 0.9, jour) + diffuseColor.rgb * CHAUD * (piece == 6 ? uLampes[6] * 1.2 : 0.0);
        outgoingLight = mix(outgoingLight, mix(vec3(0.95, 0.985, 1.0) * 1.05, vec3(0.3, 0.37, 0.41), jour), entre(uEau, lieu.y));
        outgoingLight = mix(outgoingLight, mix(uCyan * 1.5, uCyanJour * 1.1, jour), entre(uLecture, lieu.y));`,
    }),
  );
  /* Le trait sur la trappe : tireté tant que la question reste, plein quand il est lu. */
  const question = { value: [0, 0] };
  const tirets = new Mesh(
    boite(GAINE.x, (BAS + HAUT) / 2, 0.009, 0.016, HAUT - BAS, 0.006),
    matiere({
      teintes: [["#000000", "#000000"]],
      reflets: 0,
      entete: "uniform vec2 uQuestion;",
      uniformes: { uQuestion: question },
      fin: /* glsl */ `
        if (uQuestion.y < 0.5 && fract((vMonde.y - ${n(BAS)}) * 19.7) > 0.56) discard;
        outgoingLight = mix(uCyan * 1.5, uCyanJour * 1.1, jour) * uQuestion.x;`,
    }),
  );
  /* Le robinet de la colonne : ouvert dans l'axe du tuyau, fermé en travers. */
  const robinet = new Mesh(mergeGeometries([boite(0, 0.028, 0, 0.014, 0.09, 0.01), piece(new CylinderGeometry(0.016, 0.016, 0.03, 16).rotateX(Math.PI / 2).toNonIndexed(), 0)])!, matiere({ teintes: [["#ffffff", "#5f717b"]], rugosite: 0.5, reflets: 0.6, fin: `outgoingLight = min(outgoingLight * 1.4, vec3(0.95));` }));
  robinet.position.set(GAINE.x, sol(0) + 0.16, -0.028);
  /* La flaque, au pied de la colonne, et la goutte qui l'entretient. */
  const mouille = { value: 0 };
  const flaque = new Mesh(
    piece(new CircleGeometry(1, 40).rotateX(-Math.PI / 2).scale(0.13, 1, 0.075), 0),
    matiere({
      teintes: [["#6d7b84", "#8b99a1"]],
      rugosite: 0.12,
      reflets: 1.1,
      entete: "uniform float uMouille;",
      uniformes: { uMouille: mouille },
      fin: `outgoingLight = mix(outgoingLight * mix(0.35, 1.0, jour), mix(uCyan * 1.4, uCyanJour, jour), uMouille);`,
    }),
  );
  flaque.position.set(LOGIS.x + 0.19, sol(0) + MUR / 2 + 0.001, -0.17);
  const goutte = new Mesh(piece(new SphereGeometry(0.0085, 12, 10), 0), matiere({ teintes: [["#ffffff", "#7f8f98"]], fin: `outgoingLight = mix(vec3(0.95, 0.985, 1.0), outgoingLight, jour);` }));
  /* Le trait qui passe dans les deux logements muets. */
  const trait = new Mesh(boite(0, 0, 0, 0.008, ETAGE - MUR, 0.008), allume());
  maquette.add(corps, volet, trappe, colonne, tirets, robinet, flaque, goutte, trait);

  /* Les messages. */
  const planche = toile(POINTS[0], POINTS[1] * PLACES, leger ? 1 : 1.6);
  const forme = piece(new BoxGeometry(LARGE, HAUTE, 0.005).translate(0, HAUTE / 2, 0), 0);
  const [uv, normales] = [forme.attributes.uv!, forme.attributes.normal!];
  for (let k = 0; k < uv.count; k++) {
    const devant = normales.getZ(k) > 0.5;
    uv.setXY(k, devant ? 0.004 + uv.getX(k) * 0.992 : 0.01, 1 - (1 - (devant ? 0.01 + uv.getY(k) * 0.98 : 0.97)) / PLACES);
  }
  const cases = new InstancedBufferAttribute(new Float32Array(PLACES * 3), 3);
  forme.setAttribute("iCase", cases);
  const feuilles = instances(
    forme,
    matiere({
      teintes: [["#f2f5f6", "#ffffff"]],
      rugosite: 0.85,
      reflets: 0.2,
      carte: planche.texture,
      planche: true,
      entete: LAMPES,
      uniformes,
      fin: /* glsl */ `
        vec3 lieu = dansMaquette(vMonde);
        int piece = logement(lieu);
        float lampe = piece < 0 ? 0.0 : lampeSur(lieu, vec3(0.0, 0.0, 1.0), piece);
        float dedans = clamp(-lieu.z / 0.1, 0.0, 1.0);
        vec3 nuitee = clamp(outgoingLight * 1.5, diffuseColor.rgb * 0.62, diffuseColor.rgb * 0.88 + 0.01) * mix(1.0, 0.1, dedans) + diffuseColor.rgb * CHAUD * min(lampe * 1.35, 1.0);
        outgoingLight = min(mix(nuitee, outgoingLight * mix(1.4, mix(0.95, 1.5, clamp(lampe, 0.0, 1.0)), dedans), jour), vec3(1.0));`,
    }),
    PLACES,
  );
  const lues = instances(boite(0, HAUTE, 0, LARGE, 0.01, 0.011), allume(), PLACES);
  groupe.add(maquette, feuilles, lues);
  groupe.traverse((m) => (m.frustumCulled = false));

  const [M, R] = [new Matrix4(), new Matrix4()];
  const pellicule = creerFilm(FIN);
  const horloge = creerHorloge();
  let d: Fuite | null = null;
  let source = "";
  let arrivee = 0;

  function charger(texte: string) {
    if (texte === source) return;
    source = texte;
    d = JSON.parse(texte) as Fuite;
    pellicule.recommencer();
    arrivee = 0;
    const { c, texture } = planche;
    const [l, h] = POINTS;
    c.fillStyle = "#fff";
    c.fillRect(0, 0, l, h * PLACES);
    c.fillStyle = "#12181d";
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    [...d.messages.map((_, i) => d!.pieces[i]!.mot), d.reponse].forEach((mot, i) => {
      c.font = `640 96px ${police()}`;
      c.font = `640 ${Math.min(96, (96 * 444) / c.measureText(mot).width)}px ${police()}`;
      c.fillText(mot, l / 2, i * h + 126);
    });
    texture.needsUpdate = true;
  }

  const poser = (image: number, x: number, y: number, s: number, angle: number, lacet: number, lue: boolean) => {
    M.makeRotationX(-angle * RAD).premultiply(R.makeRotationY(lacet * RAD));
    M.setPosition(x, y, -s);
    cases.setXYZ(feuilles.count, 0, -image / PLACES, 0);
    feuilles.setMatrixAt(feuilles.count++, M);
    if (lue) lues.setMatrixAt(lues.count++, M);
  };

  function placer(x: number, etat: Etat, temps: number, page: DOMStringMap, fige: boolean): number | null {
    const s0 = etat.s;
    const dt = horloge(temps);
    const jour = s0 >= PORTE_1;
    const retourne = s0 > PORTE_1 + 4;
    const film = pellicule.avancer(dt, etat.lettre > 0.02 ? FIN.length - 1 : Number(page.etape), fige || etat.rangement === 1);
    if (page.arrive === undefined) arrivee = 0;
    else if (fige) arrivee = 1;
    else if (retourne && etat.voile < 0.25) arrivee = Math.min(1, arrivee + dt / 2.4);
    feuilles.count = lues.count = 0;
    maquette.visible = !jour || retourne;
    const devant = jour ? JOUR : NUIT;
    const sens = jour ? -1 : 1;
    maquette.position.set(x, 0, -devant);
    maquette.rotation.y = jour ? Math.PI : 0;
    face.value[0] = x;
    face.value[1] = -devant;
    face.value[2] = sens;

    const range = borne(etat.rangement);
    const venue = borne((0.7 - range) / 0.7);
    /* Le bac apporte les messages, puis repart vide. */
    const reparti = borne((film - FIN[1]! + 0.3) / 1.4);
    const sBac = !jour && venue > 0.02 && reparti < 1 ? va(va(51.2, BAC, venue), 47, reparti) : null;
    const pret = doux(borne(range * 1.5 - 0.2));
    /** Une grandeur qui suit une étape du film, ou qui est déjà faite sur le premier écran et de l'autre côté de la porte. */
    const fait = (etape: number, retard: number, duree: number) => (jour ? 1 : Math.max(pret, doux(borne((film - FIN[etape - 1]! - retard) / duree))));

    /* 1. Chaque message se lève de la pile, se lit, puis entre dans son logement et l'éclaire. */
    const lueur = lampes.value;
    lueur.fill(0);
    if (maquette.visible)
      d!.messages.forEach((m, i) => {
        const k = m.escalier === "A" ? m.etage : 5;
        const [fx, fy, fs] = [k === 5 ? VOISIN.x : LOGIS.x, sol(m.etage) + (m.etage ? 0.118 : 0.075), PROF - 0.017];
        const depart = 0.35 + i * 0.5;
        const t = jour ? 1 : Math.max(borne((film - depart) / 1.05), borne(range * 1.5 - 0.2));
        lueur[k] = jour ? 1 : Math.max(pret, doux(borne((film - depart - 0.6) / 0.5)));
        if (t <= 0 && sBac === null) return;
        const v = doux(t);
        const q = 1 - v;
        const bs = (sBac ?? 51.2) - 0.45 + i * 0.16;
        const courbe = (a: number, b: number, c: number, e: number) => q * q * q * a + 3 * q * q * v * b + 3 * q * v * v * c + v * v * v * e;
        const bx = Math.sin(i * 4.3 + 1) * 0.13;
        const couche = 1 - doux(borne(t * 2.2));
        poser(i, x + sens * courbe(bx, bx, fx, fx), courbe(0.075 + i * 0.01, 0.75, fy, fy), courbe(bs, bs, devant - 0.9, devant + sens * fs), 62 * couche + 4 * q, Math.sin(i * 7.1 + 2) * 26 * couche + (jour ? 180 : 0), t > 0.02 && t < 0.72 && !range);
      });

    /* 3 et 4. Le toit s'efface, la flaque passe devant. */
    const premier = fait(4, 0.1, 0.6);
    lueur[5]! *= va(1, 0.3, fait(3, 0, 0.6));
    lueur[0]! *= va(1, 1.28, premier);
    for (const k of [2, 3]) lueur[k]! *= va(1, 0.72, premier);
    mouille.value = jour || range ? 0 : Math.sin(Math.PI * borne((film - FIN[3]!) / 0.9));

    /* 2. La colonne relie les trois logements, du 3e au rez-de-chaussée : cyan pendant la lecture, blanche ensuite. */
    const trace = fait(2, 0, 1.2);
    const [g, choix] = [jour ? 1 : etat.lettre, Number(page.choix ?? 0) % 3];
    /* Au moment de décider, le robinet se ferme : l'eau s'arrête, quel que soit le choix. */
    const ferme = jour ? 1 : doux(borne((g - 0.85) / 0.4));
    const arret = jour ? 1 : doux(borne((g - 1) / 0.4));
    const pied = sol(0) + 0.16;
    eau.value[0] = va(BAS - (BAS - pied) * trace, BAS, arret);
    eau.value[1] = BAS;
    eau.value[2] = trace > 0.01 && arret < 0.99 ? (jour ? 0 : 1) : 0;
    robinet.rotation.z = -90 * RAD * ferme;
    const chute = ((temps + 0.75) % 1.9) / 0.42;
    goutte.visible = !jour && chute < 1 && ferme < 0.05;
    goutte.position.set(LOGIS.x + 0.2, sol(1) - MUR / 2 - 0.01 - (ETAGE - MUR - 0.012) * chute * chute, -0.17);

    /* 5. Les deux logements muets, lus l'un après l'autre : rien ne s'allume. */
    const passe = (film - FIN[4]!) / 0.55;
    trait.visible = !jour && !range && passe > 0 && passe < 2;
    trait.position.set(LOGIS.x + (doux(passe % 1) - 0.5) * (LOGIS.l - 0.02), milieu(passe < 1 ? 1 : FERME), -0.03);

    /* 6. D'où part l'eau ? Puis le geste du choix. */
    const demande = fait(6, 0, 0.5);
    const geste = borne((g - 1.35) / 0.65);
    const lu = lecture.value;
    lu.fill(0);
    if (!jour && trace > 0 && trace < 1 && !range) [lu[0], lu[1], lu[2]] = [eau.value[0]!, BAS, 1];
    const blanchit = jour || range ? 1 : borne((film - FIN[1]! - 1.2) / 0.5);
    if (!jour && !range && trace >= 1 && blanchit < 1) [lu[0], lu[1], lu[2]] = [eau.value[0]!, BAS, 1 - blanchit];
    let [force, plein, ouvre] = [demande, 0, 0];
    volet.scale.y = 1;
    if (jour) {
      /* Le lendemain, le 4e a répondu : reste le bout de colonne commune. */
      plein = arrivee > 0.8 ? 1 : 0;
    } else {
      volet.scale.y = Math.max(0.02, 1 - lisse(57.3, 58.9, s0));
      if (choix !== 1) {
        /* Le coffrage s'ouvre. Dépanner : un seul point du tuyau, là où se pose le collier. Remplacer : tout le tronçon, de bas en haut. */
        ouvre = doux(borne(geste / 0.7));
        force *= 1 - borne(geste * 6);
        lueur[6] = 1.1 * doux(borne((geste - 0.15) / 0.5));
        const [bas, haut] = choix === 0 ? [milieu(3.5) - 0.022, milieu(3.5) + 0.022] : [BAS, BAS + (HAUT - BAS) * doux(borne((geste - 0.5) / 0.25))];
        if (geste > 0.55) [lu[0], lu[1], lu[2]] = [bas, haut, borne((geste - 0.55) / 0.2)];
      } else if (geste > 0) {
        /* Chercher : le trait remonte étage par étage, avec un arrêt à chacun. */
        const pas = geste * 4.02;
        const e = Math.min(3, Math.floor(pas));
        const h = pied + (HAUT - pied) * ((e + doux(borne((pas - e) / 0.7))) / 4);
        [lu[0], lu[1], lu[2]] = [pied, Math.min(h, BAS), 1];
        if (h > BAS + 0.01) plein = 1;
      }
    }
    trappe.rotation.y = 118 * RAD * ouvre;
    question.value[0] = maquette.visible ? force : 0;
    question.value[1] = plein;
    tirets.visible = force > 0.02;

    /* La réponse du 4e : elle vient du visiteur, entre, et son logement s'éclaire. */
    if (retourne && arrivee > 0) {
      const v = doux(borne(arrivee / 0.72));
      poser(d!.messages.length, x - va(-0.1, LOGIS.x, v / 0.8), va(1.05, sol(FERME) + 0.118, v / 0.75), va(s0 - 1.7, devant - PROF + 0.017, v), 6 * (1 - v), 180, arrivee < 0.7);
      lueur[FERME] = doux(borne((arrivee - 0.62) / 0.25));
    }
    for (const m of [feuilles, lues]) m.instanceMatrix.needsUpdate = true;
    cases.needsUpdate = true;
    /* La maquette retient presque tout le jour de la porte. */
    if (!jour) partages.uPasse.value.set(va(0.5, 1, 1 - volet.scale.y), va(0.62, 1, 1 - volet.scale.y));
    return sBac;
  }

  return { groupe, charger, placer };
}
