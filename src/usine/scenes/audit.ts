import { BoxGeometry, type BufferGeometry, DynamicDrawUsage, Group, InstancedBufferAttribute, type InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { matiere, partages, piece, PORTE_1 } from "../matieres";
import { allume, borne, bref, creerFilm, creerHorloge, doux, instances, laque, police, RAD, toile, va, type Donnees, type Scene } from "../scene";
import type { Etat } from "../vues";

/*
  L'audit : un tiroir de classement plus long qu'une pièce sort de la lumière. Un intercalaire par preuve attendue, dans l'ordre
  de la page : la convention au fond, l'évaluation devant. Les preuves se lèvent une à une, et une place reste vide. Le lundi, le dossier d'une
  autre session vient se poser à côté, sans rien dedans. Trois mois après, une sixième grille se présente dans la place, puis se range à l'écart.
  Il reste une page de carnet. Le visiteur part avec le tiroir, qui se referme vers le jour.
*/

interface Audit extends Donnees {
  intercalaires: string[];
  facade: string;
  /** Les conventions, celle en trop, les cinq preuves suivantes, puis la grille du 17 septembre avant et après sa lecture : [titre, détail]. */
  pages: [string, string][];
  /** Les cinq grilles de juin, derrière la place vide. */
  grilles: [string, string];
  /** Le rang des pages écrites en lignes, sans cases. */
  textes: number[];
  signees: number[];
  signature: string;
  /** La page du carnet : [titre, détail]. */
  trace: [string, string];
  /** Le dossier du lundi : son onglet, et ce que dit sa place vide. */
  lundi: [string, string];
}

/** Le tiroir, en mètres. Les profondeurs se comptent depuis sa façade. */
const LARGE = 1.7;
const LONG = 5.2;
const BAS = 0.1;
const FOND = BAS + 0.05;
const RANGS = 7;
const ECART = 0.62;
/** Le premier intercalaire (la convention) est au fond, le septième juste derrière la façade. */
const profondeur = (k: number) => 0.62 + (RANGS - 1 - k) * ECART;
/** Intercalaire, onglet, feuille. L'onglet est à gauche, la feuille à droite. */
const LI = 1.54;
const HI = 0.95;
const LO = 0.56;
const HO = 0.14;
const XO = -LI / 2 + LO / 2;
const LF = 0.66;
const HF = LF * 1.4;
const XF = 0.36;
/** Hauteur d'une feuille présentée. */
const LEVE = 0.44;
/** Couchée au fond du tiroir, elle ne se voit pas encore : elle en sort. */
const CACHE = -0.5;
/** Façade : tiroir ouvert, puis à peine sorti. Côté jour, le même tiroir retourné. */
const OUVERT = 55.2;
const RENTRE = 57.7;
const JOUR = PORTE_1 + 0.3 + LONG - 0.15;
/** À partir d'ici, le tiroir part avec le visiteur. */
const PRISE = 55.9;

/** Fin de chaque étape du film, en secondes : les intercalaires et les preuves du soir, la case vide, les grilles et la place vide, le dossier du lundi, puis en septembre le certificat et la sixième grille, enfin son retrait et la page du carnet. */
const FIN = [0, 5.5, 6.9, 8.5, 9.9, 12.5, 13.9];
/** Le début de chaque geste. Les preuves suivent les intercalaires dans la même étape, les autres gestes ouvrent la leur. */
const [PREUVES, CASE, COMPTE, LUNDI, SEPTEMBRE, RETRAIT] = [2.5, FIN[1]!, FIN[2]!, FIN[3]!, FIN[4]!, FIN[5]!];
/** Les autres preuves suivent les conventions. */
const SUITE = 1;
/** Le dossier du lundi, à droite du tiroir : son écart, sa taille, et d'où il arrive, dans la lumière. */
const [X_LUNDI, T_LUNDI, LOIN] = [1.46, 0.85, 9];

/** La planche : quinze pages, puis les onglets et l'étiquette de la façade. */
const PL = 2048;
const [CL, CH] = [400, 560];
const [EL, EH] = [500, 110];
const Y_ETIQUETTE = CH * 3 + 10;
const [ARRIVEE, LETTRE, TRACE, GRILLES] = [9, 10, 13, 14];

export default function creer(leger: boolean): Scene {
  const groupe = new Group();
  const tiroir = new Group();
  const planche = toile(PL, PL, leger ? 0.5 : 1);
  const mobiles: InstancedMesh[] = [];
  const serie = (g: BufferGeometry, m: ReturnType<typeof matiere>, n: number) => {
    const i = instances(g, m, n);
    mobiles.push(i);
    return i;
  };

  /* Le meuble : deux flancs, un fond, un dos, une façade et sa poignée. */
  const flanc = 0.56;
  const meuble = new Mesh(
    mergeGeometries([
      ...[-1, 1].map((c) => piece(new BoxGeometry(0.03, flanc, LONG).translate((c * (LARGE - 0.03)) / 2, BAS + flanc / 2, -LONG / 2), 0)),
      piece(new BoxGeometry(LARGE - 0.06, 0.03, LONG).translate(0, BAS + 0.03, -LONG / 2), 1),
      piece(new BoxGeometry(LARGE - 0.06, flanc, 0.03).translate(0, BAS + flanc / 2, -LONG + 0.015), 0),
      piece(new BoxGeometry(LARGE + 0.08, 0.86, 0.05).translate(0, BAS + 0.39, 0.025), 1),
      piece(new BoxGeometry(0.62, 0.035, 0.05).translate(0, BAS + 0.36, 0.1), 0),
      ...[-1, 1].map((c) => piece(new BoxGeometry(0.035, 0.035, 0.06).translate(c * 0.29, BAS + 0.36, 0.07), 0)),
    ])!,
    laque(),
  );
  meuble.castShadow = meuble.receiveShadow = true;

  /* Carton des intercalaires : sombre de face, le jour ne prend que leur tranche. */
  const carton = matiere({
    teintes: [
      ["#8d9ca5", "#c6d0d6"],
      ["#e4eaed", "#f4f7f8"],
    ],
    rugosite: 0.85,
    reflets: 0.3,
    fin: /* glsl */ `
      float dessus = clamp(inverseTransformDirection(normal, viewMatrix).y, 0.0, 1.0);
      outgoingLight = mix(diffuseColor.rgb * (0.05 + 0.1 * min(recu, 3.0) + 0.7 * dessus * min(recu, 2.0)), min(outgoingLight * 1.15, vec3(0.94)), jour);`,
  });
  const cartons = serie(mergeGeometries([piece(new BoxGeometry(LI, HI, 0.016).translate(0, HI / 2, 0), 0), piece(new BoxGeometry(LO, HO, 0.016).translate(XO, HI + HO / 2, 0), 0)])!, carton, RANGS + 1);
  const feuilles = serie(piece(new BoxGeometry(LF, HF, 0.008).translate(0, HF / 2, 0), 1), carton, 14);
  /* Tout ce qui est imprimé vient d'un seul dessin. */
  const imprime = matiere({
    teintes: [["#ffffff", "#ffffff"]],
    rugosite: 0.88,
    reflets: 0.1,
    carte: planche.texture,
    planche: true,
    fin: `outgoingLight = mix(diffuseColor.rgb * (0.38 + 0.13 * min(recu, 3.0)), min(outgoingLight * 1.32, vec3(0.97)), jour) * (1.0 - 0.62 * vPale);`,
  });
  const decalque = (l: number, h: number, dx: number, dy: number, lx: number, ly: number, n: number) => {
    const g = piece(new PlaneGeometry(l, h), 0);
    const uv = g.attributes.uv!;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (dx + 2 + uv.getX(k) * (lx - 4)) / PL, 1 - (dy + 2 + (1 - uv.getY(k)) * (ly - 4)) / PL);
    const cases = new InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage);
    g.setAttribute("iCase", cases);
    return { mailles: serie(g, imprime, n), cases };
  };
  const pages = decalque(LF - 0.012, HF - 0.012, 0, 0, CL, CH, 14);
  const etiquettes = decalque(LO - 0.03, ((LO - 0.03) * EH) / EL, 0, Y_ETIQUETTE, EL, EH, RANGS + 3);
  /* Le bord de ce qui est lu. */
  const lues = serie(piece(new BoxGeometry(1, 0.016, 0.024), 0), allume(), 12);

  /* La place vide : la forme de la feuille qui manque, dressée à sa hauteur. */
  const e = 0.016;
  const force = { value: 0 };
  const cadre = new Mesh(
    mergeGeometries([
      ...[0, 1].map((c) => piece(new BoxGeometry(LF, e, e).translate(0, e / 2 + c * (HF - e), 0), 0)),
      ...[-1, 1].map((c) => piece(new BoxGeometry(e, HF, e).translate((c * (LF - e)) / 2, HF / 2, 0), 0)),
    ])!,
    allume(force),
  );
  cadre.matrixAutoUpdate = false;
  /* Rien dedans : la nuit, des deux côtés de la porte. Derrière le tiroir, vu du hall clair, c'est la même nuit. */
  const noir = new MeshBasicMaterial();
  const vide = new Mesh(new PlaneGeometry(LF - e, HF - e).translate(0, HF / 2, 0), noir);
  cadre.add(vide);
  /* La même place vide, dans le dossier du lundi. */
  const forceLundi = { value: 0 };
  const cadreLundi = new Mesh(cadre.geometry, allume(forceLundi));
  cadreLundi.matrixAutoUpdate = false;
  cadreLundi.add(new Mesh(vide.geometry, noir));
  const nuit = new Mesh(new PlaneGeometry(2, 2.45), noir);
  nuit.position.set(0, 1.225, -LONG + 0.12);
  tiroir.add(meuble, ...mobiles, cadre, cadreLundi, nuit);
  groupe.add(tiroir);
  groupe.traverse((m) => (m.frustumCulled = false));

  /** Hauteur d'une feuille qui sort du fond du tiroir. `t` est déjà adouci. */
  const sortie = (haut: number, t: number) => CACHE + (haut - CACHE) * t;
  const M = new Matrix4();
  const D = new Matrix4();
  /** Pose un objet debout dans le tiroir : profondeur, inclinaison vers l'arrière, puis décalage le long de son plan. */
  const dresser = (prof: number, angle: number, x: number, haut: number, devant: number) => {
    M.makeRotationX(-angle * RAD).setPosition(0, FOND, -prof);
    return M.multiply(D.makeTranslation(x, haut, devant));
  };
  const eclairer = (large: number, haut: number, devant = 0) => {
    D.makeScale(large, 1, 1).setPosition(0, haut, devant);
    lues.setMatrixAt(lues.count++, D.premultiply(M));
  };
  const page = (image: number, prof: number, angle: number, x: number, haut: number, devant: number, lue: boolean, pale = 0) => {
    dresser(prof, angle, x, haut, devant);
    feuilles.setMatrixAt(feuilles.count++, M);
    if (lue) eclairer(LF, HF);
    M.multiply(D.makeTranslation(0, HF / 2, 0.0065));
    pages.cases.setXYZ(pages.mailles.count, ((image % 5) * CL) / PL, (-Math.floor(image / 5) * CH) / PL, pale);
    pages.mailles.setMatrixAt(pages.mailles.count++, M);
  };

  /** Pose l'étiquette `n` à la place écrite dans M. */
  const etiqueter = (n: number) => {
    etiquettes.cases.setXYZ(etiquettes.mailles.count, ((n % 4) * EL) / PL, (-Math.floor(n / 4) * EH) / PL, 0);
    etiquettes.mailles.setMatrixAt(etiquettes.mailles.count++, M);
  };

  const pellicule = creerFilm(FIN);
  const horloge = creerHorloge();
  let d: Audit | null = null;
  let source = "";
  let arrivee = 0;

  function dessiner(a: Audit) {
    const { c, texture } = planche;
    const trait = new Path2D(a.signature);
    c.fillStyle = "#fff";
    c.fillRect(0, 0, PL, PL);
    const ajuster = (t: string, graisse: number, corps: number, large: number) => {
      c.font = `${graisse} ${corps}px ${police()}`;
      c.font = `${graisse} ${Math.min(corps, (corps * large) / c.measureText(t).width)}px ${police()}`;
    };
    const ecrire = (i: number, titre: string, detail: string, genre: "grille" | "texte" | "reponse", signee = false) => {
      c.save();
      c.translate((i % 5) * CL, Math.floor(i / 5) * CH);
      c.beginPath();
      c.rect(0, 0, CL, CH);
      c.clip();
      c.fillStyle = "#11171c";
      if (genre === "reponse") c.fillRect(0, 0, CL, 14);
      ajuster(titre, 660, 68, CL - 48);
      c.fillText(titre, 24, 82);
      ajuster(detail, 500, 34, CL - 48);
      c.fillText(detail, 24, 130);
      c.fillRect(24, 152, CL - 48, 4);
      c.fillStyle = "#9aa6ae";
      let graine = 41 + i * 97;
      const hasard = () => ((graine = (graine * 16807) % 2147483647), graine / 2147483647);
      for (let k = 0; k < (genre === "grille" ? 5 : 8); k++) {
        const y = 192 + k * (genre === "grille" ? 48 : 40);
        c.fillRect(24, y, 130 + hasard() * 130, 9);
        if (genre === "grille")
          for (let q = 0; q < 3; q++) {
            c.strokeStyle = "#9aa6ae";
            c.lineWidth = 3;
            c.strokeRect(286 + q * 32, y - 8, 22, 22);
            if (q === (hasard() > 0.8 ? 1 : 0)) c.fillRect(290 + q * 32, y - 4, 14, 14);
          }
        else c.fillRect(290 + hasard() * 20, y, 62, 9);
      }
      if (signee) {
        c.translate(150, 446);
        c.scale(3.4, 3.4);
        c.strokeStyle = "#11171c";
        c.lineWidth = 1.7;
        c.lineCap = c.lineJoin = "round";
        c.stroke(trait);
      }
      c.restore();
    };
    a.pages.forEach(([t, s], i) => ecrire(i, t, s, a.textes.includes(i + 1) ? "texte" : "grille", a.signees.includes(i + 1)));
    ecrire(GRILLES, a.grilles[0], a.grilles[1], "grille", true);
    ecrire(ARRIVEE, a.arrivee, "", "texte");
    a.lettres.forEach((t, i) => ecrire(LETTRE + i, t, "", "reponse"));
    ecrire(TRACE, a.trace[0], a.trace[1], "texte");
    c.fillStyle = "#11171c";
    c.textAlign = "center";
    [...a.intercalaires, a.facade, ...a.lundi].forEach((t, i) => {
      ajuster(t, 640, 80, EL - 50);
      c.fillText(t, ((i % 4) + 0.5) * EL, Y_ETIQUETTE + Math.floor(i / 4) * EH + 82);
    });
    c.textAlign = "left";
    texture.needsUpdate = true;
  }

  function charger(texte: string) {
    if (texte === source) return;
    source = texte;
    d = JSON.parse(texte) as Audit;
    pellicule.recommencer();
    arrivee = 0;
    dessiner(d);
  }

  function placer(x: number, etat: Etat, temps: number, donnees: DOMStringMap, fige: boolean): number | null {
    const s0 = etat.s;
    const dt = horloge(temps);
    const jour = s0 >= PORTE_1;
    /* Une fois le résultat lu, le visiteur se retourne : le tiroir est ressorti du côté du jour. */
    const retourne = s0 > PORTE_1 + 4;
    const film = pellicule.avancer(dt, etat.lettre > 0.02 ? FIN.length - 1 : Number(donnees.etape), fige || etat.rangement === 1);
    if (donnees.arrive === undefined) arrivee = 0;
    else if (fige) arrivee = 1;
    else if (retourne && etat.voile < 0.25) arrivee = Math.min(1, arrivee + dt / 2);
    for (const m of mobiles) m.count = 0;

    /* Le premier écran montre le tiroir ouvert et trié. En descendant, tout redescend et il rentre dans la lumière. */
    const range = jour ? 1 : borne(etat.rangement);
    const depuis = (debut: number, retard = 0) => film - debut - retard;
    const deja = doux(borne(range * 1.6 - 0.35));
    const fait = (debut: number, retard: number, duree: number) => Math.max(doux(borne(depuis(debut, retard) / duree)), deja);
    /* Ce qui n'arrive qu'après le vendredi soir ne se voit pas au premier écran. */
    const apres = (debut: number, retard: number, duree: number) => (jour ? 1 : doux(borne(depuis(debut, retard) / duree)) * (1 - deja));
    const g = borne(etat.lettre - 1);
    const choix = Number(donnees.choix ?? 0) % 3;

    const ouvert = Math.max(doux(borne(film / 1.7)), doux(borne(range * 1.5)));
    /* La porte passée, il file devant le visiteur : rien de lisible ne reste derrière le texte qui arrive. */
    const depart = doux(borne(etat.lettre - 2)) * 11;
    const emporte = retourne ? 0 : Math.max(0, s0 - PRISE) * (etat.lettre > 1 || jour ? 1 : 0) + depart;
    const facade = retourne ? JOUR : va(RENTRE, OUVERT, ouvert) + emporte;
    tiroir.position.set(x, 0, -facade);
    tiroir.rotation.y = retourne ? Math.PI : 0;
    nuit.visible = retourne;
    noir.color.copy(partages.uNuit.value);

    /* 1. Un doigt passe sur les onglets : chaque intercalaire bascule vers le visiteur, puis se redresse. */
    const angles = (k: number) => {
      const t = Math.max(borne((film - 0.7 - (RANGS - 1 - k) * 0.2) / 0.85), deja);
      return va(23, 7 + Math.sin(k * 2.4) * 2.2, t) - 24 * Math.sin(Math.PI * t) ** 2 * (1 - deja);
    };
    for (let k = 0; k < RANGS; k++) {
      const prof = profondeur(k);
      const angle = angles(k);
      const passe = bref(film - 0.7 - (RANGS - 1 - k) * 0.2 - 0.12, 0.5);
      dresser(prof, angle, 0, 0, 0);
      cartons.setMatrixAt(cartons.count++, M);
      if (passe && !jour) {
        dresser(prof, angle, XO, 0, 0);
        eclairer(LO, HI + HO);
      }
      dresser(prof, angle, XO, HI + HO / 2, 0.0095);
      etiqueter(k);
    }
    /* L'étiquette de la façade : les dates de la session. */
    M.makeScale(1.45, 1.45, 1).setPosition(0, BAS + 0.63, 0.052);
    etiqueter(RANGS);

    /* 2. Les conventions sortent. Celle de l'inscription annulée se présente d'abord, puis redescend. */
    const loin = profondeur(0);
    const signees = fait(PREUVES, 0.55, 0.6);
    const annulee = doux(borne(depuis(PREUVES) / 0.5)) * (1 - doux(borne(depuis(PREUVES, 0.7) / 0.6)));
    if (signees > 0) page(0, loin, angles(0), XF, sortie(LEVE, signees), 0.05, bref(depuis(PREUVES, 0.6), 0.8));
    if (annulee > 0) page(1, loin, angles(0), XF - 0.05, sortie(LEVE + 0.03, annulee), 0.028, false, 0.55 * borne(depuis(PREUVES, 0.7) / 0.4));
    /* Les quatre preuves suivantes se lèvent. Le positionnement a une réponse en trop, qui redescend. Le certificat, lui, n'existe pas encore ce soir-là. */
    for (let i = 0; i < 5; i++) {
      const k = i + 1;
      const certificat = i === 4;
      const [quand, retard] = certificat ? [SEPTEMBRE, 0] : [PREUVES, SUITE + i * 0.24];
      const t = (certificat ? apres : fait)(quand, retard, 0.7);
      /* 3. Une case est vide sur l'émargement : la feuille monte d'un cran, la ligne s'éclaire. Le certificat fera de même en arrivant, il dit le contraire. */
      const vu = certificat ? depuis(SEPTEMBRE, 0.5) : depuis(CASE);
      const releve = i === 2 || certificat ? doux(borne(vu / 0.45)) * (1 - doux(borne((vu - 0.95) / 0.45))) : 0;
      const lue = !jour && (bref(depuis(quand, retard), 0.75) || releve > 0.02);
      if (t > 0) page(i + 2, profondeur(k), angles(k), XF, sortie(LEVE, t) + 0.2 * releve, 0.03, lue);
      if (releve > 0.02) eclairer(LF - 0.08, HF / 2 - 0.225, 0.008);
      if (i === 1) {
        const enTrop = doux(borne(depuis(PREUVES, SUITE + 0.52) / 0.5)) * (1 - doux(borne(depuis(PREUVES, SUITE + 1.4) / 0.6)));
        if (enTrop > 0.01) page(3, profondeur(k), angles(k), XF + 0.1, sortie(LEVE - 0.05, enTrop), 0.055, false, 0.5 * borne(depuis(PREUVES, SUITE + 1.2) / 0.4));
      }
    }
    /* 4. Les cinq grilles se lèvent. La place de la sixième s'ouvre devant elles : elles montent d'un cran, on lit encore leur nombre. */
    const pres = profondeur(RANGS - 1);
    const cinq = fait(COMPTE, 0, 0.7);
    const derriere = 0.26 * fait(COMPTE, 0.7, 0.6);
    if (cinq > 0) page(GRILLES, pres, angles(RANGS - 1), XF, sortie(LEVE, cinq) + derriere, 0.014, !jour && bref(depuis(COMPTE), 0.75));
    force.value = jour && !retourne ? 1 : fait(COMPTE, 0.95, 0.5);
    cadre.visible = force.value > 0.02;
    cadre.matrix.copy(dresser(pres, angles(RANGS - 1), XF, LEVE, 0.03));

    /* 5. Le lundi, le dossier d'une autre session arrive de la lumière et se pose à droite du tiroir. Rien dedans : seulement la place de ce qui manque. Trois mois après, il n'est plus là. */
    const venu = jour ? 0 : doux(borne(depuis(LUNDI) / 1)) * (1 - doux(borne(depuis(SEPTEMBRE) / 0.6))) * (1 - deja);
    cadreLundi.visible = venu > 0.01;
    if (cadreLundi.visible) {
      const prof = va(LOIN, 0.95, venu);
      const poser = (x: number, haut: number, devant: number) => {
        M.makeRotationX(-9 * RAD).setPosition(X_LUNDI, 0.02, -prof);
        return M.multiply(D.makeScale(T_LUNDI, T_LUNDI, T_LUNDI)).multiply(D.makeTranslation(x, haut, devant));
      };
      poser(0, 0, 0);
      cartons.setMatrixAt(cartons.count++, M);
      poser(XO, HI + HO / 2, 0.0095);
      etiqueter(RANGS + 1);
      cadreLundi.matrix.copy(poser(0.24, LEVE, 0.04));
      forceLundi.value = doux(borne(depuis(LUNDI, 0.7) / 0.5));
      if (forceLundi.value > 0.02) {
        poser(0.24, LEVE + HF * 0.72, 0.05).multiply(D.makeScale(1.15, 1.15, 1));
        etiqueter(RANGS + 2);
      }
    }

    /* 6. Trois mois après, une sixième grille vient se mettre devant la place, plus haut que les autres. La lecture la traverse, sa vraie date paraît. 7. Elle se range à l'écart, contre la façade : la place est toujours vide. */
    const seule = apres(SEPTEMBRE, 0.45, 0.75);
    const lecture = jour ? 1 : borne(depuis(SEPTEMBRE, 1.3) / 0.8);
    const retrait = fait(RETRAIT, 0, 0.95);
    if (seule > 0.001) {
      const haut = sortie(LEVE + 0.24, seule) - (LEVE + 0.36) * retrait;
      const [prof, angle] = [va(pres - 0.02, 0.2, retrait), va(angles(RANGS - 1), 10, retrait)];
      page(lecture > 0.5 ? 8 : 7, prof, angle, va(XF, -0.38, retrait), haut, 0.05, !jour && lecture <= 0, 0.5 * retrait);
      if (lecture > 0 && lecture < 0.99) eclairer(LF + 0.08, HF * (1 - lecture) - HF / 2, 0.012);
    }

    /* Le 5 octobre : la nouvelle grille vient du visiteur et se glisse dans la place, à sa vraie date. Le contour reste : celle de juin manque toujours. */
    if (retourne && arrivee > 0) page(ARRIVEE, va(-3.4, pres, arrivee / 0.75), va(0, angles(RANGS - 1), arrivee / 0.75), va(-0.2, XF, arrivee / 0.75), va(0.95, LEVE - 0.3, (arrivee - 0.35) / 0.65), 0.045, arrivee < 1);
    /*
      La réponse prête attend contre la façade, puis suit le choix. La fiche va se poser en tête, dans la lumière. La réponse reste contre la
      façade, à portée de main : elle sort seulement si l'auditrice pose la question. La page du carnet avance avec sa note, un peu
      derrière elle. La place de M. Orsival reste vide dans les trois cas.
    */
    const carnet = retourne ? 0 : apres(RETRAIT, 0.5, 0.8);
    if (!retourne && etat.lettre > 0.02 && etat.voile < 0.98) {
      const monte = doux(borne(etat.lettre));
      const t = borne(g / 0.85);
      const garde = choix === 1;
      const arc = garde ? 0 : Math.sin(Math.PI * doux(t)) * 0.5;
      const [prof, angle, cote] = [garde ? 0.3 : va(0.3, LONG - 0.35, t), garde ? 6 : 6 * (1 - t), va(-0.36, -0.38, t)];
      const haut = va(-0.5, 0.36, monte) + arc + 0.12 * doux(t);
      page(LETTRE + choix, prof, angle, cote, haut, 0.05, false);
      if (choix === 2) page(TRACE, prof, angle, cote + 0.24 * monte, haut + 0.24 * monte, 0.02, false);
    }
    /* Ce qu'il reste du 11 juin : la page du carnet attend au pied de la place vide, sans la remplir. */
    if (carnet > 0.001 && !(choix === 2 && etat.lettre > 0.02)) page(TRACE, 0.34, 9, XF - 0.06, sortie(-0.02, carnet), 0.05, !jour && bref(depuis(RETRAIT, 0.6), 0.8));
    for (const m of mobiles) m.instanceMatrix.needsUpdate = true;
    pages.cases.needsUpdate = etiquettes.cases.needsUpdate = true;
    if (!jour) partages.uPasse.value.set(1 - 0.2 * ouvert, 1);
    return null;
  }

  return { groupe, charger, placer, libre: 24 };
}
