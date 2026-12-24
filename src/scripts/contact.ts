import { estimationJointe, retirerEstimation } from "./estimateur";

const FAUTES: Record<string, string> = {
  nom: "Indiquez votre nom.",
  email: "Indiquez une adresse e-mail valide, par exemple nom@entreprise.fr.",
  tache: "Décrivez la tâche en quelques mots.",
};

export function activerContact(signal: AbortSignal) {
  const form = document.querySelector<HTMLFormElement>("[data-contact]");
  if (!form) return;
  const d = form.dataset;
  const bouton = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
  const reponse = form.querySelector<HTMLElement>("[data-reponse]")!;
  const encart = form.querySelector<HTMLElement>("[data-estimation]")!;
  const ouverture = performance.now();

  const montrerEstimation = () => {
    encart.hidden = !estimationJointe;
    encart.querySelector("span")!.textContent = estimationJointe ? `Estimation jointe : ${estimationJointe}` : "";
  };
  montrerEstimation();
  document.addEventListener("estimation", montrerEstimation, { signal });
  form.querySelector("[data-retirer]")!.addEventListener("click", () => (retirerEstimation(), montrerEstimation()), { signal });

  const controler = (champ: HTMLInputElement | HTMLTextAreaElement) => {
    const vide = champ.required && !champ.value.trim();
    const faux = vide || !champ.checkValidity();
    let note = champ.parentElement!.querySelector<HTMLElement>(".faute");
    if (faux) {
      if (!note) {
        note = document.createElement("p");
        note.className = "faute";
        note.id = `faute-${champ.id}`;
        champ.after(note);
      }
      note.textContent = FAUTES[champ.name] ?? "Ce champ est à corriger.";
      champ.setAttribute("aria-invalid", "true");
      champ.setAttribute("aria-errormessage", note.id);
    } else {
      note?.remove();
      champ.removeAttribute("aria-invalid");
      champ.removeAttribute("aria-errormessage");
    }
    return !faux;
  };
  form.addEventListener(
    "input",
    (e) => {
      const champ = e.target as HTMLInputElement;
      if (champ.getAttribute("aria-invalid") === "true") controler(champ);
    },
    { signal },
  );

  form.addEventListener(
    "submit",
    async (e) => {
      e.preventDefault();
      const champs = [...form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input[required], textarea[required]")];
      const fautifs = champs.filter((c) => !controler(c));
      if (fautifs.length) return fautifs[0]!.focus();

      const v = Object.fromEntries(new FormData(form)) as Record<string, string>;
      /* Un robot remplit le champ caché, ou répond en moins de trois secondes. */
      if (v.site_web || performance.now() - ouverture < 3000) {
        reponse.textContent = d.erreur!;
        return;
      }
      const message = [
        `Métier : ${v.metier}`,
        ...(v.entreprise ? [`Entreprise : ${v.entreprise}`] : []),
        ...(estimationJointe ? [`Estimation : ${estimationJointe}`] : []),
        "",
        v.tache,
        "",
        `Page : ${location.pathname}`,
        `Envoyé le : ${new Date().toLocaleString("fr-FR")}`,
      ].join("\n");

      bouton.disabled = true;
      reponse.textContent = "Envoi en cours";
      try {
        const retour = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            service_id: d.service,
            template_id: d.modele,
            user_id: d.cle,
            template_params: { title: "Nouveau message du site", name: v.nom, email: v.email, message },
          }),
        });
        if (!retour.ok) throw new Error(`${retour.status} ${await retour.text()}`);
        form.classList.add("envoye");
        reponse.textContent = `${d.succes} ${v.email}.`;
        form.reset();
        retirerEstimation();
      } catch (erreur) {
        console.error("Envoi du formulaire :", erreur);
        const lien = document.createElement("a");
        const corps = encodeURIComponent(`${message}\n\n${v.nom}`);
        lien.href = `mailto:${d.email}?subject=${encodeURIComponent("Une tâche à alléger")}&body=${corps}`;
        lien.textContent = d.email!;
        reponse.replaceChildren(`${d.erreur} `, lien);
      } finally {
        bouton.disabled = false;
        reponse.focus({ preventScroll: true });
        reponse.scrollIntoView({ block: "nearest" });
      }
    },
    { signal },
  );
}
