import { gsap } from "gsap";

const deux = (n: number) => String(n).padStart(2, "0");

/** Met en scène un poste : lecture des documents, contrôles, constat, brouillon, puis attente de l'accord. */
function mettreEnScene(poste: HTMLElement, anime: boolean) {
  const $ = <T extends HTMLElement>(s: string) => poste.querySelector<T>(s)!;
  const $$ = (s: string) => [...poste.querySelectorAll<HTMLElement>(s)];
  const horloge = $("[data-horloge]");
  const etat = $("[data-etat]");
  const valider = $<HTMLButtonElement>("[data-valider]");
  const apres = $("[data-apres]");
  const attente = "En attente de votre accord";
  const temps = { s: 0 };
  const [heures = 9, minutes = 0] = horloge.dataset.horloge!.split(":").map(Number);
  const afficher = () => {
    const s = Math.round(temps.s) + minutes * 60;
    horloge.textContent = `${heures + Math.floor(s / 3600)}:${deux(Math.floor(s / 60) % 60)}:${deux(s % 60)}`;
  };

  const lignes = $$(".recu");
  const film = gsap.timeline({ paused: true, defaults: { ease: "power3.out" } });
  film.call(() => {
    etat.textContent = "Lecture en cours";
    valider.disabled = true;
  });
  film.set($$(".rayon"), { x: 0, xPercent: -101 }, 0);
  film.set($$(".propre"), { yPercent: 110 }, 0);
  /* Ce qui va être fait se devine déjà : sur téléphone, où tout est en colonne, le poste ne montre jamais un grand vide noir. */
  film.set($$(".detail, .constat"), { autoAlpha: 0 }, 0);
  film.set($$(".action"), { autoAlpha: 0.34 }, 0);
  film.set($$(".brouillon > *"), { autoAlpha: 0.16, x: 0 }, 0);
  film.set($$(".brut"), { opacity: 1, yPercent: 0 }, 0);
  film.set($$(".action path"), { strokeDashoffset: 1 }, 0);
  film.to(temps, { s: 104, duration: 5.6, ease: "none", onUpdate: afficher }, 0.3);
  lignes.forEach((ligne, i) => {
    const t = 0.45 + i * 0.42;
    film.fromTo(ligne.querySelector(".rayon"), { xPercent: -101 }, { xPercent: 101, duration: 0.75, ease: "power2.inOut" }, t);
    film.to(ligne.querySelector(".brut"), { yPercent: -110, duration: 0.5, ease: "power3.in" }, t + 0.16);
    film.to(ligne.querySelector(".propre"), { yPercent: 0, duration: 0.7 }, t + 0.46);
    film.to(ligne.querySelector(".detail"), { autoAlpha: 1, duration: 0.5 }, t + 0.6);
  });
  $$(".action").forEach((action, i) => {
    const t = 1.3 + i * 0.72;
    film.to(action, { autoAlpha: 1, duration: 0.6 }, t);
    film.to(action.querySelector("path"), { strokeDashoffset: 0, duration: 0.45, ease: "power2.inOut" }, t + 0.25);
  });
  film.fromTo($(".constat"), { y: 14 }, { autoAlpha: 1, y: 0, duration: 0.8 }, 4.3);
  film.to($$(".brouillon > *"), { autoAlpha: 1, duration: 0.8, stagger: 0.12 }, 5);
  film.call(() => {
    etat.textContent = attente;
    valider.disabled = false;
  }, undefined, 5.9);

  return {
    lancer() {
      valider.hidden = false;
      apres.hidden = true;
      temps.s = 0;
      if (anime) film.restart();
      else {
        etat.textContent = attente;
        temps.s = 104;
        afficher();
      }
    },
    arreter: () => film.pause(),
    accorder() {
      valider.hidden = true;
      apres.hidden = false;
      apres.querySelector<HTMLElement>("[data-rejouer]")!.hidden = !anime;
      etat.textContent = etat.dataset.fin!;
      gsap.to(temps, { s: 171, duration: anime ? 0.8 : 0, ease: "power2.out", onUpdate: afficher });
      if (anime) {
        gsap.fromTo(etat, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: "power3.out" });
        /* Le message part, sa copie reste. */
        const message = poste.querySelectorAll(".brouillon > *");
        gsap
          .timeline()
          .to(message, { x: 46, autoAlpha: 0, duration: 0.55, stagger: 0.06, ease: "power3.in" })
          .set(message, { x: 0 })
          .to(message, { autoAlpha: 0.45, duration: 0.8 });
      }
    },
  };
}

export function activerDemonstration(demo: HTMLElement, signal: AbortSignal, anime: boolean) {
  const postes = [...demo.querySelectorAll<HTMLElement>(".poste")];
  const onglets = [...demo.querySelectorAll<HTMLButtonElement>("[role=tab]")];
  const contexte = gsap.context(() => {}, demo);
  const scenes = postes.map((p) => {
    let scene: ReturnType<typeof mettreEnScene>;
    contexte.add(() => {
      scene = mettreEnScene(p, anime);
    });
    p.querySelector("[data-valider]")!.addEventListener("click", () => scene.accorder(), { signal });
    p.querySelector("[data-rejouer]")!.addEventListener("click", () => scene.lancer(), { signal });
    return scene!;
  });
  let courant = 0;

  const choisir = (i: number, focus = false) => {
    scenes[courant]!.arreter();
    courant = i;
    onglets.forEach((o, k) => {
      o.setAttribute("aria-selected", String(k === i));
      o.tabIndex = k === i ? 0 : -1;
    });
    postes.forEach((p, k) => (p.hidden = k !== i));
    onglets[i]?.scrollIntoView({ block: "nearest", inline: "center", behavior: anime ? "smooth" : "auto" });
    if (focus) onglets[i]?.focus();
    scenes[i]!.lancer();
  };
  onglets.forEach((o, i) => {
    o.addEventListener("click", () => choisir(i), { signal });
    o.addEventListener(
      "keydown",
      (e) => {
        const pas = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (pas) choisir((i + pas + onglets.length) % onglets.length, true);
        else if (e.key === "Home") choisir(0, true);
        else if (e.key === "End") choisir(onglets.length - 1, true);
        else return;
        e.preventDefault();
      },
      { signal },
    );
  });

  /* Le film ne démarre que lorsque le poste est vraiment à l'écran. */
  if (anime) scenes.forEach((s) => s.lancer());
  scenes.forEach((s) => s.arreter());
  const vue = new IntersectionObserver(
    ([entree]) => {
      if (!entree!.isIntersecting) return;
      vue.disconnect();
      scenes[courant]!.lancer();
    },
    { rootMargin: "-22% 0px" },
  );
  vue.observe(postes[0]!);
  signal.addEventListener("abort", () => (vue.disconnect(), contexte.revert()));
}
