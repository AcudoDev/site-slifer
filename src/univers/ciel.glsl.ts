/**
 * Le ciel : trou noir de Schwarzschild tracé rayon par rayon, avec son disque,
 * et passage vers l'autre face (le même univers en négatif, fond clair et étoiles noires).
 *
 * Unités : le rayon de l'horizon vaut 1.
 * uMonde = 0 : on est du côté sombre, l'intérieur du trou montre le côté clair.
 * uMonde = 1 : l'inverse.
 */
export const sommetsCiel = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const fragmentCiel = /* glsl */ `
precision highp float;
precision highp int;

uniform vec2 uRes;
uniform float uTemps;
uniform float uDistance;
uniform float uElevation;
uniform float uAzimut;
uniform float uRoulis;
uniform vec2 uDecalage;
uniform float uFocale;
uniform float uDisque;
uniform float uPassage;
uniform float uMonde;
uniform float uTrou;
uniform float uElan;
uniform float uEtoiles;
uniform vec2 uBandes;
uniform vec2 uCoupes;
uniform sampler2D uBruit;
uniform sampler2D uFilaments;
uniform vec3 uCyan;
uniform vec3 uNuit;
uniform vec3 uJour;

out vec4 sortie;

const float RAYON_INT = 2.7;
const float RAYON_EXT = 11.0;
const float B_CRIT = 2.598;

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

float bruit3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 uv = (i.xy + vec2(37.0, 17.0) * i.z) + f.xy;
  vec2 rg = textureLod(uBruit, (uv + 0.5) / 256.0, 0.0).yx;
  vec2 uv2 = (i.xy + vec2(37.0, 17.0) * (i.z + 1.0)) + f.xy;
  vec2 rg2 = textureLod(uBruit, (uv2 + 0.5) / 256.0, 0.0).yx;
  return mix(rg.x, rg2.x, f.z);
}

float fbm(vec3 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * bruit3(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return v;
}

/* Une couche d'étoiles. "axe" est la direction du mouvement : avec la vitesse, elles s'étirent. */
float etoiles(vec3 d, vec3 axe, float echelle, float densite, float taille, float pixel, float elan) {
  vec3 q = d * echelle;
  vec3 c = floor(q);
  vec3 h = hash33(c);
  if (h.x > densite) return 0.0;
  vec3 s = c + 0.3 + 0.4 * hash33(c + 19.7);
  if (abs(length(s) - echelle) > 0.42) return 0.0;
  vec3 e = q - normalize(s) * echelle;
  vec3 sens = normalize(d - axe * dot(d, axe) + 1e-5);
  float long_ = dot(e, sens);
  float lat = length(e - sens * long_);
  long_ /= 1.0 + elan * 9.0;
  float r = max(taille * (0.55 + 0.9 * h.y * h.y), pixel * echelle * 0.75);
  float attenuation = min(1.0, taille / r);
  float dist = length(vec2(long_, lat));
  float bord = 1.0 - smoothstep(0.22, 0.34, length(e));
  return exp(-dist * dist / (r * r)) * mix(0.25, 1.0, h.z * h.z) * attenuation * bord / (1.0 + elan * 0.8);
}

/* Près du bord de l'ombre, le ciel entier est comprimé sur quelques pixels : on y éteint les étoiles. */
float nettete = 1.0;

vec3 cielSombre(vec3 d, vec3 axe, float pixel) {
  vec3 c = uNuit;
  /* Pas de pow() ici : le nombre peut être négatif, et les puces de téléphone rendraient alors un ciel noir. */
  float ecart = dot(d, normalize(vec3(0.35, 0.86, 0.38)));
  float bande = exp(-ecart * ecart * 7.0);
  float nuee = fbm(d * 2.6 + 3.1);
  float fil = fbm(d * 7.0 + nuee * 2.0);
  c += vec3(0.40, 0.46, 0.50) * bande * smoothstep(0.38, 0.85, nuee) * (0.35 + 0.65 * fil) * 0.16;
  float e = etoiles(d, axe, 26.0, 0.20, 0.030, pixel, uElan) * 1.15;
  e += etoiles(d.zxy, axe.zxy, 58.0, 0.24, 0.045, pixel, uElan) * 0.62;
  e += etoiles(d.yzx, axe.yzx, 120.0, 0.16 + 0.3 * bande, 0.07, pixel, uElan * 0.6) * 0.38;
  return c + vec3(0.88, 0.94, 0.97) * e * uEtoiles * nettete;
}

vec3 cielClair(vec3 d, vec3 axe, float pixel) {
  float nuee = fbm(d * 1.9 + 8.4);
  float fil = fbm(d * 6.5 + nuee * 2.4);
  vec3 c = uJour * (1.0 - 0.055 * smoothstep(0.3, 0.8, nuee) - 0.035 * fil * smoothstep(0.42, 0.72, nuee));
  c += 0.035 * (d.y);
  float e = etoiles(d, axe, 24.0, 0.17, 0.030, pixel, uElan) * 0.92;
  e += etoiles(d.zxy, axe.zxy, 54.0, 0.20, 0.046, pixel, uElan) * 0.50;
  e += etoiles(d.yzx, axe.yzx, 110.0, 0.16, 0.07, pixel, uElan * 0.6) * 0.26;
  /* Les étoiles noires n'apparaissent qu'avec l'élan : au repos, la page reste nette. */
  return mix(c, vec3(0.045, 0.06, 0.075), clamp(e * uEtoiles * nettete * smoothstep(0.04, 0.35, uElan), 0.0, 0.94));
}

float filaments(float r, float a, float decalage, float lod) {
  vec2 n = textureLod(uFilaments, vec2(a / 6.2831853, r / RAYON_EXT + decalage), lod).rg;
  return mix(n.x, n.y, 0.35);
}

/* Densité et teinte du disque au point p, vu par un rayon de direction v. */
vec4 disque(vec3 p, vec3 v, float lod) {
  float r = length(p.xz);
  if (r < RAYON_INT || r > RAYON_EXT) return vec4(0.0);
  float a = atan(p.z, p.x);
  float omega = 2.4 / pow(r, 1.5);
  const float CYCLE = 24.0;
  float t1 = fract(uTemps / CYCLE), t2 = fract(t1 + 0.5);
  float melange = abs(2.0 * t1 - 1.0);
  float n = mix(
    filaments(r, a - omega * t1 * CYCLE, 0.13, lod),
    filaments(r, a - omega * t2 * CYCLE, 0.57, lod),
    melange);
  n = smoothstep(0.30, 0.70, n);

  float s = (r - RAYON_INT) / (RAYON_EXT - RAYON_INT);
  float profil = smoothstep(0.0, 0.05, s) * pow(1.0 - s, 1.7);
  float densite = profil * (0.16 + 1.25 * n * n);

  /* Matière propre à un métier : anneaux séparés et coupes régulières. Trop fines pour l'écran, elles s'effacent. */
  float fin = clamp(1.6 - lod * 0.22, 0.0, 1.0);
  float anneau = abs(fract(pow(s, 0.8) * uBandes.x + 0.5) - 0.5) * 2.0;
  densite *= mix(1.0, 0.04 + 1.1 * smoothstep(0.16, 0.34, anneau), uBandes.y * fin);
  float part = abs(fract((a - uTemps * 0.03) / 6.2831853 * floor(uCoupes.x + 0.5)) - 0.5) * 2.0;
  densite *= mix(1.0, 0.04 + 1.05 * smoothstep(0.0, 0.10, 1.0 - part), uCoupes.y * fin);

  /* Effet Doppler : la matière qui vient vers nous est plus vive et tire vers le cyan. */
  vec3 sens = normalize(vec3(-p.z, 0.0, p.x));
  float beta = sqrt(0.5 / max(r - 1.0, 0.6));
  float g = sqrt(1.0 - beta * beta) / (1.0 + beta * dot(sens, v));
  g *= sqrt(max(1.0 - 1.0 / r, 0.05)) * 1.12;
  float vif = pow(g, 2.3);
  float chaleur = 0.55 + 2.4 * exp(-(r - RAYON_INT) * 0.85);
  vec3 argent = mix(vec3(0.62, 0.68, 0.72), vec3(1.0, 1.0, 1.0), exp(-(r - RAYON_INT) * 0.5));
  float versNous = smoothstep(1.0, 1.55, g);
  vec3 teinte = mix(argent, uCyan * 1.15, versNous * 0.82);
  float eloigne = 1.0 - smoothstep(0.5, 0.95, g);
  teinte = mix(teinte, vec3(0.47, 0.51, 0.545), eloigne * 0.7);
  return vec4(teinte * vif * chaleur, clamp(densite * 1.5, 0.0, 1.0));
}

vec3 tourner(vec3 v, vec3 axe, float a) {
  return v * cos(a) + cross(axe, v) * sin(a) + axe * dot(axe, v) * (1.0 - cos(a));
}

void main() {
  float norme = min(uRes.y, uRes.x * 1.25);
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / norme - uDecalage;
  float pixel = 1.0 / (norme * uFocale);

  float ce = cos(uElevation), se = sin(uElevation);
  vec3 oeil = uDistance * vec3(ce * sin(uAzimut), se, ce * cos(uAzimut));
  vec3 avant = -normalize(oeil);
  vec3 droite = normalize(cross(avant, vec3(0.0, 1.0, 0.0)));
  vec3 haut = cross(droite, avant);
  float cr = cos(uRoulis), sr = sin(uRoulis);
  vec2 q = vec2(cr * uv.x + sr * uv.y, -sr * uv.x + cr * uv.y);
  vec3 dir = normalize(avant * uFocale + droite * q.x + haut * q.y);

  vec3 couleur;

  if (uTrou < 0.5) {
    couleur = uMonde < 0.5 ? cielSombre(dir, avant, pixel) : cielClair(dir, avant, pixel);
  } else {
    vec3 p = oeil, v = dir;
    float pdv = dot(p, v);
    float b2 = dot(p, p) - pdv * pdv;
    float b = sqrt(max(b2, 0.0));
    vec3 lumiere = vec3(0.0);
    float trans = 1.0;
    float halo = 0.0;
    bool capture = false;
    int traversees = 0;
    const float SPHERE = 14.0;
    bool marche = true;

    /* Loin du trou, l'espace est presque plat : on saute directement à la zone utile. */
    if (uDistance > SPHERE) {
      float disc = SPHERE * SPHERE - b2;
      if (disc < 0.0 || pdv > 0.0) {
        marche = false;
        vec3 versTrou = -normalize(p - v * pdv);
        v = normalize(v + versTrou * (pdv < 0.0 ? 2.0 / b : 0.0));
      } else {
        p += v * (-pdv - sqrt(disc));
      }
    }

    if (marche) {
      vec3 h = cross(p, v);
      float h2 = dot(h, h);
      for (int i = 0; i < PAS; i++) {
        float r2 = dot(p, p);
        float r = sqrt(r2);
        if (r < 1.02) { capture = true; break; }
        if (r > SPHERE + 0.5 && dot(p, v) > 0.0) break;
        float ds = r * FINESSE;
        vec3 acc = -1.5 * h2 * p / (r2 * r2 * r);
        vec3 vm = v + acc * ds * 0.5;
        vec3 pn = p + vm * ds;
        float rn2 = dot(pn, pn);
        vec3 accn = -1.5 * h2 * pn / (rn2 * rn2 * sqrt(rn2));
        v = vm + accn * ds * 0.5;

        if (p.y * pn.y < 0.0 && uDisque > 0.001) {
          float t = p.y / (p.y - pn.y);
          vec3 c = mix(p, pn, t);
          float lod = log2(max(length(c - oeil) * pixel * 34.0, 1.0));
          vec4 m = disque(c, normalize(v), lod);
          /* Les images d'ordre supérieur sont plus fines qu'un pixel : on les éteint. */
          float alpha = m.a * uDisque * (traversees < 2 ? 1.0 : traversees == 2 ? 0.45 : 0.0);
          traversees++;
          lumiere += trans * alpha * m.rgb;
          trans *= 1.0 - alpha;
        }
        halo += ds * exp(-r * 0.55) * 0.016;
        p = pn;
      }
      v = normalize(v);
      if (!capture && dot(p, p) < 2.4) capture = true;
    }

    vec3 fond;
    if (capture) {
      /* À l'intérieur de l'ombre : l'autre face, vue comme à travers une lentille. */
      float bb = clamp(b / B_CRIT, 0.0, 0.999);
      vec3 axe = normalize(cross(avant, dir) + 1e-6);
      vec3 vu = tourner(dir, axe, 0.50 * tan(1.46 * bb * bb));
      float iris = smoothstep(bb - 0.02, bb + 0.02, uPassage * 1.06 - 0.03);
      vec3 autre = uMonde < 0.5 ? cielClair(vu, avant, pixel) : cielSombre(vu, avant, pixel);
      float relief = uMonde < 0.5 ? 1.0 - 0.72 * pow(bb, 9.0) : 1.0;
      vec3 vide = uMonde < 0.5 ? vec3(0.0) : vec3(0.02, 0.027, 0.035);
      fond = mix(vide, autre * relief, iris);
      float lisere = (1.0 - smoothstep(0.0, 0.03, abs(uPassage * 1.06 - 0.03 - bb))) * smoothstep(0.02, 0.08, uPassage) * (1.0 - smoothstep(0.80, 0.97, bb));
      fond = mix(fond, mix(vec3(1.0), uCyan, 0.6), lisere * 0.8);
    } else {
      if (uTrou > 0.5) nettete = smoothstep(1.01, 1.16, b / B_CRIT);
      fond = uMonde < 0.5 ? cielSombre(v, avant, pixel) : cielClair(v, avant, pixel);
    }

    if (uMonde < 0.5) {
      vec3 l = lumiere + vec3(0.62, 0.74, 0.80) * halo * uDisque * (capture ? 0.0 : 1.0);
      l = 1.0 - exp(-l * 1.35);
      couleur = fond * trans + l;
    } else {
      /* Côté clair, le disque devient de l'encre : c'est le négatif de la même image. */
      float encre = 1.0 - trans;
      float lum = dot(lumiere, vec3(0.3, 0.5, 0.2));
      vec3 graphite = mix(vec3(0.20, 0.235, 0.265), vec3(0.03, 0.045, 0.055), clamp(lum * 0.55, 0.0, 1.0));
      couleur = mix(fond, graphite, clamp(encre * 1.15, 0.0, 1.0));
    }
  }

  sortie = vec4(couleur, 1.0);
}
`;

/** Recopie le ciel à l'écran, avec un très léger grain qui évite les paliers dans les dégradés. */
export const fragmentCopie = /* glsl */ `
precision highp float;
uniform sampler2D uImage;
uniform vec2 uRes;
uniform float uGraine;
out vec4 sortie;
float h(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture(uImage, uv).rgb;
  float g = h(gl_FragCoord.xy + uGraine) + h(gl_FragCoord.xy + uGraine + 71.0) - 1.0;
  c += g / 255.0 * 1.6;
  sortie = vec4(c, 1.0);
}
`;
