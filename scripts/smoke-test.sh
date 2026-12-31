#!/usr/bin/env bash
# Starts the built image (variable IMAGE) the way it runs in production: fixed user, read-only, no capabilities.
set -euo pipefail
: "${IMAGE:?IMAGE is missing}"

data="${RUNNER_TEMP:-$(mktemp -d)}/roll-with-it-data"
mkdir -p "$data" && sudo chown 1000:4096 "$data"
docker run -d --name rwi-smoke --user 1000:4096 --read-only --tmpfs /tmp -v "$data:/data" \
  --cap-drop ALL --security-opt no-new-privileges:true --init \
  -e SETUP_CODE=smoke-test -p 127.0.0.1:8080:8080 "$IMAGE" > /dev/null
trap 'docker logs rwi-smoke; docker rm -f rwi-smoke > /dev/null' EXIT

base=http://127.0.0.1:8080
for _ in $(seq 1 30); do
  if curl -fsS $base/health > /dev/null; then break; fi
  sleep 1
done
status=0
fail() { echo "::error::$1"; status=1; }
curl -fsS $base/health > /dev/null || fail 'health does not answer'
# grep reads to the end: with -q it stops at the first hit, and curl then fails because nobody takes the rest
curl -fsS $base/ | grep 'id="app"' > /dev/null || fail 'player page is missing'
curl -fsS $base/leitung | grep 'id="app"' > /dev/null || fail 'game master page is missing'
curl -fsS $base/uebung | grep 'id="app"' > /dev/null || fail 'chat room is missing'
curl -fsS $base/heroquest | grep 'id="app"' > /dev/null || fail 'HeroQuest page is missing'
curl -fsS $base/killteam | grep 'id="app"' > /dev/null || fail 'Kill Team page is missing'
curl -fsS $base/bloodbowl | grep 'id="app"' > /dev/null || fail 'Blood Bowl page is missing'
curl -fsS $base/karten | grep 'id="app"' > /dev/null || fail 'card page is missing'
curl -fsS $base/helfer.mjs | grep 'Claude' > /dev/null || fail 'laptop helper is missing'
[ "$(curl -s -o /dev/null -w '%{http_code}' $base/api/lead/adventure)" = 401 ] || fail 'the adventure is open to everybody'
[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST $base/mcp)" = 401 ] || fail 'the MCP endpoint is open'
docker exec rwi-smoke test -f /data/table.db || fail 'no database'
docker exec rwi-smoke sh -c 'command -v bzip2' > /dev/null || fail 'bzip2 is missing'
docker exec rwi-smoke node -e "import('sherpa-onnx-node').then(m => process.exit((m.default ?? m).OfflineRecognizer ? 0 : 1), e => { console.error(e); process.exit(1) })" ||
  fail 'speech recognition cannot be loaded'
exit $status
