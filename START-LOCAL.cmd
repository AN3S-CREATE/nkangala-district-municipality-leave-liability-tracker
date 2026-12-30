@echo off
setlocal
cd /d "%~dp0apps\default"
if not exist package.json (
  echo Could not find apps\default\package.json
  pause
  exit /b 1
)
call start-local.cmd
