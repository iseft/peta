#!/usr/bin/env bash
# Writes apps/api/.env and apps/mobile/.env from their committed .env.example
# templates. Neither holds a secret: local development needs none, and
# production secrets live in 1Password and on Railway only. Add variables to
# the templates, never to the generated files.

set -euo pipefail

cd "$(dirname "$0")/.."

for app in api mobile; do
  cp "apps/$app/.env.example" "apps/$app/.env"
  chmod 600 "apps/$app/.env"
  echo "wrote apps/$app/.env"
done
