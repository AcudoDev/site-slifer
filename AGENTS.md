# Règles du projet

Site vitrine de Slifer Solutions, en français. But : qu'un dirigeant comprenne l'offre et écrive. Lire `JOURNAL.md` avant de commencer et y ajouter une ligne datée en finissant. Le dépôt est public : aucune information privée dans les fichiers, les commits ou les demandes de fusion.

## Idée directrice

Près d'un trou noir, le temps ne passe pas à la même vitesse. Côté sombre, le travail attend. On traverse, et côté clair le même travail est fait tout de suite. Chaque effet sert cette idée, sinon il n'a pas sa place.

- Le cyan marque ce que le système fait ou déplace. Le noir et le blanc marquent la décision humaine. Pas de cyan décoratif. Le panneau noir des engagements suit cette règle : c'est la part du client.
- Chaque métier a sa matière dans le disque du trou noir (vues `metier_1` à `metier_5`). Le survol d'un métier sur l'accueil la montre.
- Une seule police, Mona Sans. Sa largeur est l'effet de signature : un mot ou un nombre s'élargit avec la vitesse ou la quantité.
- L'entaille diagonale vient de l'emblème. Elle est réservée aux boutons et au poste de démonstration.
- Pas de néon, de verre dépoli décoratif, de dégradé violet, de cartes arrondies à ombre.

## Deuxième direction : l'usine

Le site a deux directions artistiques, au même contenu, en attendant le choix (voir `README.md`). Toute modification d'une page doit marcher dans les deux.

- Hall sombre : les dossiers arrivent en vrac et s'empilent. La porte : un trait cyan lit, les feuilles se rangent. Hall clair : la ligne tourne. Dernier hall : un chariot vide attend la demande du visiteur.
- Une ligne par métier. La page d'un métier reste sur sa ligne du début à la fin.
- Dans l'usine, le cyan n'est que le sillage des chariots, la lecture d'un document et le liseré d'un bras au travail.
- Métal brossé, coques blanches, lampes en lames fines. Ni gyrophare, ni hologramme, ni engrenage, ni robot à visage.
- Tout objet répété passe par `voit()` avant d'être posé : hors du champ, il n'est pas dessiné. Baisser la finesse n'allège pas les formes.
- La caméra se règle en mètres dans `src/content/usine.json`. Le texte est à gauche du premier écran : la ligne regardée passe à droite.

## Parcours

- L'accueil est court : il fait choisir un métier au premier écran, sans barrer la lecture à qui ne choisit pas. Tout ce qui est propre à un métier va sur sa page.
- Les pages métier partagent les mêmes sections, avec leurs propres mots. Une section commune reçoit ses précisions du fichier du métier.
- Le bouton principal porte le même texte partout et reste visible pendant la lecture.

## Textes

- On ne vend pas ce qu'on fait mais ce que le client obtient : le résultat, le temps retrouvé, la tranquillité. Un titre dit ce qui change pour lui. Le fonctionnement vient après, en petit.
- Vouvoiement, phrases courtes, faits concrets. Aucun tiret long, aucun point d'exclamation.
- Rien d'inventé : ni client, ni chiffre, ni avis, ni délai, ni certification. Les dossiers de démonstration restent signalés comme fictifs.
- Aucune référence client et aucun secteur déjà servi, par choix.
- Les textes sont dans `src/content`, jamais dans les composants. Les espaces insécables sont posées par `typo()`.

## Technique

- Astro (statique), three.js, GSAP pour la démonstration, Lenis pour le défilement au pointeur fin. Pas de React, pas de Tailwind.
- Une section déclare son côté (`data-theme`) et sa vue (`data-univers`). Ne pas piloter la caméra depuis un composant.
- Deux vues voisines de côtés différents doivent être collées au trou (`distance` sous 2) à l'instant du changement, sinon une coupure se voit.
- Un panneau opaque sur toute la largeur porte `border-radius: var(--sans-coupe)`, sinon la 3D s'affiche coupée à côté.
- Tout doit marcher sans la 3D (`html:not(.univers)`) et sans animation (`prefers-reduced-motion`).
- Contenu masqué avant animation : seulement sous `.anime`, posée par le script de la page.
- Nuanceurs (`.glsl`, `matieres.ts`, `decor.ts`) : jamais `pow()`, `sqrt()` ou `log()` sur un nombre qui peut être négatif, jamais `smoothstep()` aux bornes inversées. Une puce de téléphone affiche alors une tache noire cernée de blanc que la machine de test ne montre pas ; un test la recherche.
- Téléphone : le bouton principal est une barre au bas de l'écran, rien d'important ne se place dessous. Un bloc fixe doit tenir en 360 x 560. Dans l'usine, une vue posée derrière un texte porte un `voile` d'au moins 0,85 dans `telephone`.
- Tout ce qui change la hauteur des sections après l'affichage passe par `garderLaLecture()` : la page ne saute pas sous les yeux du visiteur.
- Un moteur 3D n'envoie jamais plus de deux images d'avance (`FileImages`), sinon un appareil lent fige toute la page. Il s'arrête pendant un changement de page et sur les pages sans 3D (`suspendre()`), et ne remplace l'image fixe qu'une fois sa première image finie (`dessinee`).
- Un test 3D échoue seulement sur GitHub : dans une session en ligne, le navigateur fourni calcule la 3D environ trois fois plus vite. Reproduire avec le programme brut `chrome-headless-shell.real` (dossier `/opt/pw-browsers`) comme `executablePath`.
- Avant de livrer : `npm run verifier`, puis regarder les pages en 1440 px, 390 px et 360 px. `?forcer3d&photo` fige la scène pour une capture.
- Sans carte graphique, lancer Chromium avec `--use-angle=swiftshader --enable-unsafe-swiftshader`.
