@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\verify-defense.ps1"
if errorlevel 1 (
  echo Verification failed. See eval\out logs.
) else (
  echo Verification passed. See eval\out\defense-verification.json.
)
pause
