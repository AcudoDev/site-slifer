/** La case vide est au milieu du bac, sur ordinateur (quatre colonnes) comme sur téléphone et dans la scène 3D (trois). */
export const VIDE = 6;
export const enTroisColonnes = (place: number) => (place === VIDE ? 5 : place === 5 ? VIDE : place);
