@echo off
chcp 65001 >nul
cd /d "%~dp0"
docker compose stop
echo The village has stopped. Everything is kept.
pause
