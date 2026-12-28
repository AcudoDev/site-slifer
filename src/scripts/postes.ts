/*
  Le poste d'un cas change avec les étapes sans une ligne de script : data-classes="lu:1 ecarte:3 vu:2-2" pose la classe « lu » à partir
  de l'étape 1, « ecarte » à partir de la 3, et « vu » à la 2 seulement. Servi à la dernière étape, pour rester juste sans script.
*/
export const lireClasses = (regles: string) =>
  regles
    .split(/\s+/)
    .filter(Boolean)
    .map((r) => {
      const [, nom, de, a] = r.match(/^([a-z]+):(\d+)(?:-(\d+))?$/)!;
      return { nom: nom!, de: Number(de), a: a === undefined ? Infinity : Number(a) };
    });

/** Les classes d'un élément à une étape donnée. */
export const classesA = (regles: string, etape: number) =>
  lireClasses(regles)
    .filter((r) => etape >= r.de && etape <= r.a)
    .map((r) => r.nom);
