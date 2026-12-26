/** Ce que le formulaire joint à la demande, avec l'accord visible du visiteur. Gardé tant que l'onglet reste ouvert. */
export const jointes = new Map<string, string>();

export function joindre(cle: string, texte: string) {
  if (texte) jointes.set(cle, texte);
  else jointes.delete(cle);
  document.dispatchEvent(new CustomEvent("jointe"));
}
