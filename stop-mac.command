#!/bin/bash
cd "$(dirname "$0")" && docker compose stop && echo "The village has stopped. Everything is kept."
