import { Color, Matrix4, MeshDepthMaterial, MeshStandardMaterial, RGBADepthPacking, ShaderMaterial, Vector2, type Side, type Texture } from "three";

/* Plan de l'usine, en mètres. On avance vers les z négatifs : s = -z. */
/** Écart entre deux portiques d'éclairage. */
export const PAS = 4.8;
/** Écart entre deux lignes. Il y en a cinq, une par métier. */
export const VOIE = 7;
/** Fin du hall sombre, puis fin du hall clair. */
export const PORTE_1 = 12.5 * PAS;
export const PORTE_2 = 33.5 * PAS;
/** La seule lampe allumée après la seconde porte : la place qui attend. */
export const QUAI = 36 * PAS;
export const EMBLEME = 23.5 * PAS;

export const partages = {
  uTemps: { value: 0 },
  /** Part des lampes allumées dans le hall sombre, de 0 à 1. */
  uAllumage: { value: 1 },
  /** Dernier portique allumé : l'allumage court le long de la ligne. */
  uFront: { value: 999 },
  uVoie: { value: 0 },
  /** Ligne mise en lumière, et à quel point les autres s'effacent (de 0 à 1). */
  uFoyer: { value: new Vector2(0, 0) },
  /** 1 pendant le calcul du reflet : les lampes y sont plus fortes qu'à l'œil, où trop de lumière créerait des bords en escalier. */
  uMiroir: { value: 0 },
  uBrume: { value: 0.016 },
  uNuit: { value: new Color() },
  uJour: { value: new Color() },
  uCyan: { value: new Color() },
  uCyanJour: { value: new Color() },
};

const n = (v: number) => v.toFixed(3);
export const commun = /* glsl */ `
  uniform float uTemps; uniform float uAllumage; uniform float uFront; uniform float uVoie; uniform float uBrume; uniform vec2 uFoyer; uniform float uMiroir;
  uniform vec3 uNuit; uniform vec3 uJour; uniform vec3 uCyan; uniform vec3 uCyanJour;
  /* pow() d'un nombre négatif n'a pas de résultat sur les puces de téléphone : l'objet s'affiche en noir, cerné d'un halo. */
  float carre(float x) { return x * x; }
  float hasard(float a) { return fract(sin(a * 91.345) * 47453.545); }
  /* 1 dans le hall clair, 0 dans les deux halls sombres. */
  float jourDe(float s) { return step(${n(PORTE_1)}, s) * step(s, ${n(PORTE_2)}); }
  float ligneDe(float x) { return clamp(floor(x / ${n(VOIE)} + 0.5), -2.0, 2.0); }
  /* 1 sur la ligne mise en lumière, moins sur les autres. */
  float foyerDe(float l) { float loin = l - uFoyer.x; return mix(1.0, exp(-loin * loin * 2.6), uFoyer.y); }
  float lampe(float k, float l) {
    float s = k * ${n(PAS)};
    if (s > ${n(PORTE_2)}) return abs(s - ${n(QUAI)}) < 0.1 && abs(l - uVoie) < 0.5 ? 1.15 : 0.0;
    float seuil = hasard(k * 3.17 + l * 17.7);
    return foyerDe(l) * smoothstep(seuil - 0.1, seuil + 0.1, uAllumage * 1.24 - 0.12) * smoothstep(0.0, 1.0, uFront - k);
  }
  /* Lumière reçue dans le noir : une flaque sous chaque portique, et le jour qui passe par la porte. */
  float eclairage(vec3 p) {
    float s = -p.z, u = s / ${n(PAS)}, k = floor(u), l = ligneDe(p.x);
    float dx = p.x - l * ${n(VOIE)}, total = 0.0;
    for (int i = 0; i < 2; i++) {
      float ds = (u - k - float(i)) * ${n(PAS)};
      float d = dx * dx * 0.34 + ds * ds * 0.46;
      total += lampe(k + float(i), l) / (1.0 + d * d * 0.9);
    }
    float avant = max(0.0, ${n(PORTE_1)} - s);
    total += 1.3 * foyerDe(l) * exp(-p.y * p.y * 0.12) * step(s, ${n(PORTE_1)}) * exp(-avant * 0.24) * (1.0 - smoothstep(1.1, 2.4 + avant * 0.12, abs(dx)));
    return 0.02 + 1.12 * total;
  }
  vec3 embrumer(vec3 c, float distance, float jour) {
    float b = 1.0 - exp(-carre(distance * uBrume));
    return mix(c, mix(uNuit, uJour, jour), b);
  }
`;

