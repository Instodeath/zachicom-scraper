@echo off
cd /d "%~dp0"
echo Fixing dependencies for Node %NODE_VERSION% (%PROCESSOR_ARCHITECTURE%)...
call npm run reinstall
pause
