import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

/** Chaque fichier de contenu est vérifié à la construction : un champ oublié bloque la mise en ligne et dit lequel. */
const fichier = (nom: string) => glob({ pattern: `${nom}.yml`, base: "./src/content/site" });

const seo = z.object({ titre: z.string(), description: z.string().max(170) });
const etapeHistoire = z.object({ moment: z.string(), fait: z.string(), humain: z.boolean().optional() });
const face = z.object({ titre: z.string(), etapes: z.array(etapeHistoire).min(2).max(5) });
const histoire = z.object({ lent: face, bascule: z.string(), rapide: face });
/** Le document qui attend, traverse, puis ressort traité. */
const temoin = z.object({
  brut: z.string(),
  propre: z.string(),
  titre: z.string(),
  lignes: z
    .array(z.object({ texte: z.string(), valeur: z.string().optional(), vide: z.boolean().optional(), signe: z.boolean().optional() }))
    .max(6),
});
const question = z.object({ question: z.string(), reponse: z.string() });
const curseur = z.object({
  libelle: z.string(),
  min: z.number(),
  max: z.number(),
  pas: z.number(),
  depart: z.number(),
});
const tarif = z.object({
  libelle: z.string(),
  avant: z.string(),
  montant: z.number(),
  unite: z.string(),
  condition: z.string(),
  contenu: z.array(z.string()),
});

export const collections = {
  commun: defineCollection({
    loader: fichier("commun"),
    schema: z.object({
      menu: z.array(z.object({ texte: z.string(), lien: z.string() })),
      metiers: z.object({ menu: z.string(), changer: z.string(), autre: z.string() }),
      bouton: z.string(),
      bouton_note: z.string(),
      demo: z.object({ lien: z.string(), texte: z.string(), mention: z.string(), suite: z.string() }),
      gains: z.object({ lien: z.string() }),
      methode: z.object({
        titre: z.string(),
        etapes: z.array(z.object({ titre: z.string(), texte: z.string() })),
      }),
      estimateur: z.object({
        titre: z.string(),
        texte: z.string(),
        semaines_par_an: z.number(),
        heures_par_semaine: z.number(),
        frequence: curseur,
        minutes: curseur,
        cout: curseur,
        trop_petit: z.string(),
        a_etudier: z.string(),
        prioritaire: z.string(),
        equivalent: z.string(),
        tarif: z.string(),
        bouton: z.string(),
      }),
      engagements: z.object({
        titre: z.string(),
        liste: z.array(z.object({ titre: z.string(), texte: z.string() })),
      }),
      prix: z.object({ titre: z.string(), installation: tarif, suivi: tarif, note: z.string() }),
      questions: z.object({ titre: z.string(), liste: z.array(question) }),
      appel: z.object({ titre: z.string() }),
      contact: z.object({
        titre: z.string(),
        texte: z.string(),
        delai: z.string().nullish(),
        exemple: z.string(),
        discretion: z.string(),
        bouton: z.string(),
        succes_titre: z.string(),
        succes: z.string(),
        erreur: z.string(),
      }),
    }),
  }),
  accueil: defineCollection({
    loader: fichier("accueil"),
    schema: z.object({
      seo,
      hero: z.object({ titre: z.string(), texte: z.string(), choix: z.string(), autre_situation: z.string() }),
      histoire,
      temoin,
      demo: z.object({ titre: z.string() }),
      metiers: z.object({ titre: z.string(), texte: z.string(), autre: z.string(), autre_lien: z.string() }),
    }),
  }),
  entreprise: defineCollection({
    loader: fichier("entreprise"),
    schema: z.object({
      nom: z.string(),
      email: z.string(),
      telephone: z.string(),
      emailjs: z.object({ service: z.string(), modele: z.string(), cle_publique: z.string() }),
    }),
  }),
  apparence: defineCollection({
    loader: glob({ pattern: "apparence.yml", base: "./src/content" }),
    schema: z.record(z.string(), z.string().regex(/^#[0-9a-f]{6}$/i, "Une couleur s'écrit #rrggbb")),
  }),
  metiers: defineCollection({
    loader: glob({ pattern: "*.yml", base: "./src/content/metiers" }),
    schema: z.object({
      ordre: z.number(),
      nom: z.string(),
      situation: z.string(),
      seo,
      hero: z.object({ titre: z.string(), texte: z.string() }),
      histoire,
      temoin,
      gains: z.object({
        titre: z.string(),
        liste: z.array(z.object({ resultat: z.string(), texte: z.string(), tache: z.string() })),
      }),
      crainte: z.object({ titre: z.string(), texte: z.string() }),
      estimateur: z.object({ titre: z.string(), frequence: z.number(), minutes: z.number(), cout: z.number() }),
      methode: z.object({ decrire: z.string(), installer: z.string() }),
      appel: z.string(),
      exemple: z.string(),
      demo: z.object({
        titre: z.string(),
        dossier: z.string(),
        recus: z.array(
          z.object({
            brut: z.string(),
            propre: z.string(),
            detail: z.string(),
            etat: z.enum(["ok", "manque", "ecarte"]).default("ok"),
          }),
        ),
        actions: z.array(z.string()),
        constat: z.string(),
        message: z.object({ objet: z.string(), texte: z.string() }),
        valider: z.string(),
        fin: z.string(),
      }),
      questions: z.array(question),
    }),
  }),
  pages: defineCollection({
    loader: glob({ pattern: "*.md", base: "./src/content/pages" }),
    schema: z.object({ titre: z.string(), description: z.string() }),
  }),
};
