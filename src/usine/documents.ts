import { BufferAttribute, BufferGeometry, BoxGeometry, CanvasTexture, PlaneGeometry, SRGBColorSpace } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Planche de papiers dessinée une seule fois : quatre pages en largeur, deux en hauteur, puis tickets et enveloppes. */
const T = 2048;
const L = 512;
const H = 716;
type Case = [x: number, y: number, l: number, h: number];
const page = (i: number): Case => [(i % 4) * L, Math.floor(i / 4) * H, L, H];
const CASES = {
  facture: page(0),
  devis: page(1),
  courrier: page(2),
  emargement: page(3),
  contrat: page(4),
  comparatif: page(5),
  piece: page(6),
  bordereau: page(7),
  ticket: [0, 2 * H, 250, 610] as Case,
  ticket_2: [256, 2 * H, 250, 610] as Case,
  enveloppe: [512, 2 * H, 760, 400] as Case,
  tranche: [1290, 2 * H, 740, 300] as Case,
};
type Papier = keyof typeof CASES;

export function planche(finesse: number) {
  const toile = document.createElement("canvas");
  toile.width = toile.height = finesse;
  const c = toile.getContext("2d")!;
  c.scale(finesse / T, finesse / T);
  const police = getComputedStyle(document.documentElement).getPropertyValue("--police") || "sans-serif";
  const ecrire = (t: string, x: number, y: number, taille: number, graisse = 500, gris = "#12181d", cote: CanvasTextAlign = "left") => {
    c.font = `${graisse} ${taille}px ${police}`;
    c.fillStyle = gris;
    c.textAlign = cote;
    c.fillText(t, x, y);
  };
  const barre = (x: number, y: number, l: number, h = 7, gris = "#a9b3ba") => {
    c.fillStyle = gris;
    c.fillRect(x, y, l, h);
  };
  let graine = 77;
  const hasard = () => ((graine = (graine * 16807) % 2147483647), graine / 2147483647);
  const lignes = (x: number, y: number, l: number, combien: number, pas = 19) => {
    for (let i = 0; i < combien; i++) barre(x, y + i * pas, l * (i === combien - 1 ? 0.45 : 0.86 + 0.14 * hasard()), 6, "#b4bdc3");
  };
  const signature = (x: number, y: number, k = 1) => {
    c.strokeStyle = "#1c2730";
    c.lineWidth = 2.6;
    c.beginPath();
    c.moveTo(x, y);
    for (let i = 1; i < 9; i++) c.quadraticCurveTo(x + (i * 13 - 9) * k, y - (12 + hasard() * 24) * k, x + i * 13 * k, y + (hasard() * 14 - 5) * k);
    c.stroke();
  };
  const dans = (nom: Papier, dessin: (l: number, h: number) => void, fond = "#fbfcfc") => {
    const [x, y, l, h] = CASES[nom];
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, l, h);
    c.clip();
    c.fillStyle = fond;
    c.fillRect(0, 0, l, h);
    dessin(l, h);
    c.restore();
  };
  const enTete = (titre: string) => {
    ecrire(titre, 46, 96, 50, 640);
    barre(46, 124, 420, 4, "#12181d");
  };

  dans("facture", () => {
    enTete("Facture");
    lignes(46, 152, 150, 3);
    lignes(316, 152, 150, 3);
    for (let i = 0; i < 9; i++) {
      barre(46, 250 + i * 34, 120 + hasard() * 130);
      barre(396 + hasard() * 24, 250 + i * 34, 60, 7, "#6b7780");
      barre(46, 268 + i * 34, 420, 1.5, "#d5dbdf");
    }
    barre(286, 588, 180, 46, "#12181d");
    ecrire("Total", 300, 620, 24, 600, "#ffffff");
  });
  dans("devis", () => {
    enTete("Devis");
    lignes(46, 152, 190, 3);
    for (let i = 0; i < 4; i++) {
      c.strokeStyle = "#c3ccd1";
      c.lineWidth = 2;
      c.strokeRect(46, 240 + i * 86, 420, 70);
      lignes(62, 258 + i * 86, 230, 2);
      barre(390, 262 + i * 86, 58, 9, "#6b7780");
    }
    signature(320, 640);
  });
  dans("courrier", () => {
    lignes(46, 60, 140, 3);
    lignes(300, 150, 160, 3);
    lignes(46, 270, 420, 6);
    lignes(46, 410, 420, 5);
    lignes(46, 530, 420, 2);
    signature(300, 640, 1.2);
  });
  dans("emargement", () => {
    enTete("Émargement");
    for (let i = 0; i < 8; i++) {
      const y = 156 + i * 64;
      c.strokeStyle = "#8f9aa2";
      c.lineWidth = 2;
      c.strokeRect(46, y, 190, 64);
      c.strokeRect(236, y, 230, 64);
      barre(62, y + 28, 90 + hasard() * 60, 9, "#6b7780");
      if (i !== 5) signature(270, y + 42, 1.1);
    }
  });
  dans("contrat", () => {
    enTete("Contrat");
    for (let i = 0; i < 4; i++) {
      barre(46, 156 + i * 100, 110, 10, "#12181d");
      lignes(46, 180 + i * 100, 420, 4, 17);
    }
    c.strokeStyle = "#8f9aa2";
    c.lineWidth = 2;
    c.strokeRect(46, 580, 200, 96);
    c.strokeRect(266, 580, 200, 96);
    signature(80, 640, 1.2);
    signature(300, 640, 1.2);
  });
  dans("comparatif", () => {
    enTete("Garanties");
    for (let i = 0; i < 10; i++) {
      const y = 170 + i * 50;
      barre(46, y, 130 + hasard() * 40);
      for (let k = 0; k < 3; k++) {
        c.fillStyle = (i * 3 + k * 5) % 7 === 0 ? "#ffffff" : "#12181d";
        c.strokeStyle = "#12181d";
        c.lineWidth = 2;
        c.beginPath();
        c.arc(270 + k * 82, y + 3, 9, 0, 7);
        c.fill();
        c.stroke();
      }
      barre(46, y + 24, 420, 1.5, "#d5dbdf");
    }
  });
  dans("piece", (l) => {
    ecrire("Pièce", l / 2, 250, 54, 560, "#12181d", "center");
    ecrire("12", l / 2, 470, 230, 660, "#12181d", "center");
    barre(156, 540, 200, 5, "#12181d");
    lignes(136, 570, 240, 2);
  });
  dans("bordereau", () => {
    enTete("Bordereau");
    for (let i = 0; i < 13; i++) {
      ecrire(String(i + 1), 60, 176 + i * 38, 22, 600);
      barre(100, 164 + i * 38, 180 + hasard() * 170);
    }
  });
  for (const [nom, titre] of [["ticket", "Ticket"], ["ticket_2", "Reçu"]] as const)
    dans(nom, (l) => {
      ecrire(titre, l / 2, 62, 34, 620, "#12181d", "center");
      for (let i = 0; i < 11; i++) {
        barre(26, 100 + i * 31, 60 + hasard() * 70, 7, "#8f9aa2");
        barre(186, 100 + i * 31, 38, 7, "#6b7780");
      }
      barre(26, 452, 198, 3, "#12181d");
      ecrire("Total", 26, 494, 26, 620);
      ecrire(nom === "ticket" ? "18,40" : "62,00", 224, 494, 26, 620, "#12181d", "right");
      for (let i = 0; i < 34; i++) barre(26 + i * 5.9, 526, 1 + hasard() * 3.4, 52, "#12181d");
    });
  dans(
    "enveloppe",
    (l) => {
      c.fillStyle = "#e4e9ec";
      c.fillRect(420, 190, 280, 120);
      lignes(440, 212, 200, 4, 22);
      c.strokeStyle = "#c3ccd1";
      c.lineWidth = 3;
      c.strokeRect(l - 120, 34, 84, 96);
      lignes(36, 44, 150, 2);
    },
    "#f3f6f7",
  );
  dans("tranche", (l, h) => {
    for (let i = 0; i < 60; i++) barre(0, (i * h) / 60, l, h / 120, i % 7 === 3 ? "#aab4bb" : "#dfe5e8");
  });

  const texture = new CanvasTexture(toile);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

