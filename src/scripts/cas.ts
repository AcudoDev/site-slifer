import { joindre } from "./jointes";
import { lireClasses } from "./postes";

interface Site {
  etat: NonNullable<Window["__slifer"]>;
  allerA(cible: HTMLElement, hash: string, foyer?: HTMLElement, duree?: number): void;
  voyager(cible: HTMLElement | number): void;
  garderLaLecture(changer: () => void): void;
  /** Le visiteur accepte les animations. */
  anime: boolean;
}

/** Temps laissé pour lire chaque étape quand le bouton fait avancer le film, en millisecondes. Les suivantes durent autant que la dernière. */
const LECTURE = [900, 2200, 2400, 2600];
const lecture = (n: number) => LECTURE[Math.min(n, LECTURE.length - 1)];

export function activerCas(racine: HTMLElement, signal: AbortSignal, site: Site) {
  const { etat } = site;
  const bac = activerBac(racine.querySelector<HTMLElement>("[data-bac]")!, signal, site);
  const liseuse = activerLiseuse(racine, signal, site, bac);
  const decision = activerDecision(racine, signal, site, bac.element);
  activerArrivee(racine.querySelector<HTMLElement>("[data-arrivee]")!, signal, site.anime, bac.element);
  const lire = etat.liseuse!;
  etat.liseuse = () => lire() || (decision.revenir(), false);
  /* Arrivée par un lien vers une pièce ou vers une réponse. */
  liseuse.depuisAdresse();
  decision.depuisAdresse();
}

type Bac = ReturnType<typeof activerBac>;

