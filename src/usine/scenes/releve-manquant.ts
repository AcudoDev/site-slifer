import { BoxGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { matiere, partages, piece, PORTE_1 } from "../matieres";
import { allume, borne, bref, CASE, creerChemises, creerFilm, creerHorloge, dessinerPage, doux, HAUT, instances, laque, lisse, pageDe, papierClair, RAD, toile, va, type Donnees, type Scene } from "../scene";
import type { Etat } from "../vues";

/*
  L'acompte sans facture : un mur de casiers dans la porte du hall clair. Chaque pièce rangée ferme une fenêtre de jour :
  quand tout est rangé, la lumière ne passe plus que par la place de la facture que personne ne réclamait.
  Un devis nommé « facture » occupe d'abord cette place. Lu, il s'en retire.
*/

const COLONNES = 3;
const RANGEES = 4;
const PLACES = COLONNES * RANGEES;
/** Meuble, en mètres : épaisseur des planches, ouverture d'une place, socle, profondeur. Il remplit l'ouverture de la porte. */
const E = 0.03;
const L = 0.62;
const H = 0.55;
const SOCLE = 0.08;
const PROF = 0.3;
const xDe = (c: number) => (c - 1) * (L + E);
const yDe = (r: number) => SOCLE + E + H / 2 + r * (H + E);
/** Colonne et rangée (comptée du bas) d'une place. La place vide est au milieu, à hauteur d'yeux. */
const lieuDe = (place: number) => [(place - 1) % COLONNES, RANGEES - 1 - Math.floor((place - 1) / COLONNES)] as const;
const TROU = 5;
/** Le relevé bancaire : un virement y dépasse sa facture. Son bord s'allume quand la page le dit, à la troisième étape. */
const RELEVE = 12;
const [CT, RT] = lieuDe(TROU);
/** Chemise de casier. */
const LC = 0.6;
const HC = 0.5;
const EC = 0.012;
/** Le bac s'arrête ici, devant le mur. Il arrive de derrière le visiteur. */
const BAC = 56.5;
const VRAC = [14, 22, 27, 12, 28, 15, 24, 10, 22, 8, 30, 14, 26, 18];

/** Fin de chaque étape du film, en secondes. */
const FIN = [0, 1.2, 3.3, 3.8, 5.4, 5.9];

export default function creer(leger: boolean): Scene {
  const groupe = new Group();
  /* Le meuble : quatre montants, cinq tablettes, un socle. Origine au centre du bas, face vers le visiteur. */
  const large = COLONNES * L + (COLONNES + 1) * E;
  const haut = RANGEES * H + (RANGEES + 1) * E;
  const barres = [
    ...Array.from({ length: COLONNES + 1 }, (_, i) => piece(new BoxGeometry(E, haut, PROF).translate(-large / 2 + E / 2 + i * (L + E), SOCLE + haut / 2, 0), 0)),
    ...Array.from({ length: RANGEES + 1 }, (_, i) => piece(new BoxGeometry(large, E, PROF - 0.004).translate(0, SOCLE + E / 2 + i * (H + E), 0), 0)),
    piece(new BoxGeometry(large, SOCLE, PROF).translate(0, SOCLE / 2, 0), 1),
  ];
  const meuble = new Mesh(mergeGeometries(barres)!, laque());
  meuble.castShadow = meuble.receiveShadow = true;

  const chemises = creerChemises(leger, 16, LC, HC, EC);
  /* Le fond d'une place se ferme derrière la pièce posée : sans lui, un filet de jour l'entourerait. */
  const volets = instances(piece(new PlaneGeometry(L + 0.01, H + 0.01), 0), matiere({ teintes: [["#1a2025", "#e6eaec"]], rugosite: 0.9, reflets: 0.1 }), PLACES);
  volets.castShadow = false;
  const mobiles = [...chemises.maillages, volets];

  /* La place vide : son cadre, le trait qui lit la pièce trompeuse, et la nuit vue depuis le hall clair. */
  const e = 0.013;
  const force = { value: 0 };
  const cadre = new Mesh(
    mergeGeometries([
      ...[-1, 1].map((c) => piece(new BoxGeometry(L, e, e).translate(0, (c * (H - e)) / 2, 0), 0)),
      ...[-1, 1].map((c) => piece(new BoxGeometry(e, H, e).translate((c * (L - e)) / 2, 0, 0), 0)),
    ])!,
    allume(force),
  );
  const trait = new Mesh(piece(new BoxGeometry(LC + 0.06, 0.012, 0.012), 0), allume());
  const nuit = new Mesh(new PlaneGeometry(L, H), new MeshBasicMaterial());

  /* La réponse déjà écrite. */
  const papier = toile(CASE, HAUT, leger ? 1 : 1.5);
  const lettre = new Mesh(pageDe(LC, HC, EC), papierClair(papier.texture));
  groupe.add(meuble, ...mobiles, cadre, trait, nuit, lettre);
  groupe.traverse((m) => (m.frustumCulled = false));

  const M = new Matrix4();
  const pellicule = creerFilm(FIN);
  const horloge = creerHorloge();
  let mur: Donnees | null = null;
  let source = "";
  let ecrite = -1;
  /** Rang de départ de chaque pièce : du bord vers le centre, la lumière se resserre d'elle-même. La trompeuse ferme le mur. */
  let departs: number[] = [];
  let arrivee = 0;

  function charger(texte: string) {
    if (texte === source) return;
    source = texte;
    mur = JSON.parse(texte) as Donnees;
    /* Sur la page, quatre colonnes : la place vide est la sixième. Ici, trois colonnes : c'est la cinquième. */
    for (const p of mur.pieces) p.place = p.place === 6 ? 5 : p.place === 5 ? 6 : p.place;
    ecrite = -1;
    pellicule.recommencer();
    arrivee = 0;
    chemises.ecrire([...mur.pieces.map((p) => p.mot), mur.arrivee]);
    const loin = (place: number) => {
      const [c, r] = lieuDe(place);
      return place === TROU ? -1 : Math.hypot((c - CT) * 0.9, r - RT);
    };
    const ordre = mur.pieces.map((p, i) => ({ i, d: loin(p.place) })).filter(({ i }) => mur!.pieces[i]!.place);
    ordre.sort((a, b) => b.d - a.d);
    departs = mur.pieces.map((_, i) => ordre.findIndex((o) => o.i === i));
  }

  function placer(x: number, etat: Etat, temps: number, page: DOMStringMap, fige: boolean): number | null {
    const s0 = etat.s;
    const dt = horloge(temps);
    const jour = s0 >= PORTE_1;
    /* Dans l'épaisseur de la porte, le visiteur traverse : ni mur derrière lui, ni mur retourné. */
    const la = !jour || s0 > PORTE_1 + 4;
    /* Sur le premier écran, le film ne se voit pas : il se remet au début d'un coup. À la décision, tout est rangé, même si le visiteur n'a pas lancé la ligne. */
    const film = pellicule.avancer(dt, etat.lettre > 0.02 ? FIN.length - 1 : Number(page.etape), fige || etat.rangement === 1);
    if (page.arrive === undefined) arrivee = 0;
    else if (fige) arrivee = 1;
    else if (jour && etat.voile < 0.25) arrivee = Math.min(1, arrivee + dt / 1.1);
    chemises.vider();
    volets.count = 0;
    for (const m of [meuble, cadre, trait, nuit, ...mobiles]) m.visible = la;

    /* Côté nuit : dans l'épaisseur du mur. Côté jour : le même meuble, retourné, juste après la porte. */
    const face = jour ? PORTE_1 + 0.68 : PORTE_1 - 0.34;
    const sens = jour ? -1 : 1;
    meuble.position.set(x, 0, -(face + (sens * PROF) / 2));
    meuble.rotation.y = jour ? Math.PI : 0;

    const poser = (i: number, x0: number, y: number, s: number, angle: number, lacet: number, lue: boolean, pale = 0) =>
      chemises.poser({ image: i, x: x + x0, y, s, angle, lacet: lacet + (jour ? 180 : 0), lue, pale });
    const fermer = (c: number, r: number) => {
      M.makeRotationY(jour ? Math.PI : 0).setPosition(x + xDe(c) * sens, yDe(r), -(face + sens * (PROF - 0.02)));
      volets.setMatrixAt(volets.count++, M);
    };
    const ranger = (i: number, place: number, pale: number, lue = false) => {
      const [c, r] = lieuDe(place);
      poser(i, xDe(c) * sens, yDe(r) - H / 2 + 0.002, face + sens * 0.05, 5, 0, lue, pale);
      fermer(c, r);
    };

    /* Le premier écran montre le mur rangé. En descendant, tout revient au bac, qui arrive de derrière le visiteur. */
    const range = borne(etat.rangement);
    const venue = borne((0.7 - range) / 0.7);
    const sBac = venue > 0.02 ? va(51.2, BAC, venue) : null;
    const vol = film - FIN[1]!;
    const lecture = (film - FIN[3]!) / 0.65;
    const retrait = borne((film - FIN[3]! - 0.75) / 0.85);
    const palir = borne((film - FIN[2]!) / 0.4);
    let ouvertes = PLACES;
    if (la)
      mur!.pieces.forEach((p, i) => {
        const trompe = p.place === TROU;
        const pale = p.pale ? (jour ? 0.14 : 0.45 * palir) : 0;
        if (jour) return void (p.place && !trompe && ranger(i, p.place, pale));
        const bs = (sBac ?? 51.2) - 0.76 + 0.115 * i;
        const desordre = venue * (1 - borne(vol * 3));
        const angle = 20 + (VRAC[i % VRAC.length]! - 20) * desordre;
        const lacet = Math.sin(i * 7.1) * 7 * desordre;
        const bx = Math.sin(i * 4.3) * 0.05 * desordre;
        const by = 0.066 + Math.max(0, Math.sin(i * 3.7)) * 0.05 * desordre;
        /* Lecture : le bord de chaque chemise s'allume, de l'arrière vers l'avant. Puis celui des pièces mises à part. */
        const lue = bref(film - (mur!.pieces.length - 1 - i) * 0.045, 0.5) || (p.apart && !p.place && bref(film - FIN[2]!, 0.45));
        if (!p.place) return void (sBac !== null && poser(i, bx, by, bs, angle, lacet, lue, pale));
        const parFilm = borne((vol - departs[i]! * 0.11) / 0.78) * (trompe ? 1 - retrait : 1);
        const parDefilement = trompe ? 0 : borne(range * 1.6 - departs[i]! * 0.05);
        const t = Math.max(parFilm, parDefilement);
        ouvertes -= lisse(0.8, 1, t);
        if (t >= 1) return ranger(i, p.place, pale, p.place === RELEVE && film > FIN[2]! && film <= FIN[3]!);
        if (t === 0 && sBac === null) return;
        /* Départ droit vers le haut, arrivée de face : une pièce ne traverse jamais une tablette. */
        const [c, r] = lieuDe(p.place);
        const v = doux(t);
        const q = 1 - v;
        const courbe = (a: number, b: number, c1: number, d: number) => q * q * q * a + 3 * q * q * v * b + 3 * q * v * v * c1 + v * v * v * d;
        const [fx, fy, fs] = [xDe(c), yDe(r) - H / 2 + 0.002, face + 0.05];
        poser(i, courbe(bx, bx, fx, fx), courbe(by, by + 0.7, fy, fy), courbe(bs, bs, fs - 0.9, fs), angle + (5 - angle) * v, lacet * q, lue || (vol > 0 && t > 0 && !retrait), pale);
      });

    /* La pièce attendue arrive enfin. Elle vient du visiteur, par le bas de l'image : depuis le noir, le fond de la place la cacherait. */
    const recue = doux(arrivee);
    if (jour && la && arrivee > 0) {
      chemises.poser({ onglet: 1, image: mur!.pieces.length, x, y: va(-0.1, yDe(RT) - H / 2 + 0.002, arrivee / 0.7), s: va(s0 - 1.6, face - 0.05, (arrivee - 0.1) / 0.9), angle: 5, lacet: 180, lue: arrivee < 1 });
      if (recue > 0.98) fermer(CT, RT);
    }
    if (!jour) {
      const part = Math.max(0, ouvertes - 1) / (PLACES - 1);
      partages.uPasse.value.set((0.34 + 0.12 * part) * borne(ouvertes), part ** 0.8);
    }
    chemises.finir();
    volets.instanceMatrix.needsUpdate = true;

    force.value = jour ? 1 - recue : Math.max(lisse(0.8, 1, range), borne((film - FIN[4]!) / 0.5));
    cadre.visible &&= force.value > 0.02;
    cadre.position.set(x, yDe(RT), -(face + sens * 0.01));
    trait.visible &&= !jour && lecture > 0 && lecture < 1;
    trait.position.set(x, yDe(RT) + 0.24 - 0.48 * lecture, -(face + 0.02));
    nuit.material.color.copy(partages.uNuit.value);
    nuit.visible &&= jour && recue < 0.99;
    nuit.rotation.y = Math.PI;
    nuit.position.set(x, yDe(RT), -(face - PROF + 0.01));

    /*
      La réponse prête : elle monte sous la place vide pendant la décision, puis suit le choix du visiteur.
      Relancer : elle passe par la place et part devant. Avancer : elle s'y pose, puis précède le visiteur. Appeler : elle vient à lui, puis dans sa main.
    */
    const choix = Number(page.choix ?? 0) % 3;
    const g = borne(etat.lettre - 1);
    lettre.visible = etat.lettre > 0.02 && etat.voile < 0.98 && s0 < PORTE_1 + 4 && !(jour && choix === 2);
    if (lettre.visible) {
      if (ecrite !== choix) {
        ecrite = choix;
        dessinerPage(papier.c, mur!.lettres[choix] ?? "", 0, 0, true);
        papier.texture.needsUpdate = true;
      }
      const pret = 0.3 + 0.46 * doux(borne(etat.lettre));
      let [y, s, droite] = [pret, PORTE_1 - 0.8, 0];
      if (choix === 0) [y, s, droite] = [va(pret, yDe(RT) - 0.24, g / 0.45), va(s, PORTE_1 + 6, (g - 0.4) / 0.6), g];
      if (choix === 1) [y, s, droite] = [va(pret, yDe(RT) - 0.27, g / 0.55), va(s, PORTE_1 - 0.44, (g - 0.4) / 0.6), g];
      if (choix === 2) [y, s, droite] = [g < 0.5 ? va(pret, yDe(RT) - 0.33, g / 0.5) : va(yDe(RT) - 0.33, 0, (g - 0.5) / 0.5), va(s, s0 + 1.5, g / 0.55), g];
      if (choix !== 2) s = Math.max(s, s0 + 2.4);
      lettre.position.set(x, y, -s);
      lettre.rotation.x = -10 * (1 - doux(droite)) * RAD;
      lettre.scale.setScalar(doux(borne(etat.lettre * 3)) * (choix === 1 ? 1 - 0.2 * doux(g) : 1));
    }
    return jour ? null : sBac;
  }

  return { groupe, charger, placer };
}
