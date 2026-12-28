/** Espaces insécables de la typographie française : on écrit normalement dans les contenus, elles sont posées ici. */
export function typo(texte: string): string {
  return texte
    .replace(/ ([?!;:»])/g, "\u00a0$1")
    .replace(/(^|\s)À /g, "$1À\u00a0")
    .replace(/« /g, "«\u00a0")
    .replace(/ (-\d)/g, "\u00a0$1")
    .replace(/(\d) (?=\d{3}(?!\d))/g, "$1\u202f")
    .replace(/(\d) (€|h\b|%|m²|cm\b|Mo\b|minutes?\b|heures?\b|jours?\b|mois\b|ans?\b)/g, "$1\u00a0$2")
    .replace(/(^|[\s«(])(MM?\.|Mme|Me|pages?|p\.) (?=[A-ZÀ-Ý\d])/g, "$1$2\u00a0")
    .replace(/(\d|1er) (?=(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)(?![a-zà-ÿ]))/g, "$1\u00a0")
    .replace(/n° /g, "n°\u00a0")
    .replace(/€ HT/g, "€\u00a0HT")
    .replace(/(\bh|\bminutes?) (\d{2})\b/g, "$1\u00a0$2");
}

export const euros = (montant: number) => new Intl.NumberFormat("fr-FR").format(montant);

/** Les prix de départ ne s'écrivent qu'une fois, dans commun.yml. Ailleurs, {installation} et {mois} les reprennent. */
export const avecPrix = (texte: string, prix: { installation: { montant: number }; suivi: { montant: number } }) =>
  texte.replace("{installation}", euros(prix.installation.montant)).replace("{mois}", euros(prix.suivi.montant));

/** Lien vers une section : celle de la page si elle y figure, sinon celle de l'accueil. */
export const versSection = (lien: string, sections: string[]) =>
  sections.includes(lien.replace("/#", "")) ? lien.slice(1) : lien;

const echapper = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Une ligne de document : **ceci** ressort (ou se surligne, avec « mark »), et quatre traits bas font un blanc à remplir. */
export const enLigne = (texte: string, balise: "strong" | "mark" = "strong") =>
  typo(echapper(texte))
    .replace(/\*\*(.+?)\*\*/g, `<${balise}>$1</${balise}>`)
    .replace(/____/g, '<span class="blanc"><span class="visuellement-cache">à remplir</span></span>');

/** Texte d'un document : une ligne vide sépare les paragraphes, « - » et « 1. » font des listes. */
export const enBlocs = (texte: string) =>
  texte
    .trim()
    .split(/\n\s*\n/)
    .map((bloc) => {
      const lignes = bloc.split("\n").map((l) => l.trim());
      const liste = /^- /.test(lignes[0]!) ? "ul" : /^\d+\. /.test(lignes[0]!) ? "ol" : null;
      if (!liste) return `<p>${lignes.map((l) => enLigne(l)).join("<br>")}</p>`;
      return `<${liste}>${lignes.map((l) => `<li>${enLigne(l.replace(/^(- |\d+\. )/, ""))}</li>`).join("")}</${liste}>`;
    })
    .join("");
