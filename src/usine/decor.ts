import {
  AdditiveBlending,
  BoxGeometry,
  DirectionalLight,
  DynamicDrawUsage,
  ExtrudeGeometry,
  Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MultiplyBlending,
  Path,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Shape,
  Sphere,
  Vector3,
  type BufferGeometry,
  type Material,
  type Texture,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { creerBras, matiereBras, piece } from "./bras";
import { chargements, pile, planche } from "./documents";
import { commun, EMBLEME, lieuSommet, matiere, matiereLampe, matiereSol, ombreFeuilles, partages, PAS, PORTE_1, PORTE_2, QUAI, VOIE } from "./matieres";

const PLACE = PAS / 2;
const LIGNES = [-2, -1, 0, 1, 2];
const DESSUS = 0.125;
const hasard = (a: number) => {
  const v = Math.sin(a * 127.1) * 43758.5453;
  return v - Math.floor(v);
};
const lisse = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Avancée d'un chariot : il file d'une place à l'autre, se pose, puis repart. */
function marche(a: number) {
  const i = Math.floor(a);
  const t = Math.min(1, (a - i) / 0.68);
  return i + t * t * t * (t * (t * 6 - 15) + 10);
}

/** Mur percé d'une ouverture par ligne. */
function formeMur() {
  const s = new Shape();
  s.moveTo(-70, -0.5);
  s.lineTo(-70, 34);
  s.lineTo(70, 34);
  s.lineTo(70, -0.5);
  s.closePath();
  for (const l of LIGNES) {
    const t = new Path();
    const [d, h, r] = [1.75, 2.75, 0.32];
    const x = l * VOIE;
    t.moveTo(x - d, -0.2);
    t.lineTo(x + d, -0.2);
    t.lineTo(x + d, h - r);
    t.absarc(x + d - r, h - r, r, 0, Math.PI / 2, false);
    t.lineTo(x - d + r, h);
    t.absarc(x - d + r, h - r, r, Math.PI / 2, Math.PI, false);
    t.closePath();
    s.holes.push(t);
  }
  const g = new ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: false, curveSegments: 12 });
  return piece(g, 0);
}

