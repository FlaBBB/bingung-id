#!/usr/bin/env bash
# Installed on the VPS as ~/bingung-id/deploy.sh and bound to the CI key through a
# forced command in ~/.ssh/authorized_keys, so that key can only run "load" and "up <sha>".
# Edit it here, then copy it to the server by hand: CI never overwrites it.
set -euo pipefail
cd "$(dirname "$0")"

app=bingung-id
cmd="${SSH_ORIGINAL_COMMAND:-${*:-}}"

deploy() {
  local tag="$1" prev=""
  [[ -f .current_tag ]] && prev="$(cat .current_tag)"
  docker image inspect "$app:$tag" >/dev/null   # fails when the image was not loaded

  docker run --rm --entrypoint cat "$app:$tag" /app/deploy/docker-compose.prod.yml > docker-compose.yml.new
  mv docker-compose.yml.new docker-compose.yml

  TAG="$tag" docker compose up -d --remove-orphans

  for _ in $(seq 1 30); do
    status="$(docker inspect -f '{{.State.Health.Status}}' "$app-app-1" 2>/dev/null || echo none)"
    [[ "$status" == "healthy" ]] && { echo "$tag" > .current_tag; echo "deployed $tag"; cleanup "$tag" "$prev"; return 0; }
    sleep 5
  done

  echo "health check failed for $tag" >&2
  docker compose logs --tail 40 app >&2 || true
  if [[ -n "$prev" ]]; then
    echo "rolling back to $prev" >&2
    TAG="$prev" docker compose up -d --remove-orphans
  fi
  return 1
}

cleanup() {   # keep current, previous and one spare image of this repository only
  local keep1="$1" keep2="$2"
  docker images "$app" --format '{{.Tag}}' | grep -vxF "$keep1" | grep -vxF "${keep2:-none}" | tail -n +2 \
    | xargs -r -I{} docker rmi "$app:{}" >/dev/null 2>&1 || true
}

exec 9>.deploy.lock
flock -n 9 || { echo "another deploy is running" >&2; exit 3; }

case "$cmd" in
  load)  gunzip | docker load ;;
  up\ *) tag="${cmd#up }"
         [[ "$tag" =~ ^[0-9a-f]{7,40}$ ]] || { echo "invalid tag" >&2; exit 2; }
         deploy "$tag" ;;
  *)     echo "command rejected" >&2; exit 2 ;;
esac
