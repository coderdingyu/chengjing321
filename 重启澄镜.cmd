@echo off
title InterviewOS - Restart
powershell.exe -NoProfile -File "%~dp0scripts\restart-local.ps1"
if errorlevel 1 (
  pause
  exit /b 1
) else (
  start "" "http://127.0.0.1:8080"
)
