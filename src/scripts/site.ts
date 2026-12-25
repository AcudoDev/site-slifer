import Lenis from "lenis";
import donnees from "../content/univers.json";
import type { Univers } from "../univers/univers";
import type { Vue } from "../univers/vues";
import { activerContact } from "./contact";
import { activerEstimateur } from "./estimateur";

declare global {
  interface Window {
    __slifer?: { univers: Univers | null; defilement: Lenis | null };
  }
}

const racine = document.documentElement;
const parametres = new URLSearchParams(location.search);
const calme = matchMedia("(prefers-reduced-motion: reduce)");
const etat = (window.__slifer = { univers: null as Univers | null, defilement: null as Lenis | null });
let universImpossible = false;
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

/** Revient aux images fixes sans perdre l'endroit que le visiteur est en train de lire. */
function abandonnerUnivers() {
  if (!etat.univers) return;
  const lue = [...document.querySelectorAll<HTMLElement>("main > *, .pied")].find((s) => s.getBoundingClientRect().bottom > innerHeight * 0.4);
  const avant = lue?.getBoundingClientRect();
  etat.univers.detruire();
  etat.univers = null;
  universImpossible = true;
  racine.classList.remove("univers");
  if (!lue || !avant || scrollY === 0) return;
  const apres = lue.getBoundingClientRect();
  const part = Math.min(1, Math.max(0, -avant.top / avant.height));
  const y = scrollY + apres.top + (avant.top > 0 ? -avant.top : part * apres.height);
  etat.defilement?.resize();
  if (etat.defilement) etat.defilement.scrollTo(y, { immediate: true, force: true });
  else scrollTo({ top: y, behavior: "instant" });
}

async function lancerUnivers() {
  if (document.body.dataset.universPage !== "oui") return;
  if (etat.univers) {
    racine.classList.add("univers");
    etat.univers.actualiser(true);
    return;
  }
  if (!universPossible()) {
    universImpossible = true;
    return;
  }
  const { Univers } = await import("../univers/univers");
  const toile = document.querySelector<HTMLCanvasElement>(".toile")!;
  try {
    const univers = new Univers({
      toile,
      vues: donnees.vues as Vue[],
      fige: parametres.has("photo"),
      tropLent: parametres.has("forcer3d") ? undefined : abandonnerUnivers,
    });
    /* Les hauteurs de section changent avec la classe : on relit la page juste après. */
    racine.classList.add("univers");
    univers.actualiser();
    etat.univers = univers;
    toile.addEventListener("webglcontextlost", abandonnerUnivers);
  } catch (erreur) {
    universImpossible = true;
    console.warn("Univers 3D indisponible, la version simple s'affiche.", erreur);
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
      document.querySelector<HTMLElement>("#menu:popover-open")?.hidePopover();
      history.replaceState(history.state, "", url.hash);
      const depart = scrollY;
      const ecart = Math.abs(cible.getBoundingClientRect().top) / innerHeight;
      if (etat.defilement) {
        etat.defilement.scrollTo(cible, {
          duration: Math.min(3.2, 0.9 + ecart * 0.11),
          easing: (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2),
        });
      } else {
        cible.scrollIntoView({ behavior: calme.matches || depart === scrollY && ecart > 8 ? "auto" : "smooth" });
      }
      if (!cible.hasAttribute("tabindex")) cible.tabIndex = -1;
      cible.focus({ preventScroll: true });
      cible.style.outline = "none";
    },
    { capture: true, signal },
  );
}

function suivreDefilement(signal: AbortSignal) {
  const entete = document.querySelector<HTMLElement>(".entete")!;
  const sections = [...document.querySelectorAll<HTMLElement>("main > [data-theme], main > article[data-theme], .pied")];
  const progressions = [...document.querySelectorAll<HTMLElement>("[data-progression]")];
  const signature = document.querySelector<HTMLElement>(".signature");
  let dernier = scrollY;
  let attente = false;

  const mettreAJour = () => {
    attente = false;
    const y = scrollY;
    const h = innerHeight;
    for (const s of progressions) {
      const b = s.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, -b.top / Math.max(1, b.height - h)));
      s.style.setProperty("--p", p.toFixed(4));
      s.style.setProperty("--e", Math.min(1, Math.max(0, 1 - b.top / h)).toFixed(3));
      s.classList.toggle("traverse", p > 0.72);
    }
    if (signature) {
      const b = signature.getBoundingClientRect();
      signature.style.setProperty("--p", Math.min(1, Math.max(0, (h - b.top) / (b.height * 1.15))).toFixed(3));
    }
    /* L'en-tête prend la couleur de la face qui passe derrière lui. */
    const repere = 36;
    for (const s of sections) {
      const b = s.getBoundingClientRect();
      if (b.top > repere || b.bottom <= repere) continue;
      let theme = s.dataset.theme!;
      if (s.dataset.themeVers && -b.top / Math.max(1, b.height - h) > Number(s.dataset.bascule)) theme = s.dataset.themeVers;
      if (entete.dataset.theme !== theme) entete.dataset.theme = theme;
      break;
    }
    if (Math.abs(y - dernier) > 6) {
      entete.classList.toggle("cache", y > dernier && y > h * 0.5);
      dernier = y;
    }
    entete.classList.toggle("pose", y > 40);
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
  const suivis = new IntersectionObserver(
    (entrees) => entrees.forEach((e) => e.target.classList.toggle("actif", e.isIntersecting)),
    { rootMargin: "-42% 0px -34% 0px" },
  );
  document.querySelectorAll("[data-suivi]").forEach((el) => suivis.observe(el));
  signal.addEventListener("abort", () => (vus.disconnect(), suivis.disconnect()));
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
  lancerDemonstration(signal);
  activerEstimateur(signal);
  activerContact(signal);
  if (parametres.has("atelier")) void import("../atelier/atelier").then((m) => m.ouvrirAtelier());
}

document.addEventListener("astro:page-load", page);
document.addEventListener("astro:after-swap", () => {
  if (!calme.matches) racine.classList.add("anime");
  if (etat.univers && document.body.dataset.universPage === "oui") racine.classList.add("univers");
});
calme.addEventListener("change", () => location.reload());
