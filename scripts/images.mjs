/*
  Fabrique les images du site à partir de la vraie scène 3D :
  affiches de chaque premier écran, images de partage de chaque page, icônes.
  Utilisation : npm run images (le site est construit puis photographié).
  Pour certaines pages seulement : npm run images -- avocats accueil
*/
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { execSync } from "node:child_process";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { parse } from "yaml";
import { typo } from "../src/scripts/texte.ts";

const PORT = 4399;
const choix = process.argv.slice(2);
const lireYaml = async (f) => parse(await readFile(f, "utf8"));
const embleme = JSON.parse(await readFile("src/assets/embleme.json", "utf8"));
const couleurs = await lireYaml("src/content/apparence.yml");
const trace = embleme.segments.join("");

/* Icônes */
await mkdir("public/usine", { recursive: true });
await mkdir("public/partage", { recursive: true });
const icone = (taille, marge) => {
  const h = 100 + marge * 2;
  const x = (h - embleme.largeur) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${taille}" height="${taille}" viewBox="0 0 ${h} ${h}"><rect width="${h}" height="${h}" fill="${couleurs.nuit}"/><path transform="translate(${x} ${marge})" fill="${couleurs.cyan}" fill-rule="evenodd" d="${trace}"/></svg>`;
};
await writeFile("public/favicon.svg", icone(64, 7));
await sharp(Buffer.from(icone(180, 16))).png().toFile("public/icone-180.png");
await sharp(Buffer.from(icone(512, 14))).png().toFile("public/icone-512.png");

execSync("npx astro build", { stdio: "inherit" });
execSync(`npx astro preview --background --port ${PORT}`, { stdio: "ignore" });
const navigateur = await chromium.launch({
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});

/** Instant où la ligne d'un métier, comptée de 0 à 4, est en train de lire un dossier. */
const instant = (ligne) => 40 + ((((0.55 - 0.37 * ligne) % 1) + 1) % 1) / 0.3;

async function photographier(chemin, temps, largeur, hauteur, habillage = "") {
  const page = await navigateur.newPage({ viewport: { width: largeur, height: hauteur } });
  await page.goto(`http://localhost:${PORT}${chemin}?forcer3d&photo`);
  await page.waitForFunction(() => window.__slifer?.univers, null, { timeout: 60000 });
  await page.evaluate(
    ([html, t]) => {
      /* Sans transition, sinon le menu en train de disparaître se retrouve sur l'image. */
      document.head.insertAdjacentHTML("beforeend", "<style>*{transition:none!important;animation:none!important}</style>");
      for (const el of document.querySelectorAll("body > :not(canvas)")) el.style.opacity = "0";
      document.body.insertAdjacentHTML("beforeend", html);
      window.__slifer.univers.rendreA(t);
    },
    [habillage, temps],
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const image = await page.screenshot();
  await page.close();
  return sharp(image);
}

try {
  for (let i = 0; i < 60; i++) {
    if (await fetch(`http://localhost:${PORT}/`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  /* Affiches : visibles avant le chargement de la 3D, et à sa place sur les appareils qui ne l'affichent pas. */
  const accueil = await lireYaml("src/content/site/accueil.yml");
  const plan = await lireYaml("src/content/site/cas-concrets.yml");
  const methode = await lireYaml("src/content/site/methode-et-prix.yml");
  const partages = [
    ["accueil", "/", accueil.hero.titre, "", "accueil", 0],
    ["cas-concrets", "/cas-concrets/", plan.partage.titre, "", "plan", 0, 620],
    ["methode-et-prix", "/methode-et-prix/", methode.partage.titre, "", "methode-et-prix", 0, 620],
  ];
  const metiers = {};
  for (const f of (await readdir("src/content/metiers")).filter((f) => f.endsWith(".yml"))) {
    const m = await lireYaml(`src/content/metiers/${f}`);
    const id = f.replace(".yml", "");
    metiers[id] = m;
    partages.push([id, `/${id}/`, m.hero.titre, m.nom, `metier_${m.ordre}`, m.ordre - 1]);
  }
  for (const f of (await readdir("src/content/cas")).filter((f) => f.endsWith(".yml"))) {
    const c = await lireYaml(`src/content/cas/${f}`);
    const id = f.replace(".yml", "");
    const m = metiers[c.metier];
    partages.push([id, `/${c.metier}/${id}/`, c.partage.titre, m.nom, id, m.ordre - 1, 620]);
  }
  const net = (t) => typo(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  /* `maxi` : largeur du titre sur l'image de partage. Le mur d'un cas en laisse moins. */
  const faire = async ([id, chemin, titre, metier, vue, ligne, maxi = 760]) => {
    const temps = instant(ligne);
    await (await photographier(chemin, temps, 2400, 1000)).webp({ quality: 72 }).toFile(`public/usine/${vue}-large.webp`);
    await (await photographier(chemin, temps, 900, 2000)).webp({ quality: 70 }).toFile(`public/usine/${vue}-haut.webp`);
    const habillage = `
      <div style="position:fixed;inset:0;z-index:5;padding:64px 72px;display:flex;flex-direction:column;justify-content:space-between;
        color:${couleurs.nuit_texte};background:linear-gradient(90deg,${couleurs.nuit}d9 0%,${couleurs.nuit}99 45%,transparent 72%)">
        <div style="display:flex;align-items:center;gap:18px;font-size:30px;font-weight:620;font-stretch:116%">
          <svg viewBox="0 0 ${embleme.largeur} 100" height="58" fill="currentColor"><path fill-rule="evenodd" d="${trace}"/></svg>Slifer Solutions</div>
        <div style="max-width:${maxi}px">
          ${metier ? `<div style="font-size:32px;font-weight:560;font-stretch:108%;margin-bottom:16px">${net(metier)}</div>` : ""}
          <div style="font-size:60px;font-weight:570;font-stretch:108%;line-height:1.04;letter-spacing:-.028em;text-wrap:balance">${net(titre)}</div>
        </div></div>`;
    await (await photographier(chemin, temps, 1200, 630, habillage)).jpeg({ quality: 84, mozjpeg: true }).toFile(`public/partage/${id}.jpg`);
    console.log("Images faites :", id);
  };
  const liste = partages.filter(([id]) => !choix.length || choix.includes(id));
  for (let i = 0; i < liste.length; i += 3) await Promise.all(liste.slice(i, i + 3).map(faire));
} finally {
  await navigateur.close();
  execSync("npx astro preview stop", { stdio: "ignore" });
}
