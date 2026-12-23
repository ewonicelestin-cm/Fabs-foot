#!/bin/bash
# Script de sauvegarde PostgreSQL pour Fab's Foot
BACKUP_DIR="./backups"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
FILENAME="$BACKUP_DIR/fabs_foot_backup_$TIMESTAMP.sql"

mkdir -p $BACKUP_DIR
docker exec -t fabs_foot_postgres pg_dump -U postgres fabs_foot_db > $FILENAME
echo "Sauvegarde réussie : $FILENAME"
