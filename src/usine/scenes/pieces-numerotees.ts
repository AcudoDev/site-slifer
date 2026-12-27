import { BoxGeometry, DynamicDrawUsage, Group, InstancedBufferAttribute, Matrix4, PlaneGeometry } from "three";
import { matiere, piece, PORTE_1 } from "../matieres";
import { allume, borne, creerFilm, creerHorloge, doux, instances, police, RAD, toile, va, type Donnees, type Scene } from "../scene";
import type { Etat } from "../vues";

/*
  La pièce qui dessert : trente fichiers debout, qui fuient vers la porte. L'un d'eux, épais, s'ouvre sur neuf documents. L'écart entre
  deux dossiers suit alors le temps qui sépare les deux pièces. Cinq documents partent à part. Des onglets se retournent : ce que l'adversaire
  a déjà. Puis un seul dossier sort du rang, celui qui gêne. Les numéros ne viennent qu'une fois l'assignation écrite, sur les seules pièces
  qu'elle invoque, et ne bougent plus.
*/

interface Dossier extends Donnees {
  /** Places comptées de 1 : la pièce qui gêne, et celle dont le jour est illisible. */
  gene: number;
  doute: number;
  /** Un jour par place. Sans jour précis : l'année et le mois. */
  jours: string[];
  /** Les places qui ne font qu'une pièce avec la précédente. */
  suites: number[];
  /** Les places que l'assignation invoque, et celles qui n'y sont plus quand la pièce qui gêne reste au dossier. */
  acte: number[];
  gardees: number[];
  /** Les places que l'adversaire n'a pas. Toutes les autres, il les a déjà. */
  absents: number[];
  /** Parmi elles, celles qu'il a sans doute : l'onglet se retourne en gris. */
  probables: number[];
  vu: string;
  probable: string;
  /** Le jour des documents mis à part, dans leur ordre d'arrivée. Vide : illisible. */
  ecartes: string[];
  /** Combien de documents, les premiers, arrivent dans un seul fichier. */
  bloc: number;
  jour_illisible: string;
  titre: string;
  phrase: string[];
  /** La pièce arrivée après l'assignation, et ce qui s'y lit. */
  tardive: { titre: string; phrase: string[] };
}

/** Un dossier, en mètres, et son onglet. */
const L = 0.98;
const H = 0.74;
const E = 0.012;
const OL = 0.18;
const OH = 0.095;
/** Cinq places d'onglet sur la largeur : aucun n'en cache un autre. */
const VOIES = 5;
/** Le rang, de la première pièce à la dernière : début, écart entre deux dossiers, longueur d'un jour. */
const DEBUT = 56.2;
const CRAN = 0.062;
const JOUR = 0.011;
const SANS_JOUR = 8;
/** La longueur de l'envoi, avant que rien ne soit lu. */
const ENVOI = 5.88;
/** Le même rang, l'après-midi, dans le hall clair. */
const DEBUT_JOUR = 61.1;
const SERRE = 0.93;
/** L'épaisseur d'un dossier serré contre un autre. */
const COLLE = 0.018;

/** Fin de chaque étape du film, en secondes : arrivée, lecture, rangement, mise à part, ce que l'adversaire a déjà, la pièce qui gêne. */
const FIN = [0, 1.9, 4.5, 5.9, 7.9, 9.4];

/* La planche : six pages sur sept rangées, celle qui gêne et la pièce tardive en prennent quatre chacune, puis les onglets. */
const PLANCHE = 2048;
const PL = 340;
const PH = 243;
const TL = 113;
const TH = 57;
const HAUT_ONGLETS = PH * 7 + 3;
const HAUT_TARDIVE = PH * 5;
/** Les pages sans mot se partagent quelques dessins. */
const MUETTES = 6;

const parite = (n: number) => Math.sin(n * 12.9898) * 0.5 + Math.sin(n * 4.1414) * 0.5;