export function creerDecor(reflet: Texture, projection: Matrix4, leger: boolean) {
  const scene = new Scene();
  const monde = new Group();
  scene.add(monde);
  const portee = leger ? 46 : 74;
  const M = new Matrix4();

  /* Une seule lampe pour les ombres : elle suit la caméra. L'éclairage du hall sombre se calcule dans les matières. */
  const soleil = new DirectionalLight(0xffffff, 2.1);
  soleil.castShadow = true;
  soleil.shadow.mapSize.set(leger ? 1024 : 2048, leger ? 1024 : 2048);
  soleil.shadow.radius = 5;
  soleil.shadow.bias = -0.0006;
  soleil.shadow.normalBias = 0.02;
  Object.assign(soleil.shadow.camera, { left: -13, right: 13, top: 17, bottom: -17, near: 1, far: 40 });
  scene.add(soleil, soleil.target);

  const instances = (g: BufferGeometry, m: Material, n: number, ombre = true) => {
    const i = new InstancedMesh(g, m, n);
    i.instanceMatrix.setUsage(DynamicDrawUsage);
    i.frustumCulled = false;
    i.castShadow = ombre;
    i.receiveShadow = ombre;
    monde.add(i);
    return i;
  };

  /* Sol */
  const sol = new Mesh(piece(new PlaneGeometry(200, 300, 1, 1).rotateX(-Math.PI / 2).translate(0, 0, -120), 0), matiereSol(reflet, projection));
  sol.receiveShadow = true;
  scene.add(sol);

  /* Murs */
  const mur = matiere({
    teintes: [["#1b2126", "#eef2f4"]],
    rugosite: 0.7,
    reflets: 0.4,
    fin: `float rainure = abs(fract(vMonde.x / 0.7) - 0.5) * 0.7; outgoingLight *= 1.0 - 0.3 * (1.0 - smoothstep(0.008, 0.008 + length(vViewPosition) * 0.0012, rainure)) * (1.0 - jour * 0.7);`,
  });
  const formeDuMur = formeMur();
  for (const s of [PORTE_1, PORTE_2]) {
    const m = new Mesh(formeDuMur, mur);
    /* Chaque mur est tout entier du côté d'où on le voit, pour en prendre la lumière. */
    m.position.z = -s + (s === PORTE_2 ? 0.1 : 0.02);
    m.frustumCulled = false;
    monde.add(m);
  }
  /* Une porte par ligne vers le hall clair. Celles des autres lignes se ferment quand une seule est éclairée. */
  const portes = LIGNES.map((l) => {
    const p = new Mesh(piece(new BoxGeometry(3.7, 3, 0.06), 0), mur);
    p.position.set(l * VOIE, 0, -PORTE_1 + 0.25);
    monde.add(p);
    return p;
  });
  const fond = new Mesh(piece(new PlaneGeometry(200, 60), 0), mur);
  fond.position.z = -PORTE_2 - 70;
  monde.add(fond);

  /* Le hall clair est une boîte de lumière : vue du noir, chaque ouverture donne sur du blanc. */
  const blanc = new ShaderMaterial({ uniforms: partages, side: 1, vertexShader: "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: "uniform vec3 uJour; void main() { gl_FragColor = vec4(uJour, 1.0); }" });
  const enveloppe = new Mesh(new BoxGeometry(150, 60, PORTE_2 - PORTE_1 + 90), blanc);
  enveloppe.position.set(0, 29.9, -(PORTE_1 + PORTE_2) / 2 - 45.25);
  /* De loin, la sortie se confond avec la lumière. De près, elle ouvre sur le noir. */
  const bout = new Mesh(new BoxGeometry(150, 60, 0.1), blanc);
  bout.position.set(0, 29.9, -PORTE_2);
  monde.add(enveloppe, bout);

  /* Lampes : une lame fine au-dessus de chaque place. */
  const nLampes = (Math.ceil((portee + 8) / PAS) + 1) * LIGNES.length;
  const lampes = instances(new BoxGeometry(2.9, 0.03, 0.1).translate(0, 3.6, 0), matiereLampe(), nLampes, false);

  /* Chariots : une plaque de métal brossé qui flotte à quatre centimètres du sol. */
  const nChariots = (Math.ceil((portee + 8) / PLACE) + 2) * LIGNES.length;
  const plaque = piece(new RoundedBoxGeometry(1.3, 0.07, 1.3, 2, 0.032).translate(0, 0.085, 0), 0);
  const metal = matiere({
    teintes: [["#aab4bb", "#c2cbd0"]],
    metal: [1, 0.55],
    rugosite: 0.34,
    reflets: 1.25,
    lu: true,
    fin: `outgoingLight *= 0.93 + 0.07 * sin(vMonde.x * 420.0) * (1.0 - smoothstep(4.0, 12.0, length(vViewPosition)));`,
  });
  const chariots = instances(plaque, metal, nChariots);

  /* Ombre de contact et sillage, au ras du sol. */
  const tapis = (melange: typeof AdditiveBlending | typeof MultiplyBlending, corps: string) =>
    new ShaderMaterial({
      uniforms: partages,
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: melange === MultiplyBlending,
      blending: melange,
      vertexShader: /* glsl */ `attribute float iElan; varying float vElan; varying vec2 vLieu; varying vec3 vMonde; varying float vDistance;
        void main() { vElan = iElan; vLieu = uv; vec3 transformed = position; ${lieuSommet} vec4 v = viewMatrix * vec4(vMonde, 1.0); vDistance = length(v.xyz); gl_Position = projectionMatrix * v; }`,
      fragmentShader: /* glsl */ `varying float vElan; varying vec2 vLieu; varying vec3 vMonde; varying float vDistance; ${commun} void main() { float jour = jourDe(-vMonde.z); ${corps} }`,
    });
  const ombres = instances(
    new PlaneGeometry(1.9, 1.9).rotateX(-Math.PI / 2).translate(0, 0.004, 0),
    tapis(
      MultiplyBlending,
      `vec2 d = abs(vLieu - 0.5) * 1.9 - 0.5; float a = exp(-pow(max(0.0, length(max(d, 0.0))) * 4.2, 1.6)); gl_FragColor = vec4(vec3(1.0 - a * mix(0.82, 0.34, jour)), 1.0);`,
    ),
    nChariots,
    false,
  );
  const sillages = instances(
    new PlaneGeometry(1.1, 1).rotateX(-Math.PI / 2).translate(0, 0.012, 0.5),
    tapis(
      AdditiveBlending,
      `float bord = exp(-carre((abs(vLieu.x - 0.5) - 0.44) * 26.0)) + 0.05;
       float queue = pow(max(vLieu.y, 0.0), 2.2);
       float a = bord * queue * vElan * (0.25 + 0.75 * foyerDe(ligneDe(vMonde.x))) * exp(-carre(vDistance * uBrume));
       vec3 c = mix(uCyan * 0.85, (uCyanJour - uJour) * 0.75, jour);
       gl_FragColor = vec4(c * a, 1.0);`,
    ),
    nChariots,
    false,
  );
  const elans = new InstancedBufferAttribute(new Float32Array(nChariots), 1).setUsage(DynamicDrawUsage);
  sillages.geometry.setAttribute("iElan", elans);
  ombres.geometry.setAttribute("iElan", elans);

  /* Documents */
  const papier = matiere({
    teintes: [["#e9eef0", "#ffffff"]],
    rugosite: 0.82,
    reflets: 0.55,
    carte: planche(leger ? 1024 : 2048),
    face: 2,
    feuilles: true,
    lu: true,
  });
  const ombrePapier = ombreFeuilles();
  const charges = chargements().map((g) => {
    const n = Math.ceil(nChariots / LIGNES.length) + 1;
    const i = instances(g, papier, n);
    const desordre = new InstancedBufferAttribute(new Float32Array(n), 1).setUsage(DynamicDrawUsage);
    g.setAttribute("iDesordre", desordre);
    i.customDepthMaterial = ombrePapier;
    return { maillage: i, desordre };
  });

  /* Piles en attente, le long du hall sombre. */
  const listePiles = LIGNES.flatMap((l) =>
    Array.from({ length: 13 }, (_, i) => {
      const g = i * 7.3 + l * 31;
      const cote = hasard(g) > 0.5 ? 1 : -1;
      return { x: l * VOIE + cote * (2.95 + hasard(g + 1) * 0.55), s: 27 + i * 1.75 + hasard(g + 2) * 1.4, h: 0.25 + 0.95 * hasard(g + 3), a: hasard(g + 4) * 6.28 };
    }),
  );
  const formePile = pile();
  formePile.setAttribute("iDesordre", new InstancedBufferAttribute(new Float32Array(listePiles.length).fill(1), 1));
  const piles = instances(formePile, papier, listePiles.length);
  piles.customDepthMaterial = ombrePapier;
  const posesPiles = listePiles.map((p) => new Matrix4().makeRotationY(p.a).multiply(M.makeScale(1, p.h, 1)).setPosition(p.x, 0, -p.s));

  /* Bras */
  const coque = matiereBras();
  const nBras = (Math.ceil((portee + 8) / PAS) + 1) * LIGNES.length;
  const bras = creerBras(nBras, coque);
  monde.add(...bras.pieces);

  const avances = LIGNES.map((l) => 0.37 * (l + 2));

  /* Seul ce qui est dans le champ est dessiné. La boule couvre un bras ou une lampe, leur ombre et leur reflet sous le sol. */
  const champ = new Frustum();
  const boule = new Sphere(new Vector3(), 4.5);
  const voit = (x: number, s: number) => {
    boule.center.set(x, 0, -s);
    return champ.intersectsSphere(boule);
  };

  /**
   * Remplit l'usine autour de la caméra. `avance` compte les places parcourues, `allure` les places par seconde.
   * `envoi` : secondes depuis l'envoi du formulaire (négatif : rien d'envoyé). Une demande se pose alors sur le chariot, qui part.
   */
  function placer(s0: number, x0: number, avance: number, allure: number, temps: number, envoi: number, vue: Matrix4) {
    champ.setFromProjectionMatrix(vue);
    soleil.position.set(x0 + 5, 20, -(s0 + 11) + 3);
    soleil.target.position.set(x0, 0, -(s0 + 11));
    soleil.target.updateMatrixWorld();

    const { x: ligne, y: foyer } = partages.uFoyer.value;
    portes.forEach((p, i) => (p.position.y = 1.4 + 3 * (1 - foyer * (1 - Math.exp(-((LIGNES[i]! - ligne) ** 2) * 2.6)))));
    enveloppe.visible = s0 < PORTE_2;
    bout.visible = s0 < 128;
    fond.visible = !bout.visible;
    const k0 = Math.floor((s0 - 8) / PAS);
    let n = 0;
    for (const l of LIGNES)
      for (let k = k0; k < k0 + nLampes / LIGNES.length; k++) {
        const s = k * PAS;
        /* Pas de lampe dans l'épaisseur d'un mur. */
        if (Math.abs(s - PORTE_1) < 1 || Math.abs(s - PORTE_2) < 1 || !voit(l * VOIE, s)) continue;
        lampes.setMatrixAt(n++, M.makeTranslation(l * VOIE, 0, -s));
      }
    lampes.count = n;
    lampes.instanceMatrix.needsUpdate = true;

    n = 0;
    const parti = Math.max(0, envoi - 1.1);
    LIGNES.forEach((l, li) => {
      const a = avance + avances[li]!;
      const pose = marche(a);
      const vif = Math.min(1.6, (marche(a + 0.01) - marche(a - 0.01)) * 50 * allure);
      const premier = Math.ceil((s0 - 8) / PLACE - pose);
      const charge = charges[li]!;
      const auQuai = premier + Math.round((QUAI - s0 + 8) / PLACE);
      let m = 0;
      for (let i = premier; i < premier + nChariots / LIGNES.length; i++) {
        let s = (i + pose) * PLACE;
        const h = hasard(i * 1.37 + l * 9.1);
        /* Après la seconde porte, la ligne est vide : seul un chariot attend, sous sa lampe. */
        const quai = s > PORTE_2 + 1;
        let y = Math.sin(temps * 1.1 + i * 1.9) * 0.004;
        if (quai) {
          if (i === auQuai) s = QUAI + 4.5 * parti * parti;
          else continue;
        }
        if (!voit(l * VOIE, s)) continue;
        M.makeTranslation(l * VOIE, y, -s);
        chariots.setMatrixAt(n, M);
        ombres.setMatrixAt(n, M);
        const longueur = 0.4 + (quai ? Math.min(3, parti * 4) : vif * 1.5);
        elans.setX(n, quai ? Math.min(1, parti * 2) : Math.min(1, vif));
        M.makeScale(1, 1, longueur).setPosition(l * VOIE, y, -s + 0.62);
        sillages.setMatrixAt(n++, M);
        if (m >= charge.maillage.instanceMatrix.count) continue;
        const range = lisse(PORTE_1 - 0.9, PORTE_1 + 1.6, s);
        charge.desordre.setX(m, (0.35 + 0.95 * h) * (1 - range));
        M.makeTranslation(l * VOIE, quai && (envoi < 0 || l * VOIE !== x0) ? -20 : y + DESSUS + (quai ? 1.6 * (1 - lisse(0, 0.9, envoi)) : 0), -s);
        charge.maillage.setMatrixAt(m++, M);
      }
      charge.maillage.count = m;
      charge.maillage.instanceMatrix.needsUpdate = charge.desordre.needsUpdate = true;
    });
    chariots.count = ombres.count = sillages.count = n;
    chariots.instanceMatrix.needsUpdate = ombres.instanceMatrix.needsUpdate = sillages.instanceMatrix.needsUpdate = elans.needsUpdate = true;

    /* Les bras se posent quand les chariots s'arrêtent, et se replient quand la ligne dort. */
    n = 0;
    const eveil = Math.min(1, allure / 0.12);
    LIGNES.forEach((l, li) => {
      for (let k = k0; k < k0 + nBras / LIGNES.length; k++) {
        const s = (k + 0.5) * PAS;
        if (Math.abs(s - PORTE_1) < 3 || s > PORTE_2 - 3 || Math.abs(s - EMBLEME) < 7) continue;
        const cote = k % 2 ? 1 : -1;
        if (!voit(l * VOIE + cote * 1.72, s)) continue;
        const f = (((avance + avances[li]! + hasard(k * 5.3 + li) * 0.16) % 1) + 1) % 1;
        const bas = lisse(0.5, 0.76, f) * (1 - lisse(0.9, 1, f)) * eveil;
        const balaye = (lisse(0.7, 0.95, f) - 0.5) * 0.62;
        /* À l'approche du visiteur, le bras s'efface : il se tourne dans le sens de la marche. */
        const range = Math.abs(l * VOIE - x0) < 3 ? 1 - lisse(2, 6.5, Math.abs(s - s0 - 1.5)) : 0;
        const b = bas * (1 - range);
        const portee = 0.72 + 0.98 * b;
        const angle = (1 - range) * (Math.PI / 2 + ((balaye * b) / 1.7) * cote) + range * 0.12;
        bras.poser(n++, l * VOIE + cote * 1.72, -s, l * VOIE + cote * (1.72 - Math.sin(angle) * portee), 0.34 + (1 - b) * (0.78 + 0.3 * (1 - eveil)), -s - Math.cos(angle) * portee);
      }
    });
    bras.finir(n);

    n = 0;
    listePiles.forEach((p, i) => voit(p.x, p.s) && piles.setMatrixAt(n++, posesPiles[i]!));
    piles.count = n;
    piles.instanceMatrix.needsUpdate = true;
  }

  return { scene, monde, sol, placer };
}
