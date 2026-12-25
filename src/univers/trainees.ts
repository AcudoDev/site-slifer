import {
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  GLSL3,
  Vector2,
} from "three";

/** Poussières et rayons cosmiques : des points au repos, des traits quand on accélère. */
export function creerTrainees(nombre: number) {
  const geometrie = new InstancedBufferGeometry();
  geometrie.setAttribute("position", new Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  geometrie.setIndex([0, 1, 2, 0, 2, 3]);
  const grain = new Float32Array(nombre * 4);
  let graine = 9001;
  const hasard = () => ((graine = (graine * 16807) % 2147483647), graine / 2147483647);
  for (let i = 0; i < nombre; i++) {
    grain[i * 4] = hasard() * Math.PI * 2;
    grain[i * 4 + 1] = 1.6 + 9 * Math.pow(hasard(), 0.8);
    grain[i * 4 + 2] = hasard();
    grain[i * 4 + 3] = hasard();
  }
  geometrie.setAttribute("grain", new InstancedBufferAttribute(grain, 4));
  geometrie.instanceCount = nombre;

  const uniforms = {
    uRes: { value: new Vector2(1, 1) },
    uDecalage: { value: new Vector2() },
    uAvance: { value: 0 },
    uElan: { value: 0 },
    uFocale: { value: 1.5 },
    uClair: { value: 0 },
    uForce: { value: 1 },
    uPixel: { value: 1 },
    uCyan: { value: new Color() },
    uCyanJour: { value: new Color() },
  };
  const matiere = new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      in vec4 grain;
      uniform vec2 uRes; uniform vec2 uDecalage; uniform float uAvance; uniform float uElan; uniform float uPixel; uniform float uFocale;
      out float vLong; out float vCote; out float vForce; out float vTeinte;
      const float FOND = 46.0;
      vec2 projeter(vec3 p) { return p.xy / p.z * uFocale; }
      void main() {
        float z = FOND * (1.0 - fract(grain.z + uAvance * (0.7 + 0.6 * grain.w))) + 0.6;
        float longueur = 0.03 + uElan * (5.0 + 9.0 * grain.w);
        vec3 tete = vec3(cos(grain.x) * grain.y, sin(grain.x) * grain.y, z);
        vec3 queue = tete + vec3(0.0, 0.0, longueur);
        float norme = min(uRes.y, uRes.x * 1.25);
        vec2 a = projeter(tete), b = projeter(queue);
        vec2 sens = b - a;
        float l = length(sens) * norme;
        vec2 u = l > 0.001 ? sens / length(sens) : vec2(1.0, 0.0);
        vec2 n = vec2(-u.y, u.x);
        float demi = uPixel * (0.55 + 0.75 * grain.w * (1.0 - smoothstep(2.0, 20.0, z)));
        vec2 p = mix(a - u * demi / norme, b + u * demi / norme, position.x) + n * position.y * demi / norme;
        p += uDecalage;
        gl_Position = vec4(p * norme / uRes * 2.0, 0.0, 1.0);
        vLong = position.x; vCote = position.y;
        vForce = (1.0 - smoothstep(FOND * 0.45, FOND, z)) * smoothstep(0.6, 3.0, z);
        vTeinte = step(0.86, grain.w);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      in float vLong; in float vCote; in float vForce; in float vTeinte;
      uniform float uClair; uniform float uForce; uniform float uElan; uniform vec3 uCyan; uniform vec3 uCyanJour;
      out vec4 sortie;
      void main() {
        vec3 c = mix(vec3(0.84, 0.90, 0.94), vec3(0.08, 0.11, 0.13), uClair);
        c = mix(c, mix(uCyan, uCyanJour, uClair), vTeinte * smoothstep(0.02, 0.25, uElan));
        float a = (1.0 - vCote * vCote) * mix(1.0, 1.0 - vLong, smoothstep(0.0, 0.1, uElan));
        /* Au repos, côté clair, un grain noir passerait pour une saleté sur l'écran : il n'apparaît qu'avec l'élan. */
        a *= vForce * uForce * (0.30 * (1.0 - uClair) + (0.55 + 0.30 * uClair) * smoothstep(0.03, 0.4, uElan));
        sortie = vec4(c, a);
      }
    `,
  });
  const maillage = new Mesh(geometrie, matiere);
  maillage.frustumCulled = false;
  return { maillage, uniforms };
}
