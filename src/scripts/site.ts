import Lenis from "lenis";
import type { Usine } from "../usine/usine";
import { activerContact, recharger } from "./contact";
import { activerEstimateur } from "./estimateur";

declare global {
  interface Window {
    __slifer?: {
      univers: Usine | null;
      defilement: Lenis | null;
      recharger: () => void;
      retour?: (e: PopStateEvent) => boolean;
      /** Page de cas : la fenêtre de lecture suit l'historique. Rend vrai si elle a traité le retour. */
      liseuse?: (() => boolean) | undefined;
    };
  }
}

const racine = document.documentElement;
const parametres = new URLSearchParams(location.search);
const calme = matchMedia("(prefers-reduced-motion: reduce)");
/** Les iPhone arrêtés à iOS 16 ne connaissent pas les menus `popover` : le sélecteur y lève une erreur. */
const menusOuverts = () => ("popover" in racine ? document.querySelectorAll<HTMLElement>("[popover]:popover-open") : []);
/** Arrivé après quatre secondes, le script trouve la page déjà lisible, sans animation : elle le reste jusqu'à la suivante. */
const anime = () => racine.classList.contains("anime");
/** Une nouvelle version du site est arrivée pendant la visite : son script s'ajoute à celui qui tourne déjà, et une demande partirait deux fois. Le premier recharge la page. */
const doublon = !!window.__slifer;
window.__slifer?.recharger();
const etat: NonNullable<Window["__slifer"]> = (window.__slifer ??= { univers: null, defilement: null, recharger });
let universImpossible = false;
let universEnRoute = false;
/** La première image de la scène est finie : elle peut remplacer l'image fixe, sur cette page et les suivantes. */
let universDessine = false;
let nettoyer = new AbortController();
/** Une autre page est demandée, celle-ci est encore affichée. */
let enPartance = false;
/** Corps de la dernière page mise en route : chacune ne l'est qu'une fois. */
let enPlace: HTMLElement | undefined;
/** Première annonce du routeur : le document est entier, images et police comprises, ou le visiteur est déjà passé à une autre page. */
const annonce = new Promise<unknown>((suite) => document.addEventListener("astro:page-load", suite, { once: true }));

/** La scène 3D n'est lancée que si l'appareil peut la montrer correctement. */
function universPossible() {
  if (parametres.has("forcer3d")) return true;
  if (calme.matches || universImpossible) return false;
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return false;
  const essai = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  if (!essai) return false;
  /* Sans carte graphique, certains navigateurs calculent la 3D avec le processeur : la page deviendrait lente. */
  const infos = essai.getExtension("WEBGL_debug_renderer_info");
  const moteur = String(essai.getParameter(infos ? infos.UNMASKED_RENDERER_WEBGL : essai.RENDERER));
  essai.getExtension("WEBGL_lose_context")?.loseContext();
  return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(moteur);
}

/** Ce que le visiteur lit : une section, la part déjà passée, ou l'écart jusqu'à elle si elle arrive. */
interface Lecture {
  section: HTMLElement;
  part: number;
  ecart: number;
}
/** Les pièces d'un cas ne sont dans la page que jusqu'à l'arrivée de son script : elles ne comptent pas. */
const sectionsLues = () => [...document.querySelectorAll<HTMLElement>("main .section:not([data-annexe]), .pied")];
function lire(): Lecture | null {
  const section = sectionsLues().find((s) => s.getBoundingClientRect().bottom > innerHeight * 0.4);
  if (!section) return null;
  const { top, height } = section.getBoundingClientRect();
  return { section, part: Math.min(1, Math.max(0, -top / height)), ecart: Math.max(0, top) };
}
function relire({ section, part, ecart }: Lecture) {
  const { top, height } = section.getBoundingClientRect();
  seTenirA(scrollY + top + part * height - ecart);
}

/** Des sections changent de hauteur avec la 3D : le visiteur doit garder sous les yeux ce qu'il était en train de lire. */
function garderLaLecture(changer: () => void) {
  const lue = scrollY === 0 ? null : lire();
  const trajet = voyage && enRoute(voyage) ? voyage : null;
  changer();
  if (promis !== null) tenirPromesse();
  else if (lue) relire(lue);
  /* Un trajet était en cours : il reprend vers sa section, qui vient de changer de place. */
  if (!trajet) return;
  etat.defilement?.resize();
  voyager(trajet.cible, trajet.duree);
}