interface Feuille {
  papier: Papier;
  /** Centre, taille en largeur, hauteur de pose. */
  x: number;
  z: number;
  l: number;
  y: number;
  /** Position dans le désordre : angle, décalage, coin relevé. */
  vrac: [angle: number, dx: number, dz: number, coin: number];
}

const attribut = (g: BufferGeometry, nom: string, taille: number, valeur: (i: number) => number[]) => {
  const n = g.attributes.position!.count;
  const t = new Float32Array(n * taille);
  for (let i = 0; i < n; i++) t.set(valeur(i), i * taille);
  g.setAttribute(nom, new BufferAttribute(t, taille));
};

function cadrer(g: BufferGeometry, papier: Papier) {
  const [x, y, l, h] = CASES[papier];
  const uv = g.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + 2 + uv.getX(i) * (l - 4)) / T, 1 - (y + 2 + (1 - uv.getY(i)) * (h - 4)) / T);
}

function feuille(f: Feuille) {
  const [, , l, h] = CASES[f.papier];
  const haut = (f.l * h) / l;
  const g = new PlaneGeometry(f.l, haut, 6, 8);
  g.rotateX(-Math.PI / 2);
  g.translate(f.x, f.y, f.z);
  cadrer(g, f.papier);
  const p = g.attributes.position!;
  attribut(g, "aPivot", 3, () => [f.x, f.z, f.vrac[0]]);
  attribut(g, "aVrac", 3, (i) => {
    const u = (p.getX(i) - f.x) / f.l + 0.5;
    const v = (p.getZ(i) - f.z) / haut + 0.5;
    const relief = (Math.pow(Math.max(0, u + v - 1.15), 2) + Math.pow(Math.max(0, 0.32 - u), 2) * 0.7) * f.vrac[3] * f.l * 0.75;
    return [f.vrac[1], relief + 0.004, f.vrac[2]];
  });
  attribut(g, "aPiece", 1, () => [0]);
  return g;
}

