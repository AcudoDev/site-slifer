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
/** L'éditeur en ligne écrit un bloc aux champs vides à la place d'un bloc absent : il compte comme absent. */
const facultatif = <T extends z.ZodType>(bloc: T) =>
  z.preprocess((v) => (v && typeof v === "object" && Object.values(v).every((x) => x === "" || x == null) ? undefined : v), bloc.optional());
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

/** Un document reçu, tel qu'il est imprimé. Entre deux doubles étoiles : la preuve, surlignée une fois la pièce lue. */
const papier = z.object({
  /** « grille » : un tableau à colonnes libres (présences, notes). Replié, chaque case garde le titre de sa colonne. */
  forme: z.enum(["grille"]).optional(),
  de: z.string(),
  nature: z.string(),
  infos: z.array(z.string()).default([]),
  colonnes: z.array(z.string()).default([]),
  lignes: z.array(z.array(z.string())).default([]),
  totaux: z.array(z.array(z.string())).default([]),
  pied: z.string().optional(),
  stylo: z.string().optional(),
});
/** Réglages propres à un cas. L'éditeur en ligne retire les guillemets d'une date en enregistrant : elle redevient le texte écrit. */
const libre = z
  .record(z.string(), z.any())
  .default({})
  .transform((v): Record<string, any> => JSON.parse(JSON.stringify(v).replaceAll("T00:00:00.000Z", "")));
const montants = z.array(z.string()).length(3).optional();
/** Nom et détail d'une pièce, tels qu'ils tiennent sur une chemise de la scène 3D ou dans une case. */
const court = z.string().max(13, "Ce nom tient en 13 caractères");
const papierRecu = z.object({
  fichier: z.string(),
  /** Sa place dans le poste. Le nom sert aussi à la scène 3D, le reste aux postes qui rangent des pièces dans des cases. */
  case: z
    .object({
      nom: court,
      detail: court.optional(),
      /** Place dans le bac, à partir de 1. Absente : la pièce est mise à part. */
      place: z.number().min(1).optional(),
      /** Ce que la case affiche tant que la pièce n'est pas mise à part. */
      doute: z.string().optional(),
      apart: z.number().min(1).max(3).optional(),
      /** Étapes où la pièce passe à part, et où elle pâlit. */
      des: z.number().optional(),
      pale: z.number().optional(),
    })
    .optional(),
  envoi: z.number(),
  genre: z.enum(["feuille", "ticket", "photo", "tableur"]),
  langue: z.string().optional(),
  pali: z.boolean().optional(),
  propre: z.string(),
  date: z.string(),
  etat: z.enum(["pret", "ecarte", "question"]).default("pret"),
  montants,
  note: z.string().default(""),
  lu: z.string().optional(),
  description: z.string().optional(),
  papier,
});