/** Va tout de suite à une hauteur, sans trajet. */
function seTenirA(y: number) {
  etat.defilement?.resize();
  if (etat.defilement) etat.defilement.scrollTo(y, { immediate: true, force: true });
  else scrollTo({ top: y, behavior: "instant" });
}

/** Retour sur une page, ou page rechargée. */
let revient = performance.getEntriesByType("navigation").some((n) => (n as PerformanceNavigationTiming).type !== "navigate");
/**
 * Endroit promis au visiteur tant qu'il ne bouge pas : la section visée par l'adresse, ou ce qu'il lisait en partant.
 * Les scripts de la page et la 3D arrivent après et changent les hauteurs, pas cet endroit.
 */
let promis: Lecture | number | null = null;
function tenirPromesse() {
  if (typeof promis === "number") seTenirA(promis);
  else if (promis) relire(promis);
}
function promettre(): typeof promis {
  if (!revient) {
    const section = document.getElementById(location.hash.slice(1));
    return section?.matches(".section") ? { section, part: 0, ecart: 0 } : null;
  }
  /* D'une page du site à l'autre, les hauteurs n'ont pas changé. Une page rechargée, elle, n'a pas encore sa 3D : la section compte, pas la hauteur. */
  const { rang, part, ecart } = (enPlace ? null : history.state?.lecture) ?? {};
  const section = sectionsLues()[rang];
  return section ? { section, part, ecart } : scrollY;
}
/* L'onglet se cache quand on quitte la page, et avant que le navigateur ne recharge de lui-même un onglet laissé de côté. */
document.addEventListener("visibilitychange", () => {
  const lue = document.hidden && lire();
  if (!lue || !history.state) return;
  const { section, ...place } = lue;
  history.replaceState({ ...history.state, lecture: { ...place, rang: sectionsLues().indexOf(section) } }, "");
});

/** Revient aux images fixes. */
function abandonnerUnivers() {
  if (!etat.univers) return;
  etat.univers.detruire();
  etat.univers = null;
  universImpossible = true;
  garderLaLecture(() => racine.classList.remove("univers"));
}

/** Le moteur 3D n'est téléchargé que par les appareils qui peuvent l'afficher. */
async function creerUsine(options: { toile: HTMLCanvasElement; fige: boolean; tropLent?: () => void }) {
  const [{ Usine }, { default: donnees }] = await Promise.all([import("../usine/usine"), import("../content/usine.json")]);
  const usine = new Usine({ ...options, vues: donnees.vues as ConstructorParameters<typeof Usine>[0]["vues"] });
  await usine.pret;
  return usine;
}

async function lancerUnivers() {
  if (document.body.dataset.universPage !== "oui") return;
  if (etat.univers) {
    if (universDessine) racine.classList.add("univers");
    etat.univers.actualiser(true);
    etat.univers.suspendre(false);
    return;
  }
  /* Le visiteur a changé de page pendant le chargement : la scène se posera sur la nouvelle. */
  if (universEnRoute) return;
  if (!universPossible()) {
    universImpossible = true;
    return;
  }
  const toile = document.querySelector<HTMLCanvasElement>(".toile")!;
  universEnRoute = true;
  try {
    const univers = await creerUsine({
      toile,
      fige: parametres.has("photo"),
      tropLent: parametres.has("forcer3d") ? undefined : abandonnerUnivers,
    });
    univers.actualiser();
    etat.univers = univers;
    toile.addEventListener("webglcontextlost", abandonnerUnivers);
    await univers.dessinee;
    if (etat.univers !== univers) return;
    universDessine = true;
    if (document.body.dataset.universPage !== "oui") return univers.suspendre(true);
    /* Les hauteurs de section changent avec la classe : on relit la page juste après. */
    garderLaLecture(() => racine.classList.add("univers"));
    univers.actualiser();
  } catch (erreur) {
    universImpossible = true;
    console.warn("Univers 3D indisponible, la version simple s'affiche.", erreur);
  } finally {
    universEnRoute = false;
  }
}

