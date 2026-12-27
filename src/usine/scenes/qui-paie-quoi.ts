import { BoxGeometry, BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Group, Mesh, MeshBasicMaterial, NoColorSpace, PlaneGeometry, Vector2, Vector4 } from "three";
import { matiere, partages, piece, PORTE_1, VOIE } from "../matieres";
import { borne, CASE, creerFilm, creerHorloge, dessinerPage, doux, HAUT, lisse, pageDe, police, RAD, toile, va, type Donnees, type Scene } from "../scene";
import type { Etat } from "../vues";

/*
  Provisoire : la scène de ce cas reste à dessiner (deux voies devant la porte, un dossier partagé, un autre à la fourche). Ses données sont prêtes dans « scene ».
  En attendant, une feuille de présence plus grande que la porte. Elle monte du sol en courbe et s'appuie au mur.
  Le jour la traverse, les signatures s'y tracent à la plume. La case vide est une vraie découpe : le jour y passe et vient
  se poser sur le bas de la feuille, où il parcourt les heures de l'après-midi comme sur un cadran.
*/

interface Presence extends Donnees {
  /** Un tracé par personne, dans une boîte de 64 sur 24. */
  signatures: string[];
  noms: string[];
  jours: string[];
  moments: string[];
  /** Ligne et colonne, à partir de 1. La découpe est prévue pour la sixième ligne, deuxième colonne. */
  case_vide: [number, number];
  pret: string;
  solde: string;
  heures: string[];
  /** Nombre d'heures qu'une pièce prouve. */
  sures: number;
  report: string;
}

/* La feuille, en mètres. La deuxième demi-journée est dans l'axe de la ligne : c'est par elle qu'on traverse. */
const COL = 0.42;
const RANG = 0.27;
const NOM = 0.54;
const GAUCHE = -1.5 * COL - NOM - 0.05;
const DROITE = 2.5 * COL + 0.38;
const L = DROITE - GAUCHE;
/** Mesures prises le long de la feuille, depuis son bord haut : première ligne, puis longueur entière. */
const TETE = 0.36;
const PAS = 0.045;
const N = 116;
const LONG = N * PAS;
const LIGNES = 6;
const FOND = TETE + LIGNES * RANG;
/** Le trou, en rangs de sommets. */
const T0 = Math.round((FOND - RANG) / PAS);
const T1 = Math.round(FOND / PAS);
/** La courbe : son rayon, son angle une fois la feuille appuyée au mur, et la longueur de papier qui quitte le sol. */
const RAYON = 0.6;
const PENTE = 84 * RAD;
const LEVEE = FOND + 0.03 + RAYON * PENTE;
const E = 0.008;
/** Le mur, côté nuit puis côté jour. */
const MUR_NUIT = PORTE_1 - 0.2;
const MUR_JOUR = PORTE_1 + 0.32;

/** Le milieu du trou : hauteur, et distance au mur. */
const TROU_Y = RAYON * (1 - Math.cos(PENTE)) + (0.03 + RANG / 2) * Math.sin(PENTE) + E;
const TROU_D = (FOND - RANG / 2) * Math.cos(PENTE);
/** Pente du soleil, et distance entre le trou et sa tache au sol. */
const CHUTE = 0.42;
const PORTEE = TROU_Y / CHUTE;
/** Les quatre heures, de gauche à droite, et où elles sont écrites le long de la feuille. Puis la case du report. */
const ECART = 0.52;
const xHeure = (i: number) => (i - 1.5) * ECART;
const V_HEURE = 4.56;
const V_REPORT = 2.5;
const X_REPORT = 0.84;

/** Fin de chaque étape du film, en secondes : la feuille monte et se signe, jeudi après-midi, la case, les cinq prêts, les heures, le doute. */
const FIN = [0, 3.7, 5.4, 7.2, 8.6, 11.9, 12.7];

const f = (v: number) => v.toFixed(4);

