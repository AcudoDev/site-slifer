import { BoxGeometry, Color, Group, InstancedBufferAttribute, type InstancedMesh, DynamicDrawUsage, Matrix4, Mesh, MeshBasicMaterial, NoColorSpace, PlaneGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { matiere, partages, piece, PORTE_1 } from "../matieres";
import { allume, borne, bref, creerFilm, creerHorloge, doux, instances, papierClair, police, RAD, toile, va, type Donnees, type Scene } from "../scene";
import type { Etat } from "../vues";

/*
  Les deux contrats : deux piles de planches blanches dans la porte du hall clair, une planche par garantie. Elles se ferment ligne à ligne
  comme une fermeture éclair, puis chaque planche prend la longueur de son montant. Page 32, une planche se retire : le jour passe.
*/

interface Planche {
  noms: [string, string];
  montants: [string, string];
  /** Longueurs, en pour cent de la demi-porte. */
  parts: [number, number];
  /** La longueur qu'il faudrait à gauche. */
  besoin?: number;
  franchise?: boolean;
  /** Une même garantie sous deux noms, et deux durées : la fermeture. */
  jumelle?: boolean;
  exclue?: boolean;
}
interface Contrats extends Donnees {
  planches: Planche[];
  apports: [string, string, string];
  reponse: string[];
}

const N = 13;
/** Une planche, en mètres : la plus longue, son pas en hauteur, son épaisseur, sa profondeur. Les deux piles fermées remplissent la porte. */
const L = 1.03;
const PAS_Y = 0.182;
const E = 0.164;
const PROF = 0.4;
const PIED = 0.03;
/** Une rangée sur deux déborde de l'autre côté du milieu : ce sont les dents. */
const DENT = 0.055;
const NUIT = PORTE_1 - 0.42;
const JOUR = PORTE_1 + 0.36;
const yDe = (i: number) => PIED + (N - 1 - i + 0.5) * PAS_Y;
const dent = (i: number) => (i % 2 ? DENT : -DENT);
/** Le joint entre les deux contrats, une fois fermés. */
const JOINT = 0.006;
/** Désordre des planches avant le tri : écart en largeur. */
const VRAC = [0.12, -0.2, 0.3, 0.02, -0.13, 0.24, -0.05, 0.16, -0.24, 0.08, 0.28, -0.1, 0.05];

/** Fin de chaque étape du film, en secondes : arrivée, tri, fermeture, franchises, montants, capital, page 32. */
const FIN = [0, 1.1, 3.1, 4.7, 6.3, 7.5, 8.9];

/** Le dessin : quatre colonnes de treize mots, puis ce que chaque choix apporte et la réponse. */
const DESSIN = 2048;
const MOT_L = 512;
const MOT_H = 124;
/** Largeur et hauteur d'un mot sur la planche, en mètres. */
const ML = 0.68;
const MH = (ML * MOT_H) / MOT_L;
/** Mots posés à la fois : en quittant le premier écran, le nom et le montant de chaque planche se croisent. Plus un mot par choix. */
const MOTS = N * 4 + 1;

export default function creer(leger: boolean): Scene {
  const groupe = new Group();
  /* L'axe de la ligne : loin de lui, le jour de la porte n'arrive plus. */
  const axe = { value: 0 };
  /* Vue de la nuit, une planche est à contre-jour : sa face est grise, et ce qui dépasse de sa voisine prend le jour par derrière. */
  const bois = matiere({
    teintes: [
      ["#ffffff", "#e6eaec"],
      ["#ffffff", "#ffffff"],
    ],
    rugosite: 0.8,
    reflets: 0.3,
    entete: "uniform float uAxe;",
    uniformes: { uAxe: axe },
    fin: /* glsl */ `
      float fond = clamp((-vMonde.z - ${(NUIT - PROF / 2).toFixed(3)}) / ${PROF.toFixed(3)}, 0.0, 1.0);
      float bord = smoothstep(1.25, 2.3, abs(vMonde.x - uAxe));
      float face = max(0.0, debout.z);
      float rasant = (0.16 + 0.74 * fond * fond) * (1.0 - face);
      /* Chaque planche reçoit un peu de jour de celle du dessous. Le contrat proposé, à droite, est plus clair. */
      float rang = fract((vMonde.y - ${PIED.toFixed(3)}) / ${PAS_Y.toFixed(3)});
      float ton = (vPiece > 0.5 ? 0.31 : 0.19) * (0.8 + 0.34 * rang) + 0.03 * vMonde.y;
      vec3 ombre = vec3(0.92, 0.975, 1.0) * mix(ton, rasant, 1.0 - face) * mix(1.0, 0.1, bord);
      outgoingLight = mix(ombre, min(outgoingLight * 1.12, vec3(0.94)) * (0.8 + 0.2 * abs(debout.z)), jour);`,
  });
  const [gauche, droite] = [0, 1].map((k) => instances(piece(new BoxGeometry(1, 1, 1), k as 0 | 1), bois, N + 5)) as [InstancedMesh, InstancedMesh];
  /* Là où l'option n'est pas prise : ni planche, ni jour. */
  const absents = instances(piece(new BoxGeometry(1, 1, 1), 0), matiere({ teintes: [["#12171b", "#12171b"]], rugosite: 1, reflets: 0, fin: "outgoingLight = vec3(0.012, 0.015, 0.018);" }), 2 * N);
  absents.castShadow = false;

  /* Les mots : de l'encre seule, posée un cheveu devant sa planche. */
  const dessin = toile(DESSIN, DESSIN, leger ? 0.5 : 1);
  dessin.texture.colorSpace = NoColorSpace;
  const encre = matiere({
    teintes: [["#ffffff", "#ffffff"]],
    rugosite: 1,
    reflets: 0,
    carte: dessin.texture,
    planche: true,
    fin: `diffuseColor.a = texture2D(map, vMapUv).r * vPale; outgoingLight = mix(vec3(0.006, 0.009, 0.012), vec3(0.008, 0.012, 0.016), jour);`,
  });
  encre.transparent = true;
  encre.depthWrite = false;
  const formeMot = piece(new PlaneGeometry(ML, MH), 0);
  const uv = formeMot.attributes.uv!;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * MOT_L) / DESSIN, 1 - ((1 - uv.getY(k)) * MOT_H) / DESSIN);
  const mots = instances(formeMot, encre, MOTS);
  mots.castShadow = mots.receiveShadow = false;
  const cases = new InstancedBufferAttribute(new Float32Array(MOTS * 3), 3).setUsage(DynamicDrawUsage);
  formeMot.setAttribute("iCase", cases);

  /* Un cadre de lumière aux mesures d'une place : le trou de la page 32, et le bout qui manque au capital. */
  const cadre = (l: number, force: { value: number }) => {
    const e = 0.011;
    const h = PAS_Y;
    return new Mesh(
      mergeGeometries([
        ...[-1, 1].map((c) => piece(new BoxGeometry(l, e, e).translate(0, (c * (h - e)) / 2, 0), 0)),
        ...[-1, 1].map((c) => piece(new BoxGeometry(e, h, e).translate((c * (l - e)) / 2, 0, 0), 0)),
      ])!,
      allume(force),
    );
  };
  const forceTrou = { value: 0 };
  const forceManque = { value: 0 };
  const lT = L + DENT;
  const trou = cadre(lT, forceTrou);
  const manque = cadre(0.21, forceManque);
  /* Le trait de lecture, entre deux planches qui se comparent. */
  const traits = instances(piece(new BoxGeometry(0.014, E, 0.012), 0), allume(), 4);

  /* Vu du hall clair : la nuit derrière la porte, et la réponse du client. */
  const nuit = new Mesh(new PlaneGeometry(2, 2.45).rotateY(Math.PI), new MeshBasicMaterial({ color: new Color(0) }));
  const papier = toile(900, 430, leger ? 0.75 : 1.2);
  const reponse = new Mesh(piece(new PlaneGeometry(0.9, 0.43).translate(0, -0.215, 0), 0), papierClair(papier.texture));
  reponse.castShadow = true;
  groupe.add(gauche, droite, absents, mots, trou, manque, traits, nuit, reponse);
  groupe.traverse((m) => (m.frustumCulled = false));

  const M = new Matrix4();
  const V = new Vector3();
  /** Largeur de chaque mot du dessin, en mètres. */
  const largeurs = new Float32Array((N + 1) * 4);
  const pellicule = creerFilm(FIN);
  const horloge = creerHorloge();
  let d: Contrats | null = null;
  let source = "";
  let arrivee = 0;

  function ecrire() {
    const { c, texture } = dessin;
    c.fillStyle = "#000";
    c.fillRect(0, 0, DESSIN, DESSIN);
    c.fillStyle = "#f00";
    c.textBaseline = "middle";
    /* À gauche, le mot touche la couture par sa fin. À droite, par son début. */
    const mot = (t: string, colonne: number, rang: number, corps: number, graisse: number, droite: boolean) => {
      if (!t) return;
      c.textAlign = droite ? "left" : "right";
      c.font = `${graisse} ${corps}px ${police()}`;
      const l = c.measureText(t).width;
      const vraie = Math.min(l, MOT_L - 24);
      if (l > vraie) c.font = `${graisse} ${(corps * vraie) / l}px ${police()}`;
      largeurs[colonne + rang * 4] = ((vraie + 10) * ML) / MOT_L;
      c.fillText(t, colonne * MOT_L + (droite ? 10 : MOT_L - 10), rang * MOT_H + MOT_H / 2 + 5);
    };
    d!.planches.forEach((p, i) =>
      [0, 1].forEach((k) => {
        mot(p.noms[k]!, k, i, 66, 540, k === 1);
        mot(p.montants[k]!, 2 + k, i, 92, 660, k === 1);
      }),
    );
    d!.apports.forEach((t, k) => mot(t, k, N, 92, 660, k > 0));
    texture.needsUpdate = true;
    const r = papier.c;
    r.fillStyle = "#fff";
    r.fillRect(0, 0, 900, 430);
    r.fillStyle = "#12181d";
    r.fillRect(56, 56, 120, 10);
    d!.reponse.forEach((t, k) => {
      r.font = `620 100px ${police()}`;
      r.font = `620 ${Math.min(100, (100 * 788) / r.measureText(t).width)}px ${police()}`;
      r.fillText(t, 54, 208 + k * 118);
    });
    papier.texture.needsUpdate = true;
  }

  function charger(texte: string) {
    if (texte === source) return;
    source = texte;
    d = JSON.parse(texte) as Contrats;
    pellicule.recommencer();
    arrivee = 0;
    ecrire();
  }

  function placer(x: number, etat: Etat, temps: number, page: DOMStringMap, fige: boolean): number | null {
    const s0 = etat.s;
    const dt = horloge(temps);
    const jour = s0 >= PORTE_1;
    const retourne = s0 > PORTE_1 + 4;
    const film = pellicule.avancer(dt, etat.lettre > 0.02 ? FIN.length - 1 : Number(page.etape), fige || etat.rangement === 1);
    if (page.arrive === undefined) arrivee = 0;
    else if (fige) arrivee = 1;
    else if (retourne && etat.voile < 0.25) arrivee = Math.min(1, arrivee + dt / 1.6);
    axe.value = x;
    gauche.count = droite.count = absents.count = mots.count = traits.count = 0;
    /* Une fois la porte passée, les piles sont derrière le visiteur jusqu'à ce qu'il se retourne. */
    const la = !jour || retourne || s0 < PORTE_1 + 0.6;
    groupe.visible = la;
    if (!la) return null;

    const range = borne(etat.rangement);
    const depuis = (n: number) => film - FIN[n]!;
    /** Une grandeur qui suit le film, ou qui est déjà faite sur le premier écran et le lendemain. */
    const fait = (n: number, retard: number, duree: number, tour = 0) =>
      retourne ? 1 : Math.max(doux(borne((depuis(n) - retard) / duree)), doux(borne(range * 1.7 - 0.35 - tour * 0.35)));
    const choix = Number(page.choix ?? 0) % 3;
    const g = retourne ? 0 : borne(etat.lettre - 1);
    /* La traversée : les deux contrats s'écartent devant le visiteur. */
    const passage = !retourne && etat.lettre > 1 ? doux(borne((s0 - 56.6) / 2.1)) * 1.02 : 0;

    const sens = retourne ? -1 : 1;
    const sP = retourne ? JOUR : NUIT;
    const devant = sP - (sens * PROF) / 2;
    /** Une planche entre deux abscisses, vues de face. */
    const poser = (m: InstancedMesh, a: number, b: number, y: number, h = E, s = sP, p = PROF) => {
      if (b - a < 0.004) return;
      M.makeScale(b - a, h, p).setPosition(x + (sens * (a + b)) / 2, y, -s);
      m.setMatrixAt(m.count++, M);
    };
    /* « bout » : le côté du mot qui touche la couture, 1 pour sa droite. « large » : la place qu'il a, un mot plus long rapetisse. */
    const ecrit = (colonne: number, rang: number, bout: number, cx: number, y: number, force: number, large = 9, s = devant) => {
      if (force < 0.01) return;
      const e = Math.min(1, large / (largeurs[colonne + rang * 4] || 1));
      M.makeRotationY(retourne ? Math.PI : 0)
        .scale(V.set(e, e, 1))
        .setPosition(x + sens * (cx - (bout * e * ML) / 2), y, -(s - sens * 0.003));
      cases.setXYZ(mots.count, (colonne * MOT_L) / DESSIN, (-rang * MOT_H) / DESSIN, force);
      mots.setMatrixAt(mots.count++, M);
    };

    const ordre = fait(0, 0.05, 0.9);
    const longueur = fait(3, 0.1, 1);
    const encreMontant = fait(3, 0.35, 0.5);
    const encreNom = fait(1, 0, 0.5) * (1 - fait(3, 0.05, 0.35));
    const retrait = fait(5, 0.15, 1);
    let jourPasse = 0;
    let lus = 0;
    d!.planches.forEach((p, i) => {
      const y = yDe(i);
      /* La fermeture descend, une rangée après l'autre. */
      const joint = fait(1, i * 0.1, 0.62, i / N);
      const ecart = 0.6 * (1 - joint) + passage;
      const couture = dent(i);
      const vrac = VRAC[i]! * (1 - ordre);
      /* Deux montants égaux s'écrivent à la même taille : celle de la planche la plus courte. */
      const egaux = p.montants[0] === p.montants[1] ? L * va(1, p.parts[0] / 100, longueur) - Math.abs(couture) : 9;
      [0, 1].forEach((k) => {
        const c = k ? 1 : -1;
        const part = p.parts[k]! / 100;
        const plein = L * va(1, part, longueur);
        const recul = p.exclue && k ? retrait * 2.1 : 0;
        const dx = c * (ecart + recul) + vrac * (k ? 1 : -0.7);
        if (!part) {
          /* Rien en face : la place reste sombre. */
          poser(absents, (k ? couture : -L) + dx, (k ? L : couture) + dx, y, PAS_Y, sP + sens * 0.12, 0.05);
          return;
        }
        const [a, b] = k ? [couture + JOINT + dx, plein + dx] : [-plein + dx, couture - JOINT + dx];
        if (recul < 2) poser(k ? droite : gauche, a, b, y);
        const place = k ? a + 0.012 : b - 0.012;
        ecrit(k, i, k ? -1 : 1, place, y, encreNom, b - a - 0.04);
        /* Un montant rapetisse avec sa planche, et disparaît quand elle est trop courte. */
        if (b - a > (p.jumelle ? 0.24 : 0.19)) ecrit(2 + k, i, k ? -1 : 1, place, y, encreMontant * (p.exclue && k ? 1 - retrait : 1) * (k === 0 && p.besoin && choix === 0 ? 1 - borne(g * 5 - 3.6) : 1), Math.min(b - a, egaux) - 0.04);
        /* Le forfait de fermeture est trop court pour son montant : il s'écrit à côté, sur le jour. */
        else if (p.jumelle && !retourne) ecrit(2 + k, i, -1, b + 0.03, y, encreMontant, 0.44);
        jourPasse += (1 - borne((b - a) / L)) / (2 * N);
      });
      jourPasse += Math.min(1, ecart) / N;
      /* La lecture s'allume à la couture : les deux prix, la garantie aux deux noms, les quatre franchises, puis ses deux durées. */
      const lue =
        (i < 2 && bref(depuis(0) - 0.4 - i * 0.2, 0.7)) ||
        (p.jumelle && (bref(depuis(1) - 1, 0.8) || bref(depuis(3) - 0.5, 0.9))) ||
        (p.franchise && bref(depuis(2) - 0.1 - lus++ * 0.28, 0.42));
      if (lue && !retourne) {
        M.makeTranslation(x + couture - ecart, y, -(devant - 0.004));
        traits.setMatrixAt(traits.count++, M);
      }

      /* Étape 5 : ce qui manque au capital. */
      if (p.besoin) {
        const [a, b] = [-L * (p.besoin / 100), (-L * p.parts[0]!) / 100];
        const montre = retourne ? 0 : borne((depuis(4) - 0.1) / 0.4) * (1 - borne(depuis(5) / 0.5)) * (1 - borne(range * 4));
        /* Garder : la planche gagne le bout qui lui manque. */
        const vient = choix === 0 ? doux(borne((g - 0.15) / 0.6)) : 0;
        forceManque.value = Math.max(montre, choix === 0 ? borne(g * 5) * (1 - borne(g * 5 - 3.8)) : 0);
        manque.visible = forceManque.value > 0.02;
        manque.position.set(x + (a + b) / 2 - ecart, y, -(devant - 0.006));
        if (vient > 0) {
          /* Le capital demandé dépasse un peu l'inventaire : elle arrive à la longueur de celle d'en face. */
          poser(gauche, Math.min(a, (-L * p.parts[1]!) / 100) - ecart - (1 - vient) * 1.1, b - ecart - (1 - vient) * 1.1, y);
          ecrit(0, N, 1, couture - ecart - 0.018, y, borne(g * 5 - 3.8));
        }
      }
      if (!p.exclue) return;

      /* Le trou de la page 32. */
      forceTrou.value = Math.max(0, retrait * 1.6 - 0.6);
      trou.visible = forceTrou.value > 0.02;
      const milieu = couture + ecart + (L - couture) / 2;
      trou.scale.x = (L - couture) / lT;
      trou.position.set(x + sens * milieu, y, -(devant - sens * 0.006));
      if (choix === 1 && g > 0) {
        /* Négocier : une planche neuve se présente, sans entrer. */
        const t = doux(borne(g / 0.85));
        const a = va(2.4, 0.22, t) + ecart;
        const s = devant - 0.34;
        poser(droite, a, a + L - 0.02, y, E, s, 0.2);
        ecrit(1, N, -1, a + 0.03, y, borne(t * 4 - 2), 9, s - 0.1);
      }
      if (choix === 2 && g > 0) {
        /* Il signe : le trou reste ouvert. Une fiche mince se tient devant, le jour passe au-dessus et au-dessous. */
        const t = doux(borne(g / 0.85));
        const a = va(2.2, couture + 0.12, t) + ecart;
        const b = a + L - couture - 0.24;
        const s = devant - 0.05;
        poser(droite, a, b, y, E * 0.6, s, 0.02);
        ecrit(2, N, -1, a + 0.05, y, borne(t * 4 - 2), 0.62, s - 0.01);
      }
    });

    nuit.visible = retourne;
    nuit.material.color.copy(partages.uNuit.value);
    nuit.position.set(x, 1.225, -(PORTE_1 + 0.012));
    /* Le lendemain : la réponse du client se pose sous le trou. */
    const iT = d!.planches.findIndex((p) => p.exclue);
    const t = doux(arrivee);
    reponse.visible = retourne && arrivee > 0;
    reponse.rotation.set(0, Math.PI, 0);
    reponse.rotation.x = -14 * RAD * (1 - t);
    reponse.position.set(x - 0.53, va(0.4, yDe(iT) - PAS_Y / 2 - 0.012, t), -va(s0 - 1.5, JOUR + PROF / 2 + 0.02, t));

    for (const m of [gauche, droite, absents, mots, traits]) m.instanceMatrix.needsUpdate = true;
    cases.needsUpdate = true;
    if (!jour) partages.uPasse.value.set(0.16 + 0.84 * borne(jourPasse * 1.6), 0.55 + 0.45 * borne(jourPasse * 2));
    return null;
  }

  return { groupe, charger, placer };
}
