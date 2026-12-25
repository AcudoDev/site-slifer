import { Color, CylinderGeometry, Group, Mesh, Quaternion, Euler, Vector3, type WebGLRenderer } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { creerEmbleme } from "./embleme";
import { EMBLEME, matiere, piece, VOIE } from "./matieres";

const HAUT = 2.5;
const SOCLE = 0.14;
/** Durée d'une pose, en pièces : chaque tige a le temps de revenir chercher la suivante. */
const DUREE = 1.7;

/** Le poste d'assemblage : deux tiges fines prennent les pièces de l'emblème sur leurs plateaux et les posent une à une. */
export function creerPoste(renderer: WebGLRenderer, cyan: Color) {
  const { scene, racine, pieces, eclat } = creerEmbleme(renderer, cyan);
  const groupe = new Group();
  const metal = matiere({ teintes: [["#aab4bb", "#cfd7db"], ["#1a2025", "#8b979f"]], metal: [1, 0.5], rugosite: 0.34, reflets: 1.2 });
  const socle = new Mesh(piece(new RoundedBoxGeometry(2, SOCLE, 1, 4, 0.03).translate(0, SOCLE / 2, 0), 0), metal);
  const plateaux = [-1, 1].map((c) => new Mesh(piece(new RoundedBoxGeometry(1.3, 0.07, 1.3, 4, 0.032).translate(c * 1.95, 0.085, 0.2), 0), metal));
  const sombre = matiere({ teintes: [["#12171b", "#39444b"]], rugosite: 0.4 });
  const tiges = [0, 1].map(() => new Mesh(piece(new CylinderGeometry(0.015, 0.015, 4, 12).translate(0, 2, 0), 0), sombre));
  groupe.add(socle, ...plateaux, ...tiges);
  for (const m of [socle, ...plateaux]) m.castShadow = m.receiveShadow = true;

  racine.scale.setScalar(HAUT);
  racine.position.set(0, SOCLE + HAUT / 2 + 0.02, 0);
  groupe.add(racine);
  const couche = new Quaternion().setFromEuler(new Euler(-Math.PI / 2, 0, 0));
  const droit = new Quaternion();
  const poses = pieces.map((p) => {
    p.matiere.envMap = scene.environment;
    p.matiere.envMapIntensity = 1.25;
    p.maillage.castShadow = true;
    const boite = p.maillage.geometry;
    boite.computeBoundingBox();
    const cote = p.rang % 2 ? 1 : -1;
    const n = Math.floor(p.rang / 2);
    /* Rangées à plat sur le plateau de leur tige. */
    const repos = new Vector3(cote * 1.95 + ((n % 2) - 0.5) * 0.6, 0.16, 0.2 + (Math.floor(n / 2) - 1) * 0.42).sub(racine.position).divideScalar(HAUT);
    return { ...p, repos, dessus: boite.boundingBox!.max.y, cote };
  });
  const lieu = new Vector3();
  const outils = [new Vector3(), new Vector3()];

  function placer(assemblage: number, voie: number, s: number, temps: number) {
    groupe.visible = Math.abs(s - EMBLEME) < 40;
    if (!groupe.visible) return;
    groupe.position.set((voie + 0.5) * VOIE, 0, -EMBLEME);
    const avance = assemblage * (poses.length - 1 + DUREE);
    eclat.value = assemblage > 0.98 ? -1.4 + ((temps % 7) / 7) * 7 : -2;
    outils.forEach((o, i) => o.set((i ? 1 : -1) * 1.9, 3.0, -1.2));
    for (const p of poses) {
      const t = Math.min(1, Math.max(0, (avance - p.rang) / DUREE));
      const prise = Math.min(1, Math.max(0, (t - 0.12) / 0.74));
      const e = prise * prise * (3 - 2 * prise);
      lieu.lerpVectors(p.repos, p.place, e);
      /* La pièce monte d'abord, puis descend à sa place par le dessus. */
      lieu.y += Math.sin(Math.PI * Math.min(1, e * 1.02)) * 0.24;
      lieu.z += Math.sin(Math.PI * e) * 0.12;
      p.maillage.position.copy(lieu);
      p.maillage.quaternion.slerpQuaternions(couche, droit, Math.min(1, e * 1.6));
      p.maillage.visible = true;
      p.matiere.emissiveIntensity = 0;
      if (t <= 0 || t >= 1) continue;
      const main = outils[p.cote > 0 ? 1 : 0]!;
      const touche = new Vector3(lieu.x, lieu.y + p.dessus * Math.min(1, e * 1.6) + 0.012, lieu.z).multiplyScalar(HAUT).add(racine.position);
      const tenue = Math.min(1, t / 0.12, (1 - t) / 0.14);
      main.lerp(touche, tenue * tenue * (3 - 2 * tenue));
    }
    outils.forEach((o, i) => tiges[i]!.position.copy(o));
  }
  return { groupe, placer };
}
