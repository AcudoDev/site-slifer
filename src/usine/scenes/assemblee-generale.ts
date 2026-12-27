import { BoxGeometry, CustomBlending, DoubleSide, Group, InstancedBufferAttribute, Matrix4, Mesh, MeshBasicMaterial, NoColorSpace, OneFactor, PlaneGeometry, SrcAlphaFactor } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { matiere, partages, piece, PORTE_1 } from "../matieres";
import { allume, borne, bref, creerChemises, creerFilm, creerHorloge, doux, instances, laque, lisse, police, RAD, toile, va, type Donnees, type Scene } from "../scene";
import type { Etat } from "../vues";

/*
  L'assemblée générale : un store devant la porte du hall clair, une lame par point de l'ordre du jour. Le nom du point est découpé
  dans la lame. Quand un point est contrôlé, sa lame se ferme : le jour baisse d'un cran et ne passe plus que par les lettres.
*/

interface Assemblee extends Donnees {
  lames: { n: string; mot: string; pieces: number[] }[];
  /** Rangs comptés de 1 : la lame qui se rouvre et attend la décision, celle de l'envoi, le devis incomplet, puis les pièces des trois demandes. */
  rouvre: number;
  envoi: number;
  expire: number;
  demandes: number[];
  recu: string;
}

/** Le store, en mètres. Il couvre l'ouverture de la porte. */
const N = 9;
const L = 2.12;
const PAS = 0.25;
const H = 0.246;
const E = 0.009;
const HAUT = 2.37;
const yDe = (i: number) => HAUT - (i + 0.5) * PAS;
const BAS = HAUT - N * PAS - 0.02;
const yApart = yDe(N - 1) - 0.06;
/** Points d'écriture par mètre. */
const FIN_TRAIT = 940;

const NUIT = PORTE_1 - 0.42;
const JOUR = PORTE_1 + 0.46;
const BAC = 56.9;
const VRAC = [14, 22, 27, 12, 28, 15, 24, 10, 19];
/** Une lame ouverte est à plat. Celle qui se rouvre reste inclinée : on lit encore son nom. */
const OUVERTE = 90;
const ROUVERTE = 50;
/** Votre choix : fermée, retenue par le devis attendu, ou pendue à part sous le store. */
const CHOISIE = [0, 44, 38];

/** Fin de chaque étape du film, en secondes : les demandes, les lames, l'envoi, le devis incomplet, les travaux égaux, la décision. */
const FIN = [0, 1.4, 5.4, 6.9, 8.7, 9.7, 10.6];

