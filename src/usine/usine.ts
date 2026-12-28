import {
  BackSide,
  BoxGeometry,
  Color,
  ColorManagement,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  type Object3D,
  MeshBasicMaterial,
  NoToneMapping,
  OrthographicCamera,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { FileImages } from "../scripts/file-images";
import { lireReperes, type Repere } from "../scripts/reperes";
import { creerDecor } from "./decor";
import { partages, PAS, PORTE_1, PORTE_2, VOIE } from "./matieres";
import { creerPoste } from "./poste";
import type { Scene as SceneCas } from "./scene";
import { adoucir, CLES, dureeTrajet, etatAu, etatDe, enPlan, glisser, melanger, type Etat, type Vue } from "./vues";

export interface OptionsUsine {
  toile: HTMLCanvasElement;
  vues: Vue[];
  /** Image unique, sans boucle : pour fabriquer les visuels et les captures. */
  fige?: boolean;
  /** Appelé si la scène reste saccadée même au palier le plus léger. */
  tropLent?: () => void;
}

/** Une scène et ses vues par cas concret, sous le nom du cas. Elles ne sont téléchargées que par sa page. */
const SCENES = import.meta.glob<(leger: boolean) => SceneCas>("./scenes/*.ts", { import: "default" });
const VUES = import.meta.glob<Vue[]>("../content/scenes/*.json", { import: "vues" });

const PALIERS = [1, 0.82, 0.66, 0.52, 0.42];
const REFLET = 0.5;
/** À partir de ce palier, l'ombre et le reflet se refont une image sur deux, à tour de rôle. */
const PALIER_ALTERNE = 3;

function couleurCss(nom: string, repli: string, brute = false) {
  const texte = getComputedStyle(document.documentElement).getPropertyValue(nom).trim() || repli;
  const actif = ColorManagement.enabled;
  if (brute) ColorManagement.enabled = false;
  const c = new Color(texte);
  ColorManagement.enabled = actif;
  return c;
}

/** Ce que reflètent les métaux : un studio gris, des rampes blanches au plafond, comme dans le hall. */
function studio() {
  const scene = new Scene();
  scene.add(new Mesh(new SphereGeometry(30, 32, 16), new MeshBasicMaterial({ color: new Color(0.13, 0.145, 0.16), side: BackSide })));
  const panneau = (f: number, x: number, y: number, z: number, l: number, h: number, p: number) => {
    const m = new Mesh(new BoxGeometry(l, h, p), new MeshBasicMaterial({ color: new Color(f * 0.95, f * 0.985, f) }));
    m.position.set(x, y, z);
    scene.add(m);
  };
  for (let i = -3; i <= 3; i++) panneau(9, 0, 9, i * 5, 9, 0.1, 0.9);
  panneau(2.4, -14, 5, 0, 0.1, 6, 22);
  panneau(1.5, 14, 4, 0, 0.1, 4, 22);
  panneau(0.5, 0, -6, 0, 26, 0.1, 26);
  return scene;
}

const sommets = /* glsl */ `out vec2 lieu; void main() { lieu = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const plein = (fragment: string, uniforms: Record<string, { value: unknown }>) =>
  new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: sommets,
    fragmentShader: `precision highp float; in vec2 lieu; out vec4 sortie;\n${fragment}`,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });

export class Usine {
  private renderer: WebGLRenderer;
  private image: WebGLRenderTarget;
  private reflet: WebGLRenderTarget;
  private reflets: WebGLRenderTarget[];
  private halos: WebGLRenderTarget[];
  private camera = new PerspectiveCamera(30, 1, 0.15, 260);
  private miroir = new PerspectiveCamera(30, 1, 0.15, 260);
  private projection = new Matrix4();
  private vue = new Matrix4();
  private ecran = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private scenePlein = new Scene();
  private quad = new Mesh(new PlaneGeometry(2, 2));
  private flou: ShaderMaterial;
  private finale: ShaderMaterial;
  private decor: ReturnType<typeof creerDecor>;
  /** Page d'un cas concret : la section qui porte data-scene, et la scène de ce cas une fois chargée. `pose` : prête à être montrée. */
  private page: HTMLElement | null = null;
  private cas: { scene: SceneCas; vues: Vue[]; pose: boolean } | null = null;
  private connus = new Map<string, NonNullable<Usine["cas"]>>();
  private demandees = new Set<string>();
  private chargement: Promise<unknown> = Promise.resolve();
  private poste: ReturnType<typeof creerPoste> | null = null;
  private posteDemande = false;
  private etats = new Map<string, Etat>();
  private reperes: Repere[] = [];
  private portrait = false;
  private taille = new Vector2();
  private largeur = 0;
  private hauteur = 0;
  private dpr = 0;
  private palier = 0;
  private tour = 0;
  private duree = 16;
  /** Depuis combien de temps les images sont trop lentes, en millisecondes. */
  private lenteur = 0;
  /** Durée d'une image au-delà de laquelle l'appareil est jugé lent. */
  private seuil = 23;
  private mesures = 0;
  /** Attente avant de rendre sa finesse à l'image. Elle double à chaque lenteur : un appareil qui ne suit pas ne change pas d'avis sans fin. */
  private patience = 0.5;
  private ecoule = 0;
  private echecs = 0;
  private dernier = 0;
  /** Le voile couvre toute la page : la couleur unie affichée (0 nuit, 1 jour), sinon -1. */
  private unie = -1;
  private temps = 0;
  private avance = 0.3;
  private allure = 0;
  private elan = 0;
  private defilement = 0;
  private calme = 0;
  private souris = new Vector2();
  private regard = new Vector2();
  private courant: Etat | null = null;
  private depart: { etat: Etat; debut: number } | null = null;
  private visee: string | null = null;
  private suivi: Etat | null = null;
  /** Vitesse du regard d'une ligne à l'autre, en lignes par seconde. */
  private glisse = 0;
  private envoi: number | null = null;
  /** Résolu quand la première image peut s'afficher sans bloquer la page. */
  readonly pret: Promise<unknown>;
  private boucle = 0;
  private arrete = false;
  private suspendue = false;
  private file: FileImages;
  private observateur: ResizeObserver;
  private tactile = matchMedia("(pointer: coarse)").matches;

  constructor(private options: OptionsUsine) {
    const r = (this.renderer = new WebGLRenderer({ canvas: options.toile, antialias: false, alpha: false, powerPreference: "high-performance" }));
    r.autoClear = false;
    r.toneMapping = NoToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    this.file = new FileImages(r.getContext() as WebGL2RenderingContext);
    /* Cette première image ne dit rien de la vitesse de l'appareil. */
    void this.file.premiere.then(() => this.reprendreMesure());
    /* Sans l'une d'elles, aucune image intermédiaire ne se dessine : la page serait noire, ses textes illisibles. */
    const flottantes = ["EXT_color_buffer_float", "EXT_color_buffer_half_float"].map((e) => r.getContext().getExtension(e));
    if (!flottantes.some(Boolean)) throw new Error("la carte graphique ne dessine pas en virgule flottante");
    const cible = (o: object = {}) => new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, ...o });
    this.image = cible({ depthBuffer: true, samples: 4 });
    this.reflet = cible({ depthBuffer: true });
    this.reflets = [cible(), cible(), cible()];
    this.halos = [cible(), cible(), cible(), cible()];

    this.decor = creerDecor(this.reflets[2]!.texture, this.projection, this.tactile);
    const pmrem = new PMREMGenerator(r);
    this.decor.scene.environment = pmrem.fromScene(studio(), 0.03).texture;
    pmrem.dispose();

    this.flou = plein(
      /* glsl */ `uniform sampler2D uImage; uniform vec2 uPas; uniform float uSeuil;
      void main() {
        vec3 c = vec3(0.0); float t = 0.0;
        for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) {
          float p = exp(-float(x * x + y * y) * 0.35);
          vec3 e = min(texture(uImage, lieu + vec2(x, y) * uPas).rgb, vec3(8.0));
          c += p * max(e - uSeuil, 0.0); t += p;
        }
        sortie = vec4(c / t, 1.0);
      }`,
      { uImage: { value: null }, uPas: { value: new Vector2() }, uSeuil: { value: 0 } },
    );
    this.finale = plein(
      /* glsl */ `uniform sampler2D uImage; uniform sampler2D uHalo1; uniform sampler2D uHalo2; uniform sampler2D uHalo3;
      uniform float uVoile; uniform float uFormat; uniform float uGraine; uniform float uCote; uniform vec3 uNuit; uniform vec3 uJour;
      float bruit(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      vec3 versEcran(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
      void main() {
        /* Un reflet trop fort pour être codé deviendrait un point de couleur. */
        vec3 c = min(texture(uImage, lieu).rgb, vec3(60.0));
        c += (texture(uHalo1, lieu).rgb * 0.7 + texture(uHalo2, lieu).rgb * 0.7 + texture(uHalo3, lieu).rgb * 0.85) * (1.0 - uCote * 0.8);
        /* Épaule douce : les couleurs du site restent exactes, seules les hautes lumières se tassent. */
        c = mix(c, 0.86 + 0.14 * (1.0 - exp(-(c - 0.86) / 0.14)), step(0.86, c));
        vec3 e = versEcran(c);
        /* Écran large, hall clair : le voile est épais à gauche, derrière les textes, et se lève à droite. Il se lève moins là où les textes prennent toute la page. */
        float large = step(1.2, uFormat) * uCote * step(0.3, uVoile);
        /* Sous la ligne d'étapes, qui prend toute la largeur, le voile va d'un bord à l'autre. */
        float clair = mix(0.12, 0.7, smoothstep(0.4, 0.7, uVoile));
        /* À 1, plus rien ne se devine : la page est unie. */
        clair = mix(clair, 1.0, smoothstep(0.9, 1.0, uVoile));
        float etapes = step(0.5, uVoile) * smoothstep(0.2, 0.28, lieu.y) * (1.0 - smoothstep(0.42, 0.5, lieu.y));
        float texte = max(1.0 - smoothstep(0.34, 0.66, lieu.x), etapes);
        e = mix(e, mix(uNuit, uJour, uCote), mix(uVoile, mix(clair, max(uVoile, 0.9), texte), large));
        e += (bruit(gl_FragCoord.xy + uGraine) - 0.5) / 255.0 * 1.6;
        sortie = vec4(e, 1.0);
      }`,
      {
        uImage: { value: this.image.texture },
        uHalo1: { value: this.halos[1]!.texture },
        uHalo2: { value: this.halos[2]!.texture },
        uHalo3: { value: this.halos[3]!.texture },
        uVoile: { value: 0 },
        uFormat: { value: 1 },
        uGraine: { value: 0 },
        uCote: { value: 0 },
        uNuit: { value: new Color() },
        uJour: { value: new Color() },
      },
    );
    this.quad.frustumCulled = false;
    this.scenePlein.add(this.quad);

    if (!options.fige) partages.uFront.value = -1;
    this.lireCouleurs();
    this.observateur = new ResizeObserver(() => this.dimensionner());
    this.observateur.observe(document.documentElement);
    addEventListener("resize", this.dimensionner);
    if (!this.tactile) addEventListener("pointermove", this.surSouris, { passive: true });
    document.addEventListener("visibilitychange", this.surVisibilite);
    this.defilement = scrollY;
    this.dimensionner();
    /* Contexte perdu avant la première image : personne ne l'écoute encore dans la page. */
    let perdu = false;
    options.toile.addEventListener("webglcontextlost", () => (perdu = true), { once: true });
    this.pret = Promise.all([options.fige || this.preparer(this.decor.scene), this.chargement]).then(
      () => {
        if (perdu) this.renoncer(new Error("contexte WebGL perdu"));
        this.surVisibilite();
      },
      (erreur) => this.renoncer(erreur),
    );
  }

  /** La scène ne pourra pas se montrer : le moteur s'arrête pour de bon, même après un onglet repris, et la page garde ses images fixes. */
  private renoncer(erreur: unknown): never {
    this.detruire();
    throw erreur;
  }

  /** Prépare les matières en arrière-plan : la page reste réactive pendant ce temps. */
  private preparer(objet: Object3D) {
    this.renderer.setRenderTarget(this.image);
    const fin = this.renderer.compileAsync(objet, this.camera, this.decor.scene);
    this.renderer.setRenderTarget(null);
    return fin;
  }

  /** À rappeler quand le contenu de la page change (nouvelle page, atelier de réglage). */
  actualiser(transition = false) {
    if (transition && this.courant) this.depart = { etat: { ...this.courant }, debut: performance.now() };
    this.visee = this.suivi = this.envoi = null;
    this.defilement = scrollY;
    this.lireCouleurs();
    this.preparerVues();
    if (transition) this.rapprocher();
    if (this.options.fige) this.rendre();
  }

  /** Le hall se répète tous les quatre mètres quatre-vingts : on part de plus près sans que cela se voie, pour ne pas traverser la ligne à toute allure. */
  private rapprocher() {
    const arrivee = this.cas && etatAu(scrollY, this.reperes, this.etats);
    if (!arrivee || !this.depart) return;
    const saut = Math.max(0, Math.floor((arrivee.s - this.depart.etat.s - 20) / PAS)) * PAS;
    this.depart.etat.s += saut;
    this.depart.etat.vers_s += saut;
  }

  /** Une première image est dessinée : la scène peut remplacer l'image fixe. */
  get dessinee() {
    return this.options.fige ? Promise.resolve() : this.file.premiere;
  }

  /** Arrête de dessiner, l'image reste affichée : pendant un changement de page, ou quand la page n'a pas de scène. */
  suspendre(oui: boolean) {
    this.suspendue = oui;
    this.surVisibilite();
  }

  /** Attend la scène demandée par la page, s'il en manque une : ses vues arrivent avec elle. */
  async enPlace() {
    let attendue: unknown;
    while (attendue !== this.chargement) await (attendue = this.chargement);
  }

  /** Les vues de l'usine, puis celles du cas affiché. */
  get vues() {
    return [...this.options.vues, ...(this.cas?.vues ?? [])];
  }

  definirVues(vues: Vue[]) {
    this.options.vues = vues.filter((v) => !v.nom.startsWith("cas_"));
    if (this.cas) this.cas.vues = vues.filter((v) => v.nom.startsWith("cas_"));
    this.preparerVues();
    if (this.options.fige) this.rendre();
  }

  /** Glisse jusqu'à la ligne d'un métier et n'éclaire plus qu'elle. Sans nom, le hall entier se rallume. */
  viser(nom: string | null) {
    this.visee = nom && this.etats.has(nom) ? nom : null;
    if (this.visee && !this.suivi && this.courant) {
      this.suivi = { ...this.courant };
      this.glisse = 0;
    }
    this.calme = 0;
    if (this.options.fige) {
      this.suivi = this.visee ? this.etatVise() : null;
      this.rendre();
    }
  }

  /** Le formulaire est envoyé : la demande se pose sur le bac qui l'attendait, et il part. */
  partir() {
    this.envoi = this.temps;
  }

  /** Fixe le temps et rend une image (captures, visuels). */
  rendreA(temps: number) {
    this.temps = temps;
    this.rendre();
  }

  detruire() {
    this.arrete = true;
    cancelAnimationFrame(this.boucle);
    this.observateur.disconnect();
    removeEventListener("resize", this.dimensionner);
    removeEventListener("pointermove", this.surSouris);
    document.removeEventListener("visibilitychange", this.surVisibilite);
    for (const c of [this.image, this.reflet, ...this.reflets, ...this.halos]) c.dispose();
    this.renderer.dispose();
    /* La toile reste dans la page jusqu'à la fin de la visite : sans cela, la carte graphique garderait toute la scène en mémoire. */
    this.renderer.forceContextLoss();
  }

  private lireCouleurs() {
    this.unie = -1;
    partages.uNuit.value.copy(couleurCss("--nuit", "#0e1317"));
    partages.uJour.value.copy(couleurCss("--jour", "#eef1f2"));
    partages.uCyan.value.copy(couleurCss("--cyan", "#45c4d8"));
    partages.uCyanJour.value.copy(couleurCss("--cyan-jour", "#00667a"));
    (["nuit", "jour"] as const).forEach((cote, i) => {
      partages.uMurs.value[i]!.copy(couleurCss(`--${cote}-mur`, i ? "#e6eaec" : "#232b30"));
      partages.uSols.value[i]!.copy(couleurCss(`--${cote}-sol`, i ? "#adb9bf" : "#1c2328"));
    });
    (this.finale.uniforms.uNuit!.value as Color).copy(couleurCss("--nuit", "#0e1317", true));
    (this.finale.uniforms.uJour!.value as Color).copy(couleurCss("--jour", "#eef1f2", true));
  }

  private preparerVues() {
    this.preparerCas();
    const vues = this.vues;
    this.reperes = lireReperes(innerHeight, new Set(vues.map((v) => v.nom)));
    /* La page suit la ligne de son métier. L'accueil suit celle du milieu. */
    const premiere = vues.find((v) => v.nom === this.reperes[0]?.vue);
    const voie = this.page ? Number(this.page.dataset.voie) : (premiere?.voie ?? 0);
    partages.uVoie.value = voie;
    this.etats = new Map(vues.map((v) => [v.nom, etatDe(v, this.portrait, voie)]));
    const utile = this.reperes.some((r) => (this.etats.get(r.vue)?.embleme ?? 0) > 0);
    if (!utile || this.posteDemande) return;
    this.posteDemande = true;
    const creer = () => {
      if (this.arrete) return;
      const poste = creerPoste(this.renderer, partages.uCyan.value);
      const poser = () => {
        this.decor.monde.add(poste.groupe);
        this.poste = poste;
      };
      if (!this.options.fige) return void this.preparer(poste.groupe).then(poser);
      poser();
      this.renderer.setRenderTarget(null);
      this.rendre();
    };
    if (this.options.fige) creer();
    else setTimeout(creer, 900);
  }

  /** Met en place la scène du cas affiché, ou la télécharge. Elle prend les pièces écrites dans la page. */
  private preparerCas() {
    this.page = document.querySelector<HTMLElement>("[data-scene]");
    const nom = this.page?.dataset.scene ?? "";
    this.cas = this.connus.get(nom) ?? null;
    for (const c of this.connus.values()) c.scene.groupe.visible = c === this.cas;
    if (this.cas) this.cas.scene.charger(this.page!.dataset.pieces!);
    else if (nom && !this.demandees.has(nom)) {
      this.demandees.add(nom);
      this.chargement = this.chargerCas(nom);
      /* Téléchargement coupé : l'image fixe du cas prend le relais. */
      this.chargement.catch(() => this.options.tropLent?.());
    }
  }

  private async chargerCas(nom: string) {
    const [creer, vues] = await Promise.all([SCENES[`./scenes/${nom}.ts`]!(), VUES[`../content/scenes/${nom}.json`]!()]);
    if (this.arrete) return;
    const cas = { scene: creer(this.tactile), vues, pose: false };
    cas.scene.groupe.visible = false;
    this.connus.set(nom, cas);
    const poser = () => {
      this.decor.monde.add(cas.scene.groupe);
      cas.pose = true;
    };
    /* La caméra part vers ses vues tout de suite ; la scène se montre quand ses matières sont prêtes. Le visiteur peut déjà lire une autre page. */
    if (this.options.fige) poser();
    if (this.page?.dataset.scene === nom) this.actualiser(!this.options.fige);
    if (!this.options.fige) await this.preparer(cas.scene.groupe).then(poser);
  }

  private dimensionner = () => {
    const l = document.documentElement.clientWidth;
    /* Sur téléphone, la barre d'adresse va et vient : la toile garde la plus grande hauteur. */
    const h = this.options.toile.clientHeight || innerHeight;
    this.portrait = l / h < 0.8;
    const dpr = Math.min(devicePixelRatio || 1, this.tactile ? 1.5 : 1.75);
    if (l !== this.largeur || h !== this.hauteur || dpr !== this.dpr) {
      this.largeur = l;
      this.hauteur = h;
      this.dpr = dpr;
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(l, h, false);
      this.unie = -1;
      this.renderer.getDrawingBufferSize(this.taille);
      this.reglerFinesse();
    }
    this.preparerVues();
    if (this.options.fige) this.rendre();
  };

  private reglerFinesse() {
    const f = this.options.fige ? 1 : PALIERS[this.palier]!;
    const l = Math.max(2, Math.round(this.taille.x * f));
    const h = Math.max(2, Math.round(this.taille.y * f));
    this.image.setSize(l, h);
    /* Le reflet repart d'une image vide : la prochaine image le refait, même quand il n'est refait qu'une fois sur deux. */
    this.tour = 0;
    this.reflet.setSize(Math.round(l * REFLET), Math.round(h * REFLET));
    this.reflets.forEach((c, i) => c.setSize(Math.max(2, l >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.halos.forEach((c, i) => c.setSize(Math.max(2, l >> (i + 1)), Math.max(2, h >> (i + 1))));
  }

  private surSouris = (e: PointerEvent) => {
    this.souris.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    this.calme = 0;
  };

  private surVisibilite = () => {
    cancelAnimationFrame(this.boucle);
    if (document.hidden || this.options.fige || this.arrete || this.suspendue) return;
    this.dernier = 0;
    this.boucle = requestAnimationFrame(this.animer);
  };

  private animer = (maintenant: number) => {
    if (this.arrete) return;
    this.boucle = requestAnimationFrame(this.animer);
    if (!this.file.libre(this.duree > 30)) return;
    const ecart = this.dernier ? maintenant - this.dernier : 16;
    this.dernier = maintenant;
    const dt = Math.min(0.1, ecart / 1000);
    /* Une page unie ne dit rien de la vitesse de l'appareil. */
    if (this.unie < 0) this.adapter(ecart);
    if (this.arrete) return;

    const y = scrollY;
    const vitesse = (y - this.defilement) / innerHeight / Math.max(dt, 0.008);
    this.defilement = y;
    this.calme = Math.abs(vitesse) > 0.01 || this.depart ? 0 : this.calme + dt;
    const cible = Math.min(1, Math.abs(vitesse) / 3.2);
    this.elan += (cible - this.elan) * (1 - Math.exp(-dt * (cible > this.elan ? 9 : 3.2)));
    this.temps += dt;
    /* Défiler pousse la ligne : les bacs accélèrent avec le visiteur. */
    const voulue = (this.courant?.cadence ?? 0.3) + this.elan * 0.9;
    this.allure += (voulue - this.allure) * (1 - Math.exp(-dt * 2.6));
    this.avance += this.allure * dt;
    if (partages.uFront.value < 60) partages.uFront.value += dt * 9;
    this.regard.lerp(this.souris, 1 - Math.exp(-dt * 2.4));
    this.rejoindreVisee(dt);
    this.rendre();
    this.file.ajouter();
  };

  private etatVise(): Etat | null {
    const vue = this.visee ? this.etats.get(this.visee) : null;
    const ici = etatAu(this.options.fige ? scrollY : this.defilement, this.reperes, this.etats);
    if (!vue || !ici) return ici;
    /* Même cadrage, sur la ligne du métier : le clic continue ensuite tout droit vers sa page. */
    return { ...ici, voie: enPlan(ici) ? ici.voie : vue.voie, ligne: vue.voie, foyer: 1, cadence: 0.7 };
  }

  private rejoindreVisee(dt: number) {
    if (!this.suivi) return;
    const but = this.visee ? this.etatVise() : etatAu(this.defilement, this.reperes, this.etats);
    if (!but) return void (this.suivi = null);
    const k = 1 - Math.exp(-dt * 4.2);
    let reste = 0;
    for (const cle of CLES) {
      const ecart = but[cle] - this.suivi[cle];
      /* La lumière part devant et répond tout de suite. Le regard la rejoint sans hâte : ce qui défile derrière le texte reste dans l'ombre. */
      if (cle === "voie") [this.suivi.voie, this.glisse] = glisser(this.suivi.voie, this.glisse, but.voie, dt, this.visee ? 0 : this.elan);
      else this.suivi[cle] += ecart * k;
      reste = Math.max(reste, Math.abs(ecart));
    }
    if (!this.visee && reste < 0.004) this.suivi = null;
  }

  private adapter(ecart: number) {
    const deja = this.duree > this.seuil;
    this.duree += (Math.min(ecart, 400) - this.duree) * 0.08;
    /* Un à-coup (une page qui change, une scène qui arrive) n'est pas un appareil lent : l'image perdrait sa finesse pour de bon. */
    this.lenteur = this.duree > this.seuil ? this.lenteur + (deja ? ecart : 0) : 0;
    this.ecoule += ecart;
    this.mesures++;
    /* Un appareil très lent affiche peu d'images : on juge alors au temps passé, pas au nombre d'images. */
    const dernierPalier = PALIERS.length - 1;
    if (this.mesures < 45 && (this.ecoule < 1500 || this.mesures < (this.palier === dernierPalier ? 4 : 2))) return;
    if (this.palier === dernierPalier && this.duree > 45) {
      if (this.duree > 80 || ++this.echecs > 1) return this.options.tropLent?.();
      return this.reprendreMesure();
    }
    this.echecs = 0;
    /* Même au plus flou, l'appareil reste à trente images par seconde : c'est sa batterie qu'il ménage, la scène n'y peut rien. Elle redevient nette. */
    if (this.palier === dernierPalier && this.lenteur >= 800 && this.duree < 40 && this.seuil < 40) {
      this.seuil = 40;
      this.palier = 0;
      this.reprendreMesure();
      return this.reglerFinesse();
    }
    const lent = this.lenteur >= 800 && this.palier < dernierPalier;
    /* Soixante images par seconde suffisent : la plupart des écrans n'en montrent pas davantage. */
    const rapide = this.duree < 18 && this.palier > 0 && this.mesures > 900 * this.patience;
    if (lent) {
      this.palier = this.duree > 60 ? dernierPalier : this.palier + 1;
      this.patience *= 2;
    } else if (rapide) this.palier--;
    if (lent || rapide) {
      this.reprendreMesure();
      this.reglerFinesse();
    }
  }

  private reprendreMesure() {
    this.mesures = 0;
    this.ecoule = 0;
    this.lenteur = 0;
    this.duree = 16;
  }

  private passer(m: ShaderMaterial, vers: WebGLRenderTarget | null) {
    this.quad.material = m;
    this.renderer.setRenderTarget(vers);
    this.renderer.render(this.scenePlein, this.ecran);
  }

  /** Chaque image de la liste devient la précédente, plus petite et plus floue. */
  private estomper(images: WebGLRenderTarget[], seuil: number) {
    const u = this.flou.uniforms;
    for (let i = 1; i < images.length; i++) {
      const source = images[i - 1]!;
      u.uImage!.value = source.texture;
      u.uPas!.value.set(1.2 / source.width, 1.2 / source.height);
      u.uSeuil!.value = i === 1 ? seuil : 0;
      this.passer(this.flou, images[i]!);
    }
  }

  private rendre() {
    let etat = etatAu(this.options.fige ? scrollY : this.defilement, this.reperes, this.etats);
    if (!etat) etat = this.etats.values().next().value ?? null;
    if (!etat) return;
    if (this.suivi) etat = this.suivi;
    /* La scène du cas se télécharge : la caméra attend là où elle est. */
    if (this.page && !this.cas && this.courant) etat = this.courant;
    let elan = this.elan;
    if (this.depart) {
      /* Changement de page : la caméra glisse jusqu'à la ligne du métier choisi. */
      const t = Math.min(1, (performance.now() - this.depart.debut) / dureeTrajet(this.depart.etat, etat));
      const k = adoucir(t);
      elan = Math.max(elan, Math.sin(Math.PI * t) * 0.6);
      if (t >= 1) this.depart = null;
      else etat = melanger(this.depart.etat, etat, k);
    }
    this.courant = etat;
    if (this.options.fige) {
      this.allure = etat.cadence;
      this.avance = 0.3 + this.temps * 0.3 * Math.sign(etat.cadence);
    }

    const c = this.camera;
    const x0 = etat.voie * VOIE;
    const aspect = this.taille.x / this.taille.y;
    c.fov = etat.champ * (1 + 0.16 * elan);
    c.aspect = aspect;
    const recul = Math.hypot(etat.vers_x - etat.x, etat.vers_y - etat.y, etat.vers_s - etat.s);
    c.position.set(x0 + etat.x + this.regard.x * recul * 0.018, Math.max(0.15, etat.y - this.regard.y * recul * 0.01), -etat.s);
    c.up.set(0, 1, 0);
    /* Vue de dessus : la verticale n'oriente plus l'image, c'est le sens de la ligne qui compte. */
    const cote = etat.vers_x - etat.x;
    const long = etat.vers_s - etat.s;
    const plan = enPlan(etat);
    if (Math.hypot(cote, long) < Math.abs(etat.y - etat.vers_y) * 0.4) c.up.set(0, etat.quart ? 0 : 0.6, -1).normalize();
    c.lookAt(x0 + etat.vers_x, etat.vers_y, -etat.vers_s);
    /* En plan, les lignes sont couchées : la caméra tourne en chemin, sans basculer d'un coup. */
    if (etat.quart) c.rotateZ((etat.quart * Math.PI) / 2);
    c.updateProjectionMatrix();
    c.projectionMatrix.elements[8] = -2 * etat.decal_x;
    c.projectionMatrix.elements[9] = -2 * etat.decal_y;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.updateMatrixWorld();

    /* La même caméra, vue du dessous du sol : c'est le reflet. */
    const m = this.miroir;
    const devant = new Vector3(0, 0, -1).applyQuaternion(c.quaternion);
    const haut = new Vector3(0, 1, 0).applyQuaternion(c.quaternion);
    m.position.set(c.position.x, -c.position.y, c.position.z);
    m.up.set(haut.x, -haut.y, haut.z);
    m.lookAt(m.position.x + devant.x, m.position.y - devant.y, m.position.z + devant.z);
    m.updateMatrixWorld();
    m.projectionMatrix.copy(c.projectionMatrix);
    /* Vue en miroir : gauche et droite s'échangent, le décalage aussi. */
    m.projectionMatrix.elements[8] = 2 * etat.decal_x;
    m.projectionMatrixInverse.copy(m.projectionMatrix).invert();

    const jour = etat.s >= PORTE_1 && etat.s <= PORTE_2 ? 1 : 0;
    partages.uTemps.value = this.temps;
    partages.uAllumage.value = etat.allumage;
    partages.uBrume.value = etat.brume;
    partages.uFoyer.value.set(etat.ligne, etat.foyer);
    partages.uPasse.value.set(1, 1);
    const place = this.cas?.pose ? this.cas.scene.placer(x0, etat, this.temps, this.page!.dataset, !!this.options.fige) : undefined;
    /* Derrière une page unie, le film et la caméra avancent, mais rien ne se dessine : la batterie d'un téléphone y gagne. */
    if (!this.options.fige && etat.voile > 0.999 && this.unie === jour) return;
    this.vue.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    /* Le plan montre aussi ce qui est derrière la caméra. */
    this.decor.placer(plan ? etat.s - 30 : etat.s, x0, this.avance, this.allure, this.temps, this.envoi === null ? -1 : this.temps - this.envoi, this.vue, plan, place, this.cas?.scene.libre);
    this.poste?.placer(etat.embleme, etat.voie, etat.s, this.temps);

    const r = this.renderer;
    r.setClearColor(jour ? partages.uJour.value : partages.uNuit.value, 1);
    const alterne = !this.options.fige && this.palier >= PALIER_ALTERNE && jour === this.finale.uniforms.uCote!.value && this.unie < 0;
    this.tour ^= 1;
    r.shadowMap.needsUpdate = !alterne || this.tour === 0;
    if (!alterne || this.tour === 1) this.rendreReflet();
    r.setRenderTarget(this.image);
    r.clear();
    r.render(this.decor.scene, c);

    this.estomper([this.image, ...this.halos], 1.3);
    const f = this.finale.uniforms;
    f.uVoile!.value = etat.voile;
    f.uFormat!.value = aspect;
    f.uCote!.value = jour;
    f.uGraine!.value = (this.temps * 60) % 97;
    this.passer(this.finale, null);
    this.unie = etat.voile > 0.999 ? jour : -1;
  }

  private rendreReflet() {
    const r = this.renderer;
    this.projection.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(this.miroir.projectionMatrix).multiply(this.miroir.matrixWorldInverse);
    this.decor.sol.visible = false;
    partages.uMiroir.value = 1;
    r.setRenderTarget(this.reflet);
    r.clear();
    r.render(this.decor.scene, this.miroir);
    this.decor.sol.visible = true;
    partages.uMiroir.value = 0;
    this.estomper([this.reflet, ...this.reflets], 0);
  }
}
