#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22.5 or newer is required. Install it from https://nodejs.org/"
  exit 1
fi
node scripts/setup.mjs || exit 1
exec npm start
