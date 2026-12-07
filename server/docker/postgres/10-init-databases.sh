#!/bin/bash
# Runs once, on the first start of an empty data volume.
# Creates the roles and databases used by Temporal and by the certsite application.
set -euo pipefail

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<-SQL
  CREATE ROLE temporal WITH LOGIN CREATEDB PASSWORD '${TEMPORAL_DB_PASSWORD}';
  CREATE ROLE certsite WITH LOGIN PASSWORD '${CERTSITE_DB_PASSWORD}';
  -- read-only (for business tables) role used by the REST API
  CREATE ROLE certsite_api WITH LOGIN PASSWORD '${CERTSITE_API_DB_PASSWORD}';
  CREATE DATABASE certsite OWNER certsite;
SQL
echo "certsite: roles 'temporal', 'certsite', 'certsite_api' and database 'certsite' created"
