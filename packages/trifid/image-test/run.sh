#!/bin/sh
#
# Smoke tests of the Docker image of Trifid.
#
# It starts an Oxigraph SPARQL endpoint with the data of `data.nt`, and two
# containers of the image: the default instance (`docker-sparql`), that uses
# the endpoint, and the `docker-fetch` instance, that loads `data.nt` itself.
# It then runs `image.test.ts` against both, and fails if a container logs an
# error. The containers and the network are removed at the end.
#
# Usage: run.sh [image], with `trifid:smoke` as the default image.
# It needs Docker, curl and Node.js.

set -eu

image="${1:-trifid:smoke}"
dir="$(cd "$(dirname "$0")" && pwd)"
prefix="trifid-image-test"
endpoint_port=17878
sparql_port=18080
fetch_port=18081

cleanup() {
  docker rm -f "${prefix}-endpoint" "${prefix}-sparql" "${prefix}-fetch" > /dev/null 2>&1 || true
  docker network rm "${prefix}" > /dev/null 2>&1 || true
}
trap cleanup EXIT
cleanup

# Wait until a URL answers with a success status.
wait_for() {
  for _ in $(seq 1 60); do
    if curl -sf -o /dev/null "$1"; then
      return 0
    fi
    sleep 1
  done
  echo "No answer from $1 in time" >&2
  return 1
}

show_logs() {
  for name in endpoint sparql fetch; do
    echo "::group::Logs of ${prefix}-${name}"
    docker logs "${prefix}-${name}" 2>&1 || true
    echo "::endgroup::"
  done
}

docker network create "${prefix}" > /dev/null

echo "Starting the SPARQL endpoint"
docker run -d --name "${prefix}-endpoint" --network "${prefix}" \
  -p "127.0.0.1:${endpoint_port}:7878" \
  ghcr.io/oxigraph/oxigraph:0.5.14 serve --bind 0.0.0.0:7878 --union-default-graph > /dev/null
wait_for "http://127.0.0.1:${endpoint_port}/query?query=ASK%7B%7D" || { show_logs; exit 1; }
curl -sf -X POST -H 'Content-Type: application/n-triples' \
  --data-binary "@${dir}/data.nt" "http://127.0.0.1:${endpoint_port}/store?graph=http%3A%2F%2Fexample.org%2Fgraph"

echo "Starting the instances of ${image}"
docker run -d --name "${prefix}-sparql" --network "${prefix}" \
  -p "127.0.0.1:${sparql_port}:8080" \
  -e SPARQL_ENDPOINT_URL="http://${prefix}-endpoint:7878/query" \
  -e DATASET_BASE_URL=http://example.org/ \
  "${image}" > /dev/null
docker run -d --name "${prefix}-fetch" --network "${prefix}" \
  -p "127.0.0.1:${fetch_port}:8080" \
  -v "${dir}/data.nt:/data/data.nt:ro" \
  -e TRIFID_CONFIG=instances/docker-fetch/config.yaml \
  -e FETCH_HANDLER_FILE=/data/data.nt \
  -e DATASET_BASE_URL=http://example.org/ \
  "${image}" > /dev/null
wait_for "http://127.0.0.1:${sparql_port}/healthz" || { show_logs; exit 1; }
wait_for "http://127.0.0.1:${fetch_port}/healthz" || { show_logs; exit 1; }

echo "Running the tests"
status=0
TRIFID_URLS="http://127.0.0.1:${sparql_port},http://127.0.0.1:${fetch_port}" \
  node --test "${dir}/image.test.ts" || status=$?

for name in sparql fetch; do
  if docker logs "${prefix}-${name}" 2>&1 | grep -E '\] (ERROR|FATAL) \(' > /dev/null; then
    echo "${prefix}-${name} logged errors" >&2
    status=1
  fi
done

if [ "${status}" -ne 0 ]; then
  show_logs
fi
exit "${status}"
