import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  ExtrudeGeometry,
  InstancedMesh,
  Matrix4,
  Shape,
  type Material,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { matiere } from "./matieres";

export type Sorte = 0 | 1 | 2;
/** Marque chaque pièce : 0 coque, 1 articulation, 2 liseré. */
export function piece(g: BufferGeometry, sorte: Sorte) {
  const plate = g.index ? g.toNonIndexed() : g;
  plate.deleteAttribute("uv");
  plate.setAttribute("aPiece", new BufferAttribute(new Float32Array(plate.attributes.position!.count).fill(sorte), 1));
  return plate;
}

const L1 = 1.06;
const L2 = 0.98;
const EPAULE = 0.86;
const OUTIL = 0.36;

/** Segment de bras : deux ronds de tailles différentes reliés par leurs tangentes, le long de z. */
function segment(longueur: number, r1: number, r2: number, epaisseur: number) {
  const a = Math.asin((r1 - r2) / longueur);
  const s = new Shape();
  s.absarc(0, 0, r1, Math.PI / 2 - a, Math.PI * 1.5 + a, false);
  s.absarc(longueur, 0, r2, -Math.PI / 2 + a, Math.PI / 2 - a, false);
  s.closePath();
  const g = new ExtrudeGeometry(s, {
    depth: epaisseur - 0.05,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelOffset: -0.025,
    bevelSegments: 2,
    curveSegments: 11,
  });
  g.translate(0, 0, -(epaisseur - 0.05) / 2);
  g.rotateY(-Math.PI / 2);
  return g;
}
const axe = (r: number, l: number, sorte: Sorte) => {
  const g = new CylinderGeometry(r, r, l, 26);
  g.rotateZ(Math.PI / 2);
  return piece(g, sorte);
};
const fut = (r1: number, r2: number, h: number, y: number, sorte: Sorte) => {
  const g = new CylinderGeometry(r1, r2, h, 26);
  g.translate(0, y + h / 2, 0);
  return piece(g, sorte);
};
const fusion = (...g: BufferGeometry[]) => mergeGeometries(g)!;

function formes() {
  const plaque = new RoundedBoxGeometry(0.5, 0.04, 0.5, 1, 0.018);
  plaque.translate(0, 0.02, 0);
  const lisere = (x: number, z: number, l: number, p: number) => {
    const g = new BoxGeometry(l, 0.012, p);
    g.translate(x, -0.004, z);
    return piece(g, 2);
  };
  return [
    fusion(fut(0.36, 0.38, 0.05, 0, 1), fut(0.23, 0.29, 0.5, 0.05, 0), fut(0.25, 0.25, 0.035, 0.55, 1)),
    fusion(fut(0.24, 0.24, 0.2, 0.585 - EPAULE, 0), axe(0.19, 0.5, 0), ...[-0.258, 0.258].map((x) => axe(0.15, 0.022, 1).translate(x, 0, 0))),
    fusion(piece(segment(L1, 0.175, 0.13, 0.24), 0)),
    fusion(axe(0.125, 0.36, 0), ...[-0.188, 0.188].map((x) => axe(0.095, 0.02, 1).translate(x, 0, 0)), piece(segment(L2, 0.118, 0.07, 0.15), 0)),
    fusion(axe(0.07, 0.24, 1), fut(0.055, 0.055, OUTIL - 0.04, -(OUTIL - 0.04), 0), piece(plaque.clone().translate(0, -OUTIL, 0), 1), lisere(0, 0, 0.44, 0.02).translate(0, -OUTIL, 0)),
  ];
}

export const matiereBras = () =>
  matiere({
    teintes: [
      ["#dfe5e8", "#f4f7f8"],
      ["#1a2025", "#7d8a93"],
      ["#0c0f12", "#6b7780"],
    ],
    metal: [0.1, 0],
    rugosite: 0.32,
    reflets: 1.15,
    contour: 1.1,
    /* Le liseré de l'outil ne s'allume que lorsqu'il lit un document. */
    fin: `if (sorte == 2) outgoingLight += mix(uCyan * 1.7, uCyanJour * 0.9, jour) * step(vMonde.y, 0.62);`,
  });

const M = new Matrix4();
const R = new Matrix4();
const T = new Matrix4();
const B = new Matrix4();

export function creerBras(nombre: number, habillage: Material) {
  const g = formes();
  const pieces = g.map((forme) => {
    const m = new InstancedMesh(forme, habillage, nombre);
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
    return m;
  });

  /** Pose un bras : pied en (x, z), pointe de l'outil en (tx, ty, tz). `k` agrandit le bras entier. */
  function poser(i: number, x: number, z: number, tx: number, ty: number, tz: number, k = 1) {
    tx = x + (tx - x) / k;
    ty /= k;
    tz = z + (tz - z) / k;
    const cap = Math.atan2(tx - x, tz - z);
    const portee = Math.min(L1 + L2 - 0.02, Math.max(0.35, Math.hypot(tx - x, tz - z)));
    const h = ty + OUTIL - EPAULE;
    const d = Math.min(L1 + L2 - 0.01, Math.hypot(portee, h));
    const base = Math.atan2(h, portee);
    const a1 = base + Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
    const coude = Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2))));
    const a2 = a1 - (Math.PI - coude);
    pieces[0]!.setMatrixAt(i, M.makeScale(k, k, k).setPosition(x, 0, z));
    B.makeRotationY(cap).multiply(R.makeScale(k, k, k)).setPosition(x, EPAULE * k, z);
    pieces[1]!.setMatrixAt(i, B);
    M.multiplyMatrices(B, R.makeRotationX(-a1));
    pieces[2]!.setMatrixAt(i, M);
    M.multiply(T.makeTranslation(0, 0, L1)).multiply(R.makeRotationX(a1 - a2));
    pieces[3]!.setMatrixAt(i, M);
    M.multiply(T.makeTranslation(0, 0, L2)).multiply(R.makeRotationX(a2));
    pieces[4]!.setMatrixAt(i, M);
  }
  function finir(combien: number) {
    for (const p of pieces) {
      p.count = combien;
      p.instanceMatrix.needsUpdate = true;
    }
  }
  return { pieces, poser, finir };
}
