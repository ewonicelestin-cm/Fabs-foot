# Fab's Foot ⚽

Application React + TypeScript + Vite utilisant un instantané de données football officielles, publié sans clé API.

## Fonctionnalités

- Tableau de bord football
- Matchs officiels à venir sur les cinq prochains jours
- Résultats et calendriers par compétition
- Classements
- Meilleurs buteurs
- Liste des compétitions disponibles
- Recherche de clubs
- Gestion des états chargement / erreur
- Rafraîchissement manuel
- Interface responsive sombre
- Sources officielles contrôlées toutes les 30 minutes par GitHub Actions
- Affichage limité aux matchs vérifiés prévus dans les cinq prochains jours GMT+1, sans doublons
- Couverture et statistiques manquantes signalées sans inventer de données
- Sélection de quatre pronostics à potentiel, fondée sur les statistiques IA disponibles et les choix experts publiés

## Installation

1. Installer Node.js 20+.
2. Installer les dépendances :

```bash
npm install
```

3. Lancer en développement :

```bash
npm run dev
```

4. Construire :

```bash
npm run build
```

## Actualisation des données

Le workflow `.github/workflows/refresh-official-match-data.yml` contrôle les sources toutes les 30 minutes et peut également être lancé manuellement depuis l’onglet Actions en choisissant les calendriers officiels, les pronostics experts ou les deux. Chaque exécution teste les collecteurs avant de récupérer les données. Le référentiel `scripts/match_sources.json` centralise les calendriers et sites de pronostics choisis, avec un adaptateur validé pour chaque flux : données structurées JSON-LD, API officielle de la Premier League, ou API officielle de l’UEFA Champions League. Les sources sans adaptateur fiable restent explicitement manuelles. Les URL sont limitées aux hôtes approuvés par le code; aucune protection de site n’est contournée. Les rencontres sont filtrées à la fenêtre future de cinq jours, les horaires sont convertis en GMT+1 et les doublons fusionnés avant publication. Le workflow conserve les états et volumes par source dans le snapshot. L’IA analyse les rencontres récupérées, mais n’en crée pas. Le déploiement Vercel doit être configuré pour redéployer après ces commits.

Pour lancer la collecte localement :

```bash
npm run refresh:official-data
```

Le collecteur utilise uniquement des pages et flux publics sans authentification. Il n’essaie pas de contourner les protections des sites. Les résultats récents de Premier League alimentent les statistiques des équipes ; si l’historique vérifié manque, le modèle affiche une estimation de secours explicitement signalée comme moins fiable. Une source inaccessible ou ne publiant pas de données lisibles est indiquée comme couverture partielle ou indisponible.

Le workflow actualise aussi `public/data/expert-predictions.json` toutes les 30 minutes. FootballPredictions.NET est la seule source actuellement collectée automatiquement : les calendriers sont lus depuis ses pages publiques et seuls les choix explicitement libellés « Full-Time Result Prediction » sont importés, avec lien, attribution et horodatage. Les rencontres issues de cette programmation restent identifiées comme publiées par un site tiers et non confirmées par l’organisateur officiel. Les autres sélections ne sont jamais déduites d’un score exact, d’un pari combiné ou d’un pronostic IA.

L’accueil présente jusqu’à quatre sélections 1/2, classées selon la probabilité IA, la disponibilité d’un historique vérifié et l’alignement avec un pronostic expert explicite. Les choix sont des estimations, jamais des garanties; faute de cotes collectées, l’application ne calcule pas de valeur bookmaker.

Football Whispers reste en lien manuel tant qu’un extracteur 1N2 fiable n’est pas validé. Forebet et PredictZ restent manuels après des refus d’accès HTTP 403; aucune protection ni restriction `robots.txt` n’est contournée. Le comparateur affiche l’état de collecte par source et distingue les choix importés, saisis manuellement et le secours IA. Aucun contenu d’analyse ni aucune cote tierce n’est importé.

Les projections IA de tirs cadrés et de corners sont des estimations dérivées des buts et de la forme récents, pas des statistiques de match observées. Si l’historique est incomplet, une estimation de secours basée sur une référence neutre est affichée et signalée comme moins fiable.
