# Fab's Foot Backend & n8n Integration

Ce dossier contient l'API backend sécurisée (Node.js/Express) et les migrations PostgreSQL pour la plateforme **Fab's Foot**.

## 🚀 Installation & Lancement

1. Installer les dépendances :
   ```bash
   npm install
   ```
2. Configurer les variables d'environnement (`.env`) :
   ```env
   PORT=4000
   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/fabs_foot_db
   ```
3. Lancer le serveur :
   ```bash
   npm start
   ```

## 📡 Endpoints API

* `GET /api/health` : Vérification de l'état du serveur et de PostgreSQL.
* `GET /api/matches?date=YYYY-MM-DD` : Récupération des matchs du jour ou à venir.
* `POST /api/matches` : Création ou mise à jour d'un match (utilisé par n8n).
* `GET /api/expert-predictions` : Publications externes stockées, avec la source et le lien d’origine.
* `POST /api/expert-predictions` : Enregistrement d’une publication structurée reçue depuis n8n.
* `GET /api/stats/:teamName` : Récupération des statistiques historiques d'une équipe.

Avant le démarrage, appliquez `migrations/002_expert_predictions.sql` aux bases existantes. Importez puis activez `FF-05-expert-sync.json` pour recevoir les publications. L’application lit le résultat via `GET /api/expert-predictions`. Les collecteurs n8n des sites choisis doivent envoyer des objets contenant `sourceName`, `sourceUrl` (HTTPS), `homeTeam`, `awayTeam`, `market`, `choice` et `publishedAt`. Les champs `confidence`, `odds`, `analysis` et `matchId` sont facultatifs et ne doivent être fournis que s’ils sont publiés par la source.

## ⚙️ Workflows n8n
Les workflows d'automatisation se trouvent dans `n8n/workflows/` (FF-01, FF-02, FF-03, FF-04, FF-05, FF-08, FF-09).
