export interface Repere {
  position: number;
  vue: string;
  /** Vrai si le trajet vers le repère suivant se fait à l'intérieur d'une même section. */
  interieur: boolean;
}

/** Lit la page et place chaque vue à la hauteur de défilement où elle doit être atteinte. */
export function lireReperes(hauteur: number, noms: Set<string>): Repere[] {
  const reperes: Repere[] = [];
  let precedent = 0;
  for (const section of document.querySelectorAll<HTMLElement>("[data-univers]")) {
    const vues = (section.dataset.univers ?? "").split(/\s+/).filter((nom) => noms.has(nom));
    if (!vues.length) continue;
    const boite = section.getBoundingClientRect();
    const haut = Math.max(precedent, boite.top + window.scrollY);
    const bas = Math.max(haut, boite.bottom + window.scrollY - hauteur);
    if (vues.length === 1) vues.push(vues[0]!);
    vues.forEach((vue, i) => {
      reperes.push({
        position: haut + ((bas - haut) * i) / (vues.length - 1),
        vue,
        interieur: i < vues.length - 1,
      });
    });
    precedent = bas;
  }
  return reperes;
}
