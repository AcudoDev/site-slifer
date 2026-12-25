import {
  Color,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderer,
  WebGLRenderTarget,
  ACESFilmicToneMapping,
  NoToneMapping,
  ColorManagement,
} from "three";
import { textureBruit, textureFilaments } from "./bruit";
import { fragmentCiel, fragmentCopie, sommetsCiel } from "./ciel.glsl";
import { creerEmbleme } from "./embleme";
import { creerTrainees } from "./trainees";
import { FileImages } from "../scripts/file-images";
import { lireReperes, type Repere } from "../scripts/reperes";
import { CLES, etatAu, etatDe, melanger, type Etat, type Vue } from "./vues";

export interface OptionsUnivers {
  toile: HTMLCanvasElement;
  vues: Vue[];
  /** Image unique, sans boucle : pour fabriquer les visuels et les captures. */
  fige?: boolean;
  /** Appelé si la scène reste saccadée même au palier le plus léger. */
  tropLent?: () => void;
}

const RAD = Math.PI / 180;
/** Paliers de finesse : on descend d'un cran dès que l'appareil peine. */
const PALIERS = [1, 0.8, 0.64, 0.5, 0.4];

/** Lit une couleur CSS telle qu'elle est écrite, sans conversion : le ciel travaille en valeurs d'écran. */
function couleurCss(nom: string, repli: string) {
  const brut = getComputedStyle(document.documentElement).getPropertyValue(nom).trim() || repli;
  const actif = ColorManagement.enabled;
  ColorManagement.enabled = false;
  const c = new Color(brut);
  ColorManagement.enabled = actif;
  return c;
}

export class Univers {
  private renderer: WebGLRenderer;
  private cible: WebGLRenderTarget;
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private sceneCiel = new Scene();
  private sceneCopie = new Scene();
  private sceneTrainees = new Scene();
  private ciel: ShaderMaterial;
  private copie: ShaderMaterial;
  private trainees: ReturnType<typeof creerTrainees>;
  private embleme: ReturnType<typeof creerEmbleme> | null = null;
  private emblemeDemande = false;
  private etats = new Map<string, Etat>();
  private reperes: Repere[] = [];
  private portrait = false;
  private taille = new Vector2();
  private largeur = 0;
  private hauteur = 0;
  private dpr = 0;
  private palier = 0;
  private duree = 16;
  private mesures = 0;
  private ecoule = 0;
  private echecs = 0;
  private dernier = 0;
  private temps = 40;
  private avance = 0;
  private elan = 0;
  private defilement = 0;
  private calme = 0;
  private souris = new Vector2();
  private regard = new Vector2();
  private courant: Etat | null = null;
  private depart: { etat: Etat; debut: number } | null = null;
  /** Vue demandée par la page (survol d'un métier), et état intermédiaire qui la rejoint en douceur. */
  private visee: string | null = null;
  private suivi: Etat | null = null;
  private boucle = 0;
  private arrete = false;
  private suspendue = false;
  private file: FileImages;
  private observateur: ResizeObserver;
  private tactile = matchMedia("(pointer: coarse)").matches;

