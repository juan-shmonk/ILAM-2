@echo off
cd /d "%~dp0"
docker compose -f ..\docker-compose.yml up -d --wait
if errorlevel 1 (echo Abre Docker Desktop e intenta de nuevo. & pause & exit /b 1)
if not exist node_modules call npm install
rem La vista previa necesita docx-preview; si falta, instala las dependencias de la interfaz.
if not exist web\node_modules\docx-preview call npm --prefix web install
call npm --prefix web run build
if errorlevel 1 (echo No se pudo compilar la interfaz. & pause & exit /b 1)
set DATABASE_URL=postgres://servicio:servicio_local@localhost:5433/servicio_social
set OFICINA_CONTRASENA=Vinculacion2027
start "" http://localhost:3000
node server.js
pause