export default function creer(leger: boolean): Scene {
  const groupe = new Group();
  const planche = toile(PLANCHE, PLANCHE, leger ? 0.5 : 1);

  /* Chaque dossier fait de l'ombre au pied du suivant, et le rang s'éclaire en approchant de la porte. */
  const relief = /* glsl */ `
    float pied = smoothstep(0.0, 0.8, vMonde.y);
    float loin = smoothstep(54.6, 59.6, -vMonde.z);
    outgoingLight = min(outgoingLight * mix(1.4, 1.3, jour), min(diffuseColor.rgb * 1.22, vec3(0.96))) * mix(mix(0.3, 0.62, pied) + 0.3 * loin, mix(0.72, 1.0, pied), jour);`;
  const carton = matiere({
    teintes: [
      ["#e6ebee", "#ffffff"],
      ["#c3ccd1", "#dbe3e7"],
    ],
    rugosite: 0.85,
    reflets: 0.35,
    fin: relief,
  });
  /** `surligne` : à 0, la phrase surlignée est encore sur fond blanc. */
  const imprimer = (surligne?: { value: number }) =>
    matiere({
      teintes: [["#ffffff", "#ffffff"]],
      rugosite: 0.85,
      reflets: 0.2,
      carte: planche.texture,
      planche: true,
      entete: surligne ? "uniform float uSurligne;" : "",
      uniformes: surligne ? { uSurligne: surligne } : {},
      fin: `${relief} outgoingLight *= 1.0 - vPale;
        ${
          surligne
            ? `vec3 dessin = texture2D(map, vMapUv).rgb;
               outgoingLight = mix(outgoingLight, vec3(outgoingLight.b * 1.2), clamp((dessin.b - dessin.r) * 2.2, 0.0, 1.0) * (1.0 - uSurligne));`
            : ""
        }`,
    });
  const imprime = imprimer();
  const surligne = { value: 0 };
  /** Une face imprimée, réglée sur la première case de sa taille. L'attribut décale ensuite chaque exemplaire. */
  const face = (l: number, h: number, pl: number, ph: number, haut: number) => {
    const g = piece(new PlaneGeometry(l, h), 0);
    const uv = g.attributes.uv!;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * (pl - 3) + 1.5) / PLANCHE, 1 - (haut + (1 - uv.getY(k)) * (ph - 3) + 1.5) / PLANCHE);
    return g;
  };
  const N = 38;
  /** Les documents reçus, plus la pièce tardive. */
  const TOUS = N + 1;
  const corps = instances(piece(new BoxGeometry(L, H, E).translate(0, H / 2, 0), 0), carton, TOUS);
  const pages = instances(face(L - 0.02, H - 0.02, PL, PH, 0).translate(0, H / 2, E / 2 + 0.002), imprime, N);
  const grande = instances(face(L - 0.02, H - 0.02, PL * 2, PH * 2, 0).translate(0, H / 2, E / 2 + 0.002), imprimer(surligne), 1);
  /** La phrase de la pièce tardive s'allume une fois la feuille posée. */
  const contredit = { value: 0 };
  const tardive = instances(face(L - 0.02, H - 0.02, PL * 2, PH * 2, HAUT_TARDIVE).translate(0, H / 2, E / 2 + 0.002), imprimer(contredit), 1);
  /* L'onglet tourne sur lui-même : la date d'un côté, puis « vu » ou le numéro. */
  const onglets = instances(piece(new BoxGeometry(OL, OH, E), 0), carton, TOUS);
  const mots = instances(face(OL, OH, TL, TH, HAUT_ONGLETS).translate(0, 0, E / 2 + 0.0015), imprime, TOUS);
  const lues = instances(piece(new BoxGeometry(L, 0.012, E + 0.006).translate(0, H, 0), 0), allume(), N);
  const force = { value: 0 };
  const cadre = instances(piece(new BoxGeometry(L, 0.014, E + 0.006).translate(0, H, 0), 0), allume(force), 2);
  cadre.castShadow = lues.castShadow = false;
  const casesPages = new InstancedBufferAttribute(new Float32Array(N * 3), 3).setUsage(DynamicDrawUsage);
  const casesMots = new InstancedBufferAttribute(new Float32Array(TOUS * 3), 3).setUsage(DynamicDrawUsage);
  const caseGrande = new InstancedBufferAttribute(new Float32Array(3), 3);
  pages.geometry.setAttribute("iCase", casesPages);
  mots.geometry.setAttribute("iCase", casesMots);
  grande.geometry.setAttribute("iCase", caseGrande);
  tardive.geometry.setAttribute("iCase", caseGrande);
  const maillages = [corps, pages, grande, tardive, onglets, mots, lues, cadre];
  groupe.add(...maillages);
  groupe.traverse((m) => (m.frustumCulled = false));

  const pellicule = creerFilm(FIN);
  const horloge = creerHorloge();
  let d: Dossier | null = null;
  let source = "";
  let arrivee = 0;
  /** Pour chaque document : sa place, son âge en jours depuis le premier, sa page. */
  let place: number[] = [];
  let jours: number[] = [];
  /** Avant la mise à part, tout est rangé : le rang et l'âge de chaque document dans cet ordre-là. */
  let rang0: number[] = [];
  let jours0: number[] = [];
  /** Le rang d'un document mis à part, parmi eux. Les autres : -1. */
  let cote: number[] = [];
  let page0: number[] = [];

  /** Cases des pages : la pièce qui gêne occupe les quatre premières (deux colonnes, deux rangées). */
  const casePage = (k: number) => (k < 8 ? { c: 2 + (k % 4), l: Math.floor(k / 4) } : { c: (k - 8) % 6, l: 2 + Math.floor((k - 8) / 6) });
  /*
    Cases des onglets : 0, vide ; puis une par place, sa date ; une par document mis à part ; « vu » ; la pièce qui gêne ; « vu ? » ; puis les numéros,
    et ceux que prend la pièce tardive. Les places et les documents mis à part font 38 en tout.
  */
  const VU = N + 1;
  const GENE = N + 2;
  const PROBABLE = N + 3;
  const NUMEROS = N + 3;
  /** La pièce tardive, dans la liste des pages. */
  const TARDIVE = N;

  const suivie = (n: number) => d!.suites.includes(n);
  /** Le numéro d'une place, selon que la pièce qui gêne est gardée (0) ou produite (1). La seconde d'un échange garde celui de la première. Hors de l'acte : 0. */
  let numeros: number[][] = [];
  const numeroter = (produite: boolean) => {
    let dernier = 0;
    return d!.jours.map((_, k) => {
      const n = k + 1;
      if (!d!.acte.includes(n) || (!produite && d!.gardees.includes(n))) return 0;
      return suivie(n) ? dernier : ++dernier;
    });
  };
  const numero = (n: number, produite: boolean) => numeros[Number(produite)]![n - 1]!;
  const dernier = (produite: boolean) => Math.max(...numeros[Number(produite)]!);

  /** Une page reste visible quand elle est la première, quand un long temps la sépare de la précédente, en bout de rang, ou quand elle se lève. */
  const seule = (n: number) => n === 1 || n === d!.doute || n >= d!.jours.length - 1 || Date.parse(d!.jours[n - 1]!) - Date.parse(d!.jours[n - 2]!) > 12 * 86_400_000;

  function ecrire(d: Dossier) {
    const { c, texture } = planche;
    const f = police();
    const texte = (t: string, x: number, y: number, corps: number, graisse: number, large: number, a: CanvasTextAlign = "left") => {
      c.textAlign = a;
      c.font = `${graisse} ${corps}px ${f}`;
      const l = c.measureText(t).width;
      if (l > large) c.font = `${graisse} ${(corps * large) / l}px ${f}`;
      c.fillText(t, x, y);
    };
    c.fillStyle = "#f7f9fa";
    c.fillRect(0, 0, PLANCHE, PLANCHE);
    /* Les pages : des lignes grises, et un mot sur celles qu'aucun dossier ne cache. Ailleurs il serait coupé. */
    const page = (k: number, mot: string) => {
      const { c: col, l } = casePage(k);
      const x = col * PL;
      const y = l * PH;
      c.fillStyle = "#12181d";
      if (mot) texte(mot, x + 24, y + 60, 44, 640, PL - 48);
      c.fillRect(x + 24, y + 76, PL - 48, 3);
      c.fillStyle = "#b4b7b9";
      for (let j = 0; j < 5; j++) {
        c.fillRect(x + 24, y + 104 + j * 25, 90 + (parite(k * 7 + j) + 1) * 60, 6);
        c.fillRect(x + PL - 70, y + 104 + j * 25, 46, 6);
      }
    };
    for (let k = 0; k < MUETTES; k++) page(k, "");
    d.pieces.forEach((p, i) => page0[i]! >= MUETTES && page(page0[i]!, p.mot));
    /* Celle qui gêne, et la pièce tardive : leur phrase, surlignée, assez grande pour se lire dans la scène. */
    const cyan = getComputedStyle(document.documentElement).getPropertyValue("--cyan").trim() || "#45c4d8";
    const citer = ({ titre, phrase }: { titre: string; phrase: string[] }, haut: number) => {
      c.fillStyle = "#12181d";
      texte(titre, 40, haut + 74, 50, 640, PL * 2 - 80);
      c.fillRect(40, haut + 96, PL * 2 - 80, 5);
      phrase.forEach((mot, j) => {
        const y = haut + 182 + j * 88;
        c.font = `600 78px ${f}`;
        c.fillStyle = cyan;
        c.fillRect(28, y - 66, Math.min(c.measureText(mot).width, PL * 2 - 80) + 28, 84);
        c.fillStyle = "#12181d";
        texte(mot, 40, y, 78, 600, PL * 2 - 80);
      });
    };
    citer(d, 0);
    citer(d.tardive, HAUT_TARDIVE);
    const onglet = (k: number, mot: string, fond: string, encre: string) => {
      const x = (k % 18) * TL;
      const y = HAUT_ONGLETS + Math.floor(k / 18) * TH;
      c.fillStyle = fond;
      c.fillRect(x, y, TL, TH);
      c.fillStyle = encre;
      if (k >= VU) return texte(mot, x + TL / 2, y + 46, 50, 660, TL - 12, "center");
      /* Une date : le jour en grand, le mois plus petit. */
      const [jour, nomMois] = mot.includes(" ") ? mot.split(" ") : ["", mot];
      if (!nomMois) return;
      const police2 = `600 ${jour ? 27 : 36}px ${f}`;
      c.textAlign = "left";
      c.font = police2;
      const lm = c.measureText(nomMois).width;
      c.font = `680 46px ${f}`;
      const lj = jour ? c.measureText(jour).width + 6 : 0;
      const k2 = Math.min(1, (TL - 8) / (lm + lj));
      c.save();
      c.translate(x + (TL - (lm + lj) * k2) / 2, y + 44);
      c.scale(k2, 1);
      if (jour) c.fillText(jour, 0, 0);
      c.font = police2;
      c.fillText(nomMois, lj, 0);
      c.restore();
    };
    const forme = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
    const mois = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" });
    const date = (j: string) => (j.length === 7 ? mois.format(new Date(`${j}-01`)) : forme.format(new Date(j)).replace(/^1 /, "1er "));
    onglet(0, "", "#cdd6db", "#12181d");
    d.jours.forEach((j, k) => onglet(k + 1, k + 1 === d.doute ? d.jour_illisible : date(j), "#cdd6db", "#12181d"));
    d.ecartes.forEach((j, k) => onglet(d.jours.length + 1 + k, j && date(j), "#cdd6db", "#12181d"));
    onglet(VU, d.vu, "#0d1216", "#ffffff");
    onglet(PROBABLE, d.probable, "#5d6a74", "#ffffff");
    onglet(GENE, date(d.jours[d.gene - 1]!), cyan, "#12181d");
    const total = dernier(true);
    for (let n = 1; n <= total; n++) onglet(NUMEROS + n, String(n), "#0d1216", "#ffffff");
    /* Le numéro que prend la pièce tardive : il suit le dernier, donc il dépend de la décision. */
    for (const k of [0, 1]) onglet(NUMEROS + total + 1 + k, String(dernier(k === 1) + 1), cyan, "#12181d");
    texture.needsUpdate = true;
  }

  function charger(texte: string) {
    if (texte === source) return;
    source = texte;
    d = JSON.parse(texte) as Dossier;
    numeros = [numeroter(false), numeroter(true)];
    pellicule.recommencer();
    arrivee = 0;
    const depuis = (j: string) => (Date.parse(j) - Date.parse(d!.jours[0]!)) / 86_400_000;
    const dates = d.jours.filter((j) => j.length === 10);
    /* Un document sans jour se place à une semaine du précédent. */
    const agePlace = (n: number, dernier: number) => (n > dates.length ? dernier + (n - dates.length) * SANS_JOUR : depuis(d!.jours[n - 1]!));
    let libre = MUETTES;
    let k = 0;
    cote = d.pieces.map((p) => (p.apart ? k++ : -1));
    place = d.pieces.map((p) => p.place);
    page0 = d.pieces.map((p, i) => (p.place === d!.gene ? -1 : p.apart || !seule(p.place) ? i % MUETTES : libre++));
    jours = d.pieces.map((p) => (p.apart ? 0 : agePlace(p.place, depuis(dates.at(-1)!))));
    /* Tout le dossier à sa date, documents à écarter compris. */
    const ecartes = d.ecartes.filter(Boolean).map(depuis);
    const fin = Math.max(depuis(dates.at(-1)!), ...ecartes);
    jours0 = d.pieces.map((p, i) => {
      if (!p.apart) return agePlace(p.place, fin);
      const j = d!.ecartes[cote[i]!];
      return j ? depuis(j) : fin + (d!.jours.length - dates.length + 1) * SANS_JOUR;
    });
    const ordre = d.pieces.map((_, i) => i).sort((a, b) => jours0[a]! - jours0[b]! || (place[a] || 99) - (place[b] || 99));
    rang0 = d.pieces.map((_, i) => ordre.indexOf(i));
    ecrire(d);
  }

  const M = new Matrix4();
  const O = new Matrix4();
  const R = new Matrix4();
  /** Pose un dossier. `s` : avancée. `mot` : la case de son onglet. `bascule` : l'onglet en train de tourner, de -90 à 90 degrés. */
  function poser(i: number, x: number, y: number, s: number, lacet: number, angle: number, voie: number, mot: number, bascule: number, lue: boolean, pale: number) {
    M.makeRotationX(-angle * RAD).premultiply(R.makeRotationY(lacet * RAD));
    M.setPosition(x, y, -s);
    corps.setMatrixAt(corps.count++, M);
    if (i === TARDIVE) tardive.setMatrixAt(tardive.count++, M);
    else if (page0[i]! < 0) grande.setMatrixAt(grande.count++, M);
    else {
      const { c, l } = casePage(page0[i]!);
      casesPages.setXYZ(pages.count, (c * PL) / PLANCHE, (-l * PH) / PLANCHE, pale);
      pages.setMatrixAt(pages.count++, M);
    }
    if (lue) lues.setMatrixAt(lues.count++, M);
    O.makeRotationX(bascule * RAD).setPosition((voie - (VOIES - 1) / 2) * (L / VOIES), H + OH / 2 - 0.004, 0);
    O.premultiply(M);
    onglets.setMatrixAt(onglets.count++, O);
    casesMots.setXYZ(mots.count, ((mot % 18) * TL) / PLANCHE, (-Math.floor(mot / 18) * TH) / PLANCHE, pale * 0.8);
    mots.setMatrixAt(mots.count++, O);
  }

  /** Un onglet qui se retourne. `t` : de 0 à 1. Rend la case montrée et l'angle. */
  const retourner = (t: number, avant: number, apres: number): [number, number] => (t < 0.5 ? [avant, t * 180] : [apres, t * 180 - 180]);

  /** L'axe du rang : il arrive de la droite et entre dans la porte. */
  const axe = (s: number) => 0.44 + 0.36 * Math.pow(borne((60.4 - s) / 4.2), 1.7);

  function placer(x: number, etat: Etat, temps: number, page: DOMStringMap, fige: boolean): number | null {
    const s0 = etat.s;
    const dt = horloge(temps);
    const retourne = s0 > PORTE_1 + 4;
    /* Le premier écran montre le rang fini, avec la pièce qui reste à trancher. */
    const film = pellicule.avancer(dt, etat.lettre > 0.02 || etat.rangement > 0.5 ? FIN.length - 1 : Number(page.etape), fige || etat.rangement === 1);
    if (page.arrive === undefined) arrivee = 0;
    else if (fige) arrivee = 1;
    else if (retourne && etat.voile < 0.25) arrivee = Math.min(1, arrivee + dt / 3);
    for (const m of maillages) m.count = 0;
    const g = borne(etat.lettre - 1);
    /* 0 : elle attend le rendez-vous. 1 : elle est produite. 2 : elle reste au dossier. */
    const choix = Number(page.choix ?? 0) % 3;
    const produite = choix === 1;
    const { gene, doute } = d!;
    const apres = (t0: number, duree: number) => doux(borne((film - t0) / duree));

    /* 3. Cinq documents quittent le rang. 5. La pièce qui gêne sort à son tour, le rang se referme. */
    const ecarte = apres(4.6, 1.1);
    const sort = apres(8, 1.2);
    force.value = 0;
    surligne.value = retourne ? 0 : sort;

    for (let i = 0; i < place.length; i++) {
      const n = place[i]!;
      const c0 = cote[i]!;
      const part = c0 >= 0;
      const estGene = n === gene;
      const suite = !part && suivie(n);
      let voie = part ? rang0[i]! % VOIES : n % VOIES;
      if (!retourne) {
        /* Dans l'envoi : à intervalles égaux, dans l'ordre d'arrivée, de travers. */
        const pas = ENVOI / (N - 1);
        /* 1. Un seul fichier en tient neuf, serrés comme un seul dossier. Il s'ouvre à la lecture. */
        const serre = i < d!.bloc ? 1 - doux(borne((film - 0.1) / 0.9)) : 0;
        const milieu = (d!.bloc - 1) / 2;
        const vrac = va(i * pas, milieu * pas + (i - milieu) * COLLE, serre);
        voie = va(voie, 1, serre);
        /* 2. Les dossiers glissent à leur date, le premier d'abord. */
        const t = borne((film - 2 - rang0[i]! * 0.023) / 1.35);
        const tri = doux(t);
        const suivante = n > gene;
        /* Une fois l'assignation écrite, les numéros tombent dans l'ordre. Produite, la pièce reprend sa place : l'écart se rouvre en vague. */
        const compte = choix && !part ? borne((g - 0.3 - n * 0.015) / 0.2) : 0;
        const vague = produite && suivante ? doux(compte) : 0;
        const ferme = suivante ? doux(borne((film - 8.3 - (n - gene) * 0.02) / 0.6)) * (1 - vague) : 0;
        /* 3. Les écartés partis, le rang se resserre. Au bordereau, deux courriers d'un même échange se collent l'un à l'autre. */
        const avant = rang0[i]! * CRAN + jours0[i]! * JOUR;
        const joint = suite ? doux(compte) : 0;
        const age = suite ? va(jours[i]!, jours[place.indexOf(n - 1)]!, joint) : jours[i]!;
        const apresTri = part ? avant : (n - 1 - joint) * CRAN + joint * COLLE + age * JOUR;
        const file = va(avant, apresTri, ecarte) - ferme * CRAN;
        let s = DEBUT + va(vrac, file, tri);
        let px = x + axe(s) + parite(i * 3.7) * 0.12 * (1 - tri) * (1 - serre);
        let y = Math.sin(Math.PI * tri) * (0.16 + 0.22 * Math.abs(parite(i + 9)));
        const travers = (1 - tri) * (1 - serre);
        let lacet = 26 + parite(i * 7.1) * 16 * travers;
        let angle = parite(i * 4.3) * 9 * travers;
        const lit = film - 0.1 - i * 0.034;
        let lue = lit > 0 && lit < 0.42;
        let mot = lit > 0.2 ? (part ? d!.jours.length + 1 + c0 : n) : 0;
        let bascule = 0;
        let pale = 0;
        if (part) {
          /* Tranche vers le visiteur : on voit qu'ils sont là, rien n'y est lisible. */
          s = va(s, 59.15 + parite(c0 * 5.3) * 0.05, ecarte);
          px = va(px, x - 0.98 + c0 * 0.052, ecarte);
          y += Math.sin(Math.PI * ecarte) * 0.3;
          lacet = va(lacet, 90, ecarte);
          pale = 0.45 * ecarte;
        } else if (!estGene) {
          /* 4. Ce que l'adversaire a déjà : l'onglet se retourne et passe au noir. Puis le numéro, après la décision. */
          const marque = d!.probables.includes(n) ? PROBABLE : d!.absents.includes(n) ? 0 : VU;
          if (marque) [mot, bascule] = retourner(borne((film - 6 - n * 0.036) / 0.42), mot, marque);
          if (compte > 0) {
            /* Hors de l'acte, l'onglet montre de nouveau sa date. */
            const k = numero(n, produite);
            if (k || marque) [mot, bascule] = retourner(compte, mot, k ? (suite ? 0 : NUMEROS + k) : n);
            if (k) y += Math.sin(Math.PI * compte) * 0.12;
          }
        }
        if (estGene) {
          let hors = sort;
          let leve = sort;
          if (sort > 0.35) mot = GENE;
          if (produite && g > 0) {
            /* Elle rentre dans le rang et prend son numéro. */
            hors = 1 - doux(borne((g - 0.4) / 0.4));
            leve = 1 - doux(borne((g - 0.46) / 0.42));
            [mot, bascule] = retourner(borne((g - 0.8) / 0.18), mot, NUMEROS + numero(n, true));
          }
          px -= 0.5 * hors;
          s -= 0.45 * hors;
          y += 0.6 * leve;
          lacet = va(lacet, 14, hors);
          force.value = borne((film - 8) / 0.4) * hors;
          if (choix === 0 && g > 0) {
            /* Elle passe la porte la première : le client est interrogé sur elle. */
            const c = doux(borne((g - 0.15) / 0.8));
            s = va(s, 60.7, c);
            px = va(px, x + 0.62, c);
            y = va(y, 0.42, c);
          } else if (choix === 2 && g > 0) {
            /* Elle se couche à plat, à côté du rang. */
            const c = doux(borne((g - 0.38) / 0.55));
            angle = 90 * c;
            y = va(y, 0.02, c);
            px = va(px, x - 0.36, c);
            s -= 0.3 * c;
            lacet = va(lacet, 6, c);
            force.value *= 1 - c;
            surligne.value *= 1 - c;
          }
        }
        if (s0 > PORTE_1 + 0.3 && s < s0 - 1) continue;
        poser(i, px, y, s, lacet, angle, voie, mot, bascule, lue, pale);
        if (estGene && force.value > 0.01) cadre.setMatrixAt(cadre.count++, M);
      } else {
        /* Après l'assignation, de l'autre bout du rang : chaque pièce de l'acte a son numéro, et aucun ne bouge plus. */
        const leve = n === doute ? doux(borne((arrivee - 0.72) / 0.2)) : 0;
        const creux = !produite && n > gene ? 1 : 0;
        const age = jours[suite ? place.indexOf(n - 1) : i]!;
        let s = DEBUT_JOUR + ((n - (suite ? 2 : 1) - creux) * CRAN + (suite ? COLLE : 0) + age * JOUR) * SERRE;
        let px = x + 0.1;
        let lacet = 180 - 24;
        let angle = 0;
        let mot = suite ? 0 : numero(n, produite) ? NUMEROS + numero(n, produite) : n;
        if (part) {
          px = x + 0.94 + c0 * 0.052;
          s = DEBUT_JOUR + 1.2;
          lacet = 90;
          mot = d!.jours.length + 1 + c0;
        } else if (estGene && !produite) {
          /* Restée au dossier, elle est couchée, sans numéro. */
          px = x + 1.0;
          angle = 90;
          s += 0.6;
          mot = n;
        }
        poser(i, px, angle ? 0.02 : 0.3 * leve, s, lacet, angle, voie, mot, 0, false, part ? 0.2 : angle ? 0.12 : 0);
        /* Le procès-verbal, signé le même jour que la pièce tardive, se lève avec elle. */
        if (leve > 0.01) cadre.setMatrixAt(cadre.count++, M);
      }
    }
    if (retourne && arrivee > 0.01) {
      /* La pièce tardive se pose au bout du rang, puis prend le numéro qui suit le dernier. */
      const total = d!.jours.length;
      const pose = doux(borne(arrivee / 0.5));
      const s = DEBUT_JOUR + ((total - (produite ? 0 : 1)) * CRAN + (jours[place.indexOf(total)]! + SANS_JOUR) * JOUR) * SERRE;
      const [mot, bascule] = retourner(borne((arrivee - 0.54) / 0.14), 0, NUMEROS + dernier(true) + (produite ? 2 : 1));
      contredit.value = doux(borne((arrivee - 0.4) / 0.2));
      force.value = 1;
      poser(TARDIVE, x + va(1.9, 0.1, pose), va(0.75, 0, pose), s, 180 - 24, 0, (total + 1) % VOIES, mot, bascule, false, 0);
      cadre.setMatrixAt(cadre.count++, M);
    }
    for (const m of maillages) m.instanceMatrix.needsUpdate = true;
    casesPages.needsUpdate = casesMots.needsUpdate = true;
    return null;
  }

  return { groupe, charger, placer };
}
