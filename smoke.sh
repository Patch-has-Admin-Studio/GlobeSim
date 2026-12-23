#!/bin/sh
set -eu
docker build --target build -t globesim-check:build .
docker run --rm --cpus=1.5 --memory=1g globesim-check:build cargo test --locked --release -j 1
docker build -t globesim-check:local .
docker run --rm --cpus=1.5 --memory=1g globesim-check:local 10000 > replay-a.log
docker run --rm --cpus=1.5 --memory=1g globesim-check:local 10000 > replay-b.log
cmp replay-a.log replay-b.log
cat replay-a.log
container=$(docker run -d --cpus=1.5 --memory=1g -p 127.0.0.1::8080 globesim-check:local)
trap 'docker rm -f "$container" >/dev/null' EXIT
url="http://$(docker port "$container" 8080/tcp)"
curl --retry 8 --retry-delay 1 --retry-all-errors -fsS "$url/api/state" | grep -q '"pop":1152'
curl -fsS -H 'Content-Type: application/json' -d '{"cmd":"10","tile":0}' "$url/api/power" >/dev/null
docker restart "$container" >/dev/null
url="http://$(docker port "$container" 8080/tcp)"
curl --retry 8 --retry-delay 1 --retry-all-errors -fsS "$url/api/state" | grep -q '"speed":10'
curl -fsS "$url/" | grep -q GlobeSim
test "$(curl -fsS "$url/api/mesh" | wc -c)" -eq 1228844
test "$(curl -fsS "$url/api/surface" | wc -c)" -eq 245772
docker stats "$container" --no-stream --format '{{.MemUsage}}'
echo "Smoke tests passed"
