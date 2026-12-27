import { BoxGeometry, CustomBlending, DoubleSide, Group, Mesh, NoColorSpace, OneFactor, PlaneGeometry, SrcAlphaFactor } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { matiere, partages, piece, PORTE_1 } from "../matieres";
import { allume, borne, bref, creerChemises, creerFilm, creerHorloge, doux, laque, police, RAD, toile, va, type Donnees, type Scene } from "../scene";
import type { Etat } from "../vues";

/*
  Les trente-deux réponses, remplissage provisoire. Huit fichiers sur vingt-cinq, puis les deux adresses du robot de tonte, l'une derrière
  l'autre dans la porte du hall clair : facturé au dépôt, livré chez le gérant. À remplacer par la passerelle de trente-deux feuilles posées
  à plat : `paiements` donne ses lignes, l'étape où chacune se pose et celles qui restent ouvertes.
*/

interface Feuille {
  numero: string;
  date: string;
}
interface Reponses extends Donnees {
  /** Rangs des fichiers montrés, comptés de 1. */
  montre: number[];
  /** Rangs dans `montre`, comptés de 1. */
  paires: [number, number][];
  bon: number;
  emetteur: string;
  feuilles: [Feuille, Feuille];
  lignes: [string, string][];
  total: string;
  reponse: Feuille;
}

/** Grandes feuilles, en mètres, et la barre qui les porte. */
const L = 1.3;
const H = L * 1.415;
const BARRE = 2.3;
/** Côté nuit, juste avant la porte. Côté jour, juste après. */
const NUIT = PORTE_1 - 0.62;
const JOUR = PORTE_1 + 0.6;
const BAC = 56.5;
const VRAC = [14, 22, 27, 12, 28, 15, 24, 10];

/** Fin de chaque étape du film, en secondes : arrivée, lecture, rapprochement, la 7 et la 8, les sommes, ses achats, le robot. */
const FIN = [0, 1.6, 2, 4.2, 6.4, 6.8, 9.8];
/** Étapes après lesquelles se lèvent les pièces qui vont ensemble, puis les deux feuilles. */
const PAIRES = 2;
const ROBOT = 5;

/** Une feuille à contre-jour : elle renvoie un peu de lumière et laisse passer le reste, sauf là où il y a de l'encre. */
function creerFeuille(leger: boolean) {
  const papier = toile(1000, 1415, leger ? 0.62 : 1);
  papier.texture.colorSpace = NoColorSpace;
  const marque = { value: 0 };
  const pale = { value: 0 };
  /* Le jour qui l'éclaire par derrière : il ne vient que devant la porte. */
  const lueur = { value: 0 };
  const matiereFeuille = matiere({
    teintes: [["#ffffff", "#ffffff"]],
    rugosite: 0.9,
    reflets: 0.1,
    carte: papier.texture,
    entete: "uniform float uMarque; uniform float uPale; uniform float uLueur;",
    uniformes: { uMarque: marque, uPale: pale, uLueur: lueur },
    fin: /* glsl */ `
      vec2 dessin = texture2D(map, vMapUv).rg;
      float encre = dessin.r, repere = dessin.g * uMarque * (1.0 - encre);
      float blanc = mix(1.0, 0.62, uPale);
      vec3 rendu = vec3(0.95, 0.985, 1.0) * mix(0.03 + 0.12 * uLueur + 0.05 * min(recu, 1.4), 0.97 * blanc, jour) * (1.0 - encre * mix(0.9, 0.93, jour));
      outgoingLight = mix(rendu, mix(uCyan * 0.95, uCyan * 1.05, jour), repere * 0.86);
      diffuseColor.a = (1.0 - jour) * (1.0 - encre * 0.96) * (1.0 - repere * 0.9) * mix(0.74, 0.67, uLueur) * blanc;`,
  });
  matiereFeuille.transparent = true;
  matiereFeuille.blending = CustomBlending;
  matiereFeuille.blendSrc = OneFactor;
  matiereFeuille.blendDst = SrcAlphaFactor;
  matiereFeuille.side = DoubleSide;
  matiereFeuille.depthWrite = false;
  /* Origine au milieu du bord haut, là où elle est tenue. */
  const feuille = new Mesh(piece(new PlaneGeometry(L, H).translate(0, -H / 2, 0), 0), matiereFeuille);
  const attache = new Mesh(mergeGeometries([-1, 1].map((c) => piece(new BoxGeometry(0.09, 0.05, 0.03).translate(c * L * 0.36, 0.005, 0), 1)))!, laque());
  const groupe = new Group();
  groupe.add(feuille, attache);
  return { groupe, feuille, attache, marque, pale, lueur, papier };
}

