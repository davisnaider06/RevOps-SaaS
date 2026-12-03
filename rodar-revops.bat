@echo off
title RevOps - setup
cd /d "%~dp0backend"
if not exist .env copy .env.example .env
echo === Subindo o banco (Docker) ===
docker compose up -d
if errorlevel 1 (echo Docker nao respondeu. Abra o Docker Desktop e rode de novo. & pause & exit /b 1)
echo === Instalando backend ===
call npm install
echo === Aplicando migrations ===
call npx prisma migrate deploy
call npx prisma generate
start "RevOps API" cmd /k "cd /d %~dp0backend && npm run dev"
echo === Instalando front ===
cd /d "%~dp0web"
call npm install
start "RevOps Web" cmd /k "cd /d %~dp0web && set NEXT_PUBLIC_API_URL=http://localhost:3333 && npm run dev"
echo.
echo Pronto: API em http://localhost:3333 e site em http://localhost:3000
timeout /t 8 >nul
start http://localhost:3000
