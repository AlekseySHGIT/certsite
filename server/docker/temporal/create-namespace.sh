#!/bin/sh
# Waits for the Temporal frontend and registers the application namespace (idempotent).
set -eu
ADDR="${TEMPORAL_ADDRESS:-temporal:7233}"
NS="${TEMPORAL_NAMESPACE:-certsite}"
RETENTION="${TEMPORAL_NAMESPACE_RETENTION:-720h}"

i=0
until temporal operator cluster health --address "$ADDR" >/dev/null 2>&1; do
  i=$((i+1)); [ "$i" -ge 60 ] && { echo "Temporal is not healthy"; exit 1; }
  echo "waiting for Temporal ($i)..."; sleep 3
done

if temporal operator namespace describe -n "$NS" --address "$ADDR" >/dev/null 2>&1; then
  echo "Namespace '$NS' already exists"
else
  temporal operator namespace create -n "$NS" --retention "$RETENTION" --address "$ADDR"
  echo "Namespace '$NS' created (retention $RETENTION)"
fi
