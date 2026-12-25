import Lenis from "lenis";
import type { Univers } from "../univers/univers";
import type { Usine } from "../usine/usine";
import { direction } from "../direction";
import { activerContact } from "./contact";
import { activerEstimateur } from "./estimateur";

declare global {
  interface Window {
    __slifer?: { univers: Univers | Usine | null; defilement: Lenis | null; retour?: (e: PopStateEvent) => boolean };
  }
}

const racine = document.documentElement;
const parametres = new URLSearchParams(location.search);
const calme = matchMedia("(prefers-reduced-motion: reduce)");
const etat: NonNullable<Window["__slifer"]> = (window.__slifer = { univers: null, defilement: null });
let universImpossible = false;
let universEnRoute = false;
let nettoyer = new AbortController();

/** L'univers 3D n'est lancé que si l'appareil peut le montrer correctement. */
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

/** Des sections changent de hauteur avec la 3D : le visiteur doit garder sous les yeux ce qu'il était en train de lire. */
function garderLaLecture(changer: () => void) {
  const lue = [...document.querySelectorAll<HTMLElement>("main .section, .pied")].find((s) => s.getBoundingClientRect().bottom > innerHeight * 0.4);
  const avant = lue?.getBoundingClientRect();
  changer();
  if (!lue || !avant || scrollY === 0) return;
  const apres = lue.getBoundingClientRect();
  const part = Math.min(1, Math.max(0, -avant.top / avant.height));
  const y = scrollY + apres.top + (avant.top > 0 ? -avant.top : part * apres.height);
  etat.defilement?.resize();
  if (etat.defilement) etat.defilement.scrollTo(y, { immediate: true, force: true });
  else scrollTo({ top: y, behavior: "instant" });
}

/** Revient aux images fixes. */
function abandonnerUnivers() {
  if (!etat.univers) return;
  etat.univers.detruire();
  etat.univers = null;
  universImpossible = true;
  garderLaLecture(() => racine.classList.remove("univers"));
}

/** Seul le moteur de la direction choisie est téléchargé par le visiteur (voir src/direction.ts). */
async function creerUnivers(options: { toile: HTMLCanvasElement; fige: boolean; tropLent?: () => void }): Promise<Univers | Usine> {
  if (direction === "usine") {
    const [{ Usine }, { default: donnees }] = await Promise.all([import("../usine/usine"), import("../content/usine.json")]);
    const usine = new Usine({ ...options, vues: donnees.vues as ConstructorParameters<typeof Usine>[0]["vues"] });
    await usine.pret;
    return usine;
  }
  const [{ Univers }, { default: donnees }] = await Promise.all([import("../univers/univers"), import("../content/univers.json")]);
  return new Univers({ ...options, vues: donnees.vues as ConstructorParameters<typeof Univers>[0]["vues"] });
}

