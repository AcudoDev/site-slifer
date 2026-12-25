import { CanvasTexture, PlaneGeometry, SRGBColorSpace } from "three";
import { piece } from "./matieres";

/* Planche de papiers, dessinée une seule fois : le haut d'un document par métier, dans l'ordre des métiers. Deux en largeur, trois en hauteur. */
const T = 2048;
const L = 960;
const H = 672;
const NOIR = "#12181d";
const coin = (i: number) => [(i % 2) * (L + 64), Math.floor(i / 2) * (H + 16)] as const;

export function planche(finesse: number) {
  const toile = document.createElement("canvas");
  toile.width = toile.height = finesse;
  const c = toile.getContext("2d")!;
  c.scale(finesse / T, finesse / T);
  const police = getComputedStyle(document.documentElement).getPropertyValue("--police") || "sans-serif";
  const ecrire = (t: string, x: number, y: number, taille: number, graisse = 500, gris = NOIR) => {
    c.font = `${graisse} ${taille}px ${police}`;
    c.fillStyle = gris;
    c.fillText(t, x, y);
  };
  const barre = (x: number, y: number, l: number, h = 13, gris = "#a9b3ba") => {
    c.fillStyle = gris;
    c.fillRect(x, y, l, h);
  };
  let graine = 77;
  const hasard = () => ((graine = (graine * 16807) % 2147483647), graine / 2147483647);
  const lignes = (x: number, y: number, l: number, combien: number, pas = 36) => {
    for (let i = 0; i < combien; i++) barre(x, y + i * pas, l * (i === combien - 1 ? 0.45 : 0.86 + 0.14 * hasard()), 11, "#b4bdc3");
  };
  const cadre = (x: number, y: number, l: number, h: number) => {
    c.strokeStyle = "#8f9aa2";
    c.lineWidth = 4;
    c.strokeRect(x, y, l, h);
  };
  const signature = (x: number, y: number) => {
    c.strokeStyle = "#1c2730";
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(x, y);
    for (let i = 1; i < 9; i++) c.quadraticCurveTo(x + i * 27 - 18, y - 24 - hasard() * 48, x + i * 27, y + hasard() * 28 - 10);
    c.stroke();
  };
  const enTete = (titre: string) => {
    ecrire(titre, 84, 178, 92, 640);
    barre(84, 226, 792, 8, NOIR);
  };

  [
    () => {
      enTete("Facture");
      lignes(84, 284, 280, 3);
      lignes(596, 284, 280, 3);
      for (let i = 0; i < 4; i++) {
        barre(84, 462 + i * 62, 230 + hasard() * 240);
        barre(740 + hasard() * 40, 462 + i * 62, 110, 13, "#6b7780");
        barre(84, 496 + i * 62, 792, 3, "#d5dbdf");
      }
    },
    () => {
      enTete("Dégât des eaux");
      lignes(84, 284, 300, 3);
      lignes(84, 440, 792, 6);
    },
    () => {
      enTete("Émargement");
      for (let i = 0; i < 4; i++) {
        const y = 270 + i * 112;
        cadre(84, y, 360, 112);
        cadre(444, y, 432, 112);
        barre(116, y + 48, 170 + hasard() * 110, 16, "#6b7780");
        if (i !== 2) signature(510, y + 74);
      }
    },
    () => {
      enTete("Garanties");
      for (let i = 0; i < 5; i++) {
        const y = 304 + i * 82;
        barre(84, y, 240 + hasard() * 80);
        for (let k = 0; k < 3; k++) {
          c.fillStyle = (i * 3 + k * 5) % 7 === 0 ? "#ffffff" : NOIR;
          c.strokeStyle = NOIR;
          c.lineWidth = 4;
          c.beginPath();
          c.arc(506 + k * 154, y + 6, 17, 0, 7);
          c.fill();
          c.stroke();
        }
        barre(84, y + 42, 792, 3, "#d5dbdf");
      }
    },
    () => {
      enTete("Pièces");
      for (let i = 0; i < 6; i++) {
        ecrire(String(i + 1), 88, 320 + i * 66, 42, 600);
        barre(170, 298 + i * 66, 330 + hasard() * 340);
      }
    },
  ].forEach((dessiner, i) => {
    c.save();
    c.translate(...coin(i));
    c.beginPath();
    c.rect(0, 0, L, H);
    c.clip();
    c.fillStyle = "#fbfcfc";
    c.fillRect(0, 0, L, H);
    dessiner();
    c.restore();
  });

  const texture = new CanvasTexture(toile);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** La page visible d'un métier, à plat, prise dans la planche. */
export function page(metier: number, largeur: number) {
  const [x, y] = coin(metier);
  const g = new PlaneGeometry(largeur, (largeur * H) / L);
  const uv = g.attributes.uv!;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, (x + 2 + uv.getX(k) * (L - 4)) / T, 1 - (y + 2 + (1 - uv.getY(k)) * (H - 4)) / T);
  return piece(g, 0);
}
