# Fab's Foot ⚽

Application React + TypeScript + Vite utilisant un instantané de calendriers issus de sources de référence, publié sans clé API.

## Fonctionnalités

- Tableau de bord football
- Matchs du jour
- Résultats et calendriers par compétition
- Classements
- Meilleurs buteurs
- Liste des compétitions disponibles
- Recherche de clubs
- Gestion des états chargement / erreur
- Rafraîchissement manuel
- Interface responsive sombre
- Calendriers récupérés via le pipeline n8n, la référence publique de secours ou la liste exacte, toutes les 2 heures par GitHub Actions
- Couverture et statistiques manquantes signalées sans inventer de données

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

Le workflow `.github/workflows/refresh-official-match-data.yml` récupère les calendriers toutes les 2 heures depuis l’unique webhook `N8N_MATCHES_API_URL`, puis depuis la référence publique ESPN en secours et enfin depuis `scripts/fixtures_exact_list.txt`. Les workflows FF-01 et FF-02 peuvent utiliser des sites de paris sportifs ou des sites officiels configurés dans n8n, mais aucune clé API, aucun secret fournisseur et aucune collecte directe depuis l’application ne sont autorisés. Si aucune source ne répond, le dernier snapshot publié est conservé tel quel afin que l’application continue d’afficher des rencontres chaque jour ; le bandeau de couverture partielle signale alors l’indisponibilité. Le workflow publie `public/data/official-matches.json` uniquement lorsque les données changent.

Pour lancer la collecte localement :

```bash
npm run refresh:official-data
```

Le collecteur utilise des flux publics sans authentification et ne contourne aucune protection. TheSportsDB est un agrégateur de calendriers, pas l’organisateur officiel de toutes les compétitions ; les sources officielles UEFA sont utilisées en complément. Les statistiques d’équipes (`teamStats`) sont désormais calculées à partir des résultats terminés collectés sur une fenêtre glissante (`RESULT_WINDOW_DAYS`, 14 jours par défaut) : elles alimentent réellement le moteur de pronostics au lieu de la seule estimation de secours. Si aucun résultat n’est disponible, le modèle affiche une estimation de secours explicitement signalée comme moins fiable.

Pour que l’application installée (Android) reçoive les rencontres du jour sans être reconstruite, définissez `VITE_MATCH_SNAPSHOT_URL` vers le snapshot publié (par exemple l’URL brute GitHub de `public/data/official-matches.json`) : l’application le relit automatiquement toutes les 10 minutes.

Les pronostics IA sont comparés aux publications effectivement reçues depuis n8n. FF-05 accepte une publication avec la source, le lien original, les équipes, le marché, le choix et la date ; le backend les stocke et les expose en lecture via `GET /api/expert-predictions`. La migration `backend/migrations/002_expert_predictions.sql` doit être appliquée à PostgreSQL. Configurez `VITE_EXPERT_PREDICTIONS_API_URL` au build et activez FF-05. Les collecteurs propres à chaque site de pronostics doivent envoyer leurs publications au webhook FF-05 ; ce dépôt ne scrape pas ces sites automatiquement et n’invente pas leurs choix. La rubrique « Pronostics Experts » est consacrée aux sites d’experts dédiés : la liste par défaut (FootballPredictions.NET) peut être étendue via `VITE_EXPERT_SITES`, au format `Nom|https://url` séparé par des virgules ; les sources non dédiées restent masquées sauf activation manuelle. Un consensus n’est présenté que pour au moins deux sites distincts sur le même match et le même marché ; cela ne garantit pas le résultat.

Toutes les compétitions et championnats sont dynamiques : chaque nouvelle valeur `strCompetition` ou `strLeague` reçue depuis n8n est affichée et analysée par le moteur sans liste blanche. Aucun championnat supplémentaire ne nécessite une modification du frontend. Les sections Ligues majeures restent des raccourcis facultatifs ; l’onglet « Toutes » affiche toujours l’ensemble des rencontres.

Les projections IA de tirs cadrés et de corners sont des estimations dérivées des buts et de la forme récents, pas des statistiques de match observées. Si l’historique est incomplet, une estimation de secours basée sur une référence neutre est affichée et signalée comme moins fiable.
