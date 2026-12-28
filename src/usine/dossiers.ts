import { BoxGeometry, DynamicDrawUsage, ExtrudeGeometry, InstancedMesh, Matrix4, Shape, type BufferGeometry, type Material, type Texture } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { page } from "./documents";
import { matiere, piece } from "./matieres";

/* Un bac porte dix chemises debout, chacune avec son onglet. */
const PAR_BAC = 10;
const LARGE = 0.74;
const HAUT = 0.52;
const EPAIS = 0.012;
const RAD = Math.PI / 180;
/** Inclinaison de chaque chemise en désordre. Rangées, elles sont toutes à 20 degrés. */
const VRAC = [34, 20, 27, 12, 28, 15, 24, 10, 22, 8];
/** La chemise que le lecteur soulève, et la place de son onglet. */
const LUE = 3;
const placeOnglet = (rang: number) => -0.27 + 0.18 * rang;
const onglet = (rang: number, e = EPAIS) => new BoxGeometry(0.15, 0.042, e).translate(placeOnglet(rang), HAUT + 0.021, 0);

const ensemble = (g: BufferGeometry, m: Material, n: number, ombre = true) => {
  const i = new InstancedMesh(g, m, n);
  i.instanceMatrix.setUsage(DynamicDrawUsage);
  i.frustumCulled = false;
  i.castShadow = i.receiveShadow = ombre;
  return i;
};
/** Ce qui est en train d'être lu : la seule lumière de couleur. */
const allume = () => matiere({ teintes: [["#000000", "#000000"]], reflets: 0, fin: `outgoingLight = mix(uCyan * 1.5, uCyanJour * 1.1, jour);` });

export const bac = () =>
  mergeGeometries([
    piece(new RoundedBoxGeometry(0.9, 0.03, 1.8, 1, 0.01).translate(0, 0.05, 0), 0),
    ...[-1, 1].map((c) => piece(new BoxGeometry(0.02, 0.1, 1.8).translate(c * 0.44, 0.1, 0), 0)),
  ])!;

export function creerDossiers(carte: Texture, nBacs: number, nPiles: number) {
  const chemise = matiere({
    teintes: [
      ["#f4f7f8", "#ffffff"],
      ["#c3ccd1", "#dbe3e7"],
      ["#8796a0", "#5f717b"],
    ],
    rugosite: 0.8,
    reflets: 0.5,
    lu: true,
    fin: `outgoingLight = min(outgoingLight, vec3(0.9));`,
  });
  const papier = matiere({ teintes: [["#e9eef0", "#ffffff"]], rugosite: 0.82, reflets: 0.4, carte, lu: true });
  /* Quatre places d'onglet, deux teintes de chemise en alternance. */
  const corps = [0, 1, 2, 3].map((r) =>
    ensemble(
      mergeGeometries([piece(new BoxGeometry(LARGE, HAUT, EPAIS).translate(0, HAUT / 2, 0), r % 2 ? 1 : 0), piece(onglet(r), 2)])!,
      chemise,
      nBacs * 3 + nPiles * 2,
    ),
  );
  const pages = [0, 1, 2, 3, 4].map((i) => ensemble(page(i, LARGE - 0.04).translate(0, HAUT / 2, EPAIS / 2 + 0.002), papier, nBacs));
  const lue = ensemble(
    mergeGeometries([piece(onglet(LUE, EPAIS + 0.006), 0), piece(new BoxGeometry(LARGE, 0.012, EPAIS + 0.006).translate(0, HAUT, 0), 0)])!,
    allume(),
    nBacs,
  );
  const maillages = [...corps, ...pages, lue];
  const M = new Matrix4();
  const R = new Matrix4();
  const poserUne = (m: InstancedMesh) => {
    if (m.count < m.instanceMatrix.count) m.setMatrixAt(m.count++, M);
  };
  return {
    maillages,
    vider: () => maillages.forEach((m) => (m.count = 0)),
    /** Remplit un bac. `leve` : hauteur de la chemise en cours de lecture. */
    poser(x: number, y: number, z: number, desordre: number, metier: number, rang: number, leve: number) {
      for (let k = 0; k < PAR_BAC; k++) {
        const angle = 20 + (VRAC[(k + Math.abs(rang) * 3) % PAR_BAC]! - 20) * desordre;
        const lacet = Math.sin(k * 7.1 + rang * 3.3) * 4 * desordre;
        const ecart = Math.max(0, Math.sin(k * 3.7 + rang * 1.9)) * 0.05 * desordre;
        M.makeRotationX(-angle * RAD).premultiply(R.makeRotationY(lacet * RAD));
        M.setPosition(x, 0.066 + y + ecart + (k === LUE ? leve : 0), z + 0.78 - 0.15 * k);
        poserUne(corps[k % 4]!);
        if (k === 0) poserUne(pages[metier]!);
        if (k === LUE && leve > 0.002) poserUne(lue);
      }
    },
    /** Une pile de huit chemises à plat, au sol. */
    empiler(x: number, z: number, angle: number, graine: number) {
      for (let k = 0; k < 8; k++) {
        const t = Math.sin(graine + k * 5.1);
        M.makeRotationY(angle + t * 0.09)
          .multiply(R.makeRotationX(-Math.PI / 2))
          .multiply(R.makeScale(1, 1, 3.6));
        M.setPosition(x + t * 0.02, 0.03 + k * 0.05, z);
        poserUne(corps[k % 4]!);
      }
    },
    finir: () => maillages.forEach((m) => (m.instanceMatrix.needsUpdate = true)),
  };
}

