import type { CollectionEntry } from "astro:content";
type Volume = NonNullable<CollectionEntry<"cas">["data"]["volume"]>;
type Etat = Volume["lot"][number]["etat"];

const majuscule = (t: string) => t[0]!.toUpperCase() + t.slice(1);

/** Les nombres d'un lot se comptent dans sa liste, jamais dans un texte. */
export function compterLot({ lot, etats, annonce }: Volume) {
  const combien = (e: Etat) => lot.filter((l) => l.etat === e).length;
  const nombres: Record<string, number> = { n: lot.length, pret: combien("pret"), question: combien("question"), ecarte: combien("ecarte") };
  return {
    nombres,
    nommer: (e: Etat) => majuscule(etats[e] ?? ""),
    annonce: annonce.replace(/\{(\w+)\}/g, (_, cle: string) => String(nombres[cle])),
  };
}
