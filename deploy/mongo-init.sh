#!/bin/bash
# Runs once on first Mongo data-volume init (empty /data/db).
# Root already exists via MONGO_INITDB_ROOT_*. Creates the application user.
set -euo pipefail

: "${MONGO_INITDB_ROOT_USERNAME:?}"
: "${MONGO_INITDB_ROOT_PASSWORD:?}"
: "${MONGO_APP_USERNAME:?}"
: "${MONGO_APP_PASSWORD:?}"
MONGO_APP_DB="${MONGO_APP_DB:-dropv-ops}"

mongosh --quiet \
  -u "${MONGO_INITDB_ROOT_USERNAME}" \
  -p "${MONGO_INITDB_ROOT_PASSWORD}" \
  --authenticationDatabase admin <<EOF
db.getSiblingDB("${MONGO_APP_DB}").createUser({
  user: "${MONGO_APP_USERNAME}",
  pwd: "${MONGO_APP_PASSWORD}",
  roles: [ { role: "readWrite", db: "${MONGO_APP_DB}" } ]
});
print("Created Mongo app user ${MONGO_APP_USERNAME} on ${MONGO_APP_DB}");
EOF
