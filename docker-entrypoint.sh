#!/bin/sh
# Container startup: provision the runtime data dirs from the committed
# seed snapshots on first boot (data/seed is in git; data/mtg +
# data/geschenke are runtime state and gitignored), then hand over to the
# data server. The compose file bind-mounts ./data, so the provisioned
# files live in the repo folder and survive container recreation.
set -e
for family in mtg geschenke; do
  if [ ! -d "/app/data/$family" ] && [ -d "/app/data/seed/$family" ]; then
    cp -r "/app/data/seed/$family" "/app/data/$family"
  fi
done
mkdir -p /app/data/assets
exec node serve.mjs
