# Site de Slifer Solutions

Site de [www.slifer.fr](https://www.slifer.fr). Pages statiques construites avec Astro, scène 3D temps réel avec three.js.

## Modifier le site

| Je veux… | Où | Comment |
| --- | --- | --- |
| Changer un texte, un prix, une question | [app.pagescms.org](https://app.pagescms.org) | Se connecter avec GitHub, ouvrir le dépôt, modifier, enregistrer |
| Ajouter une page métier | Pages CMS, « Pages métier », ajouter | La page, le menu, le choix de l'accueil et le plan du site se mettent à jour seuls. Voir « Ajouter un métier » |
| Changer les couleurs | Pages CMS, « Couleurs », ou l'atelier | Tout suit, y compris la 3D |
| Régler la 3D (caméra, lumière, emblème) | Ajouter `?atelier` à l'adresse d'une page, par exemple `/?atelier` | Régler en direct, « Copier les vues », coller dans le fichier indiqué par l'atelier |
| Changer les tailles de texte, les marges | `src/styles/base.css`, premier bloc | Une variable par réglage |
| Ajouter une section | `src/components`, puis `src/pages` | Voir « Ajouter une section » |
| Demander une modification à une IA | Claude Code ou Codex sur ce dépôt | Les règles du projet sont dans `AGENTS.md` |

Chaque enregistrement sur la branche `main` lance les contrôles, puis la mise en ligne. Compter quelques minutes. Si un contrôle échoue, le site en ligne ne change pas.

## Travailler sur son ordinateur

Il faut [Node.js](https://nodejs.org/fr) 22.18 ou plus récent.

```bash
npm install
```

```bash
npm run dev
```

Le site s'ouvre sur <http://localhost:4321> et se met à jour à chaque enregistrement.

| Commande | Effet |
| --- | --- |
| `npm run dev` | Site en direct pendant le travail |
| `npm run verifier` | Types, construction et tests, comme avant une mise en ligne |
| `npm run photos` | Refait les photos de téléphone des dossiers fictifs, à partir des textes des cas |
| `npm run images` | Refait les affiches, les images de partage et les icônes à partir de la vraie scène 3D |

Compter quatre minutes pour toutes les images, ou une minute pour une seule page : `npm run images -- avocats`. Les relancer après un changement de titre, de couleur ou de vue d'accueil.

## Comment c'est rangé

```
src/content/       Tous les textes et réglages (aucun code)
  site/            Accueil, « Cas concrets », « Méthode et prix », sections communes, coordonnées
  metiers/         Une page par fichier
  cas/             Un cas concret par fichier
  pages/           Mentions légales, confidentialité
  apparence.yml    Couleurs
  usine.json       Vues de la scène 3D
src/components/    Une section par fichier, avec son style
src/usine/         Scène 3D : halls, bacs de dossiers, lecteurs, emblème
src/scripts/       Défilement, cas concrets, estimateur, formulaire
src/atelier/       Panneau de réglage visuel
public/            Fichiers servis tels quels
```

## Comment les pages se lisent

L'accueil fait choisir un métier dès le premier écran. Chaque page métier reprend la même suite, écrite avec les mots du métier : la promesse, une semaine ordinaire, le document qui passe la porte, deux cas concrets, ce que le client y gagne, ce qui l'inquiète, le calcul du temps passé, le prix en trois lignes, les questions du métier, le formulaire.

« Cas concrets » réunit les dix dossiers. « Méthode et prix » dit une seule fois ce que les autres pages résument : les étapes et ce qu'il y a à payer à chacune, le suivi, le prix détaillé, les engagements, les questions communes.

Un lien envoyé à un professionnel doit mener à la page de son métier, pas à l'accueil.

## Ajouter un métier

1. Dans Pages CMS, ouvrir « Pages métier », ajouter, remplir tous les champs. Un champ oublié bloque la mise en ligne et son nom s'affiche dans l'onglet Actions du dépôt.
2. La page fonctionne tout de suite avec la ligne et l'image de partage de l'accueil. Le premier écran de l'accueil montre six métiers sur un ordinateur portable ; un septième demanderait de le revoir.
3. Pour lui donner sa propre ligne : dupliquer une vue `metier_` dans `src/content/usine.json`, dessiner son document dans `src/usine/documents.ts`, la numéroter comme l'ordre du métier, puis lancer `npm run images`.

## Ajouter un cas concret

Un cas est un dossier fictif que le visiteur ouvre, voit traiter, puis tranche. Sa page est à `/<métier>/<cas>/`. Le parcours est le même pour tous, le geste montré est celui du cas. Quatre fichiers portent son nom et sont trouvés tout seuls :

| Fichier | Rôle |
| --- | --- |
| `src/content/cas/<cas>.yml` | Tous les textes, les pièces, la décision, les documents préparés. Un champ oublié bloque la mise en ligne et son nom s'affiche |
| `src/components/postes/<cas>.astro` | Ce que le visiteur voit se faire à l'écran, étape par étape. Il doit suffire sans la 3D |
| `src/usine/scenes/<cas>.ts` | La scène 3D devant la porte du hall clair, sur le même geste |
| `src/content/scenes/<cas>.json` | Les vues de la caméra, de `cas_face` à `cas_sortie` |

**Le poste** est servi à la dernière étape, pour rester juste sans script. Il porte `data-poste`, chaque pièce à ouvrir est un lien `.piece` avec `data-ouvrir`. Ce qui change se déclare : `data-classes="lu:1 ecarte:3 vu:2-2"` pose « lu » à partir de l'étape 1, « ecarte » à partir de la 3, « vu » à la 2 seulement. Une même classe peut revenir plus loin. Pour cacher un élément, utiliser `visibility`, jamais `display`. `data-bouge` fait glisser un élément vers sa nouvelle place. Le même poste sert une seconde fois plus bas avec `arrive`, quand la pièce attendue est là : l'élément marqué `data-arrivant` y descend et le poste prend la classe `rempli`.

**La scène** remplit le contrat de `src/usine/scene.ts`, où se trouvent aussi les outils communs (film des étapes, chemises de papier, matières). Elle lit `data-etape`, `data-choix` et `data-arrive` de la page, jamais l'inverse.

**Les vues** se succèdent ainsi : `cas_face` (premier écran), `cas_rang` (le traitement), `cas_arret` (la décision), `cas_devant`, `cas_geste`, `cas_trou`, `cas_dedans` (le passage dans le hall clair), `cas_lire`, `cas_dos` (sous les textes, voilées), `cas_jour` (la pièce arrive), `cas_sortie`. Elles se règlent en direct avec `?atelier` sur la page du cas.

Pour contrôler un seul cas, avec la barre finale : `npm test -- tests/cas.spec.ts -g "<cas>/"`.

**Le volume** (`volume`, facultatif) montre le même travail sur un lot entier, un dossier par ligne avec son état : prêt, à confirmer ou mis de côté. Le lot est fictif, le passage est réel : traiter d'abord les dossiers sans voir le corrigé, comparer ensuite, puis écrire la durée mesurée et chaque erreur trouvée. Une erreur ne se retire pas du lot, elle se montre avec la règle qui l'évite.

- `annonce` : le lot en une phrase, sur le premier écran et sur la carte du cas. `{n}`, `{pret}`, `{question}` et `{ecarte}` sont comptés dans le lot, jamais écrits à la main.
- `tete` : ce que le visiteur prendrait en premier. `doc` ouvre un document du cas.
- `second` : un nouveau passage à l'aveugle, avec les règles ajoutées ou des pièces plus difficiles. Le premier reste affiché. `unite` si ce passage ne compte pas la même chose que la liste.
- La liste entière se télécharge d'elle-même en tableau (`liste.csv`).
- `essai` : le lot fictif et sa correction, dans `public/cas/<cas>/essai.zip` (3 Mo au plus), pour que le visiteur les passe dans son propre outil. Le texte donne la question à poser et ce qu'il faut comparer.

`retenir.perimetre` (facultatif) dit ce que couvre un cas qui enchaîne plusieurs tâches : il remplace « Ce que vous venez de voir est une seule tâche. » dans le bloc de prix.

**Les documents préparés** (`documents`) acceptent `recu`, le message reçu montré au-dessus de la réponse, et `telecharger: nom.csv`, qui donne le tableau du document à ouvrir dans un tableur.

**Le logiciel du métier** (`logiciel`, dans le fichier du métier) dit ce que son outil fait déjà et ce qu'il laisse. Rien n'y est écrit qui n'ait été vérifié chez les éditeurs, et aucun logiciel n'est nommé. Le bloc finit par un test que le visiteur fait seul, avec son outil : s'il réussit, son outil lui suffit.

**L'estimateur** part des réglages communs. Un métier peut poser son propre premier curseur (`estimateur.curseur` : messages par jour, sessions par mois) et un chiffre publié avec sa source (`estimateur.preuve`).

Avant de publier : faire traiter les fichiers une fois pour de vrai, comparer le résultat à la page, puis écrire la durée mesurée dans `temps`. Tant qu'elle est vide, rien ne s'affiche. Ensuite `npm run photos` s'il y a des photos ou des tickets, puis `npm run images -- <cas>`.

## Ajouter une section

1. Copier un composant proche dans `src/components`, par exemple `Engagements.astro`.
2. Choisir son côté avec `data-theme="sombre"` ou `data-theme="clair"`. Les couleurs suivent.
3. Choisir ce que montre la 3D derrière avec `data-univers="nom-de-la-vue"`. Plusieurs noms séparés par une espace s'enchaînent pendant le défilement de la section.
4. L'ajouter dans `src/pages/index.astro` ou `src/pages/[metier].astro`, à l'endroit voulu.

Pour créer une vue, dupliquer un bloc dans `src/content/usine.json` et lui donner un nouveau nom.

Une page peut aussi avoir sa propre scène sans être un cas : « Méthode et prix » a la sienne, dans `src/usine/scenes/methode-et-prix.ts` et `src/content/scenes/methode-et-prix.json`. Sa section porte `data-scene` et `data-pieces`.

## Quand la 3D ne s'affiche pas

Le site reste complet avec des images fixes si l'appareil n'a pas de carte graphique utilisable, si le visiteur a demandé moins d'animations ou moins de données. Sur un appareil lent, la finesse de la scène baisse toute seule. Si cela ne suffit pas, le site revient aux images fixes, au même endroit de la page.

## Formulaire

Il passe par [EmailJS](https://dashboard.emailjs.com) (offre gratuite : 200 envois par mois). Les identifiants publics sont dans `src/content/site/entreprise.yml`. Le modèle d'e-mail reçoit `title`, `name`, `email` et `message`.

## Mise en ligne

GitHub Pages, par le fichier `.github/workflows/site.yml`. Le réglage du dépôt doit être « Source : GitHub Actions » dans [Settings, Pages](https://github.com/AcudoDev/site-slifer/settings/pages).
