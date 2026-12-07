@echo off
rem Starts the whole stack: PostgreSQL 18, Temporal 1.32, API, worker and the site.
cd /d "%~dp0"
where docker >nul 2>nul || (echo Docker is not installed. Install Docker Desktop: https://www.docker.com/products/docker-desktop/ & pause & exit /b 1)
docker info >nul 2>nul || (echo Docker Desktop is not running. Start Docker Desktop, wait until it says "Engine running", then run this file again. & pause & exit /b 1)
if not exist .env copy .env.example .env >nul
echo Building and starting containers (first run takes 3-5 minutes)...
docker compose up -d --build
if errorlevel 1 (echo. & echo Start failed. Logs: & docker compose logs --tail 40 & pause & exit /b 1)
echo Waiting for the API...
for /l %%i in (1,1,60) do (curl -sf http://localhost:8081/api/health >nul 2>nul && goto ok & timeout /t 3 >nul)
echo API did not answer in 3 minutes. Logs: & docker compose ps & docker compose logs api worker --tail 40 & pause & exit /b 1
:ok
echo.
echo Ready!  Site: http://localhost:3000   API: http://localhost:8081/api   Temporal UI: http://localhost:8088
start http://localhost:3000
pause
