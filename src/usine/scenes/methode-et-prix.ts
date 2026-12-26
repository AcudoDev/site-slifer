import { BoxGeometry, Group, Mesh, PlaneGeometry, type BufferGeometry, type Texture } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { creerLecteurs } from "../dossiers";
import { matiere, partages, piece, PORTE_1 } from "../matieres";
import { allume, borne, creerChemises, doux, laque, lisse, police, RAD, toile, va, type Scene } from "../scene";
import type { Etat } from "../vues";

/*
  Méthode et prix : quatre grands dossiers debout barrent la ligne, comme quatre portes. On lit, on décide, le dossier s'ouvre et le suivant
  apparaît. Le dernier ouvre sur le hall clair. Là, douze dossiers, un par mois, sont relus l'un après l'autre, puis tout repart au premier.
  Tout se déduit de l'avancée de la caméra : rien ne s'ouvre tout seul.
*/

/** Un grand dossier, en mètres. Il remplit la largeur de la porte du hall clair. */
const L = 1.9;
const H = 1.5;
const E = 0.03;
const ONGLET_L = 0.43;
const ONGLET_H = 0.17;
/** Place de chaque dossier. Le dernier est dans la porte. */
const PORTES = 4;
const placeDe = (i: number) => PORTE_1 - 0.6 - 4 * (PORTES - 1 - i);
/** La caméra lit à cette distance (vues « cas_porte_1 » à « cas_porte_4 »). */
const RECUL = 5.4;
/** Points de dessin par mètre. */
const FIN = 660;

const MOIS = 12;
/** Le bac des douze mois : début, écart entre deux dossiers. */
const BAC = 72;
const PAS = 0.15;

