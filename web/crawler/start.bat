@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22.5 or newer is required. Install it from https://nodejs.org/
  exit /b 1
)
node scripts\setup.mjs
if errorlevel 1 exit /b 1
call npm start