/** Le lecteur : une arche fine. Une tige soulève la chemise, un trait de lumière la lit. */
export function creerLecteurs(nombre: number) {
  const [l, h, e, r] = [0.58, 0.98, 0.05, 0.14];
  const s = new Shape();
  s.moveTo(-l, 0);
  s.lineTo(-l, h - r);
  s.absarc(-l + r, h - r, r, Math.PI, Math.PI / 2, true);
  s.lineTo(l - r, h);
  s.absarc(l - r, h - r, r, Math.PI / 2, 0, true);
  s.lineTo(l, 0);
  s.lineTo(l - e, 0);
  s.lineTo(l - e, h - r);
  s.absarc(l - r, h - r, r - e, 0, Math.PI / 2, false);
  s.lineTo(-l + r, h - e);
  s.absarc(-l + r, h - r, r - e, Math.PI / 2, Math.PI, false);
  s.lineTo(-l + e, 0);
  s.closePath();
  const habillage = matiere({
    teintes: [
      ["#eef2f4", "#ffffff"],
      ["#12171b", "#39444b"],
    ],
    metal: [0.1, 0],
    rugosite: 0.45,
    contour: 0.8,
    fin: `outgoingLight = min(outgoingLight, vec3(0.8));`,
  });
  const arches = ensemble(piece(new ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.15), 0), habillage, nombre);
  const tiges = ensemble(piece(new BoxGeometry(0.022, 0.34, 0.022).translate(placeOnglet(LUE), 0.17, 0), 1), habillage, nombre);
  const traits = ensemble(piece(new BoxGeometry(2 * (l - r), 0.01, 0.02).translate(0, h - e - 0.006, 0.12), 0), allume(), nombre, false);
  const maillages = [arches, tiges, traits];
  const M = new Matrix4();
  return {
    maillages,
    vider: () => maillages.forEach((m) => (m.count = 0)),
    poser(x: number, z: number, leve: number) {
      arches.setMatrixAt(arches.count++, M.makeTranslation(x, 0, z));
      tiges.setMatrixAt(tiges.count++, M.makeTranslation(x, 0.62 + leve, z));
      if (leve > 0.002) traits.setMatrixAt(traits.count++, M.makeTranslation(x, 0, z));
    },
    finir: () => maillages.forEach((m) => (m.instanceMatrix.needsUpdate = true)),
  };
}
