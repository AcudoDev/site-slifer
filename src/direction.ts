/**
 * Deux directions artistiques, même contenu : « univers » (le trou noir) et « usine » (la ligne).
 * Le choix se fait à la construction : « --mode usine » lit .env.usine. Chaque nom est aussi celui du dossier de son moteur
 * (src/univers, src/usine), de ses vues (src/content/*.json) et de ses affiches (public/*).
 */
export const direction: "univers" | "usine" = import.meta.env.PUBLIC_DIRECTION === "usine" ? "usine" : "univers";
