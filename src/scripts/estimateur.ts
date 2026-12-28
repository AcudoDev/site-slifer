import { joindre } from "./jointes";

const nombre = new Intl.NumberFormat("fr-FR");

interface Reperes {
  /** Heures dans une semaine de travail, et prix de la première année. */
  semaineDeTravail: number;
  premiereAnnee: number;
  /** Prix des années suivantes : le suivi seul. */
  suivantes: number;
  equivalent: string;
  tropPetit: string;
  aEtudier: string;
  prioritaire: string;
  /** Le temps de relecture à ne pas dépasser pour rembourser la première année. */
  seuil: string;
  /** Le même temps pour les années d'après, quand la première se rembourse, puis quand elle ne se rembourse pas. */
  seuilEnsuite: string;
  seuilTardif: string;
}

/** Ce que valent ces heures, et l'avis qui va avec. Sert aussi à écrire la page, pour qu'elle soit juste avant le script. */
export function estimer(fois: number, minutes: number, heure: number, r: Reperes) {
  const heures = Math.round((fois * minutes) / 60);
  const cout = heures * heure;
  const relecture = (prix: number) => Math.floor(minutes - (prix / heure / fois) * 60);
  const premiere = relecture(r.premiereAnnee);
  const ensuite = relecture(r.suivantes);
  const lisible = (n: number) => (n < 2 ? "1 minute" : `${n} minutes`);
  /* Si la première année se rembourse de justesse, sans une minute de relecture à donner, aucun seuil n'est à annoncer. */
  const tardif = cout < r.premiereAnnee && ensuite >= 1 ? r.seuilTardif : "";
  const seuils = premiere >= 1 ? (ensuite > premiere ? `${r.seuil} ${r.seuilEnsuite}` : r.seuil) : tardif;
  const semaines = heures / r.semaineDeTravail;
  return {
    heures,
    equivalent: r.equivalent
      .replace("{semaines}", semaines < 1 ? "moins d'une semaine" : semaines < 1.5 ? "environ une semaine" : `environ ${nombre.format(Math.round(semaines))} semaines`)
      .replace("{montant}", `${nombre.format(cout)}\u00a0€`),
    seuil: seuils.replace("{relecture}", lisible(premiere)).replace("{ensuite}", lisible(ensuite)).replace("{minutes}", String(minutes)),
    avis: cout < r.premiereAnnee ? r.tropPetit : cout < r.premiereAnnee * 2.5 ? r.aEtudier : r.prioritaire,
  };
}

export function activerEstimateur(signal: AbortSignal) {
  const form = document.querySelector<HTMLFormElement>("[data-estimateur]");
  if (!form) return;
  const d = form.dataset;
  const reperes: Reperes = {
    semaineDeTravail: Number(d.semaineDeTravail),
    premiereAnnee: Number(d.premiereAnnee),
    suivantes: Number(d.suivantes),
    equivalent: d.equivalent!,
    tropPetit: d.tropPetit!,
    aEtudier: d.aEtudier!,
    prioritaire: d.prioritaire!,
    seuil: d.seuil!,
    seuilEnsuite: d.seuilEnsuite!,
    seuilTardif: d.seuilTardif!,
  };
  const heuresEl = form.querySelector<HTMLElement>("[data-heures]")!;
  const montantEl = form.querySelector<HTMLElement>("[data-montant]")!;
  const seuilEl = form.querySelector<HTMLElement>("[data-seuil-atteint]")!;
  const avisEl = form.querySelector<HTMLElement>("[data-avis]")!;
  const lire = (cle: string) => Number((form.elements.namedItem(cle) as HTMLInputElement).value);
  let resume = "";

  const calculer = () => {
    for (const champ of form.querySelectorAll<HTMLInputElement>("input[type=range]")) {
      const part = (Number(champ.value) - Number(champ.min)) / (Number(champ.max) - Number(champ.min));
      champ.style.setProperty("--part", `${part * 100}%`);
      const lisible = `${champ.value} ${champ.dataset.suffixe}`.trim();
      form.querySelector(`[data-valeur=${champ.name}]`)!.textContent = lisible;
      champ.setAttribute("aria-valuetext", lisible);
    }
    const { heures, equivalent, seuil, avis } = estimer(lire("frequence") * Number(d.parAn), lire("minutes"), lire("cout"), reperes);
    heuresEl.textContent = nombre.format(heures);
    /* La largeur des chiffres suit le temps passé : étroit pour quelques heures, large pour un poste entier. */
    const part = Math.min(1, Math.log10(1 + heures / 40) / Math.log10(1 + 2000 / 40));
    const place = heures >= 10000 ? 78 : heures >= 1000 ? 96 : 122;
    heuresEl.style.fontStretch = `${(75 + (place - 75) * part).toFixed(1)}%`;
    seuilEl.textContent = seuil;
    montantEl.textContent = equivalent;
    if (avisEl.textContent !== avis) avisEl.textContent = avis;
    resume = `${nombre.format(heures)} heures par an (${d.dit!.replace("{n}", String(lire("frequence")))}, ${lire("minutes")} minutes, ${lire("cout")} € de l'heure)`;
  };
  form.addEventListener("input", calculer, { signal });
  form.addEventListener("submit", (e) => e.preventDefault(), { signal });
  form.querySelector("[data-joindre]")!.addEventListener("click", () => joindre("Estimation", resume), { signal });
  calculer();
}
