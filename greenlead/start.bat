@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Installing dependencies...
  call npm install
)
if not exist .env (
  copy .env.example .env
  echo Created .env - add your GOOGLE_PLACES_API_KEY before scraping.
)
call npm install
call npm run build
start http://localhost:5173
call npm run dev
