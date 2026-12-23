#!/bin/bash
# Script de restauration PostgreSQL pour Fab's Foot
if [ -z "$1" ]; then
  echo "Usage: ./restore_db.sh <backup_file.sql>"
  exit 1
fi

BACKUP_FILE=$1
docker exec -i fabs_foot_postgres psql -U postgres -d fabs_foot_db < $BACKUP_FILE
echo "Restauration terminée à partir de $BACKUP_FILE"