/** Rouge : l'encre. Vert : ce qui sera marqué. `droite` : ses mentions propres sont à droite, pour ne jamais recouvrir celles de l'autre. */
function ecrire({ c, texture }: ReturnType<typeof toile>, d: Reponses, f: Feuille, droite: boolean) {
  c.globalCompositeOperation = "source-over";
  c.fillStyle = "#000";
  c.fillRect(0, 0, 1000, 1415);
  c.globalCompositeOperation = "lighter";
  const texte = (t: string, x: number, y: number, corps: number, graisse: number, a: CanvasTextAlign = "left") => {
    c.fillStyle = "#f00";
    c.font = `${graisse} ${corps}px ${police()}`;
    c.textAlign = a;
    c.fillText(t, x, y);
    return c.measureText(t).width;
  };
  const cote = droite ? 920 : 80;
  const a = droite ? "right" : "left";
  texte(d.emetteur, 80, 132, 56, 560);
  for (const [t, y, corps, graisse] of [
    [f.numero, 296, 70, 660],
    [f.date, 402, 66, 560],
  ] as const) {
    const l = texte(t, cote, y, corps, graisse, a);
    c.fillStyle = "#0f0";
    c.fillRect(droite ? cote - l - 20 : cote - 20, y - corps * 0.92, l + 40, corps * 1.22);
  }
  c.fillStyle = "#f00";
  c.fillRect(80, 486, 840, 7);
  d.lignes.forEach(([nom, montant], i) => {
    texte(nom, 80, 604 + i * 118, 62, 500);
    texte(montant, 920, 604 + i * 118, 62, 500, "right");
    c.fillStyle = "#700";
    c.fillRect(80, 638 + i * 118, 840, 3);
  });
  texte(d.total, 920, 1210, 118, 660, "right");
  c.fillStyle = "#f00";
  c.fillRect(80, 1268, 840, 7);
  texture.needsUpdate = true;
}

