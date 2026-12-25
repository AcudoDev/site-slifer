const nombre = new Intl.NumberFormat("fr-FR");

/** Ce que le formulaire de contact joint à la demande. */
export let estimationJointe = "";
export const retirerEstimation = () => (estimationJointe = "");

export function activerEstimateur(signal: AbortSignal) {
  const form = document.querySelector<HTMLFormElement>("[data-estimateur]");
  if (!form) return;
  const d = form.dataset;
  const heuresEl = form.querySelector<HTMLElement>("[data-heures]")!;
  const montantEl = form.querySelector<HTMLElement>("[data-montant]")!;
  const avisEl = form.querySelector<HTMLElement>("[data-avis]")!;
  const lire = (cle: string) => Number((form.elements.namedItem(cle) as HTMLInputElement).value);
  let resume = "";

  const calculer = () => {
    for (const champ of form.querySelectorAll<HTMLInputElement>("input[type=range]")) {
      const part = (Number(champ.value) - Number(champ.min)) / (Number(champ.max) - Number(champ.min));
      champ.style.setProperty("--part", `${part * 100}%`);
      const lisible = `${champ.value} ${champ.dataset.suffixe}`;
      form.querySelector(`[data-valeur=${champ.name}]`)!.textContent = lisible;
      champ.setAttribute("aria-valuetext", lisible);
    }
    const heures = Math.round((lire("frequence") * lire("minutes") * Number(d.semaines)) / 60);
    const cout = heures * lire("cout");
    heuresEl.textContent = nombre.format(heures);
    /* La largeur des chiffres suit le temps passé : étroit pour quelques heures, large pour un poste entier. */
    const part = Math.min(1, Math.log10(1 + heures / 40) / Math.log10(1 + 2000 / 40));
    const place = heures >= 10000 ? 78 : heures >= 1000 ? 96 : 122;
    heuresEl.style.fontStretch = `${(75 + (place - 75) * part).toFixed(1)}%`;
    const semaines = heures / Number(d.semaineDeTravail);
    montantEl.textContent = d
      .equivalent!.replace("{semaines}", semaines < 1 ? "moins d'une semaine" : semaines < 1.5 ? "environ une semaine" : `environ ${nombre.format(Math.round(semaines))} semaines`)
      .replace("{montant}", `${nombre.format(cout)}\u00a0€`);
    const premiere = Number(d.premiereAnnee);
    const avis = cout < premiere ? d.tropPetit! : cout < premiere * 2.5 ? d.aEtudier! : d.prioritaire!;
    if (avisEl.textContent !== avis) avisEl.textContent = avis;
    resume = `${nombre.format(heures)} heures par an (${lire("frequence")} fois par semaine, ${lire("minutes")} minutes, ${lire("cout")} € de l'heure)`;
  };
  form.addEventListener("input", calculer, { signal });
  form.addEventListener("submit", (e) => e.preventDefault(), { signal });
  form.querySelector("[data-joindre]")!.addEventListener(
    "click",
    () => {
      estimationJointe = resume;
      document.dispatchEvent(new CustomEvent("estimation"));
    },
    { signal },
  );
  calculer();
}
