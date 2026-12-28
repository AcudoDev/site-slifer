import type { CollectionEntry } from "astro:content";

/** Le numéro d'une pièce dans la liseuse, à partir de 1. Un nom de fichier inconnu arrête la construction : son lien ne mènerait nulle part. */
export function rangDe(cas: CollectionEntry<"cas">["data"], fichier: string) {
  const rang = cas.pieces.findIndex((p) => p.fichier === fichier) + 1;
  if (!rang) throw new Error(`« ${fichier} » n'est pas dans la liste « pieces » de ce cas : corriger le nom, ou retirer le lien`);
  return rang;
}