function lancerDefilement(signal: AbortSignal) {
  etat.defilement?.destroy();
  etat.defilement = null;
  if (!calme.matches && matchMedia("(pointer: fine)").matches && !parametres.has("photo")) {
    etat.defilement = new Lenis({
      autoRaf: true,
      lerp: 0.11,
      wheelMultiplier: 1,
      /* Une longue réponse défile dans son champ. */
      prevent: (e) => e instanceof HTMLTextAreaElement && e.scrollHeight > e.clientHeight,
    });
  }
  /* Liens vers une section de la même page : on traverse l'usine jusqu'à elle. */
  document.addEventListener(
    "click",
    (e) => {
      const lien = (e.target as Element).closest?.<HTMLAnchorElement>("a[href*='#']");
      /* Une pièce s'ouvre dans la liseuse, elle ne fait pas défiler la page. */
      if (!lien || lien.hasAttribute("data-ouvrir") || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      const url = new URL(lien.href);
      if (url.pathname !== location.pathname || url.origin !== location.origin) return;
      const cible = url.hash ? document.getElementById(url.hash.slice(1)) : null;
      if (!cible) return;
      e.preventDefault();
      menusOuverts().forEach((p) => p.hidePopover());
      allerA(cible, url.hash);
    },
    { capture: true, signal },
  );
  /* Le menu couvre la page : il se ferme quand le clavier en sort, sinon le visiteur avance sans rien voir. Le bouton qui l'ouvre le ferme déjà. */
  document.addEventListener(
    "focusin",
    ({ target }) => {
      for (const p of menusOuverts())
        if (!p.contains(target as Node) && (target as Element).getAttribute("popovertarget") !== p.id) p.hidePopover();
    },
    { signal },
  );
  /* Bouton Retour vers la même page : on y retourne en défilant, sans que le routeur recharge tout (voir l'en-tête de Page.astro). */
  const { pathname } = location;
  etat.retour = (e) => {
    /* Une autre page est demandée : seul le routeur peut y renoncer, sinon elle s'afficherait sous l'adresse de celle-ci. */
    if (enPartance || location.pathname !== pathname) return false;
    if (etat.liseuse?.()) return true;
    /* L'endroit exact quitté s'il est connu, sinon le début de la section que nomme l'adresse. */
    voyager(e.state?.scrollY ?? ((location.hash && document.getElementById(location.hash.slice(1))) || 0));
    return true;
  };
}

/** Mène à une section. Une entrée d'historique par section : le bouton Retour ramène à l'endroit quitté, pas hors du site. */
function allerA(cible: HTMLElement, hash: string, foyer = cible, duree?: number) {
  if (hash !== location.hash) {
    history.replaceState({ ...history.state, scrollY }, "");
    history.pushState({ ...history.state, scrollY: undefined }, "", hash);
  }
  voyager(cible, duree);
  if (!foyer.hasAttribute("tabindex")) foyer.tabIndex = -1;
  foyer.focus({ preventScroll: true });
  foyer.style.outline = "none";
}

/** Trajet en cours vers une section, tant que le visiteur ne reprend pas la main. */
let voyage: { cible: HTMLElement; duree?: number; fin: number } | null = null;
/** Un appareil qui se fige prend du retard : l'horloge seule dirait le trajet fini alors qu'il s'arrêterait avant la section. */
const enRoute = ({ cible, fin }: NonNullable<typeof voyage>) =>
  etat.defilement
    ? etat.defilement.isScrolling === "smooth"
    : performance.now() < fin || Math.abs(cible.getBoundingClientRect().top) < innerHeight;
for (const geste of ["wheel", "pointerdown", "keydown"]) addEventListener(geste, () => (voyage = promis = null), { passive: true });

const elan = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);

/** Traverse la page jusqu'à une section ou une hauteur. `duree`, en secondes : pour un passage qui se regarde. */
function voyager(cible: HTMLElement | number, duree?: number) {
  const ecart = Math.abs(typeof cible === "number" ? cible - scrollY : cible.getBoundingClientRect().top) / innerHeight;
  const temps = duree ?? Math.min(3.2, 0.9 + ecart * 0.11);
  promis = null;
  voyage = typeof cible === "number" ? null : { cible, duree, fin: performance.now() + temps * 1000 };
  if (etat.defilement) {
    etat.defilement.scrollTo(cible, {
      duration: temps,
      easing: duree ? (t: number) => t * t * (3 - 2 * t) : elan,
    });
    return;
  }
  if (duree && !calme.matches) return glisser(cible, duree);
  const behavior = calme.matches || ecart > 8 ? "auto" : "smooth";
  if (typeof cible === "number") scrollTo({ top: cible, behavior });
  else cible.scrollIntoView({ behavior });
}

