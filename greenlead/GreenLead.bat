@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
if not exist public\bundle.js call npm run build
call npm run kill-port 2>nul
start http://localhost:3847
node server/index.js