export const lieuSommet = /* glsl */ `
  vec4 lieu = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    lieu = instanceMatrix * lieu;
  #endif
  vMonde = (modelMatrix * lieu).xyz;
`;

interface Matiere {
  /** Teintes [hall sombre, hall clair] pour chaque sorte de pièce : coque, articulation, liseré. */
  teintes: [string, string][];
  metal?: [number, number];
  rugosite?: number;
  reflets?: number;
  carte?: Texture;
  face?: Side;
  /** Les feuilles se redressent : déplacement calculé à partir du désordre. */
  feuilles?: boolean;
  /** Liseré de lumière sur les bords, dans le noir. */
  contour?: number;
  /** Le trait de lecture du portique passe sur ces objets. */
  lu?: boolean;
  /** Code ajouté juste avant la brume. */
  fin?: string;
  entete?: string;
  uniformes?: Record<string, { value: unknown }>;
}

const sommetsFeuilles = /* glsl */ `
  attribute vec3 aPivot; attribute vec3 aVrac; attribute float iDesordre;
  vec3 redresser(vec3 q) {
    float a = aPivot.z * iDesordre, c = cos(a), s = sin(a);
    vec2 r = q.xz - aPivot.xy;
    q.xz = vec2(c * r.x - s * r.y, s * r.x + c * r.y) + aPivot.xy + aVrac.xz * iDesordre;
    q.y += aVrac.y * iDesordre;
    return q;
  }
`;

/** Une même matière connaît les deux halls : elle change de teinte à la porte, à l'endroit exact. */
export function matiere(o: Matiere) {
  const m = new MeshStandardMaterial({
    color: 0xffffff,
    metalness: 1,
    roughness: o.rugosite ?? 0.4,
    envMapIntensity: o.reflets ?? 1,
    map: o.carte ?? null,
    ...(o.face === undefined ? {} : { side: o.face }),
  });
  const [metalNuit, metalJour] = o.metal ?? [0, 0];
  const teintes = [...o.teintes, ...o.teintes, ...o.teintes].slice(0, 3).flatMap((t) => t.map((c) => new Color(c)));
  m.onBeforeCompile = (p) => {
    Object.assign(p.uniforms, partages, o.uniformes, { uTeintes: { value: teintes } });
    p.vertexShader = p.vertexShader
      .replace(
        "void main() {",
        `attribute float aPiece; varying float vPiece; varying vec3 vMonde;\n${o.feuilles ? sommetsFeuilles : ""}\nvoid main() {\n  vPiece = aPiece;`,
      )
      .replace("#include <begin_vertex>", o.feuilles ? "vec3 transformed = redresser(position);" : "#include <begin_vertex>")
      .replace("#include <fog_vertex>", lieuSommet);
    p.fragmentShader = p.fragmentShader
      .replace("void main() {", `varying float vPiece; varying vec3 vMonde; uniform vec3 uTeintes[6];\n${commun}\n${o.entete ?? ""}\nvoid main() {`)
      .replace(
        "#include <color_fragment>",
        `float jour = jourDe(-vMonde.z);
         int sorte = int(vPiece + 0.5);
         diffuseColor.rgb *= mix(uTeintes[sorte * 2], uTeintes[sorte * 2 + 1], jour);`,
      )
      .replace("#include <metalnessmap_fragment>", `float metalnessFactor = mix(${n(metalNuit)}, ${n(metalJour)}, jour);`)
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
         float recu = mix(eclairage(vMonde), 1.0, jour);
         reflectedLight.directDiffuse *= recu; reflectedLight.directSpecular *= recu;
         reflectedLight.indirectDiffuse *= recu;
         /* Hall clair : lumière égale partout, un peu plus forte venant du haut, pour que les blancs gardent leur relief. */
         vec3 debout = inverseTransformDirection(normal, viewMatrix);
         reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, material.diffuseColor * (0.5 + 0.1 * debout.y), jour);
         reflectedLight.directDiffuse *= mix(1.0, 0.72, jour);
         reflectedLight.indirectSpecular *= mix(recu, 1.0, 0.12);`,
      )
      .replace(
        "#include <opaque_fragment>",
        `${o.carte ? "outgoingLight = min(outgoingLight, vec3(1.08));" : ""}
         ${o.fin ?? ""}
         ${o.contour ? `outgoingLight += diffuseColor.rgb * (1.0 - jour) * recu * ${n(o.contour)} * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.2);` : ""}
         ${
           o.lu
             ? `float trait = (-vMonde.z - ${n(PORTE_1 - 0.9)}) / 0.014;
                outgoingLight += uCyan * 2.6 * exp(-trait * trait) + uCyan * 0.22 * exp(-abs(trait) * 0.06);`
             : ""
         }
         outgoingLight = embrumer(outgoingLight, length(vViewPosition), jour);
         #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => JSON.stringify([o.contour, o.metal, o.feuilles, o.lu, o.fin, o.entete]);
  return m;
}

