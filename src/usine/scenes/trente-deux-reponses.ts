import { BoxGeometry, DynamicDrawUsage, Group, InstancedBufferAttribute, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type MeshStandardMaterial } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { matiere, partages, piece, PORTE_1 } from "../matieres";
import { allume, borne, bref, creerFilm, creerHorloge, doux, instances, laque, police, RAD, toile, type Donnees, type Scene } from "../scene";
import type { Etat } from "../vues";

/*
  Les trente-deux réponses : une passerelle qui monte vers le jour, une place par paiement, dans l'ordre de la liste. Les réponses du client
  attendent en tas à côté. Une ligne expliquée est une feuille posée à plat : on peut marcher dessus. Une ligne ouverte est un trou.
*/

interface Paiement {
  n: number;
  mot: string;
  montant: string;
  /** L'étape où la ligne est expliquée. */
  des: number;
  perso?: boolean;
  ouverte?: boolean;
  par?: string | number;
  /** Le mot de la ligne une fois la réponse arrivée. */
  arrive?: string;
}
interface Reponses extends Donnees {
  paiements: Paiement[];
  /** La feuille d'une ligne, puis la place où le client l'a mise par erreur. */
  trompe: [number, number];
  /** Une facture payée en deux fois. */
  facture: { mot: string; montant: string; lignes: [number, number] };
  /** Un paiement pour trois tickets. */
  tickets: { ligne: number; montants: string[] };
  /** Lignes que la réponse finale met sur le compte du client. */
  compte: number[];
  note: string;
}

const N = 32;
const COLONNES = 4;
const RANGS = 8;
/** Une feuille, son épaisseur, et le pas d'une place à l'autre, en mètres. */
const LF = 0.465;
const HF = 0.63;
const E = 0.007;
const PX = 0.485;
const PV = 0.665;
const LONG = RANGS * PV;
/** La passerelle : hauteur du pied, pente, place du pied côté nuit et côté jour. */
const PIED = 0.3;
const PENTE = 8.8 * RAD;
const NUIT = PORTE_1 - 0.12 - LONG * Math.cos(PENTE);
const JOUR = PORTE_1 + 6;
/** Le tas des réponses, à droite du pied. */
const TAS_X = 2.35;
const TAS_S = 0.35;
/** Ce qui est dit pour lui déborde de la passerelle. */
const DEBORD = 0.17;
/** Largeur d'un ticket, comparé à une feuille. */
const ETROIT = 0.56;
/** Profondeur d'un trou. */
const FOND = 0.095;

/** Fin de chaque étape du film, en secondes : le tas, la lecture, dix-huit lignes, la 7 et la 8, les sommes, ses dépenses, ce qui reste. */
const FIN = [0, 1.6, 4.2, 6.2, 8.8, 10.4, 12.5];

/* La planche : une case par feuille. */
const CX = 6;
const CY = 7;
const CL = 340;
const CH = 460;
const BLANC = 32;
const FACTURE = 33;
const TICKET = 34;
const NOTE = 37;
const DEBOUT = 38;
const ARRIVE = 39;
/** Feuilles dessinées au plus : les lignes, la facture, trois tickets, une note. */
const MAX = 40;

interface Pose {
  p: Vector3;
  q: Quaternion;
}
const pose = (): Pose => ({ p: new Vector3(), q: new Quaternion() });
const hasard = (a: number) => {
  const v = Math.sin(a * 127.1) * 43758.5453;
  return v - Math.floor(v);
};
const AX = new Vector3(1, 0, 0);
const AY = new Vector3(0, 1, 0);

