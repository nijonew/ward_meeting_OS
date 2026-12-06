#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || -z "$1" ]]; then
  echo "Usage: $0 <disposable-postgres-database>" >&2
  exit 2
fi

cd "$(dirname "$0")/.."
for fixture in tests/sql/*.sql; do
  echo "Testing $fixture"
  psql -X --set ON_ERROR_STOP=1 --dbname="$1" --file="$fixture"
done
