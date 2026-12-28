/*
  Photos de téléphone des dossiers fictifs, fabriquées à partir des textes du cas : npm run photos
  Une pièce avec une « description » et le genre « photo » ou « ticket » donne public/cas/<cas>/<fichier>.webp.
  Une case « signé » reçoit le trait d'encre de sa ligne quand le poste du cas en dessine (poste.signatures, puis poste.formateur) : le même qu'à l'écran et dans la scène.
  Ce qui est illisible (▒) n'existe nulle part : la photo ne montre qu'une trace, jamais un texte effacé.
*/
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { parse } from "yaml";

const L = 1080;
const H = 1350;
const police = readFileSync("node_modules/@fontsource-variable/mona-sans/files/mona-sans-latin-standard-normal.woff2").toString("base64");
const net = (t) => t.replace(/\*\*/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
const trace = (t) => net(t).replace(/▒+/g, (m) => `<i class="trace" style="width:${m.length * 0.56}em"></i>`).replace(/_+/g, '<u></u>');
const encre = (trait) => `<svg class="encre" viewBox="0 0 64 24" role="presentation"><path d="${trait}"/></svg>`;
const tableau = (lignes, classe = "", traits = []) =>
  lignes.map((l, i) => `<tr class="${classe}">${l.map((c) => `<td>${c === "signé" && traits[i] ? encre(traits[i]) : trace(c)}</td>`).join("")}</tr>`).join("");

const page = ({ papier: p, genre, pali }, traits) => `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:M;src:url(data:font/woff2;base64,${police});font-weight:200 900;font-stretch:75% 125%}
*{box-sizing:border-box;margin:0}
body{width:${L}px;height:${H}px;overflow:hidden;font-family:M,sans-serif;color:#20262b;
  background:radial-gradient(120% 90% at 22% 8%,#8d8a84,#5f5d59 55%,#33322f);perspective:2300px}
body::before{content:"";position:absolute;inset:0;opacity:.16;background:repeating-linear-gradient(91deg,transparent 0 7px,#000 7px 8px,transparent 8px 19px)}
.feuille{position:absolute;background:#f1efe9;box-shadow:0 34px 60px -14px rgb(0 0 0/.55),0 4px 10px rgb(0 0 0/.3)}
.photo{left:120px;top:70px;width:850px;height:1200px;padding:78px 74px;font-size:25px;line-height:1.45;transform:rotateX(16deg) rotateY(-9deg) rotateZ(-3.2deg)}
.ticket{left:275px;top:60px;width:530px;height:1230px;padding:70px 46px;font-size:31px;line-height:1.5;font-stretch:80%;transform:rotateX(9deg) rotateZ(2.4deg)}
.pali{color:rgb(60 56 58/.44)}
.pali td,.pali .infos{color:rgb(60 56 58/.38)}
h1{font-size:1.55em;font-weight:640;line-height:1.2}h2{font-size:1em;font-weight:500}
.ticket h1,.ticket h2{text-align:center}
.infos{margin:1.3em 0 1em;padding:0;list-style:none}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
/* Cinq colonnes tiennent dans la feuille : une photo « entière » ne coupe rien. */
table:has(th:nth-child(5)){font-size:.84em}
th{padding:.35em 0;border-bottom:2px solid currentColor;text-align:left;font-weight:600}
td{padding:.35em 0;border-bottom:1px solid rgb(32 38 43/.2)}
th:not(:first-child),td:not(:first-child){padding-left:.7em;text-align:right;white-space:nowrap}
.total td{font-weight:600;border:0}
.pied{margin-top:1.6em;font-size:.86em}
u{display:inline-block;width:8.5em;border-bottom:2px solid currentColor}
.trace{display:inline-block;height:.62em;vertical-align:-.02em;border-radius:.2em;background:currentColor;opacity:.3;filter:blur(3px)}
.stylo{position:absolute;right:120px;bottom:215px;color:#23459a;font-size:46px;font-weight:420;font-style:italic;font-stretch:84%;transform:rotate(-11deg) skewX(-9deg)}
.encre{display:inline-block;width:3.7em;height:1.4em;margin:-.3em 0;vertical-align:middle;overflow:visible;fill:none;stroke:#23459a;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
/* Un coin plié, une trace de tasse, la lumière d'une fenêtre. */
.pli{position:absolute;right:0;top:0;width:170px;height:150px;background:linear-gradient(221deg,#6a6762 50%,#d6d2c8 50.6%,#ebe7dd 74%,#cfcabf);box-shadow:-6px 8px 12px -6px rgb(0 0 0/.35)}
.tasse{position:absolute;left:66px;bottom:88px;width:250px;height:244px;border-radius:50%;border:9px solid rgb(124 82 40/.3);border-right-color:rgb(124 82 40/.12);filter:blur(1.6px);box-shadow:inset 0 0 0 3px rgb(124 82 40/.12)}
.jour{position:absolute;inset:0;background:linear-gradient(118deg,rgb(255 255 255/.3),transparent 38%,rgb(0 0 0/.2) 92%)}
.froisse{position:absolute;inset:0;background:linear-gradient(97deg,transparent 47%,rgb(0 0 0/.08) 49.6%,rgb(255 255 255/.5) 50.2%,transparent 53%),linear-gradient(4deg,transparent 36%,rgb(0 0 0/.09) 37.6%,rgb(255 255 255/.45) 38.1%,transparent 41%)}
</style><div class="feuille ${genre} ${pali ? "pali" : ""}">
<h1>${trace(p.de)}</h1><h2>${trace(p.nature)}</h2>
<ul class="infos">${(p.infos ?? []).map((t) => `<li>${trace(t)}</li>`).join("")}</ul>
<table>${p.colonnes ? `<tr>${p.colonnes.map((c) => `<th>${net(c)}</th>`).join("")}</tr>` : ""}${tableau(p.lignes ?? [], "", traits)}${tableau(p.totaux ?? [], "total")}</table>
${p.pied ? `<p class="pied">${trace(p.pied)}</p>` : ""}${p.stylo ? `<p class="stylo">${net(p.stylo)}</p>` : ""}
${genre === "photo" ? '<div class="tasse"></div><div class="pli"></div>' : ""}<div class="froisse"></div><div class="jour"></div></div>`;

const navigateur = await chromium.launch();
const onglet = await navigateur.newPage({ viewport: { width: L, height: H } });
for (const fichier of readdirSync("src/content/cas").filter((f) => f.endsWith(".yml"))) {
  const cas = parse(readFileSync(`src/content/cas/${fichier}`, "utf8"), { merge: true });
  const dossier = `public/cas/${fichier.replace(".yml", "")}`;
  for (const piece of cas.pieces.filter((p) => p.description && ["photo", "ticket"].includes(p.genre))) {
    mkdirSync(dossier, { recursive: true });
    await onglet.setContent(page(piece, cas.poste?.signatures && [...cas.poste.signatures, cas.poste.formateur]), { waitUntil: "load" });
    await onglet.evaluate(() => document.fonts.ready);
    const sortie = `${dossier}/${piece.fichier.replace(/\.\w+$/, "")}.webp`;
    const { size } = await sharp(await onglet.screenshot()).webp({ quality: 74 }).toFile(sortie);
    console.log(sortie, `${Math.round(size / 1024)} ko`);
  }
}
await navigateur.close();
