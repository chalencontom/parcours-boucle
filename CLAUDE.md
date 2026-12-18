# Générateur de parcours (course à pied et vélo gravel)

## Contexte
Application web **perso et gratuite**. Elle génère des boucles de course à pied et de vélo (route / gravel) à partir d'un point de départ et d'une distance cible, puis exporte le tracé en GPX pour Garmin Connect (montre Garmin) et pour d'autres applis (Google Maps, Komoot, etc.).

Problème à résoudre : l'utilisateur en a vite marre de refaire toujours la même route et ne veut pas passer du temps à en chercher une nouvelle. L'appli doit proposer rapidement un parcours différent à chaque fois, depuis n'importe quel endroit.

## À propos de l'utilisateur
- Débutant ou presque en développement : explique les choix techniques simplement, en français, sans jargon inutile.
- Départ par défaut : le dernier départ utilisé, gardé dans le `localStorage`. Aucun lieu personnel ne doit apparaître dans le dépôt (il est public).
- Il a un VTT mais n'aime pas faire du VTT technique : pour le vélo, viser du **gravel** (chemins roulants, routes calmes, pas de sentiers techniques).
- Il préfère un résultat qui marche et qu'il comprend à une architecture sophistiquée.

## Principes
- **Simple d'abord** : site statique (HTML, CSS, JavaScript), sans framework lourd, sans serveur à gérer. Ajouter un outil de build (Vite par exemple) seulement si ça apporte un vrai gain.
- **100 % gratuit** : cartes OpenStreetMap + Leaflet, API de routage avec offre gratuite, hébergement gratuit (GitHub Pages ou Cloudflare Pages).
- **Utilisable sur téléphone** : Il l'utilisera surtout depuis son mobile. Interface responsive dès le départ.
- **Interface en français.**
- Avancer **par petites étapes testables**. Après chaque étape, lui expliquer comment la tester et attendre son retour avant de passer à la suivante.
- Ne jamais écrire de clé d'API en dur dans un fichier versionné : la mettre dans un fichier de config local ignoré par git (`.gitignore`), et lui expliquer comment la renseigner.

## Stack
- Carte : Leaflet + tuiles OpenStreetMap.
- Routage : commencer par OpenRouteService (mode boucle `round_trip` avec distance cible et graine pour varier). Tester aussi BRouter pour son profil gravel et comparer la qualité des parcours sur ses trajets habituels. Vérifier la documentation et les conditions d'usage à jour avant de coder.
- OpenRouteService : adresse `https://api.heigit.org/openrouteservice` (l'ancienne `api.openrouteservice.org` est abandonnée). Offre gratuite : 2 000 calculs par jour, 40 par minute.
- BRouter (gravel, par défaut) : `https://brouter.de/brouter`, sans clé, profil `gravel`, mode boucle `engineMode=4` avec `roundTripDistance` (un rayon, pas une distance : la boucle fait environ 4,5 fois le rayon, corrigé par un second appel si l'écart dépasse 15 %) et `roundTripStartDirection` pour varier. Choix du service gravel dans Réglages.
- Clé d'API : saisie dans l'appli et gardée dans le `localStorage` du navigateur. Un fichier de config ignoré par git ne serait pas publié sur GitHub Pages.
- Cache : à chaque mise à jour, augmenter le numéro `?v=` de `app.js` et `style.css` dans `index.html`, ainsi que la version affichée dans la fenêtre Réglages.
- Export : fichier GPX généré côté navigateur.
- Données : `localStorage` pour l'historique (pas de base de données au début).

## Plan par étapes
1. **Carte** : afficher une carte centrée sur le départ par défaut, avec un point de départ déplaçable (clic sur la carte).
2. **Boucle** : choisir sport (course, vélo route, gravel) et distance, générer et afficher une boucle.
3. **Variantes** : bouton « Une autre » qui produit une boucle différente (changer la graine).
4. **Export GPX** : bouton de téléchargement, avec un nom de fichier clair (ex. `gravel-35km-2026-12-18.gpx`). Vérifier que le fichier s'importe bien dans Garmin Connect (web, section Parcours).
5. **Départ libre** : recherche d'adresse (géocodage) et bouton « ma position ».
6. **Infos du parcours** : distance réelle, dénivelé positif, profil d'altitude.
7. **Historique** : enregistrer les parcours faits ou aimés pour éviter les doublons et pouvoir les retrouver.
8. **Plus tard** : préférence chemins / routes calmes, aller-retour, lien Google Maps avec points de passage, mode sombre.

## Export : points d'attention
- **Montre Garmin** : import du GPX dans Garmin Connect (web) comme parcours, puis synchronisation vers la montre. Pas d'envoi direct (l'API Garmin est réservée aux développeurs agréés).
- **Google Maps** : n'ouvre pas les GPX directement. Options : lien avec points de passage (nombre limité, donc approximatif) ou import dans Google My Maps.

## Confidentialité
- Le dépôt et le site sont publics : ne jamais y écrire de nom, d'adresse, de lieu de vie, d'e-mail ou de modèle d'appareil de l'utilisateur.

## Règles de travail pour Claude Code
- Commenter le code en français, de façon courte et utile.
- Garder les fichiers peu nombreux et lisibles (`index.html`, `style.css`, `app.js`, éventuellement un dossier `js/` si ça grossit).
- Après chaque modification importante, résumer en quelques phrases ce qui a changé et comment l'essayer.
- Faire un commit git clair à la fin de chaque étape.
- En cas de doute sur un choix technique, proposer 2 options maximum avec une recommandation.