/** Le profil de la feuille, levée de 0 à 1 : pour chaque rang, sa distance au mur, sa hauteur, et sa normale. */
function profiler(leve: number, sortie: Float32Array) {
  const angle = PENTE * doux(borne(leve * 1.35));
  const monte = Math.max(RAYON * angle, va(0.3, LEVEE, leve));
  const droit = monte - RAYON * angle;
  const sol = LONG - monte;
  const pied = RAYON * Math.sin(angle) + droit * Math.cos(angle);
  for (let i = 0; i <= N; i++) {
    const u = LONG - i * PAS;
    let d = pied + sol - u;
    let y = 0;
    let a = 0;
    if (u > sol) {
      a = Math.min(angle, (u - sol) / RAYON);
      const reste = Math.max(0, u - sol - RAYON * angle);
      d = pied - RAYON * Math.sin(a) - reste * Math.cos(angle);
      y = RAYON * (1 - Math.cos(a)) + reste * Math.sin(angle);
    }
    /* Le bord posé devant le visiteur garde la mémoire du rouleau. */
    const roule = Math.max(0, 1 - u / 0.42);
    y += 0.07 * roule * roule;
    a -= 0.32 * roule;
    sortie[i * 4] = d;
    sortie[i * 4 + 1] = y + E;
    sortie[i * 4 + 2] = Math.sin(a);
    sortie[i * 4 + 3] = Math.cos(a);
  }
}

/** La feuille percée : quatre rangs de sommets, un vide entre les deux du milieu, et l'épaisseur du papier sur chaque bord. Tous les angles sont vifs. */
function creerForme() {
  const xs = [GAUCHE, -COL / 2, COL / 2, DROITE];
  /** Rang, x, recul, normale en x, normale le long de la feuille. */
  const place: [number, number, number, number, number][] = [];
  const uv: number[] = [];
  const sortes: number[] = [];
  const index: number[] = [];
  const point = (i: number, x: number, recul: number, nx: number, nv: number, sorte: number) => {
    uv.push((x - GAUCHE) / L, 1 - (i * PAS) / LONG);
    sortes.push(sorte);
    return place.push([i, x, recul, nx, nv]) - 1;
  };
  const face = Array.from({ length: N + 1 }, (_, i) => xs.map((x) => point(i, x, 0, 0, 0, 0)));
  for (let i = 0; i < N; i++)
    for (let c = 0; c < 3; c++) {
      if (c === 1 && i >= T0 && i < T1) continue;
      const [a, b, p, q] = [face[i]![c]!, face[i]![c + 1]!, face[i + 1]![c]!, face[i + 1]![c + 1]!];
      index.push(a, p, b, b, p, q);
    }
  const long = (x: number, i0: number, i1: number, nx: number) => {
    for (let i = i0; i < i1; i++) {
      const [a, b, p, q] = [point(i, x, 0, nx, 0, 1), point(i, x, E, nx, 0, 1), point(i + 1, x, 0, nx, 0, 1), point(i + 1, x, E, nx, 0, 1)];
      index.push(a, b, p, p, b, q);
    }
  };
  const travers = (i: number, x0: number, x1: number, nv: number) => {
    const [a, b, p, q] = [point(i, x0, 0, 0, nv, 1), point(i, x1, 0, 0, nv, 1), point(i, x0, E, 0, nv, 1), point(i, x1, E, 0, nv, 1)];
    index.push(a, p, b, b, p, q);
  };
  long(GAUCHE, 0, N, -1);
  long(DROITE, 0, N, 1);
  long(-COL / 2, T0, T1, 1);
  long(COL / 2, T0, T1, -1);
  travers(0, GAUCHE, DROITE, -1);
  travers(N, GAUCHE, DROITE, 1);
  travers(T0, -COL / 2, COL / 2, 1);
  travers(T1, -COL / 2, COL / 2, -1);
  const forme = new BufferGeometry();
  const points = new BufferAttribute(new Float32Array(place.length * 3), 3).setUsage(DynamicDrawUsage);
  const normales = new BufferAttribute(new Float32Array(place.length * 3), 3).setUsage(DynamicDrawUsage);
  forme.setAttribute("position", points);
  forme.setAttribute("normal", normales);
  forme.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  forme.setAttribute("aPiece", new BufferAttribute(new Float32Array(sortes), 1));
  forme.setIndex(index);
  const profil = new Float32Array((N + 1) * 4);
  let posee = -1;
  return {
    forme,
    profil,
    poser(leve: number) {
      if (leve === posee) return;
      posee = leve;
      profiler(leve, profil);
      place.forEach(([i, x, recul, nx, nv], k) => {
        const nd = profil[i * 4 + 2]!;
        const ny = profil[i * 4 + 3]!;
        points.setXYZ(k, x, profil[i * 4 + 1]! - ny * recul, profil[i * 4]! - nd * recul);
        /* Sur la tranche, la normale suit le bord ; sur la face, elle suit la courbe. */
        if (nx) normales.setXYZ(k, nx, 0, 0);
        else if (nv) normales.setXYZ(k, 0, -nd * nv, ny * nv);
        else normales.setXYZ(k, 0, ny, nd);
      });
      points.needsUpdate = normales.needsUpdate = true;
    },
  };
}

