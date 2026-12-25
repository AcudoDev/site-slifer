# Site de Slifer Solutions

Site de [www.slifer.fr](https://www.slifer.fr). Pages statiques construites avec Astro, scène 3D temps réel avec three.js.

## Modifier le site

| Je veux… | Où | Comment |
| --- | --- | --- |
| Changer un texte, un prix, une question | [app.pagescms.org](https://app.pagescms.org) | Se connecter avec GitHub, ouvrir le dépôt, modifier, enregistrer |
| Ajouter une page métier | Pages CMS, « Pages métier », ajouter | La page, le menu, la liste et le plan du site se mettent à jour seuls |
| Changer les couleurs | Pages CMS, « Couleurs », ou l'atelier | Tout suit, y compris la 3D |
| Régler la 3D (caméra, trou noir, emblème) | Ajouter `?atelier` à l'adresse d'une page, par exemple `/?atelier` | Régler en direct, « Copier les vues », coller dans `src/content/univers.json` |
| Changer les tailles de texte, les marges | `src/styles/base.css`, premier bloc | Une variable par réglage |
| Ajouter une section | `src/components`, puis `src/pages/index.astro` | Voir « Ajouter une section » |
| Demander une modification à une IA | Claude Code ou Codex sur ce dépôt | Les règles du projet sont dans `AGENTS.md` |

Chaque enregistrement sur la branche `main` lance les contrôles, puis la mise en ligne. Compter quelques minutes. Si un contrôle échoue, le site en ligne ne change pas.

## Travailler sur son ordinateur

Il faut [Node.js](https://nodejs.org/fr) 22.12 ou plus récent.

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
| `npm run images` | Refait les affiches, les images de partage et les icônes à partir de la vraie scène 3D |

Relancer `npm run images` après un changement de titre, de couleur ou de vue d'accueil.

## Comment c'est rangé

```
src/content/       Tous les textes et réglages (aucun code)
  site/            Accueil, sections communes, coordonnées
  metiers/         Une page par fichier
  pages/           Mentions légales, confidentialité
  apparence.yml    Couleurs
  univers.json     Vues de la scène 3D
src/components/    Une section par fichier, avec son style
src/univers/       Scène 3D : trou noir, poussières, emblème
src/scripts/       Défilement, démonstration, estimateur, formulaire
src/atelier/       Panneau de réglage visuel
public/            Fichiers servis tels quels
```

## Ajouter une section

1. Copier un composant proche dans `src/components`, par exemple `Engagements.astro`.
2. Choisir son côté avec `data-theme="sombre"` ou `data-theme="clair"`. Les couleurs suivent.
3. Choisir ce que montre la 3D derrière avec `data-univers="nom-de-la-vue"`. Plusieurs noms séparés par une espace s'enchaînent pendant le défilement de la section.
4. L'ajouter dans `src/pages/index.astro`, à l'endroit voulu.

Pour créer une vue, dupliquer un bloc dans `src/content/univers.json` et lui donner un nouveau nom.

## Quand la 3D ne s'affiche pas

Le site reste complet avec des images fixes si l'appareil n'a pas de carte graphique utilisable, si le visiteur a demandé moins d'animations ou moins de données. Sur un appareil lent, la finesse de la scène baisse toute seule. Si cela ne suffit pas, le site revient aux images fixes, au même endroit de la page.

## Formulaire

Il passe par [EmailJS](https://dashboard.emailjs.com) (offre gratuite : 200 envois par mois). Les identifiants publics sont dans `src/content/site/entreprise.yml`. Le modèle d'e-mail reçoit `title`, `name`, `email` et `message`.

## Mise en ligne

GitHub Pages, par le fichier `.github/workflows/site.yml`. Le réglage du dépôt doit être « Source : GitHub Actions » dans [Settings, Pages](https://github.com/AcudoDev/site-slifer/settings/pages).