  constructor(private options: OptionsUnivers) {
    this.renderer = new WebGLRenderer({
      canvas: options.toile,
      antialias: true,
      alpha: false,
      depth: true,
      stencil: false,
      powerPreference: "high-performance",
    });
    this.renderer.autoClear = false;
    const contexte = this.renderer.getContext();
    this.file = new FileImages(contexte as WebGL2RenderingContext);
    /* Cette première image ne dit rien de la vitesse de l'appareil. */
    void this.file.premiere.then(() => this.reprendreMesure());
    const flottant = !!contexte.getExtension("EXT_color_buffer_float") || !!contexte.getExtension("EXT_color_buffer_half_float");
    this.cible = new WebGLRenderTarget(4, 4, {
      format: RGBAFormat,
      ...(flottant ? { type: HalfFloatType } : {}),
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
    });

    const pas = this.tactile ? 64 : 96;
    this.ciel = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: sommetsCiel,
      fragmentShader: fragmentCiel,
      depthTest: false,
      depthWrite: false,
      defines: { PAS: pas, FINESSE: this.tactile ? "0.105" : "0.075" },
      uniforms: {
        uRes: { value: new Vector2() },
        uTemps: { value: 0 },
        uDistance: { value: 15 },
        uElevation: { value: 0.1 },
        uAzimut: { value: 0 },
        uRoulis: { value: 0 },
        uDecalage: { value: new Vector2() },
        uFocale: { value: 1.5 },
        uDisque: { value: 1 },
        uPassage: { value: 0 },
        uMonde: { value: 0 },
        uTrou: { value: 1 },
        uElan: { value: 0 },
        uBandes: { value: new Vector2(1, 0) },
        uCoupes: { value: new Vector2(1, 0) },
        uEtoiles: { value: 1 },
        uBruit: { value: textureBruit() },
        uFilaments: { value: textureFilaments() },
        uCyan: { value: new Color() },
        uNuit: { value: new Color() },
        uJour: { value: new Color() },
      },
    });
    this.copie = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: sommetsCiel,
      fragmentShader: fragmentCopie,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uImage: { value: this.cible.texture },
        uRes: { value: new Vector2() },
        uGraine: { value: 0 },
      },
    });
    const plan = new PlaneGeometry(2, 2);
    this.sceneCiel.add(new Mesh(plan, this.ciel));
    this.sceneCopie.add(new Mesh(plan, this.copie));
    for (const scene of [this.sceneCiel, this.sceneCopie]) scene.children[0]!.frustumCulled = false;
    this.trainees = creerTrainees(this.tactile ? 130 : 300);
    this.sceneTrainees.add(this.trainees.maillage);

    this.lireCouleurs();
    this.observateur = new ResizeObserver(() => this.dimensionner());
    this.observateur.observe(document.documentElement);
    addEventListener("resize", this.dimensionner);
    if (!this.tactile) addEventListener("pointermove", this.surSouris, { passive: true });
    document.addEventListener("visibilitychange", this.surVisibilite);
    this.defilement = scrollY;
    this.dimensionner();
    if (!options.fige) this.boucle = requestAnimationFrame(this.image);
  }

  /** À rappeler quand le contenu de la page change (nouvelle page, atelier de réglage). */
  actualiser(transition = false) {
    if (transition && this.courant) this.depart = { etat: { ...this.courant }, debut: performance.now() };
    this.visee = this.suivi = null;
    this.defilement = scrollY;
    this.lireCouleurs();
    this.preparerVues();
    if (this.options.fige) this.rendre();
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

  definirVues(vues: Vue[]) {
    this.options.vues = vues;
    this.preparerVues();
    if (this.options.fige) this.rendre();
  }

  /** Tourne la caméra vers une vue sans quitter l'endroit de la page. Sans nom, elle revient. */
  viser(nom: string | null) {
    this.visee = nom && this.etats.has(nom) ? nom : null;
    if (this.visee && !this.suivi && this.courant) this.suivi = { ...this.courant };
    this.calme = 0;
    if (this.options.fige) {
      this.suivi = this.visee ? { ...this.etats.get(this.visee)! } : null;
      this.rendre();
    }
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
    this.cible.dispose();
    this.renderer.dispose();
  }

  private lireCouleurs() {
    const u = this.ciel.uniforms;
    u.uCyan!.value.copy(couleurCss("--cyan", "#5ccfe0"));
    u.uNuit!.value.copy(couleurCss("--nuit", "#05070a"));
    u.uJour!.value.copy(couleurCss("--jour", "#e6ebee"));
    this.trainees.uniforms.uCyan.value.copy(u.uCyan!.value);
    this.trainees.uniforms.uCyanJour.value.copy(couleurCss("--cyan-jour", "#00798c"));
  }

  private preparerVues() {
    this.etats = new Map(this.options.vues.map((v) => [v.nom, etatDe(v, this.portrait)]));
    this.reperes = lireReperes(innerHeight, new Set(this.etats.keys()));
    const utile = this.reperes.some((r) => (this.etats.get(r.vue)?.embleme ?? 0) > 0);
    if (utile && !this.emblemeDemande) {
      this.emblemeDemande = true;
      const creer = () => {
        this.embleme = creerEmbleme(this.renderer, new Color(this.ciel.uniforms.uCyan!.value.getHex()));
        this.renderer.setRenderTarget(null);
        if (this.options.fige) this.rendre();
      };
      if (this.options.fige) creer();
      else setTimeout(creer, 600);
    }
  }

  private dimensionner = () => {
    const l = document.documentElement.clientWidth;
    /* Sur téléphone, la barre d'adresse va et vient : la toile garde la plus grande hauteur. */
    const h = this.options.toile.clientHeight || innerHeight;
    this.portrait = l / h < 0.8;
    const dpr = Math.min(devicePixelRatio || 1, this.tactile ? 1.5 : 1.75);
    /* La page change souvent de hauteur (une question s'ouvre) : on ne touche à la toile que si l'écran change. */
    if (l !== this.largeur || h !== this.hauteur || dpr !== this.dpr) {
      this.largeur = l;
      this.hauteur = h;
      this.dpr = dpr;
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(l, h, false);
      this.renderer.getDrawingBufferSize(this.taille);
      this.reglerFinesse();
    }
    this.preparerVues();
    if (this.options.fige) this.rendre();
  };

  private reglerFinesse() {
    const base = this.options.fige ? 1 : (this.tactile ? 0.8 : 1) / Math.max(1, this.dpr * 0.8);
    const f = Math.min(1, base) * (this.options.fige ? 1 : PALIERS[this.palier]!);
    this.cible.setSize(Math.max(2, Math.round(this.taille.x * f)), Math.max(2, Math.round(this.taille.y * f)));
  }

  private surSouris = (e: PointerEvent) => {
    this.souris.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    this.calme = 0;
  };

  private surVisibilite = () => {
    cancelAnimationFrame(this.boucle);
    if (document.hidden || this.options.fige || this.suspendue) return;
    this.dernier = 0;
    this.boucle = requestAnimationFrame(this.image);
  };

  private image = (maintenant: number) => {
    if (this.arrete) return;
    this.boucle = requestAnimationFrame(this.image);
    if (!this.file.libre(this.duree > 30)) return;
    const ecart = this.dernier ? maintenant - this.dernier : 16;
    /* Au repos, 30 images par seconde suffisent : la batterie dit merci. */
    if (this.calme > 2.5 && ecart < 30) return;
    this.dernier = maintenant;
    const dt = Math.min(0.1, ecart / 1000);
    this.adapter(ecart);
    if (this.arrete) return;

    const y = scrollY;
    const vitesse = (y - this.defilement) / innerHeight / Math.max(dt, 0.008);
    this.defilement = y;
    this.calme = Math.abs(vitesse) > 0.01 || this.depart ? 0 : this.calme + dt;
    const cible = Math.min(1, Math.abs(vitesse) / 3.2);
    this.elan += (cible - this.elan) * (1 - Math.exp(-dt * (cible > this.elan ? 9 : 3.2)));
    this.avance += dt * 0.006 + vitesse * dt * 0.09;
    this.temps += dt;
    this.regard.lerp(this.souris, 1 - Math.exp(-dt * 2.4));
    this.rejoindreVisee(dt);
    this.rendre();
    this.file.ajouter();
  };

  private rejoindreVisee(dt: number) {
    if (!this.suivi) return;
    const but = (this.visee ? this.etats.get(this.visee) : null) ?? etatAu(this.defilement, this.reperes, this.etats);
    if (!but || but.monde !== this.suivi.monde || but.trou !== this.suivi.trou) {
      this.suivi = null;
      return;
    }
    const k = 1 - Math.exp(-dt * 4.2);
    let reste = 0;
    for (const cle of CLES) {
      const ecart = but[cle] - this.suivi[cle];
      this.suivi[cle] += ecart * k;
      reste = Math.max(reste, Math.abs(ecart));
    }
    this.calme = reste > 0.02 ? 0 : this.calme;
    if (!this.visee && reste < 0.002) this.suivi = null;
  }

  private adapter(ecart: number) {
    if (this.calme > 2.5) return;
    this.duree += (Math.min(ecart, 400) - this.duree) * 0.08;
    this.ecoule += ecart;
    this.mesures++;
    /* Un appareil très lent affiche peu d'images : on juge alors au temps passé, pas au nombre d'images. */
    const dernierPalier = PALIERS.length - 1;
    if (this.mesures < 45 && (this.ecoule < 1500 || this.mesures < (this.palier === dernierPalier ? 4 : 2))) return;
    if (this.palier === dernierPalier && this.duree > 45) {
      if (this.duree > 80 || ++this.echecs > 1) return this.options.tropLent?.();
      this.reprendreMesure();
      return;
    }
    this.echecs = 0;
    const lent = this.duree > 23 && this.palier < dernierPalier;
    const rapide = this.duree < 13 && this.palier > 0 && this.mesures > 900;
    if (lent) this.palier = this.duree > 60 ? dernierPalier : this.palier + 1;
    else if (rapide) this.palier--;
    if (lent || rapide) {
      this.reprendreMesure();
      this.reglerFinesse();
    }
  }

  private reprendreMesure() {
    this.mesures = 0;
    this.ecoule = 0;
    this.duree = 16;
  }

  private rendre() {
    let etat = etatAu(this.options.fige ? scrollY : this.defilement, this.reperes, this.etats);
    if (!etat) etat = this.etats.values().next().value ?? null;
    if (!etat) return;
    if (this.suivi) etat = this.suivi;
    let elanTransition = 0;
    if (this.depart) {
      /* Changement de page : la caméra vole de l'ancienne vue à la nouvelle. */
      const t = Math.min(1, (performance.now() - this.depart.debut) / 1300);
      const k = 1 - Math.pow(1 - t, 4);
      elanTransition = Math.sin(Math.PI * Math.min(1, t * 1.15)) * 0.5 * (t < 0.87 ? 1 : 0);
      if (t >= 1) this.depart = null;
      else if (this.depart.etat.monde === etat.monde) etat = melanger(this.depart.etat, etat, k);
    }
    this.courant = etat;

    const u = this.ciel.uniforms;
    const elan = Math.min(1, this.elan + etat.vitesse + elanTransition);
    u.uRes!.value.set(this.cible.width, this.cible.height);
    u.uTemps!.value = this.temps;
    u.uDistance!.value = etat.distance;
    u.uElevation!.value = (etat.elevation - this.regard.y * 1.6) * RAD;
    u.uAzimut!.value = (etat.azimut + this.regard.x * 2.4) * RAD;
    u.uRoulis!.value = etat.roulis * RAD;
    u.uDecalage!.value.set(etat.x, etat.y);
    u.uDisque!.value = etat.disque;
    u.uPassage!.value = etat.passage;
    u.uMonde!.value = etat.monde;
    u.uTrou!.value = etat.trou ? 1 : 0;
    u.uElan!.value = elan;
    /* Avec la vitesse, le champ s'ouvre : les bords filent plus vite que le centre. */
    const focale = 1.5 - 0.35 * elan;
    u.uFocale!.value = focale;
    u.uBandes!.value.set(etat.bandes, etat.bandes_force);
    u.uCoupes!.value.set(etat.coupes, etat.coupes_force);
    u.uEtoiles!.value = etat.etoiles;

    const r = this.renderer;
    r.toneMapping = NoToneMapping;
    r.setRenderTarget(this.cible);
    r.render(this.sceneCiel, this.camera);
    r.setRenderTarget(null);
    r.clear();
    this.copie.uniforms.uRes!.value.copy(this.taille);
    this.copie.uniforms.uGraine!.value = (this.temps * 60) % 97;
    r.render(this.sceneCopie, this.camera);

    const t = this.trainees.uniforms;
    /* À l'intérieur du trou, l'image montre déjà l'autre côté : les traits prennent sa couleur. */
    const dedans = etat.trou && etat.distance < 2.6 && etat.passage > 0.5;
    t.uClair.value = dedans ? 1 - etat.monde : etat.monde;
    t.uRes.value.copy(this.taille);
    t.uDecalage.value.set(etat.x, etat.y);
    t.uAvance.value = this.avance;
    t.uElan.value = elan;
    t.uFocale.value = focale;
    t.uPixel.value = this.dpr;
    t.uForce.value = etat.etoiles;
    r.render(this.sceneTrainees, this.camera);

    if (this.embleme) {
      r.toneMapping = ACESFilmicToneMapping;
      r.toneMappingExposure = 1.05;
      if (this.embleme.placer(etat, this.taille, this.temps, this.regard)) {
        r.clearDepth();
        r.render(this.embleme.scene, this.embleme.camera);
      }
    }
  }
}
