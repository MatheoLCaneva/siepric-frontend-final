#!/usr/bin/env bash
set -euo pipefail

if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: no se encontró Node.js. Instalá Node.js 20 o superior."
  exit 1
fi
if ! command -v npm >/dev/null 2>&1; then
  echo "ERROR: no se encontró npm."
  exit 1
fi

npm ci

echo
echo "Frontend listo. Para iniciarlo:"
echo "  npm run dev"
