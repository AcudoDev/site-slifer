/** Espaces insécables de la typographie française : on écrit normalement dans les contenus, elles sont posées ici. */
export function typo(texte: string): string {
  return texte
    .replace(/ ([?!;:»])/g, "\u00a0$1")
    .replace(/(^|\s)À /g, "$1À\u00a0")
    .replace(/« /g, "«\u00a0")
    .replace(/ (-\d)/g, "\u00a0$1")
    .replace(/(\d) (\d{3})(?!\d)/g, "$1\u202f$2")
    .replace(/(\d) (€|h\b|%)/g, "$1\u00a0$2")
    .replace(/€ HT/g, "€\u00a0HT")
    .replace(/(\bh) (\d{2})\b/g, "$1\u00a0$2");
}

export const euros = (montant: number) => new Intl.NumberFormat("fr-FR").format(montant);

/** Lien vers une section : celle de la page si elle y figure, sinon celle de l'accueil. */
export const versSection = (lien: string, sections: string[]) =>
  sections.includes(lien.replace("/#", "")) ? lien.slice(1) : lien;