async function lancerUnivers() {
  if (document.body.dataset.universPage !== "oui") return;
  if (etat.univers) {
    racine.classList.add("univers");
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
    const univers = await creerUnivers({
      toile,
      fige: parametres.has("photo"),
      tropLent: parametres.has("forcer3d") ? undefined : abandonnerUnivers,
    });
    univers.actualiser();
    etat.univers = univers;
    toile.addEventListener("webglcontextlost", abandonnerUnivers);
    await univers.dessinee;
    if (etat.univers !== univers) return;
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
    etat.defilement = new Lenis({ autoRaf: true, lerp: 0.11, wheelMultiplier: 1 });
  }
  /* Liens vers une section de la même page : on traverse l'univers jusqu'à elle. */
  document.addEventListener(
    "click",
    (e) => {
      const lien = (e.target as Element).closest?.<HTMLAnchorElement>("a[href*='#']");
      if (!lien || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      const url = new URL(lien.href);
      if (url.pathname !== location.pathname || url.origin !== location.origin) return;
      const cible = url.hash ? document.getElementById(url.hash.slice(1)) : null;
      if (!cible) return;
      e.preventDefault();
      document.querySelectorAll<HTMLElement>("[popover]:popover-open").forEach((p) => p.hidePopover());
      /* Une entrée d'historique par section : le bouton Retour ramène à l'endroit quitté, pas hors du site. */
      if (url.hash !== location.hash) {
        history.replaceState({ ...history.state, scrollY }, "");
        history.pushState(history.state, "", url.hash);
      }
      voyager(cible);
      if (!cible.hasAttribute("tabindex")) cible.tabIndex = -1;
      cible.focus({ preventScroll: true });
      cible.style.outline = "none";
    },
    { capture: true, signal },
  );
  /* Bouton Retour vers la même page : on y retourne en défilant, sans que le routeur recharge tout (voir l'en-tête de Page.astro). */
  const { pathname } = location;
  etat.retour = (e) => {
    if (location.pathname !== pathname) return false;
    voyager((location.hash && document.getElementById(location.hash.slice(1))) || (e.state?.scrollY ?? 0));
    return true;
  };
}

/** Traverse la page jusqu'à une section ou une hauteur. */
function voyager(cible: HTMLElement | number) {
  const ecart = Math.abs(typeof cible === "number" ? cible - scrollY : cible.getBoundingClientRect().top) / innerHeight;
  if (etat.defilement) {
    etat.defilement.scrollTo(cible, {
      duration: Math.min(3.2, 0.9 + ecart * 0.11),
      easing: (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2),
    });
    return;
  }
  const behavior = calme.matches || ecart > 8 ? "auto" : "smooth";
  if (typeof cible === "number") scrollTo({ top: cible, behavior });
  else cible.scrollIntoView({ behavior });
}

function suivreDefilement(signal: AbortSignal) {
  const entete = document.querySelector<HTMLElement>(".entete")!;
  const sections = [...document.querySelectorAll<HTMLElement>("main .section[data-theme], .pied")];
  const contact = document.querySelector("#contact");
  const progressions = [...document.querySelectorAll<HTMLElement>("[data-progression]")];
  const signature = document.querySelector<HTMLElement>(".signature");
  const appel = entete.querySelector<HTMLElement>(".appel")!;
  const appelEnBas = matchMedia("(max-width: 56rem)");
  let dernier = scrollY;
  let attente = false;

  const postes = [...document.querySelectorAll<HTMLElement>("[data-demo] .poste")];
  /** Côté affiché à cette hauteur de l'écran. */
  const themeA = (repere: number, h: number, liste = sections) => {
    for (const s of liste) {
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
    if (signature) {
      const b = signature.getBoundingClientRect();
      signature.style.setProperty("--p", Math.min(1, Math.max(0, (h - b.top) / (b.height * 1.15))).toFixed(3));
    }
    /* L'en-tête prend la couleur de la face qui passe derrière lui. Sur téléphone, le bouton est en bas : il suit la sienne. */
    const theme = themeA(36, h);
    if (theme && entete.dataset.theme !== theme) entete.dataset.theme = theme;
    const themeAppel = (appelEnBas.matches && themeA(h - 40, h, [...postes, ...sections])) || entete.dataset.theme!;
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

/** Le trou noir prend la matière du métier survolé, avant même le clic. */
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

function lancerDemonstration(signal: AbortSignal) {
  const demo = document.querySelector<HTMLElement>("[data-demo]");
  if (!demo) return;
  const approche = new IntersectionObserver(
    async ([entree]) => {
      if (!entree!.isIntersecting) return;
      approche.disconnect();
      const { activerDemonstration } = await import("./demonstration");
      if (!signal.aborted) activerDemonstration(demo, signal, !calme.matches);
    },
    { rootMargin: "60% 0px" },
  );
  approche.observe(demo);
  signal.addEventListener("abort", () => approche.disconnect());
}

function page() {
  nettoyer.abort();
  nettoyer = new AbortController();
  const { signal } = nettoyer;
  lancerDefilement(signal);
  void lancerUnivers();
  suivreDefilement(signal);
  reveler(signal);
  lancerChoix(signal);
  lancerDemonstration(signal);
  activerEstimateur(signal);
  activerContact(signal);
  if (parametres.has("atelier")) void import("../atelier/atelier").then((m) => m.ouvrirAtelier());
}

document.addEventListener("astro:page-load", page);
/* La scène s'arrête le temps de changer de page : sur un appareil lent, elle retardait l'échange de plusieurs secondes. */
document.addEventListener("astro:before-preparation", () => etat.univers?.suspendre(true));
document.addEventListener("astro:after-swap", () => {
  if (!calme.matches) racine.classList.add("anime");
  if (etat.univers && document.body.dataset.universPage === "oui") racine.classList.add("univers");
});
calme.addEventListener("change", () => location.reload());