export default function creer(leger: boolean): Scene {
  const groupe = new Group();
  const chemises = creerChemises(leger, 10, 0.42, 0.3, 0.01);

  /* Les lames : blanches, percées de leurs lettres. Le jour passe par les lettres, sans découper la forme. */
  const [lt, ht] = [Math.round(L * FIN_TRAIT), Math.round(PAS * FIN_TRAIT)];
  const planche = toile(lt, ht * N, leger ? 0.5 : 1);
  planche.texture.colorSpace = NoColorSpace;
  const pleine = 6 / lt;
  const faces = [0, Math.PI].map((r) => {
    const g = new PlaneGeometry(L, H).rotateY(r).translate(0, 0, r ? -E / 2 : E / 2);
    const [p, uv] = [g.attributes.position!, g.attributes.uv!];
    for (let k = 0; k < uv.count; k++) uv.setXY(k, p.getX(k) / L + 0.5, 1 - (0.5 - (p.getY(k) / PAS) * 0.98) / N);
    return piece(g, 0);
  });
  const chants = [-1, 1].flatMap((c) => {
    const [a, b] = [new BoxGeometry(L, 0.002, E).translate(0, (c * H) / 2, 0), new BoxGeometry(0.002, H, E).translate((c * L) / 2, 0, 0)];
    for (const g of [a, b]) for (let k = 0; k < g.attributes.uv!.count; k++) g.attributes.uv!.setXY(k, pleine, 1 - pleine);
    return [piece(a, 1), piece(b, 1)];
  });
  const forme = mergeGeometries([...faces, ...chants])!;
  const cases = new InstancedBufferAttribute(new Float32Array(N * 3), 3);
  forme.setAttribute("iCase", cases);
  const matiereLame = matiere({
    teintes: [
      ["#e8edf0", "#ffffff"],
      ["#ffffff", "#c9d2d7"],
    ],
    rugosite: 0.55,
    reflets: 0.3,
    carte: planche.texture,
    planche: true,
    fin: /* glsl */ `
      float lettre = 1.0 - texture2D(map, vMapUv).r;
      /* Une lame est légèrement bombée : elle s'assombrit vers le bas. */
      float galbe = sorte == 0 ? clamp(fract(vMapUv.y * ${N}.0), 0.0, 1.0) : 1.0;
      vec3 nuitee = min(outgoingLight * mix(0.36, 0.66, galbe) + diffuseColor.rgb * 0.2 * max(debout.y, 0.0), vec3(0.8));
      vec3 journee = min(outgoingLight * 1.4, vec3(0.99)) * mix(0.84, 1.0, smoothstep(0.0, 0.75, galbe));
      /* Les lettres gardent un peu de clarté devant le sol du hall, plus gris que ses murs. */
      outgoingLight = (mix(nuitee, journee, jour) * (1.0 - lettre) + vec3(0.3) * lettre * (1.0 - jour)) * (1.0 - vPale);
      diffuseColor.a = lettre;`,
  });
  matiereLame.transparent = true;
  matiereLame.blending = CustomBlending;
  matiereLame.blendSrc = OneFactor;
  matiereLame.blendDst = SrcAlphaFactor;
  matiereLame.shadowSide = DoubleSide;
  const lames = instances(forme, matiereLame, N);

  /* Le bord bas de la lame que l'on contrôle, le tour de celle qui attend, et le trait qui compare les deux devis. */
  const lues = instances(piece(new BoxGeometry(L, 0.012, E + 0.006).translate(0, -H / 2, 0), 0), allume(), N);
  const e = 0.013;
  const force = { value: 0 };
  const tour = new Mesh(
    mergeGeometries([
      ...[-1, 1].map((c) => piece(new BoxGeometry(L, e, E + 0.006).translate(0, (c * (H - e)) / 2, 0), 0)),
      ...[-1, 1].map((c) => piece(new BoxGeometry(e, H, E + 0.006).translate((c * (L - e)) / 2, 0, 0), 0)),
    ])!,
    allume(force),
  );
  const trait = new Mesh(piece(new BoxGeometry(0.012, H, E + 0.008), 0), allume());

  /* Le coffre, la barre du bas et les cordons. */
  const blanc = laque();
  const coffre = new Mesh(piece(new BoxGeometry(L + 0.06, 0.09, 0.12).translate(0, HAUT + 0.05, 0), 0), blanc);
  const barre = new Mesh(piece(new BoxGeometry(L, 0.028, 0.03), 0), blanc);
  const cordons = new Mesh(mergeGeometries([-1, 1].map((c) => piece(new BoxGeometry(0.006, 1, 0.006).translate(c * (L / 2 - 0.09), -0.5, 0.06), 1)))!, blanc);
  for (const m of [coffre, barre]) m.castShadow = m.receiveShadow = true;
  /* La nuit, vue depuis le hall clair. */
  const nuit = new Mesh(new PlaneGeometry(2.04, HAUT), new MeshBasicMaterial());
  groupe.add(...chemises.maillages, lames, lues, tour, trait, coffre, barre, cordons, nuit);
  groupe.traverse((m) => (m.frustumCulled = false));

  const [M, R] = [new Matrix4(), new Matrix4()];
  const pellicule = creerFilm(FIN);
  const horloge = creerHorloge();
  let d: Assemblee | null = null;
  let source = "";
  let arrivee = 0;
  /** Pour chaque lame, l'instant où elle commence à se fermer. Pour chaque pièce, sa lame, puis l'instant où elle part. */
  let fermetures: number[] = [];
  let destins: { lame: number; part: number }[] = [];
  let demandes = new Set<number>();

  function charger(texte: string) {
    if (texte === source) return;
    source = texte;
    d = JSON.parse(texte) as Assemblee;
    pellicule.recommencer();
    arrivee = 0;
    chemises.ecrire([...d.pieces.map((p) => p.mot), d.recu]);
    const { c, texture } = planche;
    c.fillStyle = "#fff";
    c.fillRect(0, 0, lt, ht * N);
    c.fillStyle = "#000";
    c.textBaseline = "alphabetic";
    c.font = `620 ${Math.round(ht * 0.62)}px ${police()}`;
    d.lames.forEach((l, i) => {
      const y = (i + 0.5) * ht + ht * 0.215;
      c.textAlign = "left";
      c.fillText(l.n, ht * 0.8, y);
      c.textAlign = "right";
      c.fillText(l.mot, lt - ht * 0.8, y);
    });
    texture.needsUpdate = true;
    destins = d.pieces.map(() => ({ lame: -1, part: Infinity }));
    let tourDe = 0;
    fermetures = d.lames.map((l, i) => {
      const part = i === d!.envoi - 1 ? FIN[2]! + 0.1 : FIN[1]! + tourDe++ * 0.44;
      l.pieces.forEach((p, k) => (destins[p - 1] = { lame: i, part: part + k * 0.16 }));
      return part + (l.pieces.length ? 0.62 + 0.16 * (l.pieces.length - 1) : 0.3);
    });
    demandes = new Set(d.demandes.map((p) => p - 1));
  }

  function placer(x: number, etat: Etat, temps: number, page: DOMStringMap, fige: boolean): number | null {
    const s0 = etat.s;
    const dt = horloge(temps);
    const jour = s0 >= PORTE_1;
    const retourne = s0 > PORTE_1 + 4;
    const la = !jour || retourne;
    const film = pellicule.avancer(dt, etat.lettre > 0.02 ? FIN.length - 1 : Number(page.etape), fige || etat.rangement === 1);
    if (page.arrive === undefined) arrivee = 0;
    else if (fige) arrivee = 1;
    else if (retourne && etat.voile < 0.25) arrivee = Math.min(1, arrivee + dt / 2.6);
    chemises.vider();
    lames.count = lues.count = 0;
    for (const m of [lames, lues, tour, trait, coffre, barre, cordons]) m.visible = la;
    const place = jour ? JOUR : NUIT;
    const sens = jour ? -1 : 1;

    const range = borne(etat.rangement);
    const venue = borne((0.7 - range) / 0.7);
    const sBac = !jour && venue > 0.02 ? va(51.2, BAC, venue) : null;
    /* Le premier écran montre l'ordre du jour contrôlé. En descendant, les lames se rouvrent une à une. */
    const deja = (i: number) => doux(borne(range * 1.9 - 0.1 - (i % 9) * 0.08));
    const choix = Number(page.choix ?? 0) % 3;
    const g = jour ? 1 : borne((etat.lettre - 1.05) / 0.85);
    const rouvre = d!.rouvre - 1;
    const toit = { y: yDe(rouvre), angle: 0 };
    /* Le store se lève devant le visiteur : les lames s'ouvrent toutes, puis montent dans le coffre. */
    const leve = jour ? 0 : lisse(56.2, 58.7, s0);
    const releve = va(0, 1, (leve - 0.25) / 0.75);
    const yBarre = va(BAS, HAUT - N * 0.012 - 0.04, releve);
    /* En septembre : la toiture sort du store, celles du dessous remontent d'un cran, puis elle revient, pendue à part sous la barre. */
    const part = choix === 2 ? g : 0;
    const remonte = doux(borne((part - 0.3) / 0.35));
    const aPart = part > 0.5;
    const sortie = aPart ? 1 - doux(borne((part - 0.55) / 0.45)) : doux(borne(part / 0.4));

    let passe = 0;
    if (la)
      for (let i = 0; i < N; i++) {
        if (i === rouvre && sortie === 1) continue;
        const t0 = fermetures[i]!;
        const t = jour ? 1 : Math.max(borne((film - t0) / 0.62), 0);
        let angle = OUVERTE * (1 - Math.max(doux(t), deja(i)));
        if (i === rouvre) {
          /* Elle s'était fermée. Elle s'ouvre en grand pour rendre le devis incomplet, puis reste inclinée. */
          const r = film - FIN[3]!;
          const rend = jour ? ROUVERTE : r < 1.25 ? va(0, OUVERTE, r / 0.5) : va(OUVERTE, ROUVERTE, (r - 1.25) / 0.5);
          angle = Math.max(angle, ROUVERTE * deja(i), r > 0 || jour ? rend : 0);
          angle = va(angle, CHOISIE[choix]!, (g - 0.25) / 0.6);
          if (jour) angle = arrivee < 0.5 ? va(CHOISIE[choix]!, OUVERTE, (arrivee - 0.12) / 0.2) : va(OUVERTE, 0, (arrivee - 0.62) / 0.3);
        }
        const monte = i > rouvre ? remonte * PAS : 0;
        const pose = i === rouvre && aPart ? yApart : yDe(i) + monte;
        const y = Math.max(pose, yBarre + (N - i) * 0.012);
        angle = va(angle, OUVERTE, leve / 0.4);
        const xl = i === rouvre ? 2.7 * sortie : 0;
        M.makeRotationX(-angle * RAD).premultiply(R.makeRotationY(jour ? Math.PI : 0));
        M.setPosition(x + xl * sens, y, -place);
        cases.setXYZ(lames.count, 0, -i / N, i === rouvre ? sortie : 0);
        lames.setMatrixAt(lames.count++, M);
        if (!jour && !range && bref(film - t0 + 0.1, 0.8)) lues.setMatrixAt(lues.count++, M);
        if (i === rouvre) {
          [toit.y, toit.angle] = [y, angle];
          for (const m of [tour, trait]) m.matrix.copy(M);
        }
        passe += (1 - Math.cos(angle * RAD)) / N;
      }
    tour.matrixAutoUpdate = trait.matrixAutoUpdate = false;
    tour.matrixWorldNeedsUpdate = trait.matrixWorldNeedsUpdate = true;
    const demande = jour ? 0 : Math.max(deja(rouvre), borne((film - FIN[5]! - 0.2) / 0.5));
    force.value = demande * (1 - borne(g * 3)) * (1 - leve);
    tour.visible &&= force.value > 0.02;
    /* À travaux égaux : un trait passe sur la toiture, où restent deux devis à comparer. */
    const compare = (film - FIN[4]!) / 0.9;
    trait.visible = !jour && !range && compare > 0 && compare < 1;
    if (trait.visible) trait.matrix.multiply(M.makeTranslation((doux(compare) - 0.5) * (L - 0.03), 0, 0));

    coffre.position.set(x, 0, -place);
    const yb = jour || leve === 0 ? BAS + remonte * PAS : yBarre;
    barre.position.set(x, yb, -place);
    cordons.position.set(x, HAUT, -place);
    cordons.scale.set(1, Math.max(0.01, HAUT - yb), sens);
    nuit.visible = jour && retourne;
    nuit.material.color.copy(partages.uNuit.value);
    nuit.rotation.y = Math.PI;
    nuit.position.set(x, HAUT / 2, -(JOUR - 0.17));

    /* Les pièces du dossier : debout dans le bac, puis glissées une à une entre deux lames. */
    if (!jour)
      d!.pieces.forEach((_, i) => {
        const { lame, part } = destins[i]!;
        const demandeur = demandes.has(i);
        const bs = (sBac ?? 51.2) - 0.74 + i * 0.16;
        const desordre = venue * (1 - borne((film - FIN[1]!) * 2));
        const lue = bref(film - 0.1 - (d!.pieces.length - 1 - i) * 0.05, 0.4) || (demandeur && bref(film - 0.6, 0.8));
        /* Au premier écran il n'y a pas de bac, donc pas de pièces. Le bac arrive ensuite déjà plein. */
        let t = borne((film - part) / 1.05);
        const rendu = i === d!.expire - 1 ? borne((film - FIN[3]! - 0.35) / 1.1) : 0;
        if (rendu > 0) t = 1 - rendu;
        /* Les deux devis : celui qui manque revient se présenter. Il se pose sur la lame de la toiture, à moitié engagé dans la fente. */
        const revient = rendu === 1 && choix === 1 ? g : 0;
        if (revient) t = 0.64 * borne((g - 0.05) / 0.6);
        const pose = doux(borne((revient - 0.4) / 0.45));
        const [sin, cos] = [Math.sin(toit.angle * RAD), Math.cos(toit.angle * RAD)];
        if (t >= 1 || (t <= 0 && sBac === null)) return;
        const v = doux(t);
        const q = 1 - v;
        const saut = demandeur && film < FIN[1]! ? 0.07 * Math.sin(Math.PI * borne((film - 0.55) / 0.85)) : 0;
        const courbe = (a: number, b: number, c: number, f: number) => q * q * q * a + 3 * q * q * v * b + 3 * q * v * v * c + v * v * v * f;
        const y = lame < 0 ? 0.066 : yDe(lame) + 0.055;
        chemises.poser({
          image: i,
          x: x + Math.sin(i * 4.3) * 0.12 * q * (0.4 + 0.6 * desordre),
          y: va(courbe(0.066 + saut, 0.55, y, y), toit.y - 0.06 * cos + 0.014 * sin, pose),
          s: va(courbe(bs, bs, place - 1, place + 1.5), place - 0.06 * sin - 0.014 * cos, pose),
          angle: va(va(va(18, VRAC[i % VRAC.length]!, desordre), 90, v / 0.6), toit.angle, pose),
          lacet: Math.sin(i * 7.1) * 9 * desordre * q,
          lue: lue || (t > 0 && t < 0.6) || revient > 0,
          pale: rendu > 0 ? 0.45 * rendu : 0,
        });
      });
    /* Le lundi, la réponse du couvreur vient du visiteur et passe par la lame de la toiture. */
    if (retourne && arrivee > 0 && arrivee < 0.7) {
      const v = doux(borne(arrivee / 0.66));
      chemises.poser({ image: d!.pieces.length, x, y: va(0.95, (choix === 2 ? yApart : yDe(rouvre)) + 0.05, v / 0.8), s: va(s0 - 1.5, JOUR - 0.35, v), angle: va(4, 90, (v - 0.2) / 0.6), lacet: 180, lue: true });
    }
    chemises.finir();
    for (const m of [lames, lues]) m.instanceMatrix.needsUpdate = true;
    cases.needsUpdate = true;

    if (!jour) {
      const clair = Math.max(borne(passe), releve);
      partages.uPasse.value.set(va(0.16, 1, clair), va(0.4, 1, clair));
    }
    return sBac;
  }

  return { groupe, charger, placer };
}
