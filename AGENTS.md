# Règles du projet

Site vitrine de Slifer Solutions, en français. But : qu'un dirigeant comprenne l'offre et écrive. Lire `JOURNAL.md` avant de commencer et y ajouter une ligne datée en finissant. Le dépôt est public : aucune information privée dans les fichiers, les commits ou les demandes de fusion.

## Idée directrice

Une ligne de dossiers qui avance toute seule. Dans le hall sombre, les dossiers arrivent en désordre et attendent. On passe la porte, et dans le hall clair le même travail est déjà fait. Chaque effet sert cette idée, sinon il n'a pas sa place.

- Des dossiers debout, à onglets, dans des bacs. Un lecteur, une arche fine, soulève une chemise et la lit. C'est là que l'intelligence se voit : ce qui est lu s'allume.
- Le cyan est rare. Il marque ce qui est lu, le sillage d'un bac, la pièce qui manque, ce que fait le système, et le bouton. Pas de cyan décoratif, aucune autre couleur vive, pas de machine peinte.
- Le noir et le blanc marquent la part du client : ce qu'il décide, le panneau des engagements.
- Rien qui évoque un chantier ou un garage : ni bras de robot, ni bande peinte au sol, ni orange, ni gyrophare, ni engrenage, ni hologramme.
- Une ligne par métier, avec son document. La page d'un métier reste sur sa ligne du début à la fin. Dernier hall : un bac vide attend la demande du visiteur.
- Une seule police, Mona Sans. Sa largeur est l'effet de signature : un mot ou un nombre s'élargit avec la vitesse ou la quantité.
- L'entaille diagonale vient de l'emblème. Elle est réservée aux boutons.
- Pas de néon, de verre dépoli décoratif, de dégradé violet, de cartes arrondies à ombre.

## Parcours

- L'accueil est court : il fait choisir un métier au premier écran, sans barrer la lecture à qui ne choisit pas. Tout ce qui est propre à un métier va sur sa page.
- Les pages métier partagent les mêmes sections, avec leurs propres mots. Une section commune reçoit ses précisions du fichier du métier.
- La méthode, les engagements en détail, le prix complet et les questions communes sont sur « Méthode et prix », une seule fois. Les autres pages n'en donnent que l'essentiel, avec un lien. Les démonstrations sont les cas concrets : pas de démonstration générique.
- Le bouton principal porte le même texte partout et reste visible pendant la lecture.

- Un cas concret se lit d'un trait : environ 1 200 mots visibles, 1 300 au plus. Un ajout remplace autre chose, ou s'ouvre à la demande. Les erreurs trouvées gardent leur nombre et les deux premières à l'écran, la liste entière à un clic.
- Un cas concret (`src/content/cas`) : des documents fictifs en désordre, la ligne qui les traite, une décision qui revient au visiteur, puis le résultat fini. Le traitement a vraiment été fait une fois sur ces fichiers : la durée affichée est mesurée, le tri et les montants sont ceux de ce passage. Les lettres peuvent être relues, jamais leurs faits.

- Le volume d'un cas (`volume`) sort d'un vrai passage sur un lot fictif, sans voir le corrigé. Les erreurs trouvées restent affichées. Le lot refait donne une nouvelle mesure, jamais une correction à la main. Dans le doute, un écart avec le corrigé compte comme une erreur. Un corrigé changé après le passage se dit sur la page.

- Le lot se télécharge avec sa correction (`volume.essai`, fichier `essai.zip`, 3 Mo au plus) : quand le lot ou sa correction change, l'archive est refaite et relue comme un visiteur.

## Textes

- On ne vend pas ce qu'on fait mais ce que le client obtient : le résultat, le temps retrouvé, la tranquillité. Un titre dit ce qui change pour lui. Le fonctionnement vient après, en petit.
- Vouvoiement, phrases courtes, faits concrets. Aucun tiret long, aucun point d'exclamation.
- Le prix de départ couvre une seule tâche, dont le volume est écrit avant de commencer : le dire partout où le prix apparaît.
- Rien d'inventé : ni client, ni chiffre, ni avis, ni délai, ni certification. Les dossiers d'exemple restent signalés comme fictifs.
- Les textes sont dans `src/content`, jamais dans les composants. Les espaces insécables sont posées par `typo()`.
- Un prix ne s'écrit que dans `commun.yml`. Ailleurs, `{installation}` et `{mois}` le reprennent.
- Un test ne recopie jamais un texte modifiable : il le lit dans le contenu (`tests/outils.ts`). Sinon, changer un titre dans l'éditeur bloque la mise en ligne.
- Une limite ajoutée à un champ (longueur, obligatoire) va dans `content.config.ts` et dans `.pages.yml` ; un test compare les deux.

## Technique