/** Ombre portée des feuilles : même redressement que la matière. */
export function ombreFeuilles() {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  m.onBeforeCompile = (p) => {
    p.vertexShader = p.vertexShader
      .replace("void main() {", `${sommetsFeuilles}\nvoid main() {`)
      .replace("#include <begin_vertex>", "vec3 transformed = redresser(position);");
  };
  return m;
}

/** Le sol : dalles, bande de guidage graduée, et reflet flou de tout ce qui passe au-dessus. */
export function matiereSol(reflet: Texture, projection: Matrix4) {
  return matiere({
    teintes: [["#14181c", "#dfe5e8"]],
    metal: [0.25, 0],
    rugosite: 0.62,
    reflets: 0.0,
    uniformes: { uReflet: { value: reflet }, uProjection: { value: projection }, uPixel: { value: new Vector2(1, 1) } },
    entete: /* glsl */ `
      uniform sampler2D uReflet; uniform mat4 uProjection;
      /* Trait fin répété tous les « pas » mètres, net de près, qui s'efface au loin sans scintiller. */
      float trait(float v, float pas, float demi) {
        float w = fwidth(v), ecart = (0.5 - abs(fract(v / pas) - 0.5)) * pas;
        return (1.0 - smoothstep(demi, demi + w * 1.3, ecart)) * min(1.0, demi * 2.0 / max(w, 1e-5));
      }
    `,
    fin: /* glsl */ `
      {
        float l = ligneDe(vMonde.x), dx = vMonde.x - l * ${n(VOIE)};
        float joint = max(trait(vMonde.x + 0.875, 1.75, 0.005), trait(vMonde.z, 2.4, 0.005));
        float bande = 1.0 - smoothstep(0.84, 0.845, abs(dx));
        float graduation = trait(vMonde.z, 0.24, 0.006) * step(0.75, abs(dx)) * bande;
        outgoingLight *= 1.0 - joint * mix(0.75, 0.16, jour);
        outgoingLight *= 1.0 - bande * mix(0.35, 0.05, jour);
        outgoingLight += graduation * mix(vec3(0.16, 0.18, 0.19) * recu, vec3(-0.22), jour);
        vec4 r = uProjection * vec4(vMonde, 1.0);
        vec2 uv = r.xy / r.w;
        float vue = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
        float rasant = pow(1.0 - vue, 3.0);
        vec3 image = vec3(0.0);
        for (int i = -4; i <= 4; i++) image += texture2D(uReflet, uv + vec2(0.0, float(i) * 0.0105)).rgb * exp(-float(i * i) * 0.14);
        image /= 4.64;
        float force = mix(mix(0.16, 0.78, rasant) * (1.0 - bande * 0.25), mix(0.05, 0.42, rasant), jour) * (1.0 - joint * 0.6);
        outgoingLight = mix(outgoingLight, image, jour * force) + (1.0 - jour) * image * force;
      }
    `,
  });
}

/** Lampes des portiques : blanches, un peu chaudes de rien, jamais colorées. */
export function matiereLampe() {
  return new ShaderMaterial({
    uniforms: partages,
    vertexShader: /* glsl */ `varying vec3 vMonde; varying float vDistance; void main() { vec3 transformed = position; ${lieuSommet} vec4 v = viewMatrix * vec4(vMonde, 1.0); vDistance = length(v.xyz); gl_Position = projectionMatrix * v; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vMonde; varying float vDistance; ${commun}
      void main() {
        float s = -vMonde.z, jour = jourDe(s);
        float force = mix(lampe(floor(s / ${n(PAS)} + 0.5), ligneDe(vMonde.x)) * mix(2.0, 6.5, uMiroir), 1.1, jour);
        vec3 c = vec3(0.95, 0.985, 1.0) * force + vec3(0.02);
        gl_FragColor = vec4(embrumer(c, vDistance * 0.8, jour), 1.0);
      }`,
  });
}