export default function creer(leger: boolean): Scene {
  const groupe = new Group();
  const chemises = creerChemises(leger, 9);
  const barre = new Mesh(
    mergeGeometries([piece(new BoxGeometry(2.9, 0.035, 0.035), 0), ...[-1, 1].map((c) => piece(new BoxGeometry(0.008, 3, 0.008).translate(c * 1.15, 1.5, 0), 1))])!,
    laque(),
  );
  barre.castShadow = barre.receiveShadow = true;
  const [une, deux, reponse] = [creerFeuille(leger), creerFeuille(leger), creerFeuille(leger)];
  /* La place de la réponse qui manque. */
  const e = 0.012;
  const force = { value: 0 };
  const vide = new Mesh(
    mergeGeometries([
      ...[0, 1].map((c) => piece(new BoxGeometry(0.6, e, e).translate(0, e / 2 + c * (0.5 - e), 0), 0)),
      ...[-1, 1].map((c) => piece(new BoxGeometry(e, 0.5, e).translate((c * (0.6 - e)) / 2, 0.25, 0), 0)),
    ])!,
    allume(force),
  );
  groupe.add(...chemises.maillages, barre, une.groupe, deux.groupe, reponse.groupe, vide);
  groupe.traverse((m) => (m.frustumCulled = false));

  const pellicule = creerFilm(FIN);
  const horloge = creerHorloge();
  let d: Reponses | null = null;
  let source = "";
  let arrivee = 0;

  function charger(texte: string) {
    if (texte === source) return;
    source = texte;
    d = JSON.parse(texte) as Reponses;
    d.pieces = d.montre.map((r) => d!.pieces[r - 1]!);
    pellicule.recommencer();
    arrivee = 0;
    chemises.ecrire([...d.pieces.map((p) => p.mot), d.arrivee]);
    ecrire(une.papier, d, d.feuilles[0], false);
    ecrire(deux.papier, d, d.feuilles[1], true);
    ecrire(reponse.papier, d, d.reponse, true);
  }

  function placer(x: number, etat: Etat, temps: number, page: DOMStringMap, fige: boolean): number | null {
    const s0 = etat.s;
    const dt = horloge(temps);
    const jour = s0 >= PORTE_1;
    /* Une fois la porte passée, tout est derrière le visiteur jusqu'à ce qu'il se retourne. */
    const retourne = s0 > PORTE_1 + 4;
    const film = pellicule.avancer(dt, etat.lettre > 0.02 ? FIN.length - 1 : Number(page.etape), fige || etat.rangement === 1);
    if (page.arrive === undefined) arrivee = 0;
    else if (fige) arrivee = 1;
    else if (retourne && etat.voile < 0.25) arrivee = Math.min(1, arrivee + dt / 3);
    chemises.vider();

    barre.visible = !jour || retourne;
    barre.position.set(x, BARRE + 0.03, -(jour ? JOUR : NUIT));
    /* Le premier écran montre la fin de la comparaison. En descendant, le bac arrive de derrière le visiteur. */
    const range = borne(etat.rangement);
    const venue = borne((0.7 - range) / 0.7);
    const sBac = venue > 0.02 ? va(51.2, BAC, venue) : null;
    const depuis = (n: number) => film - FIN[n]!;
    /** Une grandeur qui suit le film, ou qui est déjà faite sur le premier écran. */
    const fait = (n: number, retard: number, duree: number) => Math.max(doux(borne((depuis(n) - retard) / duree)), doux(borne(range * 1.5 - 0.2)));

    /* 1. Lecture : les bords s'allument, puis les pièces qui se ressemblent se rapprochent. */
    const paire = new Map<number, { k: number; c: number }>(d!.paires.flatMap(([a, b], k) => [[a - 1, { k, c: -1 }], [b - 1, { k, c: 1 }]] as [number, { k: number; c: number }][]));
    const tri = doux(borne((film - 0.8) / 0.8));
    const bon = d!.bon - 1;
    const pose = fait(ROBOT, 2, 0.8);
    /* La facture et la place vide : sous les feuilles au premier écran, sur les côtés quand le bac est là. */
    const cote = va(0.98, 0.33, range);
    const haut = va(0.52, 0, range);
    if (!jour)
      d!.pieces.forEach((_, i) => {
        const p = paire.get(i);
        const rang = p ? p.k * 0.42 + (p.c + 1) * 0.045 : i === bon ? 1.22 : 1.44;
        const bs = (sBac ?? 51.2) - 0.72 + va(i * 0.2, rang, tri);
        const desordre = venue * (1 - tri);
        const angle = 18 + (VRAC[i % VRAC.length]! - 18) * desordre;
        const lacet = Math.sin(i * 7.1) * 7 * desordre;
        const bx = Math.sin(i * 4.3) * 0.05 * desordre;
        const by = 0.066 + Math.max(0, Math.sin(i * 3.7)) * 0.05 * desordre;
        const lue = bref(film - (7 - i) * 0.07, 0.5);
        /* 5. La facture du robot se place sous la première feuille. */
        if (i === bon && pose > 0) return void chemises.poser({ image: i, x: x + va(bx, -cote, pose), y: va(by, haut, pose), s: va(bs, NUIT - 0.12, pose), angle: angle * (1 - pose), lue: lue || (pose > 0.05 && pose < 0.98) });
        if (sBac === null) return;
        /* 2 et 3. Deux pièces se lèvent devant le jour et se recouvrent. La copie reste derrière sa jumelle, les tickets se séparent. */
        if (p && p.k < 2) {
          const t = depuis(p.k + PAIRES);
          const leve = doux(borne(t / 0.6)) * (1 - doux(borne((t - 1.55) / 0.6)));
          const joint = doux(borne((t - 0.55) / 0.45));
          const fondue = p.k === 0 && p.c === 1;
          const ecart = p.k === 0 ? va(0.34, 0, joint) : va(0.34, 0.05, joint) + 0.29 * doux(borne((t - 1.1) / 0.35));
          return void chemises.poser({
            image: i,
            x: x + va(bx, p.c * ecart, leve),
            y: va(by, 1.02, leve),
            s: va(bs, BAC + 0.9 + p.c * 0.02, leve),
            angle: angle * (1 - leve),
            lacet: lacet * (1 - leve),
            lue: lue || (t > 0 && leve > 0.05 && t < 1.5),
            pale: fondue ? 0.5 * borne((t - 1) / 0.4) : 0,
          });
        }
        chemises.poser({ image: i, x: x + bx, y: by, s: bs, angle, lacet, lue });
      });
    chemises.finir();

    /* 4. Les deux feuilles sortent de leur chemise, montent à la barre, puis se superposent. */
    const g = borne(etat.lettre - 1);
    /* Demander : la seconde feuille reste sur le seuil. Son compte : elle s'en va. Garder : les deux entrent. */
    const choix = [2, 0, 1][Number(page.choix ?? 0) % 3]!;
    /* La réponse vient du visiteur, recouvre la seconde feuille, puis les deux s'en vont ensemble. */
    const recu = doux(borne(arrivee / 0.5));
    const partie = doux(borne((arrivee - 0.62) / 0.38));
    reponse.groupe.visible = retourne && arrivee > 0 && partie < 1;
    reponse.groupe.rotation.y = Math.PI;
    reponse.groupe.position.set(x + va(0.7, 4.2, partie), va(0.6, BARRE, recu), -va(s0 - 1.4, JOUR + 0.09, recu));
    /* Le rang se pose sur le groupe, comme pour les deux feuilles : c'est lui qui décide de l'ordre du dessin. */
    reponse.groupe.renderOrder = 3;
    const monte = [fait(ROBOT, 0, 1.1), fait(ROBOT, 0.18, 1.1)];
    const superpose = fait(ROBOT, 1.25, 0.65);
    const marques = Math.max(borne((depuis(ROBOT) - 1.95) / 0.35), borne(range * 3 - 2));
    [une, deux].forEach((f, i) => {
      const c = i ? 1 : -1;
      const m = monte[i]!;
      const o = f.groupe;
      f.pale.value = 0;
      f.lueur.value = m;
      f.marque.value = marques;
      o.rotation.set(0, 0, 0);
      o.scale.setScalar(1);
      if (!jour || !retourne) {
        /* Après la réponse : ce qui est saisi passe la porte devant le visiteur, ce qui est écarté part dans le noir, ce qui attend reste sur le seuil. */
        const passe = i === 0 || choix === 1;
        const depart = NUIT + (i ? 0.05 : 0);
        o.visible = m > 0 && etat.voile < 0.98;
        o.scale.setScalar(va(0.42, 1, m));
        let [px, py, ps] = [va(0, c * 0.4 * (1 - superpose), m), va(0.62, BARRE, m), va((sBac ?? BAC) + (i ? 0.33 : 0.24), depart, m)];
        const t = doux(borne((g - (passe ? 0.25 : 0)) / 0.75));
        if (passe) {
          const devant = Math.max(PORTE_1 + 6.2, s0 + 4.4);
          [px, py, ps] = [px + t * (choix === 1 ? c * 0.72 : -0.95), py + t * 0.25, va(ps, devant, t)];
          o.rotation.y = -c * 12 * RAD * t * (choix === 1 ? -1 : 1);
        } else if (choix === 0) {
          [px, ps] = [px + 2.7 * t, ps - 0.5 * t];
          f.pale.value = t;
        } else {
          px += 1.28 * t;
          ps -= 0.35 * t;
          o.rotation.y = -28 * RAD * t;
        }
        f.marque.value *= passe ? 1 - t : choix === 0 ? 1 - t : 1;
        o.position.set(x + px, py, -ps);
      } else {
        /* Le lendemain, vu du hall clair : la première reste, la seconde a pâli. */
        o.visible = true;
        o.rotation.y = Math.PI;
        f.marque.value = 0;
        f.pale.value = i;
        if (i) o.visible = partie < 1;
        o.position.set(x + (i ? va(0.7, 4.2, partie) : va(-0.7, 0, partie)), BARRE, -(JOUR + 0.05));
      }
      f.attache.visible = o.visible;
      o.renderOrder = i ? 1 : 2;
      f.feuille.renderOrder = i ? 1 : 2;
      f.feuille.castShadow = jour;
    });

    const absent = pose * (1 - doux(borne(g / 0.5)));
    force.value = jour ? 0 : absent;
    vide.visible = !jour && absent > 0.02;
    vide.position.set(x + cote, haut, -(NUIT - 0.12));

    if (!jour) {
      const couvre = Math.min(monte[0]!, monte[1]!) * (1 - doux(borne(g * 1.4)));
      partages.uPasse.value.set(1 - 0.42 * couvre, 1 - 0.3 * couvre);
    }
    return jour ? null : sBac;
  }

  return { groupe, charger, placer };
}