- Astro (statique), three.js, Lenis pour le défilement au pointeur fin. Pas de React, pas de Tailwind.
- Une section déclare son côté (`data-theme`) et sa vue (`data-univers`). Ne pas piloter la caméra depuis un composant.
- D'une ligne à l'autre, la lumière part devant et la caméra suit sans hâte (`glisser()`, dans `vues.ts`) : jamais de ligne éclairée qui défile derrière un texte.
- La caméra se règle en mètres dans `src/content/usine.json`. Le texte est à gauche : la ligne regardée passe à droite, et rien ne se pose derrière un texte sans voile.
- Hall clair, écran large : un `voile` sous 0,4 ne couvre que la gauche, au-dessus de 0,7 il couvre toute la page.
- Tout objet répété passe par `voit()` avant d'être posé : hors du champ, il n'est pas dessiné. Baisser la finesse n'allège pas les formes.
- Une forme percée garde des angles vifs, et `vMonde` reste `centroid` : sinon des points de lumière ou des points noirs apparaissent au bord des objets.
- Un panneau opaque sur toute la largeur porte `border-radius: var(--sans-coupe)`, sinon la 3D s'affiche coupée à côté.
- Un champ ou un élément ajouté au formulaire s'ajoute aussi à la page Confidentialité ; un test compare les deux.
- Tout doit marcher sans la 3D (`html:not(.univers)`) et sans animation (`prefers-reduced-motion`).
- Contenu masqué avant animation : seulement sous `.anime`, posée par le script de la page.
- Nuanceurs (`matieres.ts`, `decor.ts`, `usine.ts`) : jamais `pow()`, `sqrt()` ou `log()` sur un nombre qui peut être négatif, jamais `smoothstep()` aux bornes inversées. Une puce de téléphone affiche alors une tache noire cernée de blanc que la machine de test ne montre pas ; un test la recherche.
- Téléphone : le bouton principal est une barre au bas de l'écran, rien d'important ne se place dessous. Un bloc fixe doit tenir en 360 x 560. Dans le hall clair, une vue posée derrière un texte porte un `voile` d'au moins 0,85 dans `telephone`. Dans le hall sombre, 0,75 suffit.
- Cas concret : chaque cas a sa scène, son poste et ses vues, sous son nom (voir README, « Ajouter un cas concret »). Le geste montré est celui du cas : jamais la scène d'un autre cas avec d'autres mots. La scène lit la page, jamais l'inverse : `data-pieces` donne les pièces, `data-etape`, `data-choix` et `data-arrive` disent où en est le visiteur. Avec la 3D, le poste HTML de la fin est masqué mais garde sa place.
- Un grand texte sur une seule ligne règle son corps sur sa longueur (`--cadratins`, dans `Histoire.astro`) : il vient du contenu et peut doubler. Un cadre qui coupe ce qui dépasse cache le défaut ; un test mesure chaque ligne de texte.
- Le pied de page est un panneau plein et compact : tous les liens d'un coup d'œil, pas de nom géant.
- Un voile fixe derrière un texte ne vaut que pendant sa lecture (`:has(.actif)`) : laissé en place, il barre la scène suivante.
- Tout ce qui change la hauteur des sections après l'affichage passe par `garderLaLecture()` : la page ne saute pas sous les yeux du visiteur.
- La page ne se recharge que par `recharger()` (`contact.ts`) : le message en cours d'écriture est gardé.
- Un endroit de la page se retient par sa section, jamais en pixels : la 3D change les hauteurs après coup (`promettre()`, dans `site.ts`).
- Une feuille à lire posée dans la lumière garde un plafond de clarté, sinon son texte disparaît.
- Un moteur 3D n'envoie jamais plus de deux images d'avance (`FileImages`), sinon un appareil lent fige toute la page. Il s'arrête pendant un changement de page et sur les pages sans 3D (`suspendre()`), et ne remplace l'image fixe qu'une fois sa première image finie (`dessinee`).
- Un test échoue seulement sur GitHub : dans une session en ligne, le navigateur fourni calcule la 3D environ trois fois plus vite et mesure les textes un peu plus étroits. Avant de pousser, passer les tests avec le programme brut : `NAVIGATEUR=$(find /opt/pw-browsers -name chrome-headless-shell.real) npm test`.
- Le voile du premier écran part du bloc de texte (`.propos::before`), pas d'un pourcentage de l'écran. Un test mesure le contraste réel, avec et sans la 3D, tablette couchée et fenêtre carrée comprises : 4,5 au moins.
- Une étape en retrait prend la couleur `--retrait`, jamais une transparence : elle reste lisible.
- Un bug corrigé laisse un test qui échouait avant (`tests/bugs-*.spec.ts`). L'envoi du formulaire y est toujours intercepté. Un test qui échoue une fois sur vingt cache souvent un vrai défaut : le reproduire en boucle avant de toucher au test.
- Un texte recouvert par une feuille est aussi masqué (`visibility`), sinon le lecteur d'écran et le test des textes illisibles le trouvent.
- Le compilateur d'Astro échoue sur une division placée juste après `]!` dans l'en-tête d'un composant : passer par une variable.
- Avant de livrer : `npm run verifier`, puis regarder les pages en 1440 px, 390 px et 360 px. `?forcer3d&photo` fige la scène du premier écran pour une capture. Plus bas dans la page, prendre `?forcer3d` seul : avec `photo`, la scène montrée n'est pas la bonne.
- Deux copies du projet ne partagent pas `node_modules` par un lien : le cache des textes d'Astro (`node_modules/.astro`) remettrait l'ancien texte de l'une dans la page de l'autre, sans erreur.
- Sans carte graphique, lancer Chromium avec `--use-angle=swiftshader --enable-unsafe-swiftshader`.