/** Points de la toile par mètre de papier. */
const P = 500;

/**
 * Le dessin de la feuille. Bleu : ce qui est imprimé, toujours là. Rouge : ce qui se trace. Vert : à quel moment du tracé, du
 * début (1) à la fin (0). Le tout en négatif, pour que le papier reste blanc sous la lumière du hall clair. Un seul dessin suffit à toute l'écriture : la matière ne montre que le trait déjà fait.
 */
function dessiner({ c, texture }: ReturnType<typeof toile>, d: Presence) {
  c.globalCompositeOperation = "source-over";
  c.fillStyle = "#000";
  c.fillRect(0, 0, L * P, LONG * P);
  c.globalCompositeOperation = "lighten";
  c.lineCap = c.lineJoin = "round";
  const X = (x: number) => (x - GAUCHE) * P;
  const imprimer = (t: string, x: number, y: number, corps: number, graisse: number, ou: CanvasTextAlign = "left") => {
    c.fillStyle = "#00f";
    c.font = `${graisse} ${corps}px ${police()}`;
    c.textAlign = ou;
    c.fillText(t, X(x), y * P);
  };
  const trait = (x0: number, y0: number, x1: number, y1: number, force: number, large: number) => {
    c.strokeStyle = `rgb(0 0 ${force})`;
    c.lineWidth = large;
    c.beginPath();
    c.moveTo(X(x0), y0 * P);
    c.lineTo(X(x1), y1 * P);
    c.stroke();
  };
  d.jours.forEach((jour, k) => {
    imprimer(jour, (2 * k - 0.5) * COL, 0.17, 60, 620, "center");
    d.moments.forEach((m, i) => imprimer(m, (2 * k + i - 1) * COL, 0.3, 36, 480, "center"));
  });
  for (let r = 0; r <= LIGNES; r++) trait(-1.5 * COL - NOM, TETE + r * RANG, DROITE - 0.05, TETE + r * RANG, r % LIGNES ? 110 : 235, r % LIGNES ? 2.5 : 4);
  for (let k = 0; k <= 4; k++) trait((k - 1.5) * COL, k % 2 ? 0.22 : 0.08, (k - 1.5) * COL, FOND, k % 2 ? 90 : 170, 2.5);
  d.noms.forEach((nom, r) => imprimer(nom, -1.5 * COL - NOM, TETE + (r + 0.62) * RANG, 45, 600));

  /* Un trait de plume : plus épais quand la main descend. Chaque segment porte son moment. */
  const tracer = (chemin: string, x: number, y: number, echelle: number, tourne: number) => {
    const bouts = chemin.split(/(?=M)/).map((m) => {
      const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
      p.setAttribute("d", m);
      return { p, long: p.getTotalLength() };
    });
    const total = bouts.reduce((s, b) => s + b.long, 0);
    const [co, si] = [Math.cos(tourne) * echelle, Math.sin(tourne) * echelle];
    const place = (q: DOMPoint) => [x + (q.x - 32) * co - (q.y - 12) * si, y + (q.x - 32) * si + (q.y - 12) * co] as const;
    let fait = 0;
    for (const { p, long } of bouts) {
      const n = Math.ceil(long / 1.3);
      let a = p.getPointAtLength(0);
      for (let k = 1; k <= n; k++) {
        const b = p.getPointAtLength((k / n) * long);
        const descend = Math.max(0, (b.y - a.y) / Math.max(0.001, Math.hypot(b.x - a.x, b.y - a.y)));
        const moment = Math.round(255 * (1 - (fait + ((k - 0.5) / n) * long) / total));
        for (const encre of [0, 255]) {
          c.strokeStyle = `rgb(${encre} ${moment} 0)`;
          c.lineWidth = (1.45 + 1.7 * descend) * echelle + (encre ? 0 : 7);
          c.beginPath();
          c.moveTo(...place(a));
          c.lineTo(...place(b));
          c.stroke();
        }
        a = b;
      }
      fait += long;
    }
  };
  const [videL, videC] = d.case_vide;
  d.signatures.forEach((chemin, r) => {
    for (let k = 0; k < 4; k++) {
      if (r === videL - 1 && k === videC - 1) continue;
      /* Personne ne signe deux fois de la même façon. */
      const alea = (n: number) => Math.sin(r * 12.9 + k * 78.2 + n * 37.7);
      tracer(chemin, X((k - 1 + 0.02 * alea(1)) * COL), (TETE + (r + 0.5 + 0.05 * alea(2)) * RANG) * P, 3.15 * (1 + 0.05 * alea(3)), 0.05 * alea(4));
    }
  });

  /* Ce qui s'écrit de gauche à droite : le moment suit la largeur du mot. */
  const ecrire = (t: string, x: number, y: number, corps: number, haut = 1) => {
    c.save();
    c.translate(X(x), y * P);
    c.scale(1, haut);
    c.font = `620 ${corps}px ${police()}`;
    c.textAlign = "center";
    const l = c.measureText(t).width;
    const degrade = c.createLinearGradient(-l / 2, 0, l / 2, 0);
    degrade.addColorStop(0, "rgb(255 255 0)");
    degrade.addColorStop(1, "rgb(255 0 0)");
    c.fillStyle = degrade;
    c.fillText(t, 0, 0);
    c.restore();
  };
  for (let r = 0; r < LIGNES; r++) ecrire(r === videL - 1 ? d.solde : d.pret, (2.5 * COL + DROITE - 0.05) / 2, TETE + (r + 0.62) * RANG, r === videL - 1 ? 46 : 58);
  d.heures.forEach((t, i) => ecrire(t, xHeure(i), V_HEURE, 62, 2.5));
  /* Le report : sa date, puis une case neuve, de la même taille que l'autre. */
  ecrire(d.report, X_REPORT - COL * 1.25, V_REPORT + 0.05, 74, 1.15);
  const [cx, cy] = [X(X_REPORT - COL / 2), (V_REPORT - RANG / 2) * P];
  c.strokeStyle = "rgb(255 60 0)";
  c.lineWidth = 6;
  c.strokeRect(cx, cy, COL * P, RANG * P);
  c.globalCompositeOperation = "difference";
  c.fillStyle = "#fff";
  c.fillRect(0, 0, L * P, LONG * P);
  texture.needsUpdate = true;
}

