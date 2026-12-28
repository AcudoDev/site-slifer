import type { CollectionEntry } from "astro:content";

type Poste = (props: { cas: CollectionEntry<"cas">["data"]; arrive?: boolean }) => unknown;
const postes = import.meta.glob<Poste>("../postes/*.astro", { eager: true, import: "default" });

/** Le poste d'un cas : ce que le visiteur voit se faire, étape par étape. Un fichier par cas, sous le même nom. */
export function posteDe(id: string) {
  const poste = postes[`../postes/${id}.astro`];
  if (!poste) throw new Error(`Le cas « ${id} » n'a pas de poste : ajouter src/components/postes/${id}.astro`);
  return poste;
}