/** Au doigt, le navigateur ne laisse pas choisir la durée d'un défilement. Celui-ci s'arrête dès que le visiteur reprend la main. */
function glisser(cible: HTMLElement | number, duree: number) {
  const { signal } = nettoyer;
  const trajet = voyage;
  const depart = scrollY;
  const but = typeof cible === "number" ? cible : depart + cible.getBoundingClientRect().top;
  const debut = performance.now();
  let repris = false;
  for (const geste of ["touchstart", "wheel", "keydown"]) addEventListener(geste, () => (repris = true), { once: true, passive: true, signal });
  const avancer = (maintenant: number) => {
    if (repris || signal.aborted || trajet !== voyage) return;
    const t = Math.min(1, Math.max(0, (maintenant - debut) / duree / 1000));
    scrollTo({ top: depart + (but - depart) * t * t * (3 - 2 * t), behavior: "instant" });
    if (trajet) trajet.fin = t < 1 ? Infinity : 0;
    if (t < 1) requestAnimationFrame(avancer);
  };
  requestAnimationFrame(avancer);
}

function suivreDefilement(signal: AbortSignal) {
  const entete = document.querySelector<HTMLElement>(".entete")!;
  const sections = [...document.querySelectorAll<HTMLElement>("main .section[data-theme], .pied")];
  const contact = document.querySelector("#contact");
  const progressions = [...document.querySelectorAll<HTMLElement>("[data-progression]")];
  const appel = entete.querySelector<HTMLElement>(".appel")!;
  const appelEnBas = matchMedia("(max-width: 56rem)");
  let dernier = scrollY;
  let attente = false;

  /** Côté affiché à cette hauteur de l'écran. */
  const themeA = (repere: number, h: number) => {
    for (const s of sections) {
      const b = s.getBoundingClientRect();
      if (b.top > repere || b.bottom <= repere) continue;
      const passe = s.dataset.themeVers && -b.top / Math.max(1, b.height - h) > Number(s.dataset.bascule);
      return passe ? s.dataset.themeVers : s.dataset.theme;
    }
    return undefined;
  };

  const mettreAJour = () => {
    attente = false;
    const y = scrollY;
    const h = innerHeight;
    for (const s of progressions) {
      const b = s.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, -b.top / Math.max(1, b.height - h)));
      const e = Math.min(1, Math.max(0, 1 - b.top / h));
      s.style.setProperty("--p", p.toFixed(4));
      s.style.setProperty("--e", e.toFixed(3));
      s.classList.toggle("traverse", p > 0.72);
      /* Le document témoin traverse deux sections : il suit l'avancement depuis leur parent. */
      const recit = s.dataset.progression === "recit" ? s.parentElement : null;
      if (!recit) continue;
      recit.style.setProperty("--q", p.toFixed(4));
      recit.style.setProperty("--qe", e.toFixed(3));
      recit.classList.toggle("traverse", p > 0.72);
    }
    /* L'en-tête prend la couleur de la face qui passe derrière lui. Sur téléphone, le bouton est en bas : il suit la sienne. */
    const theme = themeA(36, h);
    if (theme && entete.dataset.theme !== theme) entete.dataset.theme = theme;
    const themeAppel = (appelEnBas.matches && themeA(h - 40, h)) || entete.dataset.theme!;
    if (appel.dataset.theme !== themeAppel) appel.dataset.theme = themeAppel;
    if (Math.abs(y - dernier) > 6) {
      entete.classList.toggle("cache", y > dernier && y > h * 0.5);
      dernier = y;
    }
    entete.classList.toggle("pose", y > 40);
    entete.classList.toggle("avance", y > h * 0.5);
    if (contact) entete.classList.toggle("arrive", contact.getBoundingClientRect().top < h * 0.5);
  };
  const demander = () => {
    if (!attente) {
      attente = true;
      requestAnimationFrame(mettreAJour);
    }
  };
  addEventListener("scroll", demander, { passive: true, signal });
  addEventListener("resize", demander, { signal });
  void annonce.then(demander);
  mettreAJour();
}