/** Une feuille peut fléchir en vol : `iPli` dit de combien ses deux bouts se relèvent. */
function souple(m: MeshStandardMaterial) {
  const avant = m.onBeforeCompile;
  const cle = m.customProgramCacheKey();
  m.onBeforeCompile = (p, r) => {
    avant.call(m, p, r);
    p.vertexShader = p.vertexShader
      .replace("void main() {", "attribute float iPli;\nvoid main() {")
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\n  objectNormal = normalize(objectNormal + vec3(0.0, 0.0, -iPli * ${(8 / (HF * HF)).toFixed(3)} * position.z * objectNormal.y));`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n  transformed.y += iPli * (${(4 / (HF * HF)).toFixed(3)} * position.z * position.z - 0.4);`);
  };
  m.customProgramCacheKey = () => `${cle}souple`;
  return m;
}

/** Une plaque couchée, imprimée sur le dessus. Le haut du texte est au loin. `decale` pousse le dessin vers la droite. */
function plaque(l: number, e: number, h: number, segments: number, decale = 0) {
  const g = piece(new BoxGeometry(l, e, h, 1, 1, segments).translate(0, e / 2, 0), 0);
  const { position, normal, uv } = g.attributes as Record<string, InstancedBufferAttribute>;
  for (let k = 0; k < uv!.count; k++) {
    const dessus = normal!.getY(k) > 0.5;
    const u = dessus ? position!.getX(k) / l + 0.5 - decale : 0.99;
    const v = dessus ? 0.5 - position!.getZ(k) / h : 0.01;
    uv!.setXY(k, (2 + u * (CL - 4)) / (CX * CL), 1 - (2 + (1 - v) * (CH - 4)) / (CY * CH));
  }
  return g;
}

