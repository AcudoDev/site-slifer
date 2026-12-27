import { AdditiveBlending, BoxGeometry, BufferAttribute, Group, Matrix4, Mesh, PlaneGeometry, Vector2, Vector3, Vector4, type BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { matiere, partages, piece, PORTE_1 } from "../matieres";
import { borne, creerFilm, creerHorloge, doux, instances, lisse, police, RAD, toile, va, type Donnees, type Scene } from "../scene";
import type { Etat } from "../vues";

/*
  Qui paie quoi : devant la porte, la ligne se sépare en deux voies, une par payeur. Les brouillons rangent déjà les six dossiers, trois à leur place.
  Les accords lus, un dossier change de voie, un autre se coupe en deux, un manque de tomber. Le dernier reste à la fourche, devant la porte
  du milieu, avec la part que personne ne paie encore. Elle s'ouvre une fois la décision prise.
*/

interface Dossier {
  nom: string;
  /** À gauche le financeur, à droite l'entreprise. */
  payeurs: [string, string];
  montants: [string, string];
  /** Ce qui va de chaque côté, en pour cent. */
  parts: [number, number];
  /** Le brouillon l'avait déjà bien rangé. */
  juste?: boolean;
  /** Le brouillon le mettait à gauche, l'accord l'envoie à droite. */
  change?: boolean;
  limite?: string;
  /** La pièce que le financeur réclame, sortie du dossier. */
  reclame?: string;
  fourche?: boolean;
}
interface Voies extends Donnees {
  voies: [string, string];
  dossiers: Dossier[];
  /** L'étape de la page où chaque chose se passe. */
  moments_cles: { change: number; partage: number; limite: number; fourche: number };
}

/** Le portique aux trois portes, juste devant le mur. Le lendemain, le même se dresse dans le hall clair, `JOUR` mètres plus loin. */
const PORTIQUE = PORTE_1 - 0.5;
const JOUR = 14;
/** Écart entre une voie et l'axe, demi-largeur d'une porte, hauteurs, demi-largeur du portique. */
const V = 1.06;
const DEMI = 0.49;
const HAUT = 1.86;
const TOIT = 2.38;
const BORD = 2;
/** La fourche : où les voies se quittent, puis où elles vont droit. */
const POINTE = 54.4;
const DROIT = 57.6;
const voie = (s: number) => lisse(POINTE, DROIT, s);
/** Pente de la voie : un dossier s'y tourne un peu. */
const pente = (s: number) => {
  const t = borne((s - POINTE) / (DROIT - POINTE));
  return (6 * t * (1 - t)) / (DROIT - POINTE);
};

/* La planche : quatre cases par rang. Les dossiers avant puis après lecture, les deux noms, et les feuilles seules. */
const TL = 512;
const TH = 408;
const PLANCHE = 2048;
const LU = 6;
const MOTS = 12;
const PIECE = 13;
const REPONSE = 14;
const MESSAGE = 17;
/** Hauteur d'un nom de voie, en points. */
const BANDE = 132;

/** Un dossier debout, en mètres, son plateau, puis une feuille seule. */
const L = 0.86;
const H = (L * TH) / TL;
const E = 0.024;
const PLATEAU = 0.052;
const LF = 0.62;
const HF = (LF * TH) / TL;

/** Avancée de chaque dossier : en vrac, rangé comme le brouillon le dit, les rangs resserrés, prêt à partir, puis le lendemain. */
const VRAC_X = [0.3, -0.52, 0.5, -0.3, 0.16, -0.24];
const VRAC_S = [55, 54.75, 54.2, 53.9, 53.45, 53];
const VRAC_T = [-9, 13, -15, 8, 12, -10];
const FILE = [
  [58.95, 58.2, 0, 57.2, 56.1, 54.85],
  [58.65, 0, 57.95, 0, 56.4, 0],
] as const;
/** Les rangs, par payeur : à gauche ce que doit le financeur, à droite ce que doit l'entreprise. */
const SERRE = [
  [58.55, 0, 0, 57.45, 56.35, 54.85],
  [58.65, 59.05, 57.95, 57.35, 56.4, 54.85],
] as const;
const PRET = [
  [58.7, 0, 0, 57.75, 56.7, 55.1],
  [58.75, 59.15, 58.05, 57.45, 56.55, 55.1],
] as const;
const LENDEMAIN = [
  [60.2, 0, 0, 59, 57.6, 55.1],
  [59.15, 60.2, 58.5, 57.9, 57, 55.1],
] as const;
/** Le rang de la dernière facture quand elle rejoint les autres. */
const REJOINT = 56.4;
/** Sur sa voie, chaque part s'écarte de l'axe pour laisser lire celles de derrière. */
const PLACE = [
  [0.32, 0, 0, 0.05, -0.38, 0],
  [0.47, -0.04, -0.09, 0.31, 0.4, 0],
] as const;
/** Écart entre les deux parts d'un dossier coupé, avant que l'une s'en aille. */
const COUPE = 0.12;

/** Fin de chaque étape du film, en secondes : le vrac, les brouillons, un change de voie, un se partage, un sauvé, la fourche, cinq prêts. */
const FIN = [0, 3.3, 6, 8.5, 11, 13.1, 14.3];
/** Au premier moment, chaque dossier part après le précédent, en secondes. */
const PART = (i: number) => 0.15 + i * 0.3;

/** Ce que `situer` dit de chaque part : place, avancée, rotation, bascule, et si elle a passé la porte. */
const CHAMPS = 5;
const NP = 10;

const m2 = (v: number) => v.toFixed(3);

export default function creer(leger: boolean): Scene {
  const groupe = new Group();
  const planche = toile(PLANCHE, PLANCHE, leger ? 0.5 : 1);

  /** Vise un morceau d'une case, en points. */
  const viser = (g: BufferGeometry, n: number, x0 = 0, x1 = TL, y0 = 0, y1 = TH) => {
    const uv = g.attributes.uv!;
    const cx = (n % 4) * TL;
    const cy = Math.floor(n / 4) * TH;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (cx + x0 + uv.getX(k) * (x1 - x0)) / PLANCHE, 1 - (cy + y1 + uv.getY(k) * (y0 - y1)) / PLANCHE);
    return g;
  };
  /** Le coin d'une case reste blanc : tout ce qui n'est pas imprimé le vise. */
  const uni = (g: BufferGeometry, n = 0) => viser(g, n, 5, 6, 5, 6);

  /* x : l'axe de la ligne. y : ouverture de la porte du milieu. */
  const axe = { value: new Vector4(0, 0, 0, 0) };

  /* Le portique : trois portes, deux noms dans le linteau. Le jour passe par les lettres comme par les portes. */
  const bloc = (x0: number, x1: number, y0: number, y1: number) =>
    uni(piece(new BoxGeometry(Math.abs(x1 - x0), y1 - y0, 0.14).translate((x0 + x1) / 2, (y0 + y1) / 2, 0), 0));
  const LM = 1.2;
  const portiques = instances(
    mergeGeometries([
      ...[-1, 1].flatMap((c) => [
        bloc(c * DEMI, c * (V - DEMI), 0, HAUT),
        bloc(c * (V + DEMI), c * BORD, 0, HAUT),
        viser(piece(new PlaneGeometry(LM, (LM * BANDE) / TL).translate(c * V, (HAUT + TOIT) / 2 - 0.01, 0.073), 1), MOTS, 0, TL, c < 0 ? 0 : BANDE, c < 0 ? BANDE : BANDE * 2),
      ]),
      bloc(-BORD, BORD, HAUT, TOIT),
    ])!,
    matiere({
      teintes: [["#ffffff", "#ffffff"]],
      rugosite: 0.8,
      reflets: 0.2,
      carte: planche.texture,
      uniformes: { uAxe: axe },
      entete: "uniform vec4 uAxe;",
      fin: /* glsl */ `
        float dx = vMonde.x - uAxe.x;
        float encre = 1.0 - texture2D(map, vMapUv).r;
        float devant = max(0.0, debout.z);
        /* Les tranches prennent le jour de leur porte. Celles du milieu attendent qu'elle s'ouvre. */
        float centre = 1.0 - step(${m2(DEMI + 0.02)}, abs(dx));
        float tranche = max(abs(debout.x), max(0.0, -debout.y)) * mix(1.0, uAxe.y, centre) * step(abs(dx), ${m2(BORD - 0.05)});
        float bord = exp(-max(0.0, abs(abs(dx) - ${m2(V)}) - ${m2(DEMI)}) * 7.0) * step(vMonde.y, ${m2(HAUT)}) * 0.03 + exp(-max(0.0, vMonde.y - ${m2(HAUT)}) * 5.0) * 0.012;
        float ton = mix(0.012, mix(0.014 + bord, 0.92, tranche), max(devant, tranche));
        vec3 nuit = mix(vec3(0.92, 0.975, 1.0) * ton, vec3(0.93, 0.98, 1.0), encre * devant);
        vec3 clair = vec3(0.97, 0.99, 1.0) * mix(0.72, mix(0.8, 0.98, tranche), max(devant, tranche)) * (1.0 - encre * devant * 0.93);
        outgoingLight = mix(nuit, clair, jour);`,
    }),
    2,
  );
  const battants = [-1, 1].map((c) => {
    const m = new Mesh(uni(piece(new BoxGeometry(DEMI - 0.018, HAUT - 0.012, 0.03).translate((-c * DEMI) / 2, HAUT / 2, 0), 0)), portiques.material);
    m.position.set(c * DEMI, 0, -PORTIQUE - 0.02);
    return m;
  });
  /* Derrière les deux portes des côtés, rien que du jour. */
  const lumiere = new Mesh(
    mergeGeometries([-1, 1].map((c) => piece(new PlaneGeometry(2 * DEMI + 0.12, HAUT + 0.02).translate(c * V, HAUT / 2, -PORTE_1 + 0.3), 0)))!,
    matiere({ teintes: [["#ffffff", "#ffffff"]], reflets: 0, fin: `outgoingLight = uJour * mix(1.04, 0.86, clamp(vMonde.y / ${m2(HAUT)}, 0.0, 1.0));` }),
  );
  /* Le portique est plus bas que la porte du mur : un bandeau cache le jour qui passerait au-dessus. */
  const bandeau = new Mesh(piece(new BoxGeometry(2.3, 0.7, 0.05).translate(0, HAUT + 0.34, -PORTE_1 + 0.24), 0), matiere({ teintes: "uMurs", rugosite: 0.7, reflets: 0.4 }));

  /* Le jour au sol, le long des voies. Chaque dossier y laisse son ombre. */
  const ombres = Array.from({ length: NP }, () => new Vector4());
  const matNappe = matiere({
    teintes: [["#ffffff", "#ffffff"]],
    rugosite: 1,
    reflets: 0,
    uniformes: { uAxe: axe, uOmbres: { value: ombres } },
    entete: `uniform vec4 uAxe; uniform vec4 uOmbres[${NP}];`,
    fin: /* glsl */ `
      float s = -vMonde.z, dx = vMonde.x - uAxe.x;
      float loin = max(0.0, ${m2(PORTIQUE)} - s);
      float flou = 0.05 + loin * 0.05;
      float ecart = abs(abs(dx) - ${m2(V)} * smoothstep(${m2(POINTE)}, ${m2(DROIT)}, s));
      float cotes = 1.0 - smoothstep(${m2(DEMI - 0.1)} - flou, ${m2(DEMI - 0.1)} + flou, ecart);
      float milieu = uAxe.y * (1.0 - smoothstep(${m2(DEMI)} - flou, ${m2(DEMI)} + flou, abs(dx)));
      float venu = max(cotes, milieu) * (0.1 + 0.62 * exp(-loin * 0.3)) * (1.0 - smoothstep(4.5, 9.0, loin));
      for (int i = 0; i < ${NP}; i++) {
        vec4 o = uOmbres[i];
        float suite = o.y - s;
        float net = 0.03 + max(0.0, suite) * 0.12;
        venu *= 1.0 - o.w * step(0.0, suite) * exp(-max(0.0, suite) * 1.1) * (1.0 - smoothstep(o.z - net, o.z + net, abs(dx - o.x * (1.0 - suite * 0.1))));
      }
      diffuseColor.a = 1.0;
      outgoingLight = vec3(0.8, 0.87, 0.9) * venu * (1.0 - jour);`,
  });
  /* En petits carreaux : d'un seul tenant, la nappe passe sous l'œil et sa profondeur devient fausse près de la porte. */
  const nappe = new Mesh(piece(new PlaneGeometry(5.2, 9, 1, 18).rotateX(-Math.PI / 2), 0), matNappe);
  Object.assign(matNappe, { transparent: true, blending: AdditiveBlending, depthWrite: false });

  /* Les deux rails quittent celui de la ligne à la fourche. */
  const rail = (c: number) => {
    const g = new PlaneGeometry(0.064, 1, 1, 40).rotateX(-Math.PI / 2);
    const p = g.attributes.position!;
    for (let k = 0; k < p.count; k++) {
      const s = POINTE + (0.5 - p.getZ(k)) * (PORTIQUE - POINTE);
      p.setXYZ(k, p.getX(k) + c * V * voie(s), 0.005, -s);
    }
    return piece(g, 0);
  };
  const rails = instances(
    mergeGeometries([rail(-1), rail(1)])!,
    matiere({
      teintes: [["#ffffff", "#ffffff"]],
      rugosite: 1,
      reflets: 0,
      uniformes: { uAxe: axe },
      entete: "uniform vec4 uAxe;",
      /* À la fourche, ils sortent de dessous le rail de la ligne : c'est lui qu'on voit. */
      fin: "if (abs(vMonde.x - uAxe.x) < 0.032) discard; outgoingLight = vec3(0.26, 0.31, 0.33) * mix(min(recu, 1.6), 1.6, jour);",
    }),
    2,
  );
  rails.castShadow = false;

  /* Un plateau par part, et son sillage quand il glisse. */
  const plateaux = instances(
    piece(new BoxGeometry(1, 0.016, 0.26).translate(0, 0.044, 0), 0),
    matiere({
      teintes: [["#aab4bb", "#c2cbd0"]],
      metal: [0.8, 0.4],
      rugosite: 0.4,
      reflets: 1.1,
      fin: "outgoingLight = min(outgoingLight + vec3(0.3, 0.34, 0.36) * max(0.0, debout.z) * (1.0 - jour), vec3(0.85));",
    }),
    NP,
  );
  const traine = piece(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0.012, 0.5), 0);
  /* Le numéro de pièce sert ici de dégradé : 1 sous le plateau, 0 au bout du sillage. */
  const bout = traine.attributes.position!;
  traine.setAttribute("aPiece", new BufferAttribute(Float32Array.from({ length: bout.count }, (_, k) => 1 - bout.getZ(k)), 1));
  const matTraine = matiere({
    teintes: [["#ffffff", "#ffffff"]],
    rugosite: 1,
    reflets: 0,
    fin: "diffuseColor.a = clamp(vPiece * vPiece, 0.0, 1.0) * 0.5; outgoingLight = mix(uCyan * 1.2, uCyanJour, jour);",
  });
  Object.assign(matTraine, { transparent: true, depthWrite: false });
  const sillages = instances(traine, matTraine, NP);
  sillages.castShadow = sillages.receiveShadow = false;

  /** Le papier : deux dessins l'un sur l'autre, avant et après lecture. Son bord s'allume quand il est lu. */
  const papier = (vers: Vector2, etat: Vector4, marque: Vector4) =>
    matiere({
      teintes: [["#ffffff", "#ffffff"]],
      rugosite: 0.9,
      reflets: 0,
      carte: planche.texture,
      uniformes: { uVers: { value: vers }, uEtat: { value: etat }, uMarque: { value: marque } },
      entete: "uniform vec2 uVers; uniform vec4 uEtat; uniform vec4 uMarque;",
      fin: /* glsl */ `
        vec2 q = vMapUv + uVers;
        vec3 dessin = mix(texture2D(map, vMapUv).rgb, texture2D(map, q).rgb, uEtat.x);
        float marque = step(uMarque.x, q.x) * step(q.x, uMarque.z) * step(uMarque.y, q.y) * step(q.y, uMarque.w) * uEtat.w;
        dessin *= mix(vec3(1.0), uCyan * 1.25, marque);
        if (sorte == 1) dessin = vec3(0.32, 0.37, 0.4);
        float haut = clamp(vMonde.y * 1.3, 0.0, 1.0);
        float devant = max(0.0, debout.z);
        float dessus = max(0.0, debout.y);
        float nuit = mix(0.42, mix(0.56, 0.84, haut), devant) + 0.5 * dessus;
        float clair = mix(0.8, mix(0.9, 0.985, haut), devant) + 0.18 * dessus;
        outgoingLight = min(dessin * mix(vec3(0.95, 0.985, 1.0) * nuit, vec3(clair), jour), vec3(0.985)) * (1.0 - uEtat.y);
        if (sorte == 2) outgoingLight = mix(outgoingLight, mix(uCyan * 1.5, uCyanJour * 1.1, jour), uEtat.z);`,
    });
  /** Le bord d'un papier : quatre baguettes à peine plus épaisses que lui. `coupe` : le côté où un nom passe d'une part à l'autre, presque sans bord. */
  const cadre = (l: number, h: number, x: number, e: number, prof: number, coupe = 0) => [
    ...[-1, 1].map((c) => {
      const f = c === coupe ? 0.004 : e;
      return piece(new BoxGeometry(f, h, prof).translate(x + (c * (l - f)) / 2, h / 2, 0), 2);
    }),
    ...[e / 2, h - e / 2].map((y) => piece(new BoxGeometry(l, e, prof).translate(x, y, 0), 2)),
  ];
  /** Une feuille seule. Origine : le milieu de son bord bas. */
  const feuille = (n: number) => {
    const etat = new Vector4(0, 0, 0, 0);
    const vers = new Vector2();
    const g = mergeGeometries([
      uni(piece(new BoxGeometry(LF, HF, 0.006).translate(0, HF / 2, 0), 0), n),
      viser(piece(new PlaneGeometry(LF - 0.012, HF - 0.012).translate(0, HF / 2, 0.0045), 0), n),
      ...cadre(LF, HF, 0, 0.012, 0.009).map((c) => uni(c, n)),
    ])!;
    const m = new Mesh(g, papier(vers, etat, new Vector4()));
    m.castShadow = true;
    return { m, etat, vers };
  };
  const reclamee = feuille(PIECE);
  const message = feuille(MESSAGE);
  /* La réponse prête, dans son propre groupe : elle suit la part qui l'emporte. */
  const reponse = feuille(REPONSE);
  reponse.etat.x = 1;
  const portee = new Group();
  portee.add(reponse.m);
  groupe.add(portiques, ...battants, lumiere, bandeau, nappe, rails, plateaux, sillages, reclamee.m, message.m);

  interface Part {
    dossier: number;
    /** 0 : payée par le financeur. 1 : par l'entreprise. */
    cote: 0 | 1;
    /** Largeur, et écart entre son milieu et celui du dossier, en mètres. */
    large: number;
    ecart: number;
    seule: boolean;
    maille: Mesh;
    /** Lue, ternie, bord allumé, date allumée. */
    etat: Vector4;
  }
  const parts: Part[] = [];
  const series = [portiques, rails, plateaux, sillages];
  for (const m of [...series, nappe]) m.frustumCulled = false;

  const pellicule = creerFilm(FIN);
  const horloge = creerHorloge();
  let d: Voies | null = null;
  let source = "";
  let arrivee = 0;

  /** Où la date limite est écrite sur la page d'un dossier, en points : en bas, ou debout le long d'une part étroite. */
  const dateDe = (q: Dossier) => {
    const l = (q.parts[0] / 100) * TL;
    return l < TL / 2 ? [l * 0.62, 40, l * 0.96, TH - 40] : [26, 318, 290, 388];
  };

  /** Une part par payeur : la largeur du papier suit la somme. */
  function batir(d: Voies) {
    d.dossiers.forEach((q, i) => {
      for (const cote of [0, 1] as const) {
        const part = q.parts[cote] / 100;
        if (!part) continue;
        const seule = part === 1;
        const debut = cote && !seule ? q.parts[0] / 100 : 0;
        const large = part * L;
        const ecart = (debut + part / 2 - 0.5) * L;
        const etat = new Vector4(0, 0, 0, 0);
        const [cx, cy] = [((LU + i) % 4) * TL, Math.floor((LU + i) / 4) * TH];
        const vers = new Vector2((cx - (i % 4) * TL) / PLANCHE, (Math.floor(i / 4) * TH - cy) / PLANCHE);
        const [mx0, my0, mx1, my1] = dateDe(q);
        const marque = new Vector4((cx + mx0) / PLANCHE, 1 - (cy + my1) / PLANCHE, (cx + mx1) / PLANCHE, 1 - (cy + my0) / PLANCHE);
        const g = mergeGeometries([
          uni(piece(new BoxGeometry(large, H, E).translate(ecart, H / 2, 0), 0), i),
          viser(piece(new PlaneGeometry(large, H).translate(ecart, H / 2, E / 2 + 0.002), 0), i, debut * TL, (debut + part) * TL),
          ...cadre(large, H, ecart, cote && !seule ? 0.017 : 0.014, E + 0.008, q.parts[0] && q.parts[0] < q.parts[1] ? (cote ? -1 : 1) : 0).map((c) => uni(c, i)),
          /* L'onglet reste sur la part du financeur. */
          ...(cote && !seule ? [] : [uni(piece(new BoxGeometry(0.18, 0.036, 0.012).translate(ecart + large / 2 - 0.14, H + 0.018, -0.004), 1), i)]),
        ])!;
        const maille = new Mesh(g, papier(vers, etat, marque));
        maille.castShadow = true;
        parts.push({ dossier: i, cote, large, ecart, seule, maille, etat });
        groupe.add(maille);
      }
    });
    groupe.add(portee);
  }

  function ecrire(d: Voies) {
    const { c, texture } = planche;
    const f = police();
    const ENCRE = "#12181d";
    c.fillStyle = "#fbfcfc";
    c.fillRect(0, 0, PLANCHE, PLANCHE);
    /** Écrit sans jamais dépasser `large`. */
    const texte = (t: string, x: number, y: number, corps: number, graisse: number, large: number, alignement: CanvasTextAlign = "left") => {
      c.textAlign = alignement;
      c.font = `${graisse} ${corps}px ${f}`;
      const l = c.measureText(t).width;
      if (l > large) c.font = `${graisse} ${(corps * large) / l}px ${f}`;
      c.fillText(t, x, y);
    };
    const dansCase = (n: number, dessiner: () => void) => {
      c.save();
      c.translate((n % 4) * TL, Math.floor(n / 4) * TH);
      dessiner();
      c.restore();
    };
    const lignes = (y0: number, large: number, n: number) => {
      c.fillStyle = "#a9b4bb";
      for (let k = 0; k < n; k++) {
        c.fillRect(36, y0 + k * 40, large * (0.34 + 0.22 * Math.abs(Math.sin(k * 2.3 + 1))), 9);
        c.fillRect(large - 46 - 14 * (k % 2), y0 + k * 40, 58, 9);
      }
    };
    d.dossiers.forEach((q, i) => {
      const partage = q.parts[0] > 0 && q.parts[1] > 0;
      /* La part la plus large porte le nom. L'autre n'a la place que de sa somme, écrite de bas en haut. */
      const forte = q.parts[0] >= q.parts[1] ? 0 : 1;
      const large = (q.parts[forte] / 100) * TL;
      const x = partage && forte ? TL - large : 0;
      const tete = (x: number, large: number) => {
        c.fillStyle = ENCRE;
        texte(q.nom, x + 34, 94, 88, 640, large - 64);
        c.fillRect(x + 36, 122, large - 72, 5);
      };
      dansCase(i, () => {
        tete(0, forte ? TL : large);
        lignes(166, TL - 30, 6);
      });
      dansCase(LU + i, () => {
        tete(x, large);
        c.fillStyle = "#34424a";
        texte(q.payeurs[forte], x + 36, 184, 46, 560, large - 66);
        c.fillStyle = ENCRE;
        texte(q.montants[forte], x + 34, 290, 92, 660, large - 62);
        if (q.limite && !forte) texte(q.limite, 40, 372, 54, 640, 240);
        if (!partage) return;
        const reste = TL - large;
        const date = q.limite && forte ? 0.79 : 0;
        const corps = Math.min(reste * (date ? 0.46 : 0.72), 88);
        c.translate((forte ? 0 : large) + reste * (date ? 0.36 : 0.5), TH / 2);
        c.rotate(-Math.PI / 2);
        texte(q.montants[forte ? 0 : 1], 0, corps * 0.35, corps, 660, TH - 56, "center");
        if (date) texte(q.limite!, 0, reste * (date - 0.36) + 17, 54, 640, TH - 100, "center");
      });
    });
    dansCase(MOTS, () => {
      c.fillStyle = "#000";
      d.voies.forEach((mot, k) => texte(mot, TL / 2, k * BANDE + 92, 92, 600, TL - 16, "center"));
    });
    const seule = (n: number, titre: string) =>
      dansCase(n, () => {
        c.fillStyle = ENCRE;
        /* Un titre long tient sur deux lignes, coupées au plus près du milieu. */
        const mots = titre.split(" ");
        let coupe = mots.length;
        if (titre.length > 14) {
          let mieux = titre.length;
          for (let k = 1; k < mots.length; k++) {
            const ecart = Math.abs(2 * mots.slice(0, k).join(" ").length - titre.length);
            if (ecart < mieux) [mieux, coupe] = [ecart, k];
          }
        }
        const suite = mots.slice(coupe).join(" ");
        texte(mots.slice(0, coupe).join(" "), 34, 88, 74, 640, TL - 68);
        if (suite) texte(suite, 34, 164, 74, 640, TL - 68);
        const y = suite ? 192 : 116;
        c.fillRect(36, y, TL - 72, 5);
        lignes(y + 40, TL - 30, suite ? 4 : 6);
      });
    seule(PIECE, d.dossiers.find((q) => q.reclame)?.reclame ?? "");
    d.lettres.forEach((t, k) => seule(REPONSE + k, t));
    seule(MESSAGE, d.arrivee);
    texture.needsUpdate = true;
  }

  function charger(texte: string) {
    if (texte === source) return;
    source = texte;
    d = JSON.parse(texte) as Voies;
    if (!parts.length) batir(d);
    pellicule.recommencer();
    arrivee = 0;
    ecrire(d);
  }

  const entre = (t: number, t0: number, duree: number) => doux(borne((t - t0) / duree));
  /** Le début d'un moment du film. */
  const debut = (etape: number) => FIN[etape - 1]!;

  /**
   * La place de chaque part. `lendemain` : la porte est passée. `parti` : la caméra a dépassé le dossier de la fourche.
   * Une part qui a franchi sa porte est dans le jour : elle se retrouve de l'autre côté, à sa place.
   */
  function situer(t: Float32Array, film: number, g: number, a: number, choix: number, lendemain: boolean, parti: boolean) {
    const m = d!.moments_cles;
    let changes = 0;
    let coupes = 0;
    for (let k = 0; k < parts.length; k++) {
      const p = parts[k]!;
      const i = p.dossier;
      const place = PLACE[p.cote][i]!;
      const q = d!.dossiers[i]!;
      const coupee = !p.seule && p.cote === 1;
      const file = entre(film, PART(i), 1.5);
      const rang = FILE[q.juste ? p.cote : 0][i]!;
      let s = va(VRAC_S[i]!, rang, (film - PART(i)) / 1.5);
      /* Déjà bien rangé, un dossier prend ses voies dès la fourche : s'il a deux payeurs, il s'y sépare. */
      let c = q.juste && p.cote ? 1 : -1;
      /* Écart entre les deux parts d'un dossier. Seule sur sa voie, une part se recentre. */
      let dx = q.juste ? (place - p.ecart) * entre(film, PART(i) + 0.55, 0.95) : 0;
      let lacet = VRAC_T[i]! * (1 - file);
      let bascule = 0;
      let seule = 1;
      if (q.change) {
        const passe = entre(film, debut(m.change) + 0.95 + 0.5 * changes++, 1.25);
        c = 2 * passe - 1;
        dx = place * passe;
        lacet -= Math.sin(Math.PI * passe) * 14;
        seule = passe;
      }
      if (q.fourche) {
        const vient = entre(film, debut(m.fourche) + 0.05, 1);
        c = vient - 1;
        s += (PRET[0][i]! - rang) * vient;
      } else {
        /* Les rangs se resserrent quand un dossier quitte la file. Une part coupée prend ses aises, les autres avancent d'un pas à la fin. */
        s += (SERRE[coupee && !q.juste ? 0 : p.cote][i]! - rang) * (q.change ? seule : entre(film, debut(m.change) + 1.35 + 0.12 * i, 1.1));
        const avance = p.seule || p.cote ? entre(film, FIN[5]! + 0.05 + (i % 3) * 0.08, 0.95) : entre(film, debut(m.partage) + 1.1 + 0.35 * coupes, 0.8);
        s += (PRET[p.cote][i]! - SERRE[p.cote][i]!) * avance;
      }
      if (q.juste) lacet += (p.cote ? -6 : 6) * Math.sin(Math.PI * entre(film, PART(i) + 0.4, 1.1));
      else if (coupee) {
        const t0 = q.fourche ? debut(m.fourche) + 1.15 : debut(m.partage) + 0.55 + 0.35 * coupes++;
        dx = COUPE * entre(film, t0, 0.55);
        if (!q.fourche) {
          const passe = entre(film, t0 + 0.4, 1.15);
          c = 2 * passe - 1;
          s += (SERRE[1][i]! - SERRE[0][i]!) * passe;
          dx += (place - p.ecart - dx) * passe;
          lacet -= Math.sin(Math.PI * passe) * 12;
        }
      } else if (!p.seule && !q.fourche) dx = (place - p.ecart) * entre(film, debut(m.partage) + 1.1 + 0.35 * coupes, 0.8);
      /* Seul l'accord du financeur peut tomber : la part de l'entreprise ne bouge pas. */
      if (q.limite && !p.cote) bascule = 21 * entre(film, debut(m.limite) + 0.15, 0.7) * (1 - entre(film, debut(m.limite) + 1.45, 0.6));

      /* La décision prise, les cinq partent, chacun par sa porte. */
      if (!q.fourche) {
        const part = (g - 0.24 - 0.07 * (PRET[1][1]! - s)) / 0.6;
        dx = va(dx, -p.ecart, part * 1.8);
        s = va(s, 63, part);
      } else if (choix === 0) {
        /* Demander : rien ne part. Le dossier se referme et se range de côté, sa question avec lui. */
        if (coupee) dx *= 1 - entre(g, 0.12, 0.3);
        const cote = entre(g, 0.55, 0.42);
        dx += 0.96 * cote;
        s += 2 * cote;
      } else if (!coupee || choix === 2) {
        const part = borne((g - (coupee ? 0.52 : 0.46)) / 0.48);
        c = (coupee ? 1 : -1) * doux(borne(part * 1.7));
        dx = va(dx, -p.ecart, part * 1.7);
        s = va(s, 63, part);
      }
      const dehors = s > PORTE_1 - 0.2 || (!!q.fourche && parti) || lendemain;
      if (dehors) {
        s = LENDEMAIN[p.cote][i]!;
        c = p.cote ? 1 : -1;
        dx = place - p.ecart;
        lacet = bascule = 0;
        if (q.fourche && !coupee) {
          /* La facture part rejoindre les autres, si ce n'est déjà fait. */
          const rejoint = choix === 0 ? borne((a - 0.58) / 0.42) : 1;
          c = va(0, -1, rejoint);
          s = va(s, REJOINT, rejoint);
          dx *= doux(rejoint);
        } else if (q.fourche) {
          /* Ces heures n'ont pas été suivies : la part se couche, elle ne se facture pas. */
          const revient = choix === 2 ? borne((a - 0.36) / 0.34) : 1;
          c = va(1, 0, revient);
          s = va(REJOINT, s, revient);
          dx = va(-p.ecart, COUPE, revient);
          bascule = 88 * entre(a, choix === 2 ? 0.64 : 0.42, 0.3);
        }
      }
      const o = k * CHAMPS;
      t[o] = c * V * voie(s) + dx + VRAC_X[i]! * (1 - file);
      t[o + 1] = dehors ? s + JOUR : s;
      t[o + 2] = lacet * RAD - c * Math.atan(V * pente(s)) * 0.62 * file;
      t[o + 3] = bascule * RAD;
      t[o + 4] = dehors ? 1 : 0;
    }
  }

  const M = new Matrix4();
  const taille = new Vector3();
  const ici = new Float32Array(NP * CHAMPS);
  const avant = new Float32Array(NP * CHAMPS);

  function placer(x: number, etat: Etat, temps: number, page: DOMStringMap, fige: boolean): number | null {
    const s0 = etat.s;
    const dt = horloge(temps);
    const lendemain = s0 > PORTE_1 + 0.2;
    /* Le premier écran montre la fin de la lecture : cinq dossiers prêts, un à la fourche. */
    const film = lendemain ? FIN.at(-1)! : pellicule.avancer(dt, etat.lettre > 0.02 || etat.rangement > 0.5 ? FIN.length - 1 : Number(page.etape), fige || etat.rangement === 1);
    if (page.arrive === undefined) arrivee = 0;
    else if (fige) arrivee = 1;
    else if (lendemain && etat.voile < 0.45) arrivee = Math.min(1, arrivee + dt / 3);
    const choix = Number(page.choix ?? 0) % 3;
    const g = lendemain ? 1 : borne(etat.lettre - 1);
    const parti = s0 > PORTE_1 - 1.6;
    const ouvert = entre(g, 0.55, 0.45);
    const m = d!.moments_cles;
    let coupes = 0;
    groupe.position.x = x;
    for (const i of series) i.count = 0;

    situer(ici, film, g, arrivee, choix, lendemain, parti);
    /* Un instant plus tôt : la différence donne l'allure, donc le sillage. */
    situer(avant, Math.max(0, film - 0.05), Math.max(0, g - 0.02), Math.max(0, arrivee - 0.02), choix, lendemain, parti);
    axe.value.set(x, ouvert, 0, 0);

    for (let k = 0; k < parts.length; k++) {
      const p = parts[k]!;
      const { maille, etat: e, dossier: i } = p;
      const q = d!.dossiers[i]!;
      const o = k * CHAMPS;
      const px = ici[o]!;
      const ps = ici[o + 1]!;
      const lacet = ici[o + 2]!;
      const bascule = ici[o + 3]!;
      const dehors = ici[o + 4] === 1;
      maille.position.set(px, PLATEAU, -ps);
      maille.rotation.set(-bascule, lacet, 0, "YXZ");
      maille.visible = !dehors || ouvert > 0;

      /* Lu : le bord s'allume un instant, le payeur et la somme apparaissent. */
      const rang = p.seule || q.fourche || q.juste ? 0 : 0.35 * (p.cote ? coupes++ : coupes);
      const quand = q.fourche ? debut(m.fourche) + 0.6 : q.change ? debut(m.change) + 0.1 : q.juste ? debut(m.change) + 0.3 + i * 0.12 : debut(m.partage) + 0.1 + rang;
      const pouls = Math.sin(Math.PI * borne((film - quand) / 0.75));
      /* Le payeur et la somme d'un brouillon juste se lisent dès qu'il est rangé. */
      const ecrit = q.juste ? PART(i) + 0.75 : quand + 0.2;
      e.x = lisse(ecrit, ecrit + 0.25, film);
      e.y = 0;
      e.z = dehors ? 0 : pouls;
      /* La part de l'entreprise traverse devant les autres : son bord allumé la fait suivre des yeux. */
      if (!p.seule && p.cote && !q.fourche && !q.juste && !dehors) e.z = Math.max(pouls, entre(film, quand + 0.3, 0.3) * (1 - entre(film, quand + 1.65, 0.35)));
      e.w = q.limite && !p.cote ? entre(film, debut(m.limite) + 0.1, 0.35) * (1 - entre(film, debut(m.limite + 1), 0.6)) : 0;
      if (q.fourche && p.cote) {
        /* La part sans payeur garde son bord allumé tant que la question reste. */
        if (dehors) {
          const leve = entre(arrivee, 0.45, 0.25);
          e.z = 1 - leve;
          e.y = 0.12 * leve;
        } else e.z = Math.max(pouls, entre(film, debut(m.fourche) + 1.1, 0.4)) * (choix ? 1 - 0.75 * entre(g, 0.45, 0.3) : 1);
      }

      /* Son plateau, son ombre, puis son sillage. */
      const mx = px + Math.cos(lacet) * p.ecart;
      const ms = ps + Math.sin(lacet) * p.ecart;
      M.makeRotationY(lacet).setPosition(mx, 0, -ms);
      M.scale(taille.set(p.large, 1, 1));
      if (maille.visible) plateaux.setMatrixAt(plateaux.count++, M);
      ombres[k]!.set(mx, ms, p.large / 2, dehors ? 0 : 0.85);
      const vx = px - avant[o]!;
      const vs = ps - avant[o + 1]!;
      const vif = Math.hypot(vx, vs);
      if (maille.visible && vif > 0.006 && vif < 0.8) {
        M.makeRotationY(Math.atan2(-vx, vs)).setPosition(mx, 0, -ms);
        M.scale(taille.set(Math.min(0.3, p.large * 0.7), 1, Math.min(1.3, vif * 9)));
        sillages.setMatrixAt(sillages.count++, M);
      }

      if (q.limite && !p.cote) {
        /* La pièce réclamée sort de son dossier, et l'accord se redresse. */
        const sort = entre(film, debut(m.limite) + 0.85, 0.75) * (1 - entre(film, debut(m.limite + 1), 0.7));
        const y = 0.16 + 0.36 * sort;
        reclamee.m.visible = sort > 0.001 && !dehors;
        reclamee.m.position.set(px + p.ecart + 0.06, PLATEAU + y * Math.cos(bascule), -ps - y * Math.sin(bascule) - 0.03);
        reclamee.m.rotation.set(-bascule, lacet, 0, "YXZ");
        reclamee.etat.z = Math.sin(Math.PI * borne((film - debut(m.limite) - 0.9) / 1.5));
      }
      if (q.fourche && p.cote === (choix === 2 ? 1 : 0)) {
        /* La réponse prête monte du dossier et part avec lui. */
        const monte = entre(g, 0.1, 0.32);
        reponse.m.visible = monte > 0.001 && !dehors;
        portee.position.set(px + (choix ? p.ecart : 0), PLATEAU + va(H - HF - 0.02, H - 0.05, monte), -ps - 0.03);
        portee.rotation.y = lacet;
        const n = REPONSE + choix;
        reponse.vers.set(((n % 4) - (REPONSE % 4)) / 4, ((Math.floor(REPONSE / 4) - Math.floor(n / 4)) * TH) / PLANCHE);
        reponse.etat.z = Math.sin(Math.PI * borne((g - 0.12) / 0.4));
      }
    }

    battants.forEach((b, k) => {
      b.rotation.y = (k ? -1 : 1) * 88 * RAD * ouvert;
      b.visible = !lendemain;
    });
    lumiere.visible = bandeau.visible = nappe.visible = !lendemain;
    nappe.position.set(0, 0.012, -(PORTIQUE + 0.1 - 4.5));
    if (s0 < PORTIQUE + 0.4) {
      portiques.setMatrixAt(portiques.count++, M.makeTranslation(0, 0, -PORTIQUE));
      rails.setMatrixAt(rails.count++, M.makeTranslation(0, 0, 0));
    }
    if (ouvert > 0) {
      portiques.setMatrixAt(portiques.count++, M.makeTranslation(0, 0, -PORTIQUE - JOUR));
      rails.setMatrixAt(rails.count++, M.makeTranslation(0, 0, -JOUR));
    }

    /* Le lendemain, le message vient du visiteur et se pose à la fourche. */
    const pose = doux(borne(arrivee / 0.45));
    message.m.visible = lendemain && arrivee > 0;
    message.m.position.set(va(0.5, -0.02, pose), va(0.9, 0.012, pose), -va(s0 + 1.4, POINTE + 0.95 + JOUR, pose));
    message.m.rotation.set(-7 * RAD, va(-24, 0, pose) * RAD, 0, "YXZ");
    message.etat.z = Math.sin(Math.PI * borne((arrivee - 0.28) / 0.4));

    for (const i of series) i.instanceMatrix.needsUpdate = true;
    if (s0 < PORTE_1) partages.uPasse.value.set(0.16 + 0.84 * ouvert, 1);
    return null;
  }

  return { groupe, charger, placer, libre: 24 };
}
