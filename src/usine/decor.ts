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
import { planche } from "./documents";
import { bac, creerDossiers, creerLecteurs } from "./dossiers";
import { commun, EMBLEME, lieuSommet, matiere, matiereLampe, matiereSol, partages, piece, PAS, PORTE_1, PORTE_2, QUAI, VOIE } from "./matieres";

const PLACE = PAS / 2;
const LIGNES = [-2, -1, 0, 1, 2];
const hasard = (a: number) => {
  const v = Math.sin(a * 127.1) * 43758.5453;
  return v - Math.floor(v);
};
const lisse = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Avancée d'un bac : il file d'une place à l'autre, se pose, puis repart. */
function marche(a: number) {
  const i = Math.floor(a);
  const t = Math.min(1, (a - i) / 0.68);
  return i + t * t * t * (t * (t * 6 - 15) + 10);
}

/** Mur percé d'une porte par ligne. Des angles vifs : un arrondi laisserait passer des points de lumière entre deux triangles. */
function formeMur() {
  const s = new Shape();
  s.moveTo(-70, -0.5);
  s.lineTo(-70, 34);
  s.lineTo(70, 34);
  s.lineTo(70, -0.5);
  s.closePath();
  for (const l of LIGNES) {
    const x = l * VOIE;
    const t = new Path();
    t.moveTo(x - 1, -0.2);
    t.lineTo(x + 1, -0.2);
    t.lineTo(x + 1, 2.45);
    t.lineTo(x - 1, 2.45);
    t.closePath();
    s.holes.push(t);
  }
  const g = new ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false });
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
  const mur = matiere({ teintes: "uMurs", rugosite: 0.7, reflets: 0.4 });
  const formeDuMur = formeMur();
  const murs = [PORTE_1, PORTE_2].map((s) => {
    const m = new Mesh(formeDuMur, mur);
    /* Chaque mur est tout entier du côté d'où on le voit, pour en prendre la lumière. */
    m.position.z = -s + (s === PORTE_2 ? 0.1 : 0.02);
    m.frustumCulled = false;
    monde.add(m);
    return m;
  });
  /* Une porte par ligne vers le hall clair. Celles des autres lignes se ferment quand une seule est éclairée. */
  const portes = LIGNES.map((l) => {
    const p = new Mesh(piece(new BoxGeometry(2.2, 2.7, 0.06), 0), mur);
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

  /* Bacs : un plateau de métal brossé qui flotte à quatre centimètres du sol. */
  const nBacs = (Math.ceil((portee + 8) / PLACE) + 2) * LIGNES.length + 1;
  const metal = matiere({
    teintes: [["#aab4bb", "#c2cbd0"]],
    metal: [1, 0.55],
    rugosite: 0.34,
    reflets: 1.25,
    lu: true,
    fin: `outgoingLight *= 0.93 + 0.07 * sin(vMonde.x * 420.0) * (1.0 - smoothstep(4.0, 12.0, length(vViewPosition)));`,
  });
  const bacs = instances(bac(), metal, nBacs);

  /* Ombre de contact et sillage, au ras du sol. */
  const tapis = (melange: typeof AdditiveBlending | typeof MultiplyBlending, corps: string) =>
    new ShaderMaterial({
      uniforms: partages,
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: melange === MultiplyBlending,
      blending: melange,
      vertexShader: /* glsl */ `attribute float iElan; varying float vElan; varying vec2 vLieu; centroid varying vec3 vMonde; varying float vDistance;
        void main() { vElan = iElan; vLieu = uv; vec3 transformed = position; ${lieuSommet} vec4 v = viewMatrix * vec4(vMonde, 1.0); vDistance = length(v.xyz); gl_Position = projectionMatrix * v; }`,
      fragmentShader: /* glsl */ `varying float vElan; varying vec2 vLieu; centroid varying vec3 vMonde; varying float vDistance; ${commun} void main() { float jour = jourDe(-vMonde.z); ${corps} }`,
    });
  const ombres = instances(
    new PlaneGeometry(1.9, 1.9).rotateX(-Math.PI / 2).translate(0, 0.004, 0),
    tapis(
      MultiplyBlending,
      `vec2 d = abs(vLieu - 0.5) * 1.9 - 0.5; float a = exp(-pow(max(0.0, length(max(d, 0.0))) * 4.2, 1.6)); gl_FragColor = vec4(vec3(1.0 - a * mix(0.82, 0.34, jour)), 1.0);`,
    ),
    nBacs,
    false,
  );
  const sillages = instances(
    new PlaneGeometry(0.34, 1).rotateX(-Math.PI / 2).translate(0, 0.012, 0.5),
    tapis(
      AdditiveBlending,
      `float bord = exp(-carre((vLieu.x - 0.5) * 7.0)) * 1.1;
       float queue = pow(max(vLieu.y, 0.0), 2.2);
       float a = bord * queue * vElan * (0.25 + 0.75 * foyerDe(ligneDe(vMonde.x))) * exp(-carre(vDistance * uBrume));
       vec3 c = mix(uCyan * 1.35, (uCyanJour - uJour) * 0.75, jour);
       gl_FragColor = vec4(c * a, 1.0);`,
    ),
    nBacs,
    false,
  );
  const elans = new InstancedBufferAttribute(new Float32Array(nBacs), 1).setUsage(DynamicDrawUsage);
  sillages.geometry.setAttribute("iElan", elans);
  ombres.geometry.setAttribute("iElan", elans);

  /* Ce qui attend, le long du hall sombre : des chemises empilées à plat. Toujours à droite de la ligne, le texte est à gauche. */
  const attente = LIGNES.flatMap((l) =>
    Array.from({ length: 9 }, (_, i) => {
      const g = i * 7.3 + l * 31;
      return { x: l * VOIE + 2 + hasard(g + 1) * 0.5, s: 27 + i * 2.6 + hasard(g + 2) * 0.8, a: (hasard(g + 4) - 0.5) * 0.3, g };
    }),
  );

  /* Documents et lecteurs */
  const dossiers = creerDossiers(planche(leger ? 1024 : 2048), nBacs, attente.length);
  const nLecteurs = (Math.ceil((portee + 8) / PAS) + 1) * LIGNES.length;
  const lecteurs = creerLecteurs(nLecteurs);
  monde.add(...dossiers.maillages, ...lecteurs.maillages);

  const avances = LIGNES.map((l) => 0.37 * (l + 2));

  /* Seul ce qui est dans le champ est dessiné. La boule couvre un lecteur ou une lampe, leur ombre et leur reflet sous le sol. */
  const champ = new Frustum();
  const boule = new Sphere(new Vector3(), 4.5);
  const voit = (x: number, s: number) => {
    boule.center.set(x, 0, -s);
    return champ.intersectsSphere(boule);
  };

  /**
   * Remplit l'usine autour de la caméra. `avance` compte les places parcourues, `allure` les places par seconde.
   * `envoi` : secondes depuis l'envoi du formulaire (négatif : rien d'envoyé). Une demande se pose alors sur le bac, qui part.
   * `plan` : l'usine est vue de haut, les murs s'abaissent pour montrer les deux halls.
   * `place` : page d'un cas concret. Autour de sa scène, la ligne n'a qu'un bac, à la place donnée (null : aucun). Elle reprend `libre` mètres après la porte.
   */
  function placer(s0: number, x0: number, avance: number, allure: number, temps: number, envoi: number, vue: Matrix4, plan: boolean, place?: number | null, libre = 12) {
    for (const m of murs) m.scale.y = plan ? 0.08 : 1;
    champ.setFromProjectionMatrix(vue);
    soleil.position.set(x0 + 5, 20, -(s0 + 11) + 3);
    soleil.target.position.set(x0, 0, -(s0 + 11));
    soleil.target.updateMatrixWorld();

    const { x: ligne, y: foyer } = partages.uFoyer.value;
    for (const p of portes) p.visible = !plan;
    portes.forEach((p, i) => (p.position.y = 1.2 + 2.8 * (1 - foyer * (1 - Math.exp(-((LIGNES[i]! - ligne) ** 2) * 2.6)))));
    enveloppe.visible = s0 < PORTE_2 && !plan;
    bout.visible = s0 < 128 && !plan;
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

    /* Les lecteurs dorment quand la ligne est arrêtée. */
    const eveil = Math.min(1, allure / 0.12);
    /* La scène est sur la ligne du métier, même quand la lumière n'y est pas encore arrivée. */
    const enScene = (l: number, s: number) => place !== undefined && l === partages.uVoie.value && s > PORTE_1 - 19 && s < PORTE_1 + libre;
    dossiers.vider();
    n = 0;
    const parti = Math.max(0, envoi - 1.1);
    LIGNES.forEach((l, li) => {
      const a = avance + avances[li]!;
      const pose = marche(a);
      const vif = Math.min(1.6, (marche(a + 0.01) - marche(a - 0.01)) * 50 * allure);
      const premier = Math.ceil((s0 - 8) / PLACE - pose);
      const auQuai = premier + Math.round((QUAI - s0 + 8) / PLACE);
      for (let i = premier; i < premier + Math.floor(nBacs / LIGNES.length); i++) {
        let s = (i + pose) * PLACE;
        /* Après la seconde porte, la ligne est vide : seul un bac attend, sous sa lampe. */
        const quai = s > PORTE_2 + 1;
        const y = Math.sin(temps * 1.1 + i * 1.9) * 0.004;
        if (quai) {
          if (i === auQuai) s = QUAI + 4.5 * parti * parti;
          else continue;
        }
        if (enScene(l, s) || !voit(l * VOIE, s)) continue;
        M.makeTranslation(l * VOIE, y, -s);
        bacs.setMatrixAt(n, M);
        ombres.setMatrixAt(n, M);
        const longueur = 0.4 + (quai ? Math.min(3, parti * 4) : vif * 1.5);
        elans.setX(n, quai ? Math.min(1, parti * 2) : Math.min(1, vif));
        M.makeScale(1, 1, longueur).setPosition(l * VOIE, y, -s + 0.86);
        sillages.setMatrixAt(n++, M);
        const range = lisse(PORTE_1 - 0.9, PORTE_1 + 1.6, s);
        if (quai && envoi < 0) continue;
        /* Le lecteur de cette place soulève un dossier pendant l'arrêt. */
        const k = Math.round(s / PAS - 0.5);
        const sk = (k + 0.5) * PAS;
        const f = (((a + hasard(k * 5.3 + li) * 0.1) % 1) + 1) % 1;
        const leve = !quai && Math.abs(s - sk) < 0.03 && Math.abs(sk - EMBLEME) > 7 ? lisse(0.72, 0.82, f) * (1 - lisse(0.92, 1, f)) * eveil : 0;
        dossiers.poser(l * VOIE, y + (quai ? 1.6 * (1 - lisse(0, 0.9, envoi)) : 0), -s, (1 - range) * (quai ? 0 : 1), li, i, 0.18 * leve);
      }
    });
    if (place) {
      M.makeTranslation(partages.uVoie.value * VOIE, 0, -place);
      bacs.setMatrixAt(n, M);
      ombres.setMatrixAt(n, M);
      elans.setX(n, 0);
      sillages.setMatrixAt(n++, M);
    }
    /* Vus de haut, ils laissent leur place aux noms des cas. */
    for (const p of attente) if (!plan && !(place !== undefined && p.s > PORTE_1 - 22) && voit(p.x, p.s)) dossiers.empiler(p.x, -p.s, p.a, p.g);
    dossiers.finir();
    bacs.count = ombres.count = sillages.count = n;
    bacs.instanceMatrix.needsUpdate = ombres.instanceMatrix.needsUpdate = sillages.instanceMatrix.needsUpdate = elans.needsUpdate = true;

    /* Un lecteur vient au-dessus du bac quand les bacs s'arrêtent, puis se retire. */
    lecteurs.vider();
    LIGNES.forEach((l, li) => {
      for (let k = k0; k < k0 + nLecteurs / LIGNES.length; k++) {
        const s = (k + 0.5) * PAS;
        if (Math.abs(s - PORTE_1) < 3 || s > PORTE_2 - 3 || Math.abs(s - EMBLEME) < 7) continue;
        if (enScene(l, s) || !voit(l * VOIE, s)) continue;
        const f = (((avance + avances[li]! + hasard(k * 5.3 + li) * 0.1) % 1) + 1) % 1;
        const va = lisse(0.5, 0.72, f) * (1 - lisse(0.94, 1, f)) * eveil;
        const leve = lisse(0.72, 0.82, f) * (1 - lisse(0.92, 1, f)) * eveil;
        lecteurs.poser(l * VOIE, -s + 0.33 - 0.17 - 0.75 * (1 - va), 0.18 * leve);
      }
    });
    lecteurs.finir();
  }

  return { scene, monde, sol, placer };
}
