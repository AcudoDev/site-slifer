import { AdditiveBlending, BoxGeometry, DynamicDrawUsage, Group, InstancedBufferAttribute, Matrix4, Mesh, NoColorSpace, PlaneGeometry, Vector4 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { matiere, partages, piece, PORTE_1 } from "../matieres";
import { allume, borne, bref, CASE, creerFilm, creerHorloge, doux, HAUT, instances, papierClair, police, RAD, toile, va, type Donnees, type Scene } from "../scene";
import type { Etat } from "../vues";

/*
  Le devis incomplet : douze cadres debout, en enfilade devant la porte du hall clair, un par point que la compagnie demande. Un point
  rempli, et son panneau descend dans le sol : le jour avance d'un cadre vers le visiteur. Quatre restent fermés, un reste à moitié. Le
  jeudi, le client a répondu, et trois tarifs passent au-dessus des trois panneaux qui dépassent encore : ce qui reste à confirmer.
*/

interface Cadre {
  n: number;
  mot: string;
  /** L'étape où il s'ouvre. Pour un point vide, celle où son manque s'allume. */
  des?: number;
  etat?: "vide" | "suspens";
  /** Ouvert, mais à compléter : le haut du panneau dépasse encore du sol. */
  completer?: boolean;
  /** Encore fermé le jeudi : un point à confirmer. Trois au plus, les autres panneaux sont alors descendus. */
  reserve?: boolean;
}
interface Devis extends Donnees {
  cadres: Cadre[];
  /** Les trois compagnies, dans l'ordre où leurs tarifs arrivent. */
  tarifs: { de: string; prix: string; vol: string }[];
}

const N = 12;
/** Les sept premiers s'ouvrent dans la nuit. Le suivant reste en suspens, puis quatre attendent. */
const FAITS = 7;
const ATTENTES = N - FAITS;
/** Un cadre, en mètres : largeur et hauteur, épaisseur du montant, profondeur. */
const L = 1.62;
const H = 2.24;
const E = 0.07;
const PROF = 0.17;
const JOUR_L = L - 2 * E;
const JOUR_H = H - E;
/** Du plus proche de la porte au plus proche du visiteur. */
const PLACE = Array.from({ length: N }, (_, i) => (i < FAITS ? PORTE_1 - 0.34 - i * 0.7 : 50.55 + (N - 1 - i)));
/** Le jeudi, la même enfilade dans le hall clair, les réserves au plus près du visiteur. */
const jeudi = (rang: number) => 71.7 - rang * 0.46;
/** Ce jour-là, les panneaux des réserves sont baissés en escalier : chaque mot se lit au-dessus du précédent. */
const MARCHES = [0.34, 0.54, 0.74];
/** Désordre des cadres avant l'alignement : écart en largeur, puis rotation en degrés. */
const VRAC = [0, 0.12, -0.16, 0.2, -0.1, 0.17, -0.2, 0.09, -0.15, 0.24, -0.2, 0.16];
const TOURNE = [0, 4, -5, 3, 6, -4, 5, -6, 4, -7, 6, -5];

/** Fin de chaque étape du film, en secondes : arrivée, quatre points, trois, deux manques, deux autres, le point en suspens. */
const FIN = [0, 2.6, 4.2, 5.6, 6.4, 7.6];

/** La planche : un panneau par place, quatre par ligne, trois lignes. */
const DESSIN = 2048;
const DESSIN_H = 2304;
const MOT = 512;
const MOT_H = 768;

export default function creer(leger: boolean): Scene {
  const groupe = new Group();
  /* x : l'axe de la ligne. y : jusqu'où le jour est arrivé. z : ce qui passe au-dessus du panneau à moitié ouvert. w : où ce jour-là s'arrête. */
  const fil = { value: new Vector4(0, PORTE_1, 0, PORTE_1) };
  const lumiere = /* glsl */ `
    uniform vec4 uFil;
    float jourVenu(vec3 p) {
      float s = -p.z;
      float plein = smoothstep(uFil.y - 0.03, uFil.y + 0.03, s);
      float haut = uFil.z * smoothstep(uFil.w - 0.03, uFil.w + 0.03, s) * smoothstep(0.95, 1.2, p.y);
      return max(plein, haut) * clamp(0.62 + (s - 51.0) * 0.045, 0.0, 1.0);
    }`;

  const cadres = instances(
    mergeGeometries([
      ...[-1, 1].map((c) => piece(new BoxGeometry(E, H, PROF).translate((c * (L - E)) / 2, H / 2, 0), 0)),
      piece(new BoxGeometry(L - 2 * E, E, PROF).translate(0, H - E / 2, 0), 0),
    ])!,
    matiere({
      teintes: [["#ffffff", "#ffffff"]],
      rugosite: 0.7,
      reflets: 0.3,
      uniformes: { uFil: fil },
      entete: lumiere,
      fin: /* glsl */ `
        float cote = vMonde.x > uFil.x ? 1.0 : -1.0;
        /* Les faces tournées vers le passage prennent le jour, celle qui nous regarde reste à contre-jour. */
        float dedans = max(max(0.0, -debout.x * cote), max(0.0, -debout.y));
        float face = max(0.0, debout.z);
        float venu = jourVenu(vMonde - vec3(0.0, 0.0, 0.03));
        float ton = mix(0.055, mix(mix(0.13, 0.27, venu), mix(0.05, 0.94, venu), dedans), max(face, dedans));
        float rang = clamp((-vMonde.z - 66.0) / 6.0, 0.0, 1.0);
        float clair = mix(mix(0.5, 0.84, rang), mix(0.86, 0.99, rang), dedans);
        outgoingLight = mix(vec3(0.92, 0.975, 1.0) * ton, vec3(0.97, 0.99, 1.0) * mix(0.74, clair, max(face, dedans)), jour);`,
    }),
    N,
  );

  /* Le panneau : une feuille de papier dans son cadre. Il descend dans le sol, et le jour le traverse quand il arrive derrière lui. */
  const planche = toile(DESSIN, DESSIN_H, leger ? 0.5 : 1);
  planche.texture.colorSpace = NoColorSpace;
  const formePanneau = piece(new BoxGeometry(JOUR_L, JOUR_H, 0.03).translate(0, JOUR_H / 2, 0), 0);
  const uv = formePanneau.attributes.uv!;
  /* Seule la face qui regarde le visiteur porte un mot, en haut à gauche. Le reste vise un point blanc de la planche. */
  const position = formePanneau.attributes.position!;
  const normale = formePanneau.attributes.normal!;
  for (let k = 0; k < uv.count; k++) {
    const devant = normale.getZ(k) > 0.5;
    uv.setXY(k, devant ? (position.getX(k) + JOUR_L / 2) / JOUR_L / 4 : 0.249, devant ? 1 - (((JOUR_H - position.getY(k)) / JOUR_L) * MOT) / DESSIN_H : 0.999);
  }
  const panneaux = instances(
    formePanneau,
    matiere({
      teintes: [["#ffffff", "#ffffff"]],
      rugosite: 0.9,
      reflets: 0,
      carte: planche.texture,
      planche: true,
      fin: /* glsl */ `
        if (vMonde.y < 0.012) discard;
        float encre = texture2D(map, vMapUv).r * step(0.5, debout.z);
        float lueur = vPale > 1.0 ? (vPale - 1.0) * smoothstep(0.85, 1.25, vMonde.y) : vPale;
        float papier = mix(0.2 + 0.055 * vMonde.y, 0.88, lueur) * mix(0.75, 1.0, debout.z);
        /* Dans le hall clair, le panneau le plus proche est le plus clair : les trois marches se distinguent. */
        papier = mix(papier, 0.8 + 0.14 * clamp(vPale, 0.0, 1.0), jour);
        outgoingLight = vec3(0.94, 0.98, 1.0) * papier * (1.0 - encre * 0.95);`,
    }),
    N,
  );
  panneaux.castShadow = false;
  const cases = new InstancedBufferAttribute(new Float32Array(N * 3), 3).setUsage(DynamicDrawUsage);
  formePanneau.setAttribute("iCase", cases);

  /* Le jour au sol, entre les cadres ouverts. */
  const longueur = 11;
  const nappe = new Mesh(
    piece(new PlaneGeometry(4.4, longueur).rotateX(-Math.PI / 2), 0),
    matiere({
      teintes: [["#ffffff", "#ffffff"]],
      rugosite: 1,
      reflets: 0,
      uniformes: { uFil: fil },
      entete: lumiere,
      fin: /* glsl */ `
        float large = abs(vMonde.x - uFil.x);
        float bande = (1.0 - smoothstep(0.66, 0.78, large)) * 0.8 + (1.0 - smoothstep(0.6, 2.1, large)) * 0.2;
        diffuseColor.a = 1.0;
        outgoingLight = vec3(0.8, 0.86, 0.9) * bande * jourVenu(vec3(vMonde.x, 0.0, vMonde.z)) * (1.0 - jour);`,
    }),
  );
  /* Un voile de jour dans chaque cadre ouvert : de biais, un cadre ouvert se voit de loin. */
  const voiles = instances(
    piece(new PlaneGeometry(JOUR_L, JOUR_H).translate(0, JOUR_H / 2, 0), 0),
    matiere({
      teintes: [["#ffffff", "#ffffff"]],
      rugosite: 1,
      reflets: 0,
      uniformes: { uFil: fil },
      entete: lumiere,
      fin: /* glsl */ `
        outgoingLight = vec3(0.86, 0.95, 1.0) * jourVenu(vMonde) * (0.13 - 0.03 * vMonde.y) * (1.0 - jour);`,
    }),
    N,
  );
  for (const m of [nappe, voiles]) {
    m.material.transparent = true;
    m.material.blending = AdditiveBlending;
    m.material.depthWrite = false;
    m.castShadow = m.receiveShadow = false;
  }

  /* Le mur se referme autour du premier cadre : le jour ne passe que par l'enfilade. */
  const bouchon = new Mesh(
    mergeGeometries([
      ...[-1, 1].map((c) => piece(new BoxGeometry(0.4, 2.6, 0.1).translate(c * (L / 2 + 0.215), 1.3, 0), 0)),
      piece(new BoxGeometry(L + 0.1, 0.4, 0.1).translate(0, H + 0.215, 0), 0),
    ])!,
    matiere({ teintes: "uMurs", rugosite: 0.7, reflets: 0.4 }),
  );

  /* La tranche : un filet de lumière sur le bord intérieur du cadre. */
  const e = 0.016;
  const filet = () =>
    mergeGeometries([
      ...[-1, 1].map((c) => piece(new BoxGeometry(e, JOUR_H, e).translate(c * (JOUR_L / 2 + e / 2), JOUR_H / 2, PROF / 2), 0)),
      piece(new BoxGeometry(JOUR_L + 2 * e, e, e).translate(0, JOUR_H + e / 2, PROF / 2), 0),
    ])!;
  const lus = instances(filet(), allume(), 4);
  const forces = Array.from({ length: ATTENTES }, () => ({ value: 0 }));
  const attentes = forces.map((f) => new Mesh(filet(), allume(f)));
  /* Le vol, la surface et l'occupation : un trait en travers du passage, au ras du sol, tant que le client n'a pas précisé. */
  const traits = Array.from({ length: 3 }, () => new Mesh(piece(new BoxGeometry(JOUR_L, 0.012, 0.036), 0), allume({ value: 0.55 })));

  /* Les trois tarifs indicatifs, un par compagnie, qui arrivent pour le jeudi. */
  const papiers = Array.from({ length: 3 }, () => toile(CASE, HAUT * 1.5, leger ? 0.5 : 0.75));
  const feuille = piece(new PlaneGeometry(0.42, (0.42 * HAUT * 1.5) / CASE).translate(0, (0.21 * HAUT * 1.5) / CASE, 0), 0);
  const tarifs = papiers.map((p) => new Mesh(feuille, papierClair(p.texture)));
  for (const t of tarifs) t.castShadow = true;
  groupe.add(cadres, panneaux, nappe, voiles, bouchon, lus, ...attentes, ...traits, ...tarifs);
  groupe.traverse((m) => (m.frustumCulled = false));

  const M = new Matrix4();
  const pellicule = creerFilm(FIN);
  const horloge = creerHorloge();
  const ouvert = new Float32Array(N);
  const place = new Float32Array(N);
  /** La place de chaque cadre le jeudi, comptée depuis le fond. */
  let rangs: number[] = [];
  let d: Devis | null = null;
  let source = "";
  let arrivee = 0;

  function ecrire() {
    const { c, texture } = planche;
    c.fillStyle = "#000";
    c.fillRect(0, 0, DESSIN, DESSIN_H);
    c.fillStyle = "#f00";
    d!.cadres.forEach((q, i) => {
      const x = (i % 4) * MOT + 20;
      const y = Math.floor(i / 4) * MOT_H;
      c.font = `680 104px ${police()}`;
      c.fillText(String(q.n), x, y + 104);
      c.font = `600 46px ${police()}`;
      c.font = `600 ${Math.min(46, (46 * 470) / c.measureText(q.mot).width)}px ${police()}`;
      c.fillText(q.mot, x + 2, y + 162);
    });
    texture.needsUpdate = true;
    papiers.forEach(({ c, texture }, k) => {
      const { de, prix, vol } = d!.tarifs[k]!;
      const ecrire = (mot: string, y: number, taille: number, graisse: number) => {
        c.font = `${graisse} ${taille}px ${police()}`;
        c.font = `${graisse} ${Math.min(taille, (taille * 440) / c.measureText(mot).width)}px ${police()}`;
        c.fillText(mot, 36, y);
      };
      c.fillStyle = "#fbfcfc";
      c.fillRect(0, 0, CASE, HAUT * 1.5);
      c.fillStyle = "#12181d";
      ecrire(de, 104, 78, 560);
      c.fillRect(36, 138, 440, 5);
      ecrire(prix, 290, 132, 700);
      ecrire(vol, 390, 60, 560);
      c.fillStyle = "#9aa6ae";
      for (let l = 0; l < 4; l++) c.fillRect(36, 450 + l * 40, 440 - 70 * ((l * 2 + k) % 3), 9);
      texture.needsUpdate = true;
    });
  }

  function charger(texte: string) {
    if (texte === source) return;
    source = texte;
    d = JSON.parse(texte) as Devis;
    const ordre = [...d.cadres].sort((a, b) => Number(!!a.reserve) - Number(!!b.reserve));
    rangs = d.cadres.map((q) => ordre.indexOf(q));
    pellicule.recommencer();
    arrivee = 0;
    ecrire();
  }

  function placer(x: number, etat: Etat, temps: number, page: DOMStringMap, fige: boolean): number | null {
    const s0 = etat.s;
    const dt = horloge(temps);
    const apres = s0 >= PORTE_1 + 0.8 && etat.lettre < 0.5;
    const film = pellicule.avancer(dt, etat.lettre > 0.02 ? FIN.length - 1 : Number(page.etape), fige || etat.rangement === 1);
    if (page.arrive === undefined) arrivee = 0;
    else if (fige) arrivee = 1;
    else if (apres && etat.voile < 0.45) arrivee = Math.min(1, arrivee + dt / 2.6);
    /* La porte passée, l'enfilade est derrière le visiteur. Elle l'attend plus loin, le jeudi. */
    groupe.visible = apres || s0 < PORTE_1 + 2.2;
    if (!groupe.visible) return null;

    const range = borne(etat.rangement);
    const depuis = (n: number) => film - FIN[n]!;
    const fait = (n: number, retard: number, duree: number, tour = 0) =>
      Math.max(doux(borne((depuis(n) - retard) / duree)), doux(borne(range * 1.7 - 0.35 - tour * 0.35)));
    const choix = Number(page.choix ?? 0) % 3;
    const g = apres ? 0 : borne(etat.lettre - 1);
    const effet = doux(borne(g / 0.85));

    lus.count = 0;
    let front = apres ? 0 : place[0]!;
    let suite = 1;
    const tour = [0, 0, 0, 0];
    /* Le jeudi : le rang d'un cadre parmi les réserves, négatif s'il est ouvert. */
    const marche = (i: number) => rangs[i]! - (N - MARCHES.length);
    const aligne = fait(0, 0, 0.7);
    d!.cadres.forEach((q, i) => {
      /* Demander tout de suite : les sept avancent d'un pas dans la porte, les cinq restent en arrière. */
      const s = apres ? jeudi(rangs[i]!) : PLACE[i]! + (choix === 1 && i < FAITS ? effet * 1.7 : 0);
      place[i] = s;
      /* La course : les panneaux fermés s'effacent sur le côté, sans s'ouvrir. */
      const ecart = apres || i < FAITS ? 0 : doux(borne((s0 - 46.9) / 2.4)) * (2.5 + (i - FAITS) * 0.12);
      const t = 1 - aligne;
      M.makeRotationY(apres ? 0 : TOURNE[i]! * RAD * t).setPosition(x + ecart + (apres ? 0 : VRAC[i]! * t), 0, -s);
      cadres.setMatrixAt(i, M);
      voiles.setMatrixAt(i, M);

      let o = 0;
      if (apres) o = marche(i) < 0 ? 1 : MARCHES[marche(i)]! * doux(borne((arrivee - marche(i) * 0.07) / 0.34));
      else if (!q.etat && q.des) {
        const rang = tour[q.des]!++;
        const retard = 0.55 * Number(q.des === 1) + 0.12 + rang * 0.42;
        o = fait(q.des - 1, retard, 0.62, i / N);
        if (q.completer) o *= 0.86;
        if (bref(depuis(q.des - 1) - retard + 0.18, 0.5)) lus.setMatrixAt(lus.count++, M);
      } else if (q.etat === "suspens") o = 0.5 * fait(4, 0.1, 0.9) + (choix === 0 ? 0.26 * effet : 0);
      ouvert[i] = o;
      M.elements[13] = -JOUR_H * o * 1.01;
      panneaux.setMatrixAt(i, M);
    });

    /* Jusqu'où le jour est arrivé : il s'arrête au premier panneau qui n'est pas encore descendu. */
    front = place[0]!;
    for (let i = 0; i < N - 1; i++) {
      const passe = borne((ouvert[i]! - 0.45) / 0.41);
      suite *= i < FAITS ? passe : 0;
      front = va(front, place[i + 1]!, suite);
    }
    const demi = apres ? 0 : borne(ouvert[FAITS]! * 2) * suiteDe(ouvert, FAITS);
    fil.value.set(x, apres ? 0 : front, demi, place[FAITS + 1]!);

    /* Un panneau s'éclaire quand le jour est juste derrière lui. */
    for (let i = 0; i < N; i++) {
      const devant = i === 0 ? 1 : suiteDe(ouvert, i);
      const lueur = apres ? Math.max(0, marche(i)) / 2 : i < FAITS + 1 ? devant * (1 - 0.35 * Number(i === FAITS)) : i === FAITS + 1 && demi > 0.01 ? 1 + 0.6 * demi : 0;
      cases.setXYZ(i, (i % 4) / 4, -Math.floor(i / 4) / 3, lueur);
    }

    /* Ceux qui attendent. En cyan : ce qui manque. */
    const doute = fait(4, 0.4, 0.5) * 0.5;
    /* Le jeudi, le point en suspens a sa réponse : son filet passe au vol, qui attend encore le choix de l'alarme. */
    const vol0 = apres ? d!.cadres.findIndex((q, i) => i < FAITS && q.reserve) : -1;
    attentes.forEach((m, k) => {
      const i = k === 0 && vol0 >= 0 ? vol0 : FAITS + k;
      const q = d!.cadres[i]!;
      const suspens = q.etat === "suspens";
      let force = suspens ? doute : fait((q.des ?? 4) - 1, 0.1 + 0.25 * (k % 2), 0.5) * 0.5;
      if (choix === 0) force = va(force, 1, effet);
      /* La demande part, ce qui manque suivra. Ou bien rien ne part : la question des sinistres reste allumée, seule. */
      else force = va(force, choix === 2 && suspens ? 1 : 0.3, effet);
      /* Le jeudi, ce qui reste à confirmer est allumé. */
      if (apres) force = suspens || !q.reserve ? 0 : 0.55 + 0.25 * marche(i);
      forces[k]!.value = force;
      m.visible = force > 0.02;
      cadres.getMatrixAt(i, m.matrix);
      m.matrixAutoUpdate = false;
      m.matrixWorldNeedsUpdate = true;
    });
    const incomplets = d!.cadres.flatMap((q, i) => (q.completer ? [i] : []));
    traits.forEach((trait, k) => {
      const i = incomplets[k];
      trait.visible = !apres && i !== undefined && ouvert[i]! > 0.8;
      if (trait.visible) trait.position.set(x, JOUR_H * (1 - ouvert[i!]! * 1.01) + 0.006, -place[i!]!);
    });

    nappe.visible = voiles.visible = bouchon.visible = !apres;
    nappe.position.set(x, 0.008, -(PORTE_1 - 0.1 - longueur / 2));
    bouchon.position.set(x, 0, -(PORTE_1 - 0.34));

    /* Le jeudi : les tarifs viennent du fond, l'un après l'autre, passent au-dessus des panneaux baissés, puis se posent côte à côte, chaque prix visible. */
    tarifs.forEach((tarif, k) => {
      const parti = arrivee - k * 0.09;
      const vol = doux(borne((parti - 0.12) / 0.42));
      const pose = doux(borne((parti - 0.48) / 0.32));
      tarif.visible = apres && parti > 0.12;
      tarif.position.set(x + 0.44 * k * pose, va(1.4, 0.012, pose), -(va(jeudi(0) + 0.4, jeudi(N - 1) - 0.3, vol) - 0.45 * pose));
      tarif.rotation.set(-9 * RAD * pose, -4 * RAD * pose, 0, "YXZ");
    });

    for (const m of [cadres, panneaux, voiles, lus]) m.instanceMatrix.needsUpdate = true;
    cases.needsUpdate = true;
    if (s0 < PORTE_1) partages.uPasse.value.set(0.05 + 0.3 * suiteDe(ouvert, FAITS), 0.12);
    return null;
  }

  return { groupe, charger, placer };
}

/** Le jour qui a franchi les `n` premiers cadres, de 0 à 1. */
function suiteDe(ouvert: Float32Array, n: number) {
  let total = 1;
  for (let i = 0; i < Math.min(n, FAITS); i++) total *= borne((ouvert[i]! - 0.45) / 0.41);
  return total;
}
