#!/bin/sh
set -eu

apply_dir() {
  dir="$1"
  label="$2"

  if [ ! -d "$dir" ]; then
    echo "Skipping missing $label directory: $dir"
    return
  fi

  for file in "$dir"/*.sql; do
    [ -e "$file" ] || continue
    echo "Applying $label: $file"
    psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f "$file"
  done
}

apply_dir /docker-entrypoint-initdb.d/migrations migrations
apply_dir /docker-entrypoint-initdb.d/seeds seeds
