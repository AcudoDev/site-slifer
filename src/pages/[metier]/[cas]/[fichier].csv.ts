/* Les tableaux d'un cas en vrais fichiers. Le point-virgule et la marque du début sont ceux qu'attend un tableur français. */
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { compterLot } from "../../../scripts/lot";

const cellule = (t: string) => {
  const net = t.replace(/\*\*/g, "").replace(/____/g, "").trim();
  return /[;"\n]/.test(net) ? `"${net.replace(/"/g, '""')}"` : net;
};

export async function getStaticPaths() {
  const cas = await getCollection("cas");
  return cas.flatMap((c) => {
    const fichier = (nom: string, lignes: string[][]) => ({ params: { metier: c.data.metier, cas: c.id, fichier: nom.replace(/\.csv$/, "") }, props: { lignes } });
    const tableaux = c.data.documents.flatMap((d) => (d.telecharger && d.tableau ? [fichier(d.telecharger, [d.tableau.colonnes, ...d.tableau.lignes])] : []));
    const { volume } = c.data;
    if (!volume) return tableaux;
    const { nommer } = compterLot(volume);
    return [...tableaux, fichier("liste.csv", [["Nom", "État", "Motif"], ...volume.lot.map((l) => [l.nom, nommer(l.etat), l.motif])])];
  });
}

export const GET: APIRoute = ({ props }) =>
  new Response(`\uFEFF${(props.lignes as string[][]).map((l) => l.map(cellule).join(";")).join("\r\n")}\r\n`, { headers: { "Content-Type": "text/csv; charset=utf-8" } });
