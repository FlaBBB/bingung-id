#!/usr/bin/env bash
# Runs the API and the web dev server together. Ctrl-C stops both.
set -euo pipefail
cd "$(dirname "$0")/.."

trap 'kill 0' EXIT INT TERM
(cd server && bun run dev) &
(cd web && bun run dev) &
wait
