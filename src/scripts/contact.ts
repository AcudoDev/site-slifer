import { joindre, jointes } from "./jointes";

const FAUTES: Record<string, string> = {
  nom: "Indiquez votre nom.",
  email: "Indiquez une adresse e-mail valide, par exemple nom@entreprise.fr.",
  tache: "Décrivez la tâche en quelques mots.",
};

/** Sans réponse au bout de ce temps (en millisecondes), la connexion est tenue pour perdue et le visiteur reprend la main. */
const ATTENTE = 20_000;

/** Chrome sous Windows n'ouvre pas un lien de plus de 2 048 signes, et rien ne le dit au visiteur. */
const LIEN_MAX = 1900;
const SUITE = "\n[…] Copiez ici la suite de votre texte : il est toujours dans le formulaire.";

/** Le même message dans la messagerie du visiteur. Trop long pour un lien, son texte est coupé et le dit. */
function lienDeSecours(email: string, message: (tache: string) => string, tache: string) {
  const lien = (texte: string) =>
    `mailto:${email}?subject=${encodeURIComponent("Une tâche à alléger")}&body=${encodeURIComponent(message(texte).replace(/\r?\n/g, "\r\n"))}`;
  let adresse = lien(tache);
  const signes = [...tache];
  while (adresse.length > LIEN_MAX && signes.length) {
    signes.splice(-20);
    adresse = lien(signes.join("") + SUITE);
  }
  return adresse;
}

/** Ce qui est déjà écrit, gardé en mémoire tant que l'onglet reste ouvert : lire une autre page ne fait rien perdre. */
let brouillon: Record<string, string> = history.state?.brouillon ?? {};
if (history.state?.brouillon) history.replaceState({ ...history.state, brouillon: undefined }, "");
/** Recharge la page sans perdre ce que le visiteur est en train d'écrire. */
export function recharger() {
  history.replaceState({ ...history.state, brouillon }, "");
  location.reload();
}
/** Dernière tâche écrite par un lien « Commencer par là » : elle peut être remplacée, pas ce que le visiteur a tapé. */
let proposee = "";
/** Métier choisi dans la liste. Il l'emporte sur celui d'une page métier lue ensuite. */
let choisi = "";
interface Envoi {
  depuis: HTMLFormElement;
  etat: "en cours" | "parti" | "manque";
  email: string;
  secours: string;
}
/** La demande en route. Elle survit au changement de page : son résultat attend le prochain formulaire que le visiteur a sous les yeux. */
let envoi: Envoi | null = null;
let montrerEnvoi = () => {};