export const collections = {
  commun: defineCollection({
    loader: fichier("commun"),
    schema: z.object({
      menu: z.array(z.object({ texte: z.string(), lien: z.string() })),
      metiers: z.object({ menu: z.string(), changer: z.string(), autre: z.string() }),
      bouton: z.string(),
      bouton_note: z.string(),
      exemples: z.object({ lien: z.string(), titre: z.string(), texte: z.string(), ouvrir: z.string(), mention: z.string() }),
      cas: z.object({
        rang: z.string(),
        pause: z.string(),
        reprendre: z.string(),
        revoir: z.string(),
        temps: z.string(),
        toutes: z.string(),
        fictif: z.string(),
        recu: z.string(),
        sur_la_photo: z.string(),
        fermer: z.string(),
        precedente: z.string(),
        suivante: z.string(),
        sur: z.string(),
        lire_entier: z.string(),
        autre: z.string(),
        tous: z.string(),
        volume: z.object({
          temps: z.string(),
          relecture: z.string(),
          aucune: z.string(),
          une: z.string(),
          plusieurs: z.string(),
          autre_erreur: z.string(),
          autres_erreurs: z.string(),
          liste: z.string(),
          essai: z.string(),
          essai_lien: z.string(),
        }),
        telecharger: z.string(),
        tache: z.string(),
        perimetre: z.string(),
      }),
      gains: z.object({ lien: z.string(), perimetre: z.string() }),
      logiciel: z.object({ lui: z.string(), nous: z.string(), date: z.string() }),
      estimateur: z.object({
        titre: z.string(),
        texte: z.string(),
        /** La fréquence dans la phrase jointe à la demande. */
        dit: z.string(),
        semaines_par_an: z.number(),
        heures_par_semaine: z.number(),
        frequence: curseur,
        minutes: curseur,
        cout: curseur,
        trop_petit: z.string(),
        a_etudier: z.string(),
        prioritaire: z.string(),
        equivalent: z.string(),
        seuil: z.string(),
        seuil_ensuite: z.string(),
        seuil_tardif: z.string(),
        compte: z.string(),
        periode: z.string(),
        tarif: z.string(),
        bouton: z.string(),
      }),
      engagements: z.object({
        titre: z.string(),
        lien: z.string(),
        liste: z.array(z.object({ titre: z.string(), texte: z.string() })),
      }),
      prix: z.object({
        titre: z.string(),
        court: z.object({ diagnostic: z.string(), gratuit: z.string(), diagnostic_texte: z.string(), perimetre: z.string(), lien: z.string() }),
        installation: tarif,
        suivi: tarif,
        note: z.string(),
      }),
      questions: z.object({ titre: z.string(), lien: z.string(), liste: z.array(question) }),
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
      metiers: z.object({ titre: z.string(), texte: z.string(), ouvrir: z.string(), autre: z.string(), autre_lien: z.string() }),
    }),
  }),
  casConcrets: defineCollection({
    loader: fichier("cas-concrets"),
    schema: z.object({
      seo,
      partage: z.object({ titre: z.string(), description: z.string() }),
      hero: z.object({ titre: z.string(), texte: z.string(), mention: z.string() }),
      galerie: z.object({ titre: z.string() }),
      appel: z.string(),
    }),
  }),
  methodeEtPrix: defineCollection({
    loader: fichier("methode-et-prix"),
    schema: z.object({
      seo,
      partage: z.object({ titre: z.string(), description: z.string() }),
      hero: z.object({ titre: z.string(), texte: z.string(), bouton: z.string() }),
      payer: z.string(),
      /** Quatre portes : la scène 3D en a quatre. */
      etapes: z
        .array(z.object({ nom: z.string(), detail: z.string(), montant: z.string(), titre: z.string(), texte: z.string(), a_payer: z.string() }))
        .length(4),
      suivi: z.object({ mot: z.string(), titre: z.string(), texte: z.string() }),
      prix: z.object({ titre: z.string() }),
      appel: z.string(),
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
      /** « J'ai déjà un logiciel » : ce qu'il fait, et ce qu'il laisse. Aucun nom de produit. */
      logiciel: z.object({
        titre: z.string(),
        texte: z.string(),
        lignes: z.array(z.object({ lui: z.string(), nous: z.string() })).min(2).max(4),
        suffit: z.string(),
      }),
      crainte: z.object({ titre: z.string(), texte: z.string() }),
      /** Sans `curseur`, les réglages communs : des fois par semaine. `par_an` : combien de fois l'unité du curseur revient dans l'année. */
      estimateur: z.object({
        titre: z.string(),
        /** Un chiffre publié sur le métier, avec sa source. Jamais un gain. */
        preuve: facultatif(z.object({ texte: z.string(), source: z.string(), lien: z.url() })),
        frequence: z.number(),
        minutes: z.number(),
        cout: z.number(),
        curseur: facultatif(z.object({ libelle: z.string(), max: z.number(), pas: z.number(), par_an: z.number(), periode: z.string(), dit: z.string(), minutes_min: z.number(), minutes_max: z.number(), minutes_pas: z.number() })),
      }),
      outils: z.string(),
      appel: z.string(),
      exemple: z.string(),
      questions: z.array(question),
    }),
  }),
  /** Un cas concret par fichier : le dossier reçu, son traitement, la décision laissée au visiteur, le résultat. */
  cas: defineCollection({
    loader: glob({ pattern: "*.yml", base: "./src/content/cas" }),
    schema: z.object({
      metier: z.string(),
      ordre: z.number(),
      nom: z.string(),
      seo,
      partage: z.object({ titre: z.string(), description: z.string() }),
      hero: z.object({ titre: z.string(), texte: z.string(), texte_court: z.string(), bouton: z.string(), mention: z.string() }),
      temps: z.string(),
      envoi: z.object({
        dossier: z.string(),
        decor: z.string(),
        lien_messages: z.string(),
        titre_messages: z.string(),
        client: z.string(),
        messages: z.array(z.object({ quand: z.string(), texte: z.string() })),
      }),
      etapes: z
        .array(
          z.object({
            phrase: z.string().max(63, "Une phrase d'étape tient en 63 caractères, soit deux lignes sur un petit téléphone"),
            preuve: z.string().max(75, "Une preuve tient en 75 caractères"),
            etat: z.string().max(20, "Un état tient en 20 caractères"),
          }),
        )
        .min(5)
        .max(7),
      bouton_lancer: z.string().max(20),
      bouton_decider: z.string().max(22),
      annonce_fin: z.string(),
      /** Ce que montre le poste du cas, et ce que sa scène 3D reçoit en plus des pièces. Leur forme est propre à chaque cas. */
      poste: libre,
      scene: libre,
      /** La pièce qui arrive après la décision. */
      arrivee: z.object({
        nom: z.string(),
        absent: court.optional(),
        arrive: court.optional(),
        fichier: z.string(),
        annonce: z.string(),
        papier,
        lu: z.string(),
      }),
      pieces: z.array(papierRecu).max(40),
      deja_la: z.array(z.object({ propre: z.string(), date: z.string(), montants, note: z.string() })).default([]),
      total: z.array(z.string()).length(3).optional(),
      decision: z.object({
        titre: z.string(),
        texte: z.string(),
        /** Ce qui passe avant les choix, quelle que soit la réponse. */
        avant: z.string().optional(),
        doutes: z.array(z.object({ texte: z.string(), montant: z.string().default(""), fichier: z.string() })),
        question: z.string(),
        /** Une idée tentante que le système refuse, avec sa raison. */
        refus: z.object({ choix: z.string(), raison: z.string() }).optional(),
        note: z.string(),
        voir: z.string(),
        revenir: z.string(),
        choix: z
          .array(
            z.object({
              onglet: z.string().max(12),
              choix: z.string().max(48, "Un choix tient en 48 caractères"),
              effet: z.string().max(72, "Une conséquence tient en 72 caractères"),
              si: z.string(),
              joint: z.string(),
              titre: z.string(),
              texte: z.string(),
              risque_titre: z.string(),
              risque: z.string(),
              principal: z.string(),
              autres: z.array(z.string()),
            }),
          )
          .length(3),
      }),
      documents: z.array(
        z.object({
          id: z.string(),
          nom: z.string(),
          detail: z.string(),
          a: z.string().optional(),
          objet: z.string().optional(),
          titre: z.string().optional(),
          sous_titre: z.string().optional(),
          texte: z.string().optional(),
          lignes: z.array(z.array(z.string()).length(3)).optional(),
          total: z.array(z.string()).length(3).optional(),
          /** Un tableau à colonnes, replié sur téléphone. La première colonne nomme la ligne. Une virgule sans guillemets couperait une case en deux : la construction s'arrête. */
          tableau: z
            .object({ colonnes: z.array(z.string()), lignes: z.array(z.array(z.string())) })
            .refine((t) => t.lignes.every((l) => l.length === t.colonnes.length), "Une ligne du tableau n'a pas autant de cases que de colonnes")
            .optional(),
          /** Le même tableau en vrai fichier, à ouvrir dans un tableur ou à importer. */
          telecharger: z.string().regex(/^[a-z0-9-]+\.csv$/, "Un nom de fichier en minuscules, terminé par .csv").optional(),
          /** Le message reçu, tel quel, au-dessus de la réponse préparée. */
          recu: z.object({ de: z.string(), texte: z.string() }).optional(),
          /** Une liste par groupes. `fichier` : le nom reçu, pour ouvrir la pièce. */
          groupes: z
            .array(
              z.object({
                titre: z.string(),
                lignes: z.array(z.object({ nom: z.string(), date: z.string().default(""), montant: z.string().optional(), note: z.string().default(""), fichier: z.string().optional() })),
                total: z.array(z.string()).length(3).optional(),
              }),
            )
            .optional(),
          /** La liste par groupes de toutes les pièces, composée à partir de leurs états. */
          etat: z.boolean().optional(),
        }).refine((d) => d.texte || d.lignes || d.tableau || d.groupes || d.etat || d.recu, "Ce document est vide : il lui faut un texte, des lignes, un tableau ou des groupes"),
      ),
      apres_resultat: z.object({ question: z.string(), tache: z.string() }),
      suite: z.object({ titre: z.string(), texte: z.string(), fin: z.string(), lien: z.string() }),
      /**
       * Le même travail sur tout un lot fictif, vraiment fait une fois. Les nombres affichés sont comptés dans `lot`.
       * `erreur` : ce que la relecture a trouvé de faux. Un raté se publie, il ne se corrige pas en silence.
       */
      volume: z
        .object({
          titre: z.string(),
          texte: z.string(),
          /** Le lot en une phrase, dès le premier écran et sur la carte du cas. {n}, {pret}, {question} et {ecarte} se comptent dans `lot`. */
          annonce: z.string().max(140, "L'annonce du lot tient en 140 caractères"),
          unite: z.string(),
          /** Mesuré pendant le vrai passage. Sans lui, la page annoncerait « aucune erreur » pour rien. */
          temps: z.string().regex(/\d/, "La durée du lot se mesure pendant le vrai passage"),
          /** Le mot sous chaque nombre : ce qui est prêt, ce qui revient au visiteur, ce qui est mis de côté. */
          etats: z.object({ pret: z.string(), question: z.string(), ecarte: z.string().optional() }),
          lot: z
            .array(z.object({ nom: z.string(), etat: z.enum(["pret", "question", "ecarte"]), motif: z.string().default(""), erreur: z.string().optional() }))
            .min(8)
            .max(260),
          /** Le meilleur du lot, montré avant la liste. `doc` : un document du cas, qui s'ouvre. */
          tete: z.object({ titre: z.string(), texte: z.string().optional(), lignes: z.array(z.object({ nom: z.string(), texte: z.string(), doc: z.string().optional() })).min(2).max(10) }).optional(),
          relecture: z.string(),
          /** Le lot retraité, avec les règles ajoutées ou des pièces plus sales. Une nouvelle mesure, à l'aveugle elle aussi. */
          second: z
            .object({
              titre: z.string(),
              temps: z.string().regex(/\d/, "La durée se mesure"),
              /** Ce que ce passage a rendu, s'il n'a pas rendu autant de lignes que la liste affichée. */
              n: z.number().int().positive().optional(),
              /** Ce que ce passage compte, si ce n'est pas la même chose que la liste affichée. */
              unite: z.string().optional(),
              texte: z.string(),
              erreurs: z.array(z.object({ nom: z.string(), erreur: z.string() })),
            })
            .optional(),
          /** Le lot à passer dans son propre outil : la question à poser, et quoi comparer. Le fichier : `public/cas/<cas>/essai.zip`. */
          essai: z.string().optional(),
        })
        .optional(),
      retenir: z.object({
        titre: z.string(),
        /** « Mon logiciel le fait déjà » : la réponse propre à ce cas. */
        logiciel: z.object({ question: z.string(), reponse: z.string() }).optional(),
        points: z.array(z.string()),
        plus: z.array(z.object({ titre: z.string(), points: z.array(z.string()) })),
        /** Ce que ce cas couvre, quand il enchaîne plusieurs tâches. Remplace la première phrase commune du bloc de prix. */
        perimetre: z.string().optional(),
      }),
      appel: z.string(),
    }),
  }),
  pages: defineCollection({
    loader: glob({ pattern: "*.md", base: "./src/content/pages" }),
    schema: z.object({ titre: z.string(), description: z.string() }),
  }),
};
