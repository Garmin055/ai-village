@echo off
chcp 65001 >nul
cd /d "%~dp0"
where docker >nul 2>nul
if errorlevel 1 (
  echo Docker is not installed. Install Docker Desktop from the page that opens, start it, and run this again.
  start "" https://www.docker.com/products/docker-desktop/
  pause
  exit /b 1
)
docker info >nul 2>nul
if errorlevel 1 (
  echo Please start Docker Desktop first. Once the whale icon stops moving, run this again.
  pause
  exit /b 1
)
echo Preparing the village. The first time takes about 10 to 20 minutes.
docker compose up -d --build
if errorlevel 1 (
  echo That did not work. Please check the messages above.
  pause
  exit /b 1
)
set KEY=
set N=0
:wait
set /a N+=1
if %N% gtr 90 goto fail
timeout /t 1 /nobreak >nul
docker compose exec -T app node -e "fetch('http://127.0.0.1:3995/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" >nul 2>nul
if errorlevel 1 goto wait
for /f "usebackq delims=" %%k in (`docker compose exec -T app cat /data/access_key`) do set KEY=%%k
for /f "usebackq tokens=2 delims=:" %%p in (`docker compose port app 3995`) do set PORTNO=%%p
echo The village is open. Go to this address and keep it to yourself.
echo http://localhost:%PORTNO%/#k=%KEY%
start "" "http://localhost:%PORTNO%/#k=%KEY%"
pause
exit /b 0
:fail
echo The village did not start. Please check: docker compose logs
pause
exit /b 1
