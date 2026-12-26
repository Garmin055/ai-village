#!/bin/bash
# Start AI Village (Mac, Linux)
cd "$(dirname "$0")" || exit 1
say() { printf '\n%s\n' "$1"; }; quit() { say "$1"; [ -t 0 ] && read -r -p 'Press Enter to close.' _; exit 1; }
open_() { if command -v open >/dev/null; then open "$1"; elif command -v xdg-open >/dev/null; then xdg-open "$1" >/dev/null 2>&1; fi; }
command -v docker >/dev/null || { open_ https://www.docker.com/products/docker-desktop/; quit 'Docker is not installed. Install Docker Desktop from the page that just opened, start it, and run this again.'; }
docker info >/dev/null 2>&1 || { [ "$(uname)" = Darwin ] && open -a Docker; say 'Starting Docker.'; for i in $(seq 60); do docker info >/dev/null 2>&1 && break; sleep 2; done; docker info >/dev/null 2>&1 || quit 'Docker did not start. Open Docker Desktop and run this again.'; }
say 'Preparing the village. The first time takes about 10 to 20 minutes.'
docker compose up -d --build || quit 'That did not work. Please check the messages above.'
P=$(docker compose port app 3995 | sed 's/.*://'); for i in $(seq 90); do K=$(docker compose exec -T app cat /data/access_key 2>/dev/null); [ -n "$K" ] && docker compose exec -T app node -e "fetch('http://127.0.0.1:3995/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" 2>/dev/null && break; sleep 1; done
[ -n "$K" ] || quit 'The village did not start. Please check: docker compose logs'
U="http://localhost:$P/#k=$K"; say "The village is open. Go to this address (keep it to yourself):"; echo "$U"; open_ "$U"