export default function creer(leger: boolean): Scene {
  const groupe = new Group();
  /** Tout ce qui se montre : la passerelle et les feuilles, depuis son pied. */
  const montage = new Group();
  const planche = toile(CX * CL, CY * CH, leger ? 0.55 : 1);

  /* Le papier prend le jour de la porte : plus il en est près, plus il est clair. Debout, il est à contre-jour. */
  const formeFeuille = plaque(LF, E, HF, 10);
  const feuilles = instances(
    formeFeuille,
    souple(
      matiere({
        teintes: [["#ffffff", "#ffffff"]],
        rugosite: 0.9,
        reflets: 0.1,
        carte: planche.texture,
        planche: true,
        fin: /* glsl */ `
          float pres = exp(-max(0.0, ${PORTE_1.toFixed(1)} + vMonde.z) * 0.21);
          float vers = dot(debout, vec3(0.0, 0.447, -0.894));
          float ombre = clamp(reflectedLight.directDiffuse.g / max(0.001, material.diffuseColor.g * recu * mix(0.62, 0.45, jour)), 0.0, 1.0);
          float nuit = mix(0.6, 1.0, pres) * mix(0.96, 1.0, vers) * mix(0.82, 1.0, ombre);
          float clair = 0.97 * mix(0.8, 1.0, ombre);
          outgoingLight = vec3(0.95, 0.985, 1.0) * diffuseColor.rgb * mix(nuit, clair, jour) * (1.0 - vPale);`,
      }),
    ),
    MAX,
  );
  const cases = new InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(DynamicDrawUsage);
  const plis = new InstancedBufferAttribute(new Float32Array(MAX), 1).setUsage(DynamicDrawUsage);
  formeFeuille.setAttribute("iCase", cases);
  formeFeuille.setAttribute("iPli", plis);

  /* Le fond de chaque place : noir, avec son numéro. */
  const formeFond = plaque(PX - 0.02, 0.01, PV - 0.02, 1, 0.16);
  const fonds = instances(
    formeFond,
    matiere({
      teintes: [["#ffffff", "#ffffff"]],
      rugosite: 0.9,
      reflets: 0,
      carte: planche.texture,
      planche: true,
      fin: /* glsl */ `
        float bas = fract(vMapUv.y * ${CY.toFixed(1)});
        float encre = (1.0 - diffuseColor.r) * step(0.62, bas) * step(0.5, debout.y);
        outgoingLight = mix(vec3(0.004, 0.006, 0.0075), vec3(0.03, 0.042, 0.05), jour) + encre * mix(vec3(0.17, 0.2, 0.22) * step(0.0, vPale), uCyan, max(0.0, vPale));`,
    }),
    N,
  );
  const casesFonds = new InstancedBufferAttribute(new Float32Array(N * 3), 3).setUsage(DynamicDrawUsage);
  formeFond.setAttribute("iCase", casesFonds);

  /* La charpente : deux limons clairs, une grille sombre qui porte les feuilles, des pieds fins. */
  const grille = matiere({ teintes: [["#3c474f", "#59666e"]], rugosite: 0.7, reflets: 0.3, fin: "outgoingLight = min(outgoingLight, vec3(0.3));" });
  const large = COLONNES * PX;
  const barres = new Mesh(
    mergeGeometries([
      ...[-2, -1, 0, 1, 2].map((c) => piece(new BoxGeometry(0.02, FOND, LONG - 0.02).translate(c * (PX - 0.0045), -FOND / 2 - 0.004, -LONG / 2), 0)),
      ...Array.from({ length: RANGS + 1 }, (_, r) => piece(new BoxGeometry(large, FOND, 0.02).translate(0, -FOND / 2 - 0.0042, -0.01 - r * (PV - 0.0025)), 0)),
    ])!,
    grille,
  );
  const limons = new Mesh(
    mergeGeometries([
      ...[-1, 1].map((c) => piece(new BoxGeometry(0.026, FOND, LONG + 0.02).translate(c * (large / 2 + 0.013), -FOND / 2 - 0.003, -LONG / 2), 0)),
      piece(new BoxGeometry(large + 0.052, FOND, 0.026).translate(0, -FOND / 2 - 0.003, 0.013), 0),
    ])!,
    laque(),
  );
  const pente = new Group();
  pente.position.y = PIED;
  pente.rotation.x = PENTE;
  pente.add(barres, limons);
  const pieds = new Mesh(
    mergeGeometries(
      [0.06, LONG * 0.36, LONG * 0.68, LONG - 0.12].flatMap((v) =>
        [-1, 1].map((c) => {
          const h = PIED + v * Math.sin(PENTE) - FOND;
          return piece(new BoxGeometry(0.024, h, 0.024).translate(c * (large / 2 + 0.013), h / 2, -v * Math.cos(PENTE)), 0);
        }),
      ),
    )!,
    laque(),
  );
  for (const m of [barres, limons, pieds]) m.castShadow = m.receiveShadow = true;

  /* Le cyan : le bord d'une feuille qu'on lit ou qui se pose, puis le tour des places encore vides. */
  const lues = instances(piece(new BoxGeometry(LF, 0.012, 0.014).translate(0, E / 2, HF / 2), 0), allume(), MAX);
  const tour = (): BufferGeometry =>
    mergeGeometries([
      ...[-1, 1].map((c) => piece(new BoxGeometry(0.016, 0.012, PV - 0.02).translate((c * (PX - 0.036)) / 2, 0.004, 0), 0)),
      ...[-1, 1].map((c) => piece(new BoxGeometry(PX - 0.02, 0.012, 0.016).translate(0, 0.004, (c * (PV - 0.036)) / 2), 0)),
    ])!;
  const forces = [{ value: 0 }, { value: 0 }];
  const vides = forces.map((f) => instances(tour(), allume(f), 5));
  for (const m of [lues, ...vides, fonds]) m.castShadow = false;

  const maillages = [feuilles, fonds, lues, ...vides];
  montage.add(pente, pieds, ...maillages);
  groupe.add(montage);
  groupe.traverse((m) => (m.frustumCulled = false));

  const pellicule = creerFilm(FIN);
  const horloge = creerHorloge();
  let d: Reponses | null = null;
  let source = "";
  let arrivee = 0;

  const Q = new Quaternion();
  /* Les places, puis le tas : une pose par ligne, calculée une fois. */
  const plat = new Quaternion().setFromAxisAngle(AX, PENTE);
  const places = Array.from({ length: N }, (_, i) => {
    const o = pose();
    const v = (RANGS - 0.5 - Math.floor(i / COLONNES)) * PV;
    o.p.set(((i % COLONNES) - 1.5) * PX, PIED + v * Math.sin(PENTE), -v * Math.cos(PENTE));
    /* Posées à la main : aucune n'est tout à fait droite. */
    o.p.x += (hasard(i + 71) - 0.5) * 0.008;
    o.q.copy(plat).multiply(Q.setFromAxisAngle(AY, (hasard(i + 83) - 0.5) * 1.5 * RAD));
    return o;
  });
  const tas = Array.from({ length: MAX }, pose);
  /** L'ordre des envols de la grande vague, puis le rang de chaque feuille dans son étape. */
  const rang = new Float32Array(MAX);

  function ecrire(d: Reponses) {
    const { c, texture } = planche;
    const f = police();
    c.fillStyle = "#fff";
    c.fillRect(0, 0, CX * CL, CY * CH);
    c.fillStyle = "#10161a";
    /* Couchées, les feuilles se lisent de biais : les lettres sont étirées, comme les mots peints sur une route. */
    const texte = (k: number, t: string, y: number, corps: number, graisse: number, haut: number, a: CanvasTextAlign = "left", largeur = CL - 54) => {
      c.save();
      c.translate((k % CX) * CL + (a === "left" ? 22 : a === "right" ? CL - 22 : CL / 2), Math.floor(k / CX) * CH + y);
      c.font = `${graisse} ${corps}px ${f}`;
      const l = c.measureText(t).width;
      const e = Math.min(1, largeur / l);
      c.scale(e, haut * (0.4 + 0.6 * e));
      c.textAlign = a;
      c.fillText(t, 0, 0);
      c.restore();
    };
    const ligne = (k: number, p: Paiement, mot = p.mot) => {
      texte(k, String(p.n), 158, 124, 680, 1.45);
      texte(k, mot, 292, 86, 620, 1.45);
      texte(k, p.montant, 412, 62, 520, 1.4);
    };
    d.paiements.forEach((p, k) => ligne(k, p));
    texte(FACTURE, d.facture.mot, 292, 86, 620, 1.45);
    texte(FACTURE, d.facture.montant, 412, 62, 520, 1.4);
    d.tickets.montants.forEach((m, k) => {
      /* Un ticket est plus étroit qu'une feuille : son montant est écrit d'autant plus large. */
      c.save();
      c.translate(((TICKET + k) % CX) * CL + CL / 2, Math.floor((TICKET + k) / CX) * CH + 262);
      c.scale(1 / ETROIT, 1.1);
      c.font = `660 72px ${f}`;
      c.textAlign = "center";
      c.fillText(m, 0, 0, CL * ETROIT - 22);
      c.restore();
    });
    texte(NOTE, d.note, 270, 130, 640, 1.3, "center");
    const premiere = d.paiements.find((p) => p.ouverte)!;
    texte(DEBOUT, String(premiere.n), 122, 112, 680, 1);
    texte(DEBOUT, premiere.mot, 292, 104, 640, 1);
    texte(DEBOUT, premiere.montant, 400, 74, 560, 1);
    d.paiements.filter((p) => p.arrive).forEach((p, k) => ligne(ARRIVE + k, p, p.arrive));
    texture.needsUpdate = true;
  }

  function charger(texte: string) {
    if (texte === source) return;
    source = texte;
    d = JSON.parse(texte) as Reponses;
    pellicule.recommencer();
    arrivee = 0;
    ecrire(d);
    /* Le tas : ce qui part en premier est au-dessus. */
    const depart = (i: number) => {
      const p = d!.paiements[i]!;
      return p.n === d!.trompe[0] ? 2.5 : p.ouverte ? 9 : p.des;
    };
    const vague = [...Array(N).keys()].filter((i) => d!.paiements[i]!.par !== "rien").sort((a, b) => depart(a) - depart(b) || hasard(a + 3) - hasard(b + 3));
    const compte: number[] = [];
    vague.forEach((i, k) => {
      const e = Math.floor(depart(i));
      rang[i] = compte[e] = (compte[e] ?? -1) + 1;
      const o = tas[i]!;
      const angle = hasard(i + 11) * Math.PI * 2;
      const r = 0.62 * Math.sqrt(hasard(i + 23));
      o.p.set(TAS_X + Math.cos(angle) * r, 0.01 + (vague.length - k) * 0.011, -TAS_S - Math.sin(angle) * r * 0.85);
      o.q.setFromAxisAngle(AY, (hasard(i + 37) - 0.5) * 2.6).multiply(Q.setFromAxisAngle(AX, (hasard(i + 41) - 0.5) * 9 * RAD));
    });
  }

  const M = new Matrix4();
  const UN = new Vector3(1, 1, 1);
  const echelle = new Vector3();
  /** La feuille en cours de pose. */
  const T = pose();
  const A = pose();
  const B = pose();
  let pli = 0;

  /** Pousse une feuille hors de la passerelle, du côté de son bord. */
  function deborder(o: Pose, i: number) {
    o.p.x += i % COLONNES ? DEBORD : -DEBORD;
  }
  /** Vole de `a` à `b`, en arc, en se penchant un peu. */
  function voler(a: Pose, b: Pose, t: number, haut: number) {
    const k = doux(borne(t));
    const arc = Math.sin(Math.PI * k);
    T.p.lerpVectors(a.p, b.p, k);
    T.p.y += haut * arc;
    T.q.slerpQuaternions(a.q, b.q, k).multiply(Q.setFromAxisAngle(AX, 0.55 * arc));
    pli = 0.075 * arc;
  }
  function tenir(o: Pose) {
    T.p.copy(o.p);
    T.q.copy(o.q);
    pli = 0;
  }
  function feuille(image: number, pale = 0, lue = false, l = 1, h = 1) {
    M.compose(T.p, T.q, l === 1 && h === 1 ? UN : echelle.set(l, 1, h));
    cases.setXYZ(feuilles.count, (image % CX) / CX, -Math.floor(image / CX) / CY, pale);
    plis.setX(feuilles.count, pli);
    feuilles.setMatrixAt(feuilles.count++, M);
    if (lue) lues.setMatrixAt(lues.count++, M);
  }

  function placer(x: number, etat: Etat, temps: number, page: DOMStringMap, fige: boolean): number | null {
    const s0 = etat.s;
    const dt = horloge(temps);
    const jour = s0 >= PORTE_1 + 0.5 && etat.lettre < 0.5;
    const film = pellicule.avancer(dt, etat.lettre > 0.02 || etat.rangement > 0.5 || jour ? FIN.length - 1 : Number(page.etape), fige || etat.rangement === 1);
    if (page.arrive === undefined) arrivee = 0;
    else if (fige) arrivee = 1;
    else if (jour && etat.voile < 0.45) arrivee = Math.min(1, arrivee + dt / 2.8);
    montage.visible = jour || s0 < PORTE_1 + 1.5;
    if (!montage.visible) return null;
    montage.position.set(x, 0, -(jour ? JOUR : NUIT));
    for (const m of maillages) m.count = 0;

    const choix = Number(page.choix ?? 0) % 3;
    const g = jour ? 0 : borne(etat.lettre - 1);
    const phase = (t0: number, duree: number) => doux(borne((g - t0) / duree));
    const depuis = (n: number) => film - FIN[n]!;
    const liste = d!.paiements;
    const [hotel, fausse] = [d!.trompe[0] - 1, d!.trompe[1] - 1];
    const [acompte, solde] = d!.facture.lignes;
    const robot = liste.findIndex((p) => p.ouverte);
    let reste = 0;
    let ouvertes = 0;

    /* Une fois sa feuille posée, une place tait son numéro. */
    const fini = (i: number) => jour || film >= FIN[Math.min(FIN.length - 1, liste[i]!.des)]! - 0.05;

    /* Les places. Le numéro d'une place vide s'allume avec son tour. */
    const appel = jour ? 1 : doux(borne((depuis(5) - 1.2) / 0.8));
    liste.forEach((p, i) => {
      const o = places[i]!;
      T.p.copy(o.p);
      T.p.y -= FOND;
      M.compose(T.p, o.q, UN);
      casesFonds.setXYZ(i, (i % CX) / CX, -Math.floor(i / CX) / CY, p.ouverte ? appel : fini(i) ? -1 : 0);
      fonds.setMatrixAt(i, M);
    });
    fonds.count = N;

    /** La réponse part du tas pendant une étape, à son tour. Rend le temps passé depuis son envol. */
    const envol = (i: number, etape: number, retard: number, pas: number) => depuis(etape - 1) - retard - rang[i]! * pas;
    const VOL = 0.9;
    const GRAND = 1.2;
    /** Dans le tas : blanche tant qu'elle n'est pas lue. */
    const attendre = (i: number, image: number, l = 1) => {
      const t = film - 0.1 - (0.35 + 0.65 * hasard(i + 51)) * 0.95;
      tenir(tas[i]!);
      T.p.y += 0.05 * Math.sin(Math.PI * borne(t / 0.5));
      feuille(t > 0.15 ? image : BLANC, 0, bref(t, 0.45), l);
    };

    liste.forEach((p, i) => {
      const o = places[i]!;
      if (jour) {
        if (!p.ouverte) {
          tenir(o);
          if (p.perso) deborder(T, i);
          return feuille(i, p.perso ? 0.36 : 0);
        }
        /* Le lendemain, un seul message, cinq réponses : elles entrent ensemble, puis chacune trouve sa place. */
        const t = arrivee * 2.8 - ouvertes * 0.26;
        const libre = ouvertes < 4;
        ouvertes++;
        const posee = doux(borne((t - 1.35) / 0.35));
        if (posee < 1) {
          M.compose(o.p, o.q, UN);
          vides[0]!.setMatrixAt(vides[0]!.count++, M);
        }
        if (t <= 0) return;
        A.p.set(0.9, 1.5 + ouvertes * 0.02, JOUR - s0 - 0.5);
        A.q.setFromAxisAngle(AX, 30 * RAD);
        voler(A, o, t / 1.5, 0.25);
        feuille(p.arrive ? ARRIVE + liste.slice(0, i).filter((q) => q.arrive).length : i, d!.compte.includes(p.n) ? 0.36 * posee : 0, libre ? t < 1.9 : arrivee < 1);
        return;
      }
      if (p.par === "rien") {
        M.compose(o.p, o.q, UN);
        vides[0]!.setMatrixAt(vides[0]!.count++, M);
        return;
      }
      if (p.ouverte) {
        M.compose(o.p, o.q, UN);
        const v = vides[i === robot ? 1 : 0]!;
        v.setMatrixAt(v.count++, M);
        if (i !== robot) {
          /* Ce qui n'a pas trouvé d'explication se range en un seul paquet. Après la décision, il repart : le client n'est dérangé qu'une fois. */
          const t = depuis(5) - 0.05 - reste * 0.12;
          if (t <= 0) attendre(i, i);
          else {
            B.p.set(TAS_X - 0.12, 0.012 + reste * 0.02, -0.7 + reste * 0.3);
            B.q.setFromAxisAngle(AY, 0);
            voler(tas[i]!, B, t / 0.8, 0.25);
            const k = phase(0.56 + reste * 0.03, 0.36);
            if (k > 0) {
              A.p.copy(B.p);
              A.q.copy(B.q);
              B.p.set(1.5, 1.2, NUIT - 48.5);
              B.q.setFromAxisAngle(AX, 25 * RAD);
              voler(A, B, k, 0.2);
            }
            if (k < 1) feuille(i, 0, bref(t, 0.8) || (k > 0 && k < 1));
          }
          reste++;
          return;
        }
        /* Le robot : il ne se pose pas. Il reste debout au bord de sa place. */
        const t = envol(i, 6, 0.2, 0) ;
        if (t <= 0) return attendre(i, i);
        A.p.copy(o.p);
        A.p.y += 0.5 * PV * Math.sin(PENTE) + 0.5 * HF * GRAND * Math.sin(80 * RAD);
        A.p.z -= 0.5 * PV * Math.cos(PENTE) + 0.5 * HF * GRAND * Math.cos(80 * RAD);
        A.q.setFromAxisAngle(AX, 80 * RAD);
        voler(tas[i]!, A, t / 1.1, 0.7);
        if (g <= 0.24) {
          M.compose(T.p, T.q, echelle.set((LF * GRAND + 0.014) / (PX - 0.02), 1, (HF * GRAND + 0.014) / (PV - 0.02)));
          v.setMatrixAt(v.count++, M);
        }
        const venu = 1 + (GRAND - 1) * doux(borne(t / 1.1));
        if (g <= 0.24) return feuille(t > 0.6 ? DEBOUT : i, 0, true, venu, venu);
        const k = phase(0.24, choix ? 0.5 : 0.36);
        const l = 1 + (GRAND - 1) * (1 - k);
        if (choix === 0) {
          /* Demander : il rejoint les autres questions. */
          B.p.set(TAS_X - 0.12, 0.09, 0.2);
          B.q.identity();
          voler(A, B, k, 0.35);
          const parti = phase(0.6, 0.38);
          if (parti > 0) {
            A.p.copy(B.p);
            A.q.copy(B.q);
            B.p.set(1.5, 1.2, NUIT - 48.3);
            B.q.setFromAxisAngle(AX, 25 * RAD);
            voler(A, B, parti, 0.2);
          }
          if (parti < 1) feuille(k < 0.5 ? DEBOUT : i, 0, true, l, l);
        } else if (choix === 1) {
          /* Son compte : il sort de la passerelle et rejoint les dépenses qui sont pour lui. */
          B.p.copy(places[i + 1]!.p);
          B.p.x += DEBORD + 0.3;
          B.p.y += 0.012;
          B.p.z += 0.05;
          B.q.setFromAxisAngle(AY, -5 * RAD).multiply(plat);
          voler(A, B, k, 0.25);
          feuille(k < 0.5 ? DEBOUT : i, 0.45 * k, k < 1, l, l);
        } else {
          /* Garder : il se couche à sa place, avec une note dessus. */
          voler(A, o, k, 0.02);
          feuille(k < 0.5 ? DEBOUT : i, 0, k < 1, l, l);
          const n = phase(0.66, 0.32);
          if (n > 0) {
            A.p.set(1.2, 1.4, NUIT - 51);
            A.q.setFromAxisAngle(AX, 40 * RAD);
            B.p.copy(o.p);
            B.p.x += 0.1;
            B.p.y += 0.036;
            B.p.z -= 0.17;
            B.q.setFromAxisAngle(AY, -6 * RAD).multiply(plat);
            voler(A, B, n, 0.1);
            feuille(NOTE, 0, true, 0.5, 0.42);
          }
        }
        return;
      }

      /* 4. Une facture se lève, se dédouble, et chaque moitié trouve son virement. Trois tickets se rejoignent sur un seul paiement. */
      if (p.n === acompte || p.n === solde) {
        const t = depuis(3) - 0.05;
        const c = p.n === acompte ? -1 : 1;
        if (t <= 0) return void (c < 0 && attendre(i, FACTURE));
        A.p.set(0, 1.62, -LONG + 1.3);
        A.q.setFromAxisAngle(AX, 62 * RAD);
        const m = acompte - 1;
        if (t < 0.85) {
          if (c > 0) return;
          voler(tas[m]!, A, t / 0.8, 0.35);
          return feuille(FACTURE, 0, t > 0.5);
        }
        const ouvre = doux(borne((t - 0.85) / 0.35));
        A.p.x = c * 0.27 * ouvre;
        voler(A, o, (t - 1.25) / 0.8, 0.05);
        return feuille(i, 0, t < 2.1);
      }
      if (p.n === d!.tickets.ligne) {
        const t = depuis(3) - 0.35;
        if (t > 2) {
          tenir(o);
          return feuille(i, 0, t < 2.2);
        }
        d!.tickets.montants.forEach((_, k) => {
          const tk = t - k * 0.12;
          A.p.copy(tas[i]!.p);
          A.p.x += (k - 1) * 0.24;
          A.p.z += (k - 1) * 0.13;
          A.q.copy(tas[i]!.q);
          if (tk <= 0) {
            const lu = film - 0.7 - k * 0.12;
            tenir(A);
            return feuille(lu > 0.1 ? TICKET + k : BLANC, 0, bref(lu, 0.4), ETROIT);
          }
          /* Ils se montrent côte à côte, puis ne font plus qu'une feuille. */
          B.p.set(1.62 + (k - 1) * 0.31, 1.5, -LONG + 1.7);
          B.q.setFromAxisAngle(AX, 66 * RAD);
          const joint = borne((tk - 1.05) / 0.68);
          if (joint <= 0) voler(A, B, tk / 0.9, 0.3);
          else {
            A.p.copy(o.p);
            A.p.x += ((k - 1) * LF) / 3;
            A.p.y += 0.001 * k;
            A.q.copy(o.q);
            voler(B, A, joint, 0.05);
          }
          feuille(TICKET + k, 0, true, ETROIT + (0.33 - ETROIT) * doux(joint));
        });
        return;
      }

      /* 5. Ce qui est pour lui quitte le blanc de l'entreprise et déborde de la passerelle. */
      if (p.perso) {
        const t = envol(i, 5, 0.05, 0.16);
        if (t <= 0) return attendre(i, i);
        B.p.copy(o.p);
        B.q.copy(o.q);
        deborder(B, i);
        voler(tas[i]!, B, t / VOL, 0.7);
        return feuille(i, 0.45 * borne(t / VOL - 0.4), t < VOL + 0.2);
      }

      /* 3. L'hôtel : posé là où le client l'a dit, il bâille. Son vrai paiement est à la ligne suivante. */
      if (i === hotel) {
        const t = depuis(1) - 1.6;
        if (t <= 0) return attendre(i, i);
        A.p.copy(places[fausse]!.p);
        A.p.y += 0.16;
        A.q.setFromAxisAngle(AX, PENTE + 26 * RAD);
        const u = depuis(2) - 0.75;
        if (u <= 0) voler(tas[i]!, A, t / VOL, 0.7);
        else voler(A, o, u / 1, 0.4);
        return feuille(i, 0, bref(t, VOL + 0.2) || bref(depuis(2) - 0.05, 1.9));
      }
      /* 2. La grande vague : chaque réponse retrouve son paiement. Puis la 7, seule. */
      const t = p.des === 2 ? envol(i, 2, 0.05, 0.088) : envol(i, p.des, 0.05, 0);
      if (t <= 0) return attendre(i, i);
      voler(tas[i]!, o, t / VOL, 0.55 + 0.3 * hasard(i + 61));
      feuille(i, 0, t < VOL + 0.18);
    });

    forces[0]!.value = appel * (jour ? 0.9 : 0.85);
    forces[1]!.value = choix === 0 || g <= 0 ? appel : appel * (1 - phase(0.4, 0.34) * (choix === 1 ? 0.55 : 1));
    vides.forEach((m, k) => (m.visible = forces[k]!.value > 0.02));
    for (const m of maillages) m.instanceMatrix.needsUpdate = true;
    cases.needsUpdate = casesFonds.needsUpdate = plis.needsUpdate = true;
    if (!jour && s0 < PORTE_1) partages.uPasse.value.set(1, 1);
    return null;
  }

  return { groupe, charger, placer, libre: 15 };
}
