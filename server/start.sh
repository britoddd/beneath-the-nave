#!/bin/sh
# Runs the game and its leaderboard in Docker, and again after a reboot: sh start.sh [port]
# The scores are kept in nave-scores, beside this folder, so replacing the game never touches them.
set -e
cd "$(dirname "$0")"
port="${1:-8090}"
mkdir -p ../nave-scores
docker pull node:24-alpine
docker rm -f nave >/dev/null 2>&1 || true
docker run -d --name nave --restart unless-stopped --user "$(id -u):$(id -g)" \
  -p "$port:8090" -v "$PWD:/game:ro" -v "$(cd ../nave-scores && pwd):/data" \
  node:24-alpine node /game/server.mts /data
echo "Ready on port $port"