export function activerContact(signal: AbortSignal) {
  montrerEnvoi = () => {};
  const form = document.querySelector<HTMLFormElement>("[data-contact]");
  if (!form) return;
  form.noValidate = true;
  const champs = ["nom", "email", "tache"].map((nom) => form.elements.namedItem(nom) as HTMLInputElement | HTMLTextAreaElement);
  for (const champ of champs) champ.value ||= brouillon[champ.name] ?? "";
  const metier = form.elements.namedItem("metier") as HTMLSelectElement | HTMLInputElement;
  const liste = metier instanceof HTMLSelectElement;
  if (liste) metier.value ||= brouillon.metier ?? "";
  else metier.value = choisi || metier.value;
  const garder = () => {
    brouillon = Object.fromEntries([...champs, metier].map((c) => [c.name, c.value]));
    if (liste) choisi = metier.value;
  };
  form.addEventListener("input", garder, { signal });
  for (const lien of document.querySelectorAll<HTMLElement>("[data-tache]")) {
    lien.addEventListener(
      "click",
      () => {
        const tache = champs[2]!;
        if (tache.value.trim() && tache.value !== proposee) return;
        tache.value = proposee = `${lien.dataset.tache}.\n`;
        /* Comme une saisie : le brouillon suit, et la faute signalée s'efface. */
        tache.dispatchEvent(new Event("input", { bubbles: true }));
      },
      { signal },
    );
  }
  const d = form.dataset;
  const bouton = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
  const reponse = form.querySelector<HTMLElement>("[data-reponse]")!;

  const encarts = [...form.querySelectorAll<HTMLElement>("[data-jointe]")];
  const montrerJointes = () => {
    for (const encart of encarts) {
      const texte = jointes.get(encart.dataset.jointe!);
      encart.hidden = !texte;
      encart.querySelector("span")!.textContent = texte ? `${encart.dataset.intitule} : ${texte}` : "";
    }
  };
  montrerJointes();
  document.addEventListener("jointe", montrerJointes, { signal });
  for (const encart of encarts) {
    encart.querySelector("button")!.addEventListener("click", () => joindre(encart.dataset.jointe!, ""), { signal });
  }

  const titre = document.querySelector<HTMLElement>("[data-invite] .titre")!;
  const phrases = [...document.querySelectorAll<HTMLElement>("[data-invite] p")];
  const invitation = titre.textContent!;
  /* Une demande est partie, le visiteur en commence une autre sur la même page : il retrouve le formulaire, pas le merci de la première. */
  for (const lien of document.querySelectorAll("[data-tache], [data-joindre]")) {
    lien.addEventListener(
      "click",
      () => {
        if (!form.classList.contains("envoye")) return;
        form.classList.remove("envoye");
        reponse.textContent = "";
        titre.textContent = invitation;
        for (const p of phrases) p.hidden = false;
      },
      { signal },
    );
  }

  montrerEnvoi = () => {
    if (!envoi || !form.isConnected) return;
    const { depuis, etat, email, secours } = envoi;
    bouton.disabled = etat === "en cours";
    if (etat === "en cours") {
      reponse.textContent = "Envoi en cours";
      return;
    }
    envoi = null;
    if (etat === "parti") {
      form.classList.add("envoye");
      reponse.textContent = `${d.succes} ${email}.`;
      titre.textContent = d.succesTitre!;
      for (const p of phrases) p.hidden = true;
      form.reset();
      window.__slifer?.univers?.partir();
    } else {
      const lien = document.createElement("a");
      lien.href = secours;
      lien.textContent = d.email!;
      reponse.replaceChildren(`${d.erreur} `, lien);
    }
    /* Le visiteur a changé de page entre-temps : on n'interrompt pas sa lecture. */
    if (depuis !== form) return;
    reponse.focus({ preventScroll: true });
    /* Le formulaire vient de rétrécir : on ramène la réponse sous les yeux, pas sous l'en-tête. */
    if (etat === "parti") document.querySelector("#contact")!.scrollIntoView({ block: "start" });
    else reponse.scrollIntoView({ block: "nearest" });
  };
  montrerEnvoi();

  /** La faute se lit avec le champ, avant son aide. `aria-errormessage` reste muet dans plusieurs lecteurs d'écran. */
  const decrire = (champ: HTMLElement, faute?: string) => {
    const aides = (champ.getAttribute("aria-describedby") ?? "").split(" ").filter((id) => id && !id.startsWith("faute-"));
    if (faute) aides.unshift(faute);
    if (aides.length) champ.setAttribute("aria-describedby", aides.join(" "));
    else champ.removeAttribute("aria-describedby");
  };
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
      decrire(champ, note.id);
    } else {
      note?.remove();
      champ.removeAttribute("aria-invalid");
      decrire(champ);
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
      const fautifs = champs.filter((c) => !controler(c));
      if (fautifs.length) return fautifs[0]!.focus();

      const v = Object.fromEntries(new FormData(form)) as Record<string, string>;
      const avant = [`Métier : ${v.metier || "non précisé"}`, ...[...jointes].map(([cle, texte]) => `${cle} : ${texte}`)];
      const apres = [`Page : ${location.pathname}`, `Envoyé le : ${new Date().toLocaleString("fr-FR")}`];
      const rediger = (tache: string) => [...avant, "", tache, "", ...apres].join("\n");
      const message = rediger(v.tache!);
      const secours = lienDeSecours(d.email!, (tache) => `${rediger(tache)}\n\n${v.nom}`, v.tache!);
      /* Un robot remplit le champ caché, ou répond moins de trois secondes après être arrivé sur le site. Un gestionnaire de mots de passe
         remplit parfois ce champ aussi : il est vidé, pour que le second essai d'un vrai visiteur parte. */
      const robot = v.site_web || performance.now() < 3000;
      (form.elements.namedItem("site_web") as HTMLInputElement).value = "";
      const demande: Envoi = { depuis: form, etat: robot ? "manque" : "en cours", email: v.email!, secours };
      envoi = demande;
      montrerEnvoi();
      if (robot) return;
      const coupure = new AbortController();
      const minuterie = setTimeout(() => coupure.abort(), ATTENTE);
      try {
        const retour = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
          method: "POST",
          signal: coupure.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            service_id: d.service,
            template_id: d.modele,
            user_id: d.cle,
            template_params: { title: "Nouveau message du site", name: v.nom, email: v.email, message },
          }),
        });
        if (!retour.ok) throw new Error(`${retour.status} ${await retour.text()}`);
        demande.etat = "parti";
        brouillon = {};
        choisi = "";
        for (const cle of [...jointes.keys()]) joindre(cle, "");
      } catch (erreur) {
        console.error("Envoi du formulaire :", erreur);
        demande.etat = "manque";
      } finally {
        clearTimeout(minuterie);
        montrerEnvoi();
      }
    },
    { signal },
  );
}
