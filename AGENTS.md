# Règles du projet

Site vitrine de Slifer Solutions, en français. But : qu'un dirigeant comprenne l'offre et écrive. Lire `JOURNAL.md` avant de commencer et y ajouter une ligne datée en finissant. Le dépôt est public : aucune information privée dans les fichiers, les commits ou les demandes de fusion.

## Idée directrice

Près d'un trou noir, le temps ne passe pas à la même vitesse. Côté sombre, le travail attend. On traverse, et côté clair le même travail est fait tout de suite. Chaque effet sert cette idée, sinon il n'a pas sa place.

- Le cyan marque ce que le système fait ou déplace. Le noir et le blanc marquent la décision humaine. Pas de cyan décoratif.
- Une seule police, Mona Sans. Sa largeur est l'effet de signature : un mot ou un nombre s'élargit avec la vitesse ou la quantité.
- L'entaille diagonale vient de l'emblème. Elle est réservée aux boutons et au poste de démonstration.
- Pas de néon, de verre dépoli décoratif, de dégradé violet, de cartes arrondies à ombre.

## Textes

- Vouvoiement, phrases courtes, faits concrets. Aucun tiret long, aucun point d'exclamation.
- Rien d'inventé : ni client, ni chiffre, ni avis, ni délai, ni certification. Les dossiers de démonstration restent signalés comme fictifs.
- Aucune référence client et aucun secteur déjà servi, par choix.
- Les textes sont dans `src/content`, jamais dans les composants. Les espaces insécables sont posées par `typo()`.

## Technique

- Astro (statique), three.js, GSAP pour la démonstration, Lenis pour le défilement au pointeur fin. Pas de React, pas de Tailwind.
- Une section déclare son côté (`data-theme`) et sa vue (`data-univers`). Ne pas piloter la caméra depuis un composant.
- Deux vues voisines de côtés différents doivent être collées au trou (`distance` sous 2) à l'instant du changement, sinon une coupure se voit.
- Tout doit marcher sans la 3D (`html:not(.univers)`) et sans animation (`prefers-reduced-motion`).
- Contenu masqué avant animation : seulement sous `.anime`, posée par le script de la page.
- Avant de livrer : `npm run verifier`, puis regarder les pages en 1440 px et en 390 px. `?forcer3d&photo` fige la scène pour une capture.
- Sans carte graphique, lancer Chromium avec `--use-angle=swiftshader --enable-unsafe-swiftshader`.
