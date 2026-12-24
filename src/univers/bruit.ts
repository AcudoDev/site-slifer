import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
} from "three";

function generateur(graine: number) {
  return () => {
    graine = (graine * 16807) % 2147483647;
    return graine / 2147483647;
  };
}

function texture(donnees: Uint8Array<ArrayBuffer>, largeur: number, hauteur: number) {
  const t = new DataTexture(donnees, largeur, hauteur, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Bruit blanc répétable, calculé au chargement : aucune image à télécharger. */
export function textureBruit(taille = 256) {
  const hasard = generateur(1337);
  const donnees = new Uint8Array(taille * taille * 4);
  for (let i = 0; i < donnees.length; i++) donnees[i] = Math.floor(hasard() * 256);
  return texture(donnees, taille, taille);
}

/**
 * Filaments du disque : un tour complet en largeur, le rayon en hauteur.
 * Les motifs sont très étirés dans le sens de la rotation, comme un métal brossé.
 */
export function textureFilaments(largeur = 256, hauteur = 512) {
  const octaves = [
    { angle: 2, rayon: 12, poids: 0.3 },
    { angle: 4, rayon: 34, poids: 0.28 },
    { angle: 9, rayon: 84, poids: 0.24 },
    { angle: 20, rayon: 190, poids: 0.18 },
  ];
  const donnees = new Uint8Array(largeur * hauteur * 4);
  const lisse = (t: number) => t * t * (3 - 2 * t);
  for (let canal = 0; canal < 2; canal++) {
    const hasard = generateur(4211 + canal * 977);
    const somme = new Float32Array(largeur * hauteur);
    for (const { angle, rayon, poids } of octaves) {
      const grille = Float32Array.from({ length: angle * rayon }, hasard);
      for (let y = 0; y < hauteur; y++) {
        const fy = (y / hauteur) * rayon;
        const y0 = Math.floor(fy);
        const ty = lisse(fy - y0);
        const l0 = (y0 % rayon) * angle;
        const l1 = ((y0 + 1) % rayon) * angle;
        for (let x = 0; x < largeur; x++) {
          const fx = (x / largeur) * angle;
          const x0 = Math.floor(fx);
          const tx = lisse(fx - x0);
          const x1 = (x0 + 1) % angle;
          const haut = grille[l0 + x0]! * (1 - tx) + grille[l0 + x1]! * tx;
          const bas = grille[l1 + x0]! * (1 - tx) + grille[l1 + x1]! * tx;
          somme[y * largeur + x]! += (haut * (1 - ty) + bas * ty) * poids;
        }
      }
    }
    for (let i = 0; i < somme.length; i++) donnees[i * 4 + canal] = Math.floor(Math.min(1, somme[i]!) * 255);
  }
  return texture(donnees, largeur, hauteur);
}
