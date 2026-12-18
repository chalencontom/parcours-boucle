# Cahier des charges : générateur de parcours

## Objectif
Générer en quelques secondes une boucle de course à pied ou de vélo gravel depuis n'importe quel point, la visualiser, puis l'exporter vers une montre Garmin ou une appli de navigation.

## Utilisateur
Usage personnel, surtout sur téléphone, parfois sur ordinateur.

## Fonctions indispensables (version 1)
- Carte avec point de départ choisi par clic ou déplacement (par défaut : le dernier départ utilisé).
- Choix du sport : course à pied, vélo de route, gravel.
- Choix de la distance cible (en km).
- Génération d'une boucle affichée sur la carte.
- Bouton « Une autre » pour obtenir une variante.
- Affichage de la distance réelle et du dénivelé.
- Export GPX.

## Fonctions souhaitées (versions suivantes)
- Départ depuis une adresse ou la position actuelle.
- Profil d'altitude.
- Historique des parcours, pour éviter de refaire les mêmes.
- Préférence pour les chemins ou les routes calmes.
- Parcours aller-retour en plus de la boucle.
- Lien Google Maps avec points de passage.

## Contraintes
- Gratuit (outils et hébergement).
- Fonctionne dans un navigateur, sans installation.
- Interface en français, adaptée au mobile.
- Pas de compte utilisateur ni de base de données au départ.

## Critères de réussite
- Une boucle générée en moins de quelques secondes.
- Deux clics sur « Une autre » donnent des parcours nettement différents.
- Le GPX s'importe dans Garmin Connect et apparaît sur la montre.
- Les boucles gravel évitent les sentiers techniques et les routes très passantes.

## Points à vérifier au démarrage
- Quel moteur de routage donne les meilleurs parcours gravel sur les trajets habituels (OpenRouteService, BRouter, autre).
- Limites et conditions d'usage de l'offre gratuite choisie.
- Fonctionnement exact de l'import GPX dans Garmin Connect.