export default function creer(leger: boolean): Scene {
  const groupe = new Group();
  const { forme, profil, poser } = creerForme();
  const papier = toile(L * P, LONG * P, leger ? 0.6 : 1.2);
  papier.texture.colorSpace = NoColorSpace;

  const u = {
    /** Secondes écoulées depuis le début de chaque demi-journée. */
    uColonnes: { value: new Vector4() },
    /** Secondes depuis le début : les cinq totaux, le solde de la sixième ligne, les heures au sol, le report. */
    uTotaux: { value: new Vector4() },
    /** Feuille debout, jeudi après-midi pas encore lu, contour de la case, heures sans preuve. */
    uEtats: { value: new Vector4() },
    /** Le rai de lumière : sa pente de côté, sa force. Puis les heures prouvées. */
    uRai: { value: new Vector4() },
    /** Le contour, une fois l'heure connue, redevient de l'encre. Puis tout ce qui était à lire est lu. */
    uSu: { value: new Vector2() },
  };
  const matierePapier = matiere({
    teintes: [["#ffffff", "#ffffff"]],
    rugosite: 0.9,
    reflets: 0.12,
    carte: papier.texture,
    uniformes: u,
    entete: /* glsl */ `
      uniform vec4 uColonnes; uniform vec4 uTotaux; uniform vec4 uEtats; uniform vec4 uRai; uniform vec2 uSu;
      float fenetre(float v, float demi, float flou) { return 1.0 - smoothstep(demi - flou, demi + flou, abs(v)); }`,
    fin: /* glsl */ `
      float x = vMapUv.x * ${f(L)} + ${f(GAUCHE)}, v = (1.0 - vMapUv.y) * ${f(LONG)};
      float face = 1.0 - step(0.5, vPiece);
      vec3 dessin = (1.0 - texture2D(map, vMapUv).rgb) * face;
      float ligne = clamp(floor((v - ${f(TETE)}) / ${f(RANG)}), 0.0, 5.0);
      float colonne = floor(x / ${f(COL)} + 1.5);
      /* Où en est le tracé, ici : de 0 à 1, puis l'encre sèche. */
      float t = colonne < 0.5 ? uColonnes.x : colonne < 1.5 ? uColonnes.y : colonne < 2.5 ? uColonnes.z : uColonnes.w;
      float avance = (t - ligne * 0.15) / 0.62;
      if (x > ${f(2.5 * COL)}) avance = ligne > 4.5 ? uTotaux.y / 0.5 : (uTotaux.x - ligne * 0.13) / 0.4;
      float cadran = step(${f((V_HEURE + V_REPORT) / 2)}, v), rang = floor(x / ${f(ECART)} + 2.0);
      if (v > ${f(FOND)}) avance = cadran < 0.5 ? uTotaux.w / 0.5 : (uTotaux.z - rang * 0.72) / 0.4;
      float moment = 1.0 - dessin.g;
      float trace = dessin.r * smoothstep(0.0, 0.03, avance - moment);
      float frais = 1.0 - smoothstep(0.12, 0.75, avance - moment);
      /* Le contour de la case vide se trace aussi, en tournant. */
      vec2 ecart = vec2(x, v - ${f(FOND - RANG / 2)});
      vec2 bord = abs(ecart) - vec2(${f(COL / 2)}, ${f(RANG / 2)});
      float cadre = (1.0 - smoothstep(0.011, 0.014, abs(max(bord.x, bord.y) - 0.004))) * step(atan(ecart.y, ecart.x) / 6.2832 + 0.5, uEtats.z) * face;

      float dx = vMonde.x - ligneDe(vMonde.x) * ${f(VOIE)}, s = -vMonde.z, y = vMonde.y;
      vec3 sens = inverseTransformDirection(normal, viewMatrix);
      /* La nuit : le jour traverse le papier devant la porte, et la courbe le perd peu à peu. */
      float contre = fenetre(dx, 0.98, 0.26) * (1.0 - smoothstep(2.0, 2.62, y)) * smoothstep(58.5, 59.75, s) * uEtats.x;
      if (abs(x) < ${f(COL / 2)} && v > ${f(TETE)} && v < ${f(FOND)}) contre *= 1.0 - 0.5 * uEtats.y;
      float loin = ${f(MUR_NUIT - TROU_D)} - s;
      float rai = fenetre(dx - uRai.x * loin, ${f(COL / 2)}, 0.008 + 0.022 * max(loin, 0.0)) * fenetre(y + ${f(CHUTE)} * loin - ${f(TROU_Y)}, ${f(RANG / 2)}, 0.008 + 0.014 * max(loin, 0.0)) * step(0.05, loin) * uRai.y;
      float pose = 0.035 + 0.17 * min(recu, 3.0) * mix(0.55, 1.0, clamp(sens.y, 0.0, 1.0));
      vec3 nuit = vec3(0.95, 0.985, 1.0) * min(pose + 0.56 * contre + 0.86 * rai, 0.97);
      nuit = mix(nuit, vec3(0.97), (1.0 - face) * 0.4 * uEtats.x);
      float eclat = dot(outgoingLight, vec3(1.0)) / max(dot(diffuseColor.rgb, vec3(1.0)), 0.3);
      vec3 clair = vec3(0.985, 0.995, 1.0) * min(0.36 + eclat * 0.6, 0.93);
      vec3 rendu = mix(nuit, clair, jour);
      vec3 cyan = mix(uCyan * 1.25, uCyanJour * 1.1, jour);
      vec3 encre = mix(vec3(0.012, 0.018, 0.024), vec3(0.02, 0.03, 0.04), jour);
      /* Une heure que rien ne prouve pâlit. */
      float sur = 1.0 - 0.72 * uEtats.w * cadran * step(uRai.z - 0.5, rang);
      rendu = mix(rendu, encre, dessin.b * 0.93);
      rendu = mix(rendu, mix(encre, cyan, frais), trace * sur);
      rendu = mix(rendu, mix(cyan, encre, uSu.x), cadre * mix(1.0, 0.5, uSu.x));
      outgoingLight = rendu;`,
  });
  matierePapier.side = DoubleSide;
  const feuille = new Mesh(forme, matierePapier);
  /* Le papier de la case, tant qu'elle n'est pas découpée. Il tient par le haut et s'ouvre vers le jour. */
  const formeVolet = new PlaneGeometry(COL, RANG).translate(0, -RANG / 2, 0);
  formeVolet.setAttribute("aPiece", new BufferAttribute(new Float32Array(4), 1));
  const uvVolet = formeVolet.attributes.uv!;
  for (let k = 0; k < 4; k++) uvVolet.setXY(k, (-COL / 2 + uvVolet.getX(k) * COL - GAUCHE) / L, 1 - (FOND - uvVolet.getY(k) * RANG) / LONG);
  const volet = new Mesh(formeVolet, matierePapier);
  for (const m of [feuille, volet]) m.castShadow = m.receiveShadow = true;
  /* Ce qu'on voit par le trou : le plein jour depuis le hall sombre, la nuit depuis le hall clair. */
  const fond = new Mesh(new PlaneGeometry(COL + 0.3, RANG + 0.3), new MeshBasicMaterial({ transparent: true }));
  const tenue = new Group();
  tenue.add(feuille, volet, fond);

  /* La réponse déjà écrite, puis celle qui arrive. */
  const page = toile(CASE, HAUT, leger ? 1 : 1.5);
  const lettre = new Group();
  /* Un carton gris la porte : blanche sur la feuille blanche, elle ne se verrait pas. */
  const carton = new Mesh(piece(new BoxGeometry(0.592, 0.497, 0.008).translate(0, 0.25, -0.003), 0), matiere({ teintes: [["#66727a", "#8b99a2"]], rugosite: 0.85, reflets: 0.2 }));
  carton.castShadow = true;
  /* Elle passe sous la lumière de la porte : sans limite, le blanc efface l'encre et la page paraît vide. */
  const papierLettre = matiere({
    teintes: [["#ffffff", "#ffffff"]],
    rugosite: 0.9,
    reflets: 0.1,
    carte: page.texture,
    fin: `outgoingLight = min(max(outgoingLight, diffuseColor.rgb * mix(0.62, 0.95, jour)), min(diffuseColor.rgb * 1.22, vec3(0.98)));`,
  });
  lettre.add(new Mesh(pageDe(0.6, 0.5, 0.004), papierLettre), carton);
  groupe.add(tenue, lettre);
  groupe.traverse((m) => (m.frustumCulled = false));

  const pellicule = creerFilm(FIN);
  const horloge = creerHorloge();
  let d: Presence | null = null;
  let source = "";
  let ecrite = "";
  let arrivee = 0;

  function charger(texte: string) {
    if (texte === source) return;
    source = texte;
    d = JSON.parse(texte) as Presence;
    pellicule.recommencer();
    arrivee = 0;
    ecrite = "";
    dessiner(papier, d);
  }

  function placer(x: number, etat: Etat, temps: number, donnees: DOMStringMap, fige: boolean): number | null {
    const s0 = etat.s;
    const dt = horloge(temps);
    const jour = s0 >= PORTE_1;
    const retourne = s0 > PORTE_1 + 4;
    const film = pellicule.avancer(dt, etat.lettre > 0.02 ? FIN.length - 1 : Number(donnees.etape), fige || etat.rangement === 1);
    if (donnees.arrive === undefined) arrivee = 0;
    else if (fige) arrivee = 1;
    else if (retourne && etat.voile < 0.25) arrivee = Math.min(1, arrivee + dt / 1.8);

    /* Le premier écran montre la feuille finie. En descendant, l'encre s'efface, puis la feuille redescend au sol. */
    const range = jour ? 1 : borne(etat.rangement);
    const fini = (seuil: number) => borne((range - seuil) / (1 - seuil));
    const depuis = (n: number, retard = 0) => film - FIN[n]! - retard;
    const leve = Math.max(borne(film / 1.35), borne(range * 1.7));
    const g = borne(etat.lettre - 1);
    const choix = Number(donnees.choix ?? 0) % 3;

    tenue.visible = !jour || retourne;
    tenue.position.set(x, 0, -(jour ? MUR_JOUR : MUR_NUIT));
    tenue.rotation.y = jour ? Math.PI : 0;
    poser(leve);

    const trace = (secondes: number) => Math.max(secondes, 3 * fini(0.55));
    u.uColonnes.value.set(trace(film - 1.15), trace(depuis(1, 0.3)), trace(film - 1.55), trace(film - 1.95));
    u.uTotaux.value.set(trace(depuis(3)), jour ? borne(arrivee * 3 - 2) : choix === 0 ? 0 : g * 2, Math.max(depuis(4), 4 * fini(0.6)), jour || choix !== 2 ? 0 : g * 2 - 0.6);
    const ouvre = Math.max(doux(borne(depuis(2, 0.7) / 0.8)), doux(fini(0.6)));
    u.uEtats.value.set(
      borne(leve * 1.4 - 0.3),
      1 - Math.max(borne(depuis(1) / 0.4), fini(0.6)),
      Math.max(borne(depuis(2) / 0.6), fini(0.6)),
      Math.max(borne(depuis(5) / 0.6), fini(0.6)),
    );
    /* Le soleil tourne : la tache s'arrête à chaque heure. */
    const heure = Math.max(depuis(4) / 0.72, 4 * fini(0.6));
    let tour = 0;
    for (let i = 1; i < 4; i++) tour += doux(borne((heure - i + 0.35) / 0.55));
    u.uRai.value.set(xHeure(tour) / PORTEE, jour ? 0 : ouvre, d!.sures, 0);
    u.uSu.value.x = doux(borne(arrivee * 2 - 1));

    /* Le volet suit la courbe : il se pose sur le haut du trou, puis bascule. */
    volet.visible = ouvre < 0.99;
    volet.position.set(0, profil[T0 * 4 + 1]!, profil[T0 * 4]!);
    volet.rotation.x = Math.atan2(profil[T0 * 4]! - profil[T1 * 4]!, profil[T0 * 4 + 1]! - profil[T1 * 4 + 1]!) + 100 * RAD * ouvre;
    /* Le plein jour s'efface dès que le visiteur s'avance : il voit alors le hall où il entre. */
    fond.material.opacity = jour ? 1 : 1 - borne(g * 4);
    fond.visible = jour || (ouvre > 0 && g < 0.25);
    if (jour) fond.material.color.copy(partages.uNuit.value);
    else fond.material.color.setRGB(1.55, 1.6, 1.62);
    fond.position.set(0, TROU_Y, 0.03);

    const recue = jour && arrivee > 0;
    const mot = recue ? d!.arrivee : (d!.lettres[choix] ?? "");
    lettre.visible = recue ? retourne : jour ? choix === 0 && !retourne && etat.voile < 0.98 : etat.lettre > 0.02 && etat.voile < 0.98;
    if (lettre.visible) {
      if (ecrite !== mot) {
        ecrite = mot;
        dessinerPage(page.c, mot, 0, 0, !recue);
        page.texture.needsUpdate = true;
      }
      let echelle = 1;
      if (recue) {
        /* Sa réponse vient du visiteur et se pose sur le bas de la feuille. La case, elle, reste vide. */
        const t = doux(arrivee);
        lettre.position.set(x + va(0.3, 0, arrivee), va(1.1, 0.02, arrivee), -va(s0 - 1.2, MUR_JOUR + 1.35, arrivee));
        lettre.rotation.set(-va(10, 38, t) * RAD, Math.PI, 0, "YXZ");
      } else {
        const pose = MUR_NUIT - 1.75;
        let px = 0;
        let py = va(-0.1, 0.03, borne(etat.lettre));
        let ps = pose;
        let penche = 48;
        if (choix === 0) {
          /* La question part par la case vide, devant le visiteur. */
          echelle = va(1, 0.5, g / 0.45);
          py = va(py, TROU_Y - 0.125, g / 0.45);
          ps = g < 0.45 ? va(pose, MUR_NUIT - 0.45, g / 0.45) : va(MUR_NUIT - 0.45, PORTE_1 + 6, (g - 0.45) / 0.55);
          if (g > 0.98) ps = Math.max(ps, s0 + 3);
          penche = va(48, 0, g / 0.45);
        } else {
          /* Les heures signées, ou le report : la page se range au bord de la feuille. */
          px = va(0, choix === 1 ? 0.86 : -0.72, g / 0.7);
          ps = va(pose, MUR_NUIT - 1.35, g / 0.7);
        }
        lettre.position.set(x + px, py, -ps);
        lettre.rotation.set(-penche * RAD, 0, 0);
      }
      lettre.scale.setScalar(echelle);
    }
    if (!jour) {
      const ferme = lisse(0.35, 1, leve);
      partages.uPasse.value.set(1 - 0.62 * ferme, 1 - 0.55 * ferme);
    }
    return null;
  }

  return { groupe, charger, placer };
}