export default function creer(leger: boolean): Scene {
  const groupe = new Group();
  const carton = matiere({
    teintes: [["#aeb9bf", "#dbe3e7"]],
    rugosite: 0.8,
    reflets: 0.4,
    contour: 0.6,
  });
  /* Sous les lampes comme entre deux, une page reste blanche et son encre reste noire. */
  const papierEgal = (carte: Texture) =>
    matiere({ teintes: [["#ffffff", "#ffffff"]], rugosite: 0.9, reflets: 0.1, carte, fin: "outgoingLight = clamp(outgoingLight, diffuseColor.rgb * mix(0.8, 0.92, jour), diffuseColor.rgb * mix(0.84, 0.96, jour));" });
  const lu = allume();
  const grands = Array.from({ length: PORTES }, (_, i) => {
    const xOnglet = -L + 0.03 + i * (ONGLET_L + 0.036);
    /* Le corps et la page tournent autour du bord droit : l'origine est sur la charnière. */
    const corps = new Mesh(
      mergeGeometries([
        piece(new BoxGeometry(L, H, E).translate(-L / 2, H / 2, 0), 0),
        piece(new BoxGeometry(ONGLET_L, ONGLET_H, E).translate(xOnglet + ONGLET_L / 2, H + ONGLET_H / 2, 0), 0),
      ])!,
      carton,
    );
    /* Une seule image : la page, et au-dessus d'elle l'onglet. */
    const papier = toile(L * FIN, (H + ONGLET_H) * FIN, leger ? 0.6 : 1);
    const face = (l: number, h: number, x: number, y: number): BufferGeometry => {
      const g = piece(new PlaneGeometry(l, h).translate(x + l / 2, y + h / 2, E / 2 + 0.002), 0);
      const p = g.attributes.position!;
      for (let k = 0; k < p.count; k++) g.attributes.uv!.setXY(k, (p.getX(k) + L) / L, p.getY(k) / (H + ONGLET_H));
      return g;
    };
    const page = new Mesh(mergeGeometries([face(L - 0.03, H - 0.03, -L + 0.015, 0.015), face(ONGLET_L - 0.02, ONGLET_H - 0.02, xOnglet + 0.01, H + 0.01)])!, papierEgal(papier.texture));
    const bord = new Mesh(piece(new BoxGeometry(L, 0.014, E + 0.012).translate(-L / 2, H, 0), 0), lu);
    const trait = new Mesh(piece(new BoxGeometry(L + 0.06, 0.012, 0.012).translate(-L / 2, 0, E / 2 + 0.02), 0), lu);
    corps.castShadow = corps.receiveShadow = true;
    const porte = new Group();
    porte.add(corps, page, bord, trait);
    groupe.add(porte);
    return { porte, bord, trait, papier, xOnglet };
  });

  const mois = creerChemises(leger, MOIS);
  const long = MOIS * PAS + 0.5;
  const bac = new Mesh(piece(new BoxGeometry(0.78, 0.07, long).translate(0, 0.035, -BAC - long / 2 + 0.42), 0), laque());
  bac.castShadow = bac.receiveShadow = true;
  const lecteur = creerLecteurs(1);
  const suivi = new Group();
  suivi.add(bac, ...mois.maillages, ...lecteur.maillages);
  groupe.add(suivi);
  groupe.traverse((m) => (m.frustumCulled = false));

  let source = "";

  function charger(texte: string) {
    if (texte === source) return;
    source = texte;
    const { portes, mot } = JSON.parse(texte) as { portes: { nom: string; detail: string; montant: string }[]; mot: string };
    portes.forEach((p, i) => {
      const { papier, xOnglet } = grands[i]!;
      const { c } = papier;
      const haut = ONGLET_H * FIN;
      const large = L * FIN;
      const ecrire = (t: string, x: number, y: number, taille: number, graisse: number, maxi: number) => {
        c.font = `${graisse} ${taille}px ${police()}`;
        const l = c.measureText(t).width;
        if (l > maxi) c.font = `${graisse} ${(taille * maxi) / l}px ${police()}`;
        c.fillText(t, x, y);
      };
      c.fillStyle = "#fbfcfc";
      c.fillRect(0, 0, large, (H + ONGLET_H) * FIN);
      c.fillStyle = "#12181d";
      ecrire(p.nom, (xOnglet + L) * FIN + 22, haut * 0.66, 44, 620, ONGLET_L * FIN - 44);
      ecrire(p.nom, 76, haut + 178, 128, 640, large - 330);
      c.textAlign = "right";
      ecrire(String(i + 1), large - 76, haut + 178, 128, 300, 200);
      c.textAlign = "left";
      c.fillRect(76, haut + 372, large - 152, 6);
      ecrire(p.montant, 68, haut + 760, 300, 640, large - 140);
      c.fillStyle = "#46535c";
      ecrire(p.detail, 78, haut + 282, 64, 460, large - 152);
      papier.texture.needsUpdate = true;
    });
    mois.ecrire(Array.from({ length: MOIS }, (_, k) => `${mot} ${k + 1}`));
  }

  function placer(x: number, etat: Etat, _temps: number, _page: DOMStringMap, _fige: boolean): number | null {
    const { s } = etat;
    /* Premier écran : les quatre dossiers sont serrés, leurs onglets se lisent ensemble. Ils se séparent quand on descend. */
    const serres = doux(borne(etat.rangement));
    let derniere = 0;
    grands.forEach(({ porte, bord, trait }, i) => {
      const place = placeDe(i);
      const pas = s - (place - RECUL);
      const ouverte = doux(borne((pas - 0.7) / 2.6)) * (1 - serres);
      if (i === PORTES - 1) derniere = ouverte;
      porte.visible = pas < RECUL + 6;
      porte.position.set(x + L / 2, 0.012, -va(place, placeDe(0) + i * 0.22, serres));
      porte.rotation.y = -104 * RAD * ouverte;
      /* Le dossier qui vient d'apparaître est lu de haut en bas, puis son bord reste allumé jusqu'à ce qu'il s'ouvre. */
      const lecture = borne((pas + 1.3) / 1.3);
      trait.visible = lecture > 0 && lecture < 1 && i > 0;
      trait.position.y = H * (1 - lecture);
      bord.visible = pas > -0.2 && pas < 2.4 && serres < 0.5;
    });
    partages.uPasse.value.set(va(0.3, 1, derniere), 1);

    suivi.visible = s > PORTE_1 - 5 && s < 100;
    if (suivi.visible) {
      suivi.position.x = x;
      /* Un mois après l'autre : le dossier monte, il est lu, puis bascule vers nous. Après le douzième, tout revient et recommence. */
      const lus = etat.lettre * (MOIS + 1.6);
      const retour = borne((lus - MOIS) / 1.6);
      const courant = retour > 0 ? 0 : Math.min(MOIS - 1, Math.floor(lus));
      mois.vider();
      for (let k = MOIS - 1; k >= 0; k--) {
        const t = lus - k;
        const reviens = doux(borne(retour * 1.8 - (1 - k / MOIS) * 0.8));
        const bascule = doux(borne((t - 0.72) / 0.5)) * (1 - reviens);
        const leve = retour > 0 ? (k === 0 ? lisse(0.8, 1, retour) : 0) : lisse(0, 0.3, t + (k === 0 ? 0.3 : 0)) * (1 - lisse(0.72, 1, t));
        mois.poser({ image: k, x: 0, y: 0.075 + 0.15 * leve, s: BAC + k * PAS, angle: va(12, -58, bascule), lue: leve > 0.5, onglet: k % 3 });
      }
      mois.finir();
      lecteur.vider();
      const arche = retour > 0 ? va(MOIS - 1, 0, retour) : courant + doux(borne((lus - courant - 0.72) / 0.28)) * (courant < MOIS - 1 ? 1 : 0);
      lecteur.poser(0, -(BAC + arche * PAS), 0);
      lecteur.finir();
    }
    return null;
  }

  /* La ligne reprend ses bacs après les douze mois. */
  return { groupe, charger, placer, libre: 24 };
}
