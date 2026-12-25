import {
  BackSide,
  BoxGeometry,
  Color,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  Shape,
  Path,
  Vector2,
  Vector3,
  type WebGLRenderer,
} from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import trace from "../assets/embleme.json";

/** Points du tracé sans doublons : deux points confondus suffisent à trouer la face avant. */
function nettoyer(points: Vector2[]) {
  const nets = points.filter((p, i) => i === 0 || p.distanceTo(points[i - 1]!) > 0.12);
  while (nets.length > 3 && nets[0]!.distanceTo(nets[nets.length - 1]!) < 0.12) nets.pop();
  return nets;
}

/** Studio photo miniature : ce sont ces panneaux que le métal reflète. */
function studio(cyan: Color) {
  const scene = new Scene();
  const mur = new Mesh(
    new SphereGeometry(20, 32, 16),
    new MeshBasicMaterial({ color: new Color(0.16, 0.18, 0.2), side: BackSide }),
  );
  scene.add(mur);
  const panneau = (couleur: Color, x: number, y: number, z: number, l: number, h: number) => {
    const m = new Mesh(new BoxGeometry(l, h, 0.1), new MeshBasicMaterial({ color: couleur }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  panneau(new Color(9, 9.4, 9.8), 0, 11, 5, 14, 3.2);
  panneau(new Color(4.5, 4.8, 5), -12, 2, 4, 2.2, 14);
  panneau(new Color(2.4, 2.6, 2.8), 12, -1, 2, 5, 9);
  panneau(new Color(1.6, 1.7, 1.8), 0, -11, 6, 16, 4);
  panneau(cyan.clone().multiplyScalar(5), 10, 7, 9, 0.7, 10);
  panneau(new Color(0.3, 0.33, 0.36), 0, 0, 14, 9, 5);
  return scene;
}

/**
 * Une face plane ne reflète qu'un seul point du studio et paraît mate. On ajoute donc ce que l'œil attend du métal :
 * de larges reflets fixes, continus d'un segment à l'autre, et un éclat qui balaie l'emblème une fois assemblé.
 */
function polir(matiere: MeshPhysicalMaterial, place: Vector3, eclat: { value: number }) {
  matiere.onBeforeCompile = (s) => {
    s.uniforms.uPlace = { value: place };
    s.uniforms.uEclat = eclat;
    s.vertexShader = s.vertexShader
      .replace("void main() {", "uniform vec3 uPlace; varying vec3 vLieu;\nvoid main() {\n  vLieu = position + uPlace;");
    s.fragmentShader = s.fragmentShader
      .replace("void main() {", "uniform float uEclat; varying vec3 vLieu;\nvoid main() {")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float biais = vLieu.y + vLieu.x * 0.55;
        diffuseColor.rgb *= 0.7 + 1.5 * smoothstep(0.1, 0.95, 0.5 + 0.5 * sin(biais * 9.5 + 0.9)) + 0.25 * sin(biais * 23.0);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float ecart = (biais - uEclat) * 9.0;
        totalEmissiveRadiance += vec3(1.15, 1.2, 1.22) * exp(-ecart * ecart);`,
      );
  };
}

export function creerEmbleme(renderer: WebGLRenderer, cyan: Color) {
  const scene = new Scene();
  const camera = new PerspectiveCamera(28, 1, 0.1, 100);
  camera.position.z = 10;
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio(cyan), 0.035).texture;
  pmrem.dispose();

  const racine = new Group();
  scene.add(racine);
  const lecteur = new SVGLoader();
  const echelle = 1 / 100;
  const ordre = trace.segments.map((_, i) => i).reverse(); // de la queue vers la tête
  const eclat = { value: -2 };
  const pieces = ordre.map((index, rang) => {
    const { paths } = lecteur.parse(
      `<svg xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="${trace.segments[index]}"/></svg>`,
    );
    const formes = paths.flatMap((chemin) => chemin.toShapes()).map((brute) => {
      const { shape, holes } = brute.extractPoints(8);
      const forme = new Shape(nettoyer(shape));
      forme.holes.push(...holes.map((trou) => new Path(nettoyer(trou))));
      return forme;
    });
    const geometrie = new ExtrudeGeometry(formes, {
      depth: 5.5,
      bevelEnabled: true,
      bevelThickness: 1.1,
      bevelSize: 0.75,
      bevelOffset: -0.75,
      bevelSegments: 3,
      curveSegments: 14,
    });
    const [cx, cy] = trace.centres[index] as [number, number];
    geometrie.translate(-cx, -cy, -2.75);
    geometrie.scale(echelle, -echelle, echelle);
    /* Le retournement vertical inverse l'orientation des faces : on la rétablit. */
    for (const attribut of Object.values(geometrie.attributes)) {
      const t = attribut.itemSize;
      const d = attribut.array as Float32Array;
      for (let i = 0; i < attribut.count; i += 3) {
        for (let k = 0; k < t; k++) {
          const a = d[i * t + k]!;
          d[i * t + k] = d[(i + 2) * t + k]!;
          d[(i + 2) * t + k] = a;
        }
      }
    }
    const lissee = toCreasedNormals(geometrie, 0.33);
    const matiere = new MeshPhysicalMaterial({
      color: new Color(0.74, 0.78, 0.81),
      metalness: 1,
      roughness: 0.24,
      clearcoat: 0.6,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.5,
      emissive: cyan.clone(),
      emissiveIntensity: 0,
    });
    const maillage = new Mesh(lissee, matiere);
    racine.add(maillage);
    const place = new Vector3((cx - trace.largeur / 2) * echelle, (50 - cy) * echelle, 0);
    polir(matiere, place, eclat);
    const angle = rang * 2.399;
    /* Les pièces arrivent par la droite : à gauche, il y a le texte. */
    const depart = new Vector3(2.5 + Math.cos(angle) * 0.5, Math.sin(angle) * 0.7, 6.2 + (rang % 3) * 0.5);
    return { maillage, matiere, place, depart, rang };
  });

  const n = pieces.length;
  function placer(etat: {
    embleme: number;
    embleme_x: number;
    embleme_y: number;
    embleme_taille: number;
    embleme_angle: number;
  }, res: { x: number; y: number }, temps: number, parallaxe: { x: number; y: number }) {
    scene.visible = etat.embleme > 0.002;
    if (!scene.visible) return false;
    const aspect = res.x / res.y;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const hauteur = 2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
    const norme = Math.min(res.y, res.x * 1.25) / res.y;
    racine.position.set(etat.embleme_x * hauteur * norme, etat.embleme_y * hauteur, 0);
    racine.scale.setScalar(etat.embleme_taille * hauteur * norme);
    racine.rotation.set(
      0.05 + parallaxe.y * 0.12,
      (etat.embleme_angle * Math.PI) / 180 + parallaxe.x * 0.22 + Math.sin(temps * 0.35) * 0.05,
      0,
    );
    eclat.value = etat.embleme > 0.98 ? -1.4 + ((temps % 7) / 7) * 7 : -2;
    const chevauchement = 2.2;
    const avance = etat.embleme * (n + chevauchement - 1);
    for (const p of pieces) {
      const t = Math.min(1, Math.max(0, (avance - p.rang) / chevauchement));
      const e = 1 - Math.pow(1 - t, 4);
      p.maillage.visible = t > 0.001;
      p.maillage.position.lerpVectors(p.depart, p.place, e);
      p.maillage.rotation.set((1 - e) * 1.6, (1 - e) * -2.1, (1 - e) * 1.1);
      /* Le cyan accompagne ce qui bouge, puis s'éteint quand la pièce est en place. */
      p.matiere.emissiveIntensity = t < 1 ? 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.02)) : 0;
    }
    return true;
  }

  return { scene, camera, placer, racine, pieces, eclat };
}