/** Le bac affiche n'importe quelle étape depuis n'importe quelle autre. C'est la hauteur défilée qui la choisit. */
function activerBac(bac: HTMLElement, signal: AbortSignal, { etat, voyager, garderLaLecture, anime }: Site) {
  const $ = <T extends HTMLElement>(s: string) => bac.querySelector<T>(s)!;
  const cadre = $(".cadre");
  const crans = [...bac.querySelectorAll<HTMLElement>("[data-cran]")];
  const textes = JSON.parse($("[data-etats]").textContent!) as { etat: string; phrase: string }[];
  const lancer = $<HTMLButtonElement>("[data-lancer]");
  const libelle = lancer.querySelector<HTMLElement>(".libelle")!;
  const [depart, decider, revoir, messages, annonce] = [libelle.textContent!, $("[data-decider]"), $("[data-revoir]"), $("a.second"), $("[data-annonce]")];
  const fin = textes.length - 1;
  const suivis = [...bac.querySelectorAll<HTMLElement>("[data-classes]")].map((e) => ({ e, regles: lireClasses(e.dataset.classes!) }));
  const mobiles = [...bac.querySelectorAll<HTMLElement>("[data-bouge]"), ...crans];
  /* Une liste peut attendre une étape (data-ordre) pour passer de l'ordre d'arrivée à l'ordre du dossier. */
  const listes = [...bac.querySelectorAll<HTMLElement>("[data-ordre]")].map((liste) => {
    const triees = [...liste.children] as HTMLElement[];
    return { liste, triees, recues: [...triees].sort((a, b) => Number(a.dataset.rang) - Number(b.dataset.rang)) };
  });
  let etape = fin;
  let film = 0;

  const course = () => bac.offsetHeight - cadre.offsetHeight;
  const epingle = () => anime && course() > 0;

  const boutons = () => {
    const termine = etape === fin && !film;
    const actif = document.activeElement;
    lancer.hidden = termine;
    decider.hidden = !termine;
    revoir.hidden = !termine;
    messages.hidden = termine;
    libelle.textContent = film ? lancer.dataset.pause! : etape && epingle() ? lancer.dataset.reprendre! : depart;
    /* Le bouton utilisé vient de disparaître : le clavier passe à celui qui le remplace. */
    if ((actif === lancer || actif === messages) && termine) decider.focus({ preventScroll: true });
    if ((actif === revoir || actif === decider) && !termine) lancer.focus({ preventScroll: true });
  };

  const poser = (n: number, bouge = anime) => {
    if (n === etape) return;
    const avant = mobiles.map((li) => li.getBoundingClientRect());
    const foyer = document.activeElement;
    etape = n;
    bac.dataset.etape = String(n);
    /* Une même classe peut revenir à plusieurs moments : elle est posée si l'une de ses règles vaut à cette étape. */
    for (const { e, regles } of suivis) for (const { nom } of regles) e.classList.toggle(nom, regles.some((r) => r.nom === nom && n >= r.de && n <= r.a));
    /* L'ordre de lecture au clavier suit l'ordre affiché. */
    for (const { liste, triees, recues } of listes) {
      const ordre = n < Number(liste.dataset.ordre) ? recues : triees;
      if (!ordre.some((e, i) => liste.children[i] !== e)) continue;
      liste.append(...ordre);
      if (foyer instanceof HTMLElement && liste.contains(foyer)) foyer.focus({ preventScroll: true });
    }
    crans.forEach((c, i) => {
      c.classList.toggle("ici", i === n);
      c.classList.toggle("passe", i < n);
    });
    if (bouge) {
      mobiles.forEach((li, i) => {
        li.getAnimations().forEach((a) => a.id === "place" && a.cancel());
        const apres = li.getBoundingClientRect();
        const [x, y] = [avant[i]!.x - apres.x, avant[i]!.y - apres.y];
        if (Math.abs(x) + Math.abs(y) < 1 || !apres.width || !avant[i]!.width) return;
        li.animate([{ translate: `${x}px ${y}px` }, { translate: "0 0" }], { id: "place", duration: 760, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
      });
    }
    $("[data-etat]").textContent = textes[n]!.etat;
    annonce.textContent = n === fin ? annonce.dataset.fin! : n ? textes[n]!.phrase : "";
    boutons();
  };

  const debut = () => bac.getBoundingClientRect().top + scrollY;
  const lire = () => {
    if (!epingle()) return;
    poser(Math.max(0, Math.min(fin, Math.floor(((scrollY - debut()) / course()) * fin + 0.55))));
  };
  /** Change d'étape sans que l'image bouge : le cadre est épinglé, seule la position dans la page change. */
  const sauter = (n: number) => {
    const y = debut() + (course() * n) / fin;
    if (etat.defilement) etat.defilement.scrollTo(y, { immediate: true, force: true });
    else scrollTo({ top: y, behavior: "instant" });
    poser(n);
  };

  const pause = () => {
    if (!film) return;
    clearTimeout(film);
    film = 0;
    boutons();
  };
  const avancer = () => {
    film = 0;
    /* La page est partie ailleurs sans un geste reconnu, par la barre de défilement par exemple : le film ne la ramène pas. */
    const { top, bottom } = bac.getBoundingClientRect();
    if (etape >= fin || !epingle() || top >= innerHeight || bottom <= 0) return boutons();
    sauter(etape + 1);
    if (etape < fin) film = window.setTimeout(avancer, lecture(etape));
    boutons();
  };
  const jouer = () => {
    if (!epingle()) return poser(fin, false);
    const loin = Math.abs(bac.getBoundingClientRect().top) > 4 && etape === 0;
    if (loin) voyager(bac);
    film = window.setTimeout(avancer, loin ? lecture(0) : 60);
    boutons();
  };
  lancer.addEventListener("click", () => (film ? pause() : jouer()), { signal });
  revoir.addEventListener(
    "click",
    () => {
      if (!epingle()) return poser(0, false);
      sauter(0);
      film = window.setTimeout(avancer, lecture(0));
      boutons();
    },
    { signal },
  );
  /* Le visiteur reprend la main : le film s'arrête là où il est. */
  for (const geste of ["wheel", "touchmove"]) addEventListener(geste, pause, { passive: true, signal });
  /* Un lien suivi pendant le film mène à sa section, sans être ramené au bac. */
  addEventListener("click", (e) => (e.target as Element).closest?.("a") && pause(), { capture: true, signal });
  addEventListener("keydown", (e) => /^(Arrow|Page|Home|End|Escape)/.test(e.key) && pause(), { signal });

  /* Une fenêtre trop basse ou un texte agrandi : rien n'est épinglé, tout se lit à la suite. */
  const mesurer = () => {
    if (!anime) return;
    const libre = bac.classList.contains("libre");
    bac.classList.remove("libre");
    const deborde = course() <= 0 || $(".crans").getBoundingClientRect().top - cadre.getBoundingClientRect().top < 4;
    if (deborde) bac.classList.add("libre");
    if (libre === deborde) return;
    bac.classList.toggle("libre", libre);
    garderLaLecture(() => bac.classList.toggle("libre", deborde));
    etat.univers?.actualiser();
  };
  addEventListener("resize", () => (mesurer(), lire()), { signal });
  addEventListener("scroll", lire, { passive: true, signal });
  poser(0, false);
  annonce.textContent = "";
  mesurer();
  lire();
  signal.addEventListener("abort", () => clearTimeout(film));
  /** Le système a-t-il déjà lu les pièces, pour ce visiteur ? */
  const lu = () => etape >= 1 || bac.getBoundingClientRect().bottom < innerHeight / 2;
  return { pause, poser, epingle, lu, element: bac };
}

/** Une seule fenêtre pour lire toutes les pièces. Elle suit l'historique : le bouton Retour la ferme. */
function activerLiseuse(racine: HTMLElement, signal: AbortSignal, { etat, garderLaLecture }: Site, bac: Bac) {
  const fenetre = racine.querySelector<HTMLDialogElement>("[data-liseuse]")!;
  const $ = <T extends HTMLElement>(s: string) => fenetre.querySelector<T>(s)!;
  const page = $("[data-page]");
  const annexe = racine.querySelector<HTMLElement>("[data-annexe]")!;
  const feuillets = [...annexe.querySelectorAll<HTMLElement>(".feuillet")];
  const pieces = feuillets.filter((f) => f.dataset.rang);
  const [precedente, suivante] = [$<HTMLButtonElement>("[data-aller='-1']"), $<HTMLButtonElement>("[data-aller='1']")];
  let ouvert: HTMLElement | null = null;
  let fermeture = false;
  page.append(annexe.querySelector("[data-feuillets]")!);
  garderLaLecture(() => annexe.remove());
  etat.univers?.actualiser();

  const trouver = (hash: string) => feuillets.find((f) => `#${f.id}` === hash);
  const montrer = (feuillet: HTMLElement) => {
    ouvert = feuillet;
    for (const f of feuillets) f.hidden = f !== feuillet;
    const { rang, brut, sous, sousBrut } = feuillet.dataset;
    const lue = !rang || bac.lu();
    fenetre.classList.toggle("lue", lue);
    $("#liseuse-titre").textContent = lue ? feuillet.querySelector("h3")!.textContent : brut!;
    $(".sous").textContent = (lue ? sous : sousBrut) ?? "";
    $("[data-pied]").hidden = !rang;
    if (rang) {
      $("[data-compte]").textContent = `${rang} sur ${pieces.length}`;
      precedente.disabled = rang === "1";
      suivante.disabled = Number(rang) === pieces.length;
    }
    if (!fenetre.open) {
      bac.pause();
      fenetre.showModal();
      if (etat.defilement) etat.defilement.stop();
      else document.documentElement.classList.add("fige");
      etat.univers?.suspendre(true);
    }
    page.scrollTop = 0;
    $("#liseuse-titre").focus({ preventScroll: true });
  };
  /* « ouvert » fait foi : sans geste récent du visiteur, le navigateur ferme la fenêtre lui-même à la touche Échap. */
  const cacher = () => {
    if (!ouvert) return;
    fenetre.close();
    ouvert = null;
    fermeture = false;
    document.documentElement.classList.remove("fige");
    etat.defilement?.start();
    etat.univers?.suspendre(false);
  };
  const fermer = () => {
    /* Le retour prend un instant : un second appui ne doit pas reculer d'une page de plus. */
    if (fermeture) return;
    if (history.state?.liseuse) return (fermeture = true), history.back();
    history.replaceState(history.state, "", location.pathname + location.search);
    cacher();
  };
  /* Bouton Retour ou Suivant du navigateur, sans changer de page. */
  etat.liseuse = () => {
    const feuillet = trouver(location.hash);
    if (feuillet) montrer(feuillet);
    else if (ouvert) cacher();
    else return false;
    return true;
  };

  document.addEventListener(
    "click",
    (e) => {
      const lien = (e.target as Element).closest?.<HTMLAnchorElement>("a[data-ouvrir]");
      if (!lien || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      const feuillet = trouver(lien.hash);
      if (!feuillet) return;
      e.preventDefault();
      if (fenetre.open) history.replaceState(history.state, "", lien.hash);
      else history.pushState({ ...history.state, scrollY, liseuse: true }, "", lien.hash);
      montrer(feuillet);
    },
    /* Avant le routeur : sinon il pose sa propre entrée d'historique, et chaque pièce lue laisse un Retour sans effet. */
    { capture: true, signal },
  );
  for (const bouton of [precedente, suivante]) {
    bouton.addEventListener(
      "click",
      () => {
        const cible = pieces[Number(ouvert!.dataset.rang) - 1 + Number(bouton.dataset.aller)];
        if (!cible) return;
        history.replaceState(history.state, "", `#${cible.id}`);
        montrer(cible);
      },
      { signal },
    );
  }
  $("[data-fermer]").addEventListener("click", fermer, { signal });
  fenetre.addEventListener("cancel", (e) => (e.preventDefault(), fermer()), { signal });
  /* Un appui à côté de la feuille la ferme, pas une phrase sélectionnée dont la souris finit sa course dehors. */
  fenetre.addEventListener("click", (e) => e.target === fenetre && getSelection()!.isCollapsed && fermer(), { signal });
  signal.addEventListener("abort", () => (cacher(), (etat.liseuse = undefined)));

  return {
    depuisAdresse() {
      const feuillet = trouver(location.hash);
      if (!feuillet) return;
      const recue = feuillet.dataset.rang || feuillet.id === "messages";
      const section = recue ? bac.element : racine.querySelector(feuillet.id === "piece-arrivee" ? "[data-arrivee]" : "[data-resultat]")!;
      section.scrollIntoView({ behavior: "instant" });
      if (recue && bac.epingle()) bac.poser(0, false);
      montrer(feuillet);
    },
  };
}

/** La décision du visiteur : elle choisit la réponse montrée, se change après coup et accompagne sa demande. */
function activerDecision(racine: HTMLElement, signal: AbortSignal, { allerA }: Site, bac: HTMLElement) {
  const form = racine.querySelector<HTMLFormElement>("[data-decision] form")!;
  const champs = [...form.querySelectorAll<HTMLInputElement>("input[type=radio]")];
  const resultat = racine.querySelector<HTMLElement>("[data-resultat]")!;
  const selecteur = resultat.querySelector<HTMLElement>("[data-selecteur]")!;
  const onglets = [...selecteur.querySelectorAll<HTMLButtonElement>("[data-choisir]")];
  const issues = [...resultat.querySelectorAll<HTMLElement>("[data-issue]")];
  let depart = 0;
  selecteur.hidden = false;
  /** La réponse que désigne l'adresse, ou -1. */
  const adressee = () => issues.findIndex((issue) => `#${issue.id}` === location.hash);

  const montrer = (i: number) => issues.forEach((issue, k) => (issue.hidden = k !== i));
  const choisir = (i: number) => {
    resultat.classList.add("choisi");
    champs[i]!.checked = true;
    bac.dataset.choix = String(i);
    onglets.forEach((o, k) => o.setAttribute("aria-pressed", String(k === i)));
    montrer(i);
    joindre("Cas essayé", `${racine.dataset.cas}, votre choix : ${issues[i]!.dataset.joint}`);
  };
  /* Avec la 3D, on passe dans le hall clair en traversant la scène du cas. Il faut le temps de le voir. */
  const traversee = () => (document.documentElement.classList.contains("univers") ? 2.8 : undefined);
  const voir = (i: number) => allerA(resultat, `#${issues[i]!.id}`, issues[i]!.querySelector<HTMLElement>(".titre")!, traversee());
  montrer(0);

  champs.forEach((champ, i) => {
    /* Au doigt et à la souris, le choix mène au résultat. Les flèches du clavier parcourent les trois sans bouger la page. */
    champ.addEventListener(
      "click",
      (e) => {
        choisir(i);
        clearTimeout(depart);
        if (e.detail > 0) depart = window.setTimeout(() => voir(i), 380);
        else form.classList.add("clavier");
      },
      { signal },
    );
  });
  form.addEventListener("submit", (e) => (e.preventDefault(), voir(Math.max(0, champs.findIndex((c) => c.checked)))), { signal });
  onglets.forEach((o, i) =>
    o.addEventListener(
      "click",
      () => {
        /* L'adresse suit l'onglet : revenir ici montre la réponse quittée. */
        if (adressee() >= 0) history.replaceState(history.state, "", `#${issues[i]!.id}`);
        choisir(i);
      },
      { signal },
    ),
  );
  for (const feuille of resultat.querySelectorAll<HTMLElement>("[data-feuille]")) {
    const bouton = feuille.querySelector<HTMLButtonElement>("[data-entier]")!;
    bouton.addEventListener(
      "click",
      () => {
        feuille.classList.add("ouverte");
        feuille.tabIndex = -1;
        feuille.style.outline = "none";
        feuille.focus({ preventScroll: true });
      },
      { signal },
    );
  }
  signal.addEventListener("abort", () => clearTimeout(depart));
  /* De retour d'un autre site, le navigateur a gardé la case cochée : la page suit ce choix. */
  const garde = champs.findIndex((c) => c.checked);
  if (garde >= 0) choisir(garde);

  return {
    depuisAdresse() {
      const i = adressee();
      if (i < 0) return;
      choisir(i);
      resultat.scrollIntoView({ behavior: "instant" });
    },
    /** Bouton Retour vers une réponse masquée depuis : elle se montre, et la page peut y défiler. */
    revenir() {
      const i = adressee();
      if (i >= 0) choisir(i);
    },
  };
}

/** La pièce attendue arrive une seule fois, quand le poste est sous les yeux : il prend la classe « rempli ». */
function activerArrivee(zone: HTMLElement, signal: AbortSignal, anime: boolean, bac: HTMLElement) {
  if (!anime) return void (bac.dataset.arrive = "");
  const poste = zone.querySelector("[data-poste]")!;
  const vue = new IntersectionObserver(
    ([entree]) => {
      if (!entree!.isIntersecting) return;
      vue.disconnect();
      poste.classList.add("rempli");
      bac.dataset.arrive = "";
      poste.querySelector("[data-arrivant]")?.animate(
        [
          { transform: "translateY(-7rem)", opacity: 0 },
          { opacity: 1, offset: 0.35 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 1000, delay: 250, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" },
      );
      zone.querySelector("[role=status]")!.textContent = zone.dataset.annonce!;
    },
    { threshold: 0.6 },
  );
  vue.observe(zone);
  signal.addEventListener("abort", () => vue.disconnect());
}