/** Une liasse : le dessus porte la page, les côtés montrent les tranches de papier. */
function liasse(papier: Papier, x: number, z: number, l: number, y: number, e: number, vrac: [number, number, number]) {
  const [, , cl, ch] = CASES[papier];
  const haut = (l * ch) / cl;
  const g = new BoxGeometry(l, e, haut);
  g.translate(x, y + e / 2, z);
  const uv = g.attributes.uv!;
  /* Les faces sont rangées par quatre sommets : +x, -x, +y, -y, +z, -z. */
  for (let i = 0; i < uv.count; i++) {
    const dessus = i >= 8 && i < 12;
    const [cx, cy, l2, h2] = CASES[dessus ? papier : "tranche"];
    uv.setXY(i, (cx + 2 + uv.getX(i) * (l2 - 4)) / T, 1 - (cy + 2 + (1 - uv.getY(i)) * (dessus ? h2 - 4 : Math.min(h2 - 4, e * 900))) / T);
  }
  attribut(g, "aPivot", 3, () => [x, z, vrac[0]]);
  attribut(g, "aVrac", 3, () => [vrac[1], 0, vrac[2]]);
  attribut(g, "aPiece", 1, () => [0]);
  return g;
}

/** Intercalaires numérotés du dossier d'avocat. */
function onglets(x: number, y: number, combien: number) {
  return Array.from({ length: combien }, (_, i) => {
    const g = new BoxGeometry(0.07, 0.006, 0.13);
    g.translate(x, y + i * 0.02, -0.38 + i * 0.17);
    const uv = g.attributes.uv!;
    const [cx, cy] = CASES.piece;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (cx + 200 + uv.getX(k) * 4) / T, 1 - (cy + 400 + uv.getY(k) * 4) / T);
    attribut(g, "aPivot", 3, () => [0, 0, 0]);
    attribut(g, "aVrac", 3, () => [0, 0, 0]);
    attribut(g, "aPiece", 1, () => [0]);
    return g;
  });
}

/** Ce que porte un chariot, métier par métier, dans l'ordre des métiers. */
export function chargements(): BufferGeometry[] {
  const f = (papier: Papier, x: number, z: number, l: number, y: number, vrac: Feuille["vrac"]) => feuille({ papier, x, z, l, y, vrac });
  return [
    /* Experts-comptables : une facture, un relevé, des tickets. */
    [
      f("courrier", -0.02, 0.0, 0.68, 0.004, [-0.24, -0.1, 0.06, 0.25]),
      f("facture", 0.02, 0.0, 0.68, 0.012, [0.16, 0.06, -0.04, 0.35]),
      f("ticket", -0.36, 0.1, 0.24, 0.02, [0.62, 0.02, 0.1, 0.5]),
      f("ticket_2", 0.4, -0.12, 0.24, 0.024, [-0.5, -0.05, 0.16, 0.6]),
    ],
    /* Syndics et gestion locative : des courriers et un devis. */
    [
      f("devis", 0.12, 0.0, 0.7, 0.004, [0.2, -0.1, 0.05, 0.3]),
      f("enveloppe", -0.16, 0.3, 0.72, 0.014, [-0.3, 0.04, 0.02, 0.2]),
      f("enveloppe", -0.16, -0.12, 0.72, 0.022, [0.42, 0.1, -0.06, 0.25]),
    ],
    /* Organismes de formation : des feuilles d'émargement. */
    [
      liasse("bordereau", 0.0, 0.0, 0.72, 0, 0.07, [-0.14, 0.04, 0.02]),
      f("emargement", 0.0, 0.0, 0.72, 0.078, [0.2, -0.08, 0.04, 0.4]),
    ],
    /* Courtiers en assurance : deux contrats comparés côte à côte. */
    [
      liasse("contrat", -0.29, 0.0, 0.54, 0, 0.05, [0.22, 0.05, 0.08]),
      f("comparatif", 0.29, 0.0, 0.54, 0.008, [-0.34, -0.12, -0.05, 0.4]),
    ],
    /* Avocats : le dossier épais et ses pièces numérotées. */
    [
      liasse("bordereau", 0.0, 0.0, 0.7, 0, 0.13, [0.1, 0.02, 0.0]),
      ...onglets(0.385, 0.02, 5),
      f("piece", 0.0, 0.0, 0.7, 0.138, [-0.22, 0.06, -0.05, 0.4]),
    ],
  ].map((morceaux) => mergeGeometries(morceaux.map((g) => (g.index ? g.toNonIndexed() : g)))!);
}

/** Pile de dossiers en attente, posée au sol. */
export function pile() {
  const etages = 26;
  const morceaux = Array.from({ length: etages }, (_, i) => {
    const h = 1 / etages;
    return liasse(i % 5 === 2 ? "contrat" : i % 3 ? "courrier" : "facture", 0, 0, 0.66, i * h, h * 0.94, [
      Math.sin(i * 2.3) * 0.16 + Math.sin(i * 0.37) * 0.22,
      Math.sin(i * 1.7) * 0.03,
      Math.cos(i * 2.9) * 0.03,
    ]);
  });
  return mergeGeometries(morceaux.map((g) => g.toNonIndexed()))!;
}