function reveler(signal: AbortSignal) {
  const vus = new IntersectionObserver(
    (entrees) => {
      for (const e of entrees) {
        /* Un élément déjà dépassé (arrivée par un lien, retour arrière) s'affiche aussi. */
        if (!e.isIntersecting && e.boundingClientRect.top > 0) continue;
        e.target.classList.add("vu");
        vus.unobserve(e.target);
      }
    },
    { rootMargin: "0px 0px -12% 0px" },
  );
  document.querySelectorAll(".revele, .suit").forEach((el) => {
    if (el.closest(".heros, .perdu")) requestAnimationFrame(() => el.classList.add("vu"));
    else vus.observe(el);
  });
  const attente = document.querySelector<HTMLElement>("[data-attente]");
  const suivis = new IntersectionObserver(
    (entrees) =>
      entrees.forEach((e) => {
        e.target.classList.toggle("actif", e.isIntersecting);
        const { moment } = (e.target as HTMLElement).dataset;
        if (attente && moment && e.isIntersecting) attente.textContent = `, ${moment.charAt(0).toLowerCase()}${moment.slice(1)}`;
      }),
    { rootMargin: "-42% 0px -34% 0px" },
  );
  document.querySelectorAll("[data-suivi]").forEach((el) => suivis.observe(el));
  signal.addEventListener("abort", () => (vus.disconnect(), suivis.disconnect()));
}

/** La ligne du métier survolé s'éclaire, avant même le clic. */
function lancerChoix(signal: AbortSignal) {
  const liste = document.querySelector<HTMLElement>("[data-choix]");
  if (!liste) return;
  const viser = (e: Event) => {
    const lien = (e.target as Element).closest<HTMLElement>("a");
    etat.univers?.viser(lien?.dataset.vue || null);
  };
  const quitter = () => etat.univers?.viser(null);
  liste.addEventListener("pointerover", viser, { signal });
  liste.addEventListener("focusin", viser, { signal });
  liste.addEventListener("pointerleave", quitter, { signal });
  liste.addEventListener("focusout", quitter, { signal });
}

/** Page d'un cas concret : le dossier qui se range, la liseuse et la décision. */
function lancerCas(signal: AbortSignal) {
  etat.liseuse = undefined;
  const cas = document.querySelector<HTMLElement>("[data-cas]");
  if (!cas) return;
  /* Le bac mesure ses textes : il lui faut la police. */
  void Promise.all([import("./cas"), annonce]).then(([{ activerCas }]) => {
    if (signal.aborted) return;
    activerCas(cas, signal, { etat, allerA, voyager, garderLaLecture, anime: anime() });
    tenirPromesse();
  });
}

function page() {
  if (doublon || enPlace === document.body) return;
  promis = promettre();
  enPlace = document.body;
  enPartance = false;
  voyage = null;
  nettoyer.abort();
  nettoyer = new AbortController();
  const { signal } = nettoyer;
  lancerDefilement(signal);
  const univers = annonce.then(lancerUnivers);
  suivreDefilement(signal);
  reveler(signal);
  lancerChoix(signal);
  lancerCas(signal);
  activerEstimateur(signal);
  activerContact(signal);
  tenirPromesse();
  if (parametres.has("atelier")) void univers.then(() => import("../atelier/atelier")).then((m) => m.ouvrirAtelier());
}

document.addEventListener("astro:page-load", page);
/* La scène s'arrête le temps de changer de page : sur un appareil lent, elle retardait l'échange de plusieurs secondes. */
document.addEventListener("astro:before-preparation", ({ signal }) => {
  enPartance = true;
  etat.univers?.suspendre(true);
  signal.addEventListener("abort", rester, { once: true });
});
/* Hors connexion, le navigateur affiche sa page d'erreur puis rend celle-ci telle qu'elle était, scène arrêtée. */
addEventListener("pageshow", (e) => e.persisted && rester());
/** On ne part plus : la page affichée reprend, avec sa scène si elle en a une. */
function rester() {
  enPartance = false;
  etat.univers?.suspendre(document.body.dataset.universPage !== "oui");
}
/* Ces classes changent la hauteur des sections : posées avant l'échange, elles laissent le routeur ramener au bon endroit. */
document.addEventListener("astro:before-swap", ({ newDocument, navigationType }) => {
  revient = navigationType === "traverse";
  const { classList } = newDocument.documentElement;
  if (!calme.matches) classList.add("anime");
  if (etat.univers && universDessine && newDocument.body.dataset.universPage === "oui") classList.add("univers");
});
/* Le réglage « moins d'animations » a changé : la page repart avec lui, s'il tient. Un simple vacillement au départ d'une page ramènerait le visiteur sur celle qu'il quitte. */
const calmeIci = calme.matches;
calme.addEventListener("change", () => setTimeout(() => calme.matches !== calmeIci && recharger(), 300));
/* Le routeur n'annonce la première page qu'une fois toutes ses images reçues : sur une connexion lente, le texte resterait masqué jusque-là. */
page();
