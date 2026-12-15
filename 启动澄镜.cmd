@echo off
title InterviewOS - Quick Start
powershell.exe -NoProfile -File "%~dp0scripts\start-local.ps1" -ReuseRunning
if errorlevel 1 (
  pause
  exit /b 1
) else (
  start "" "http://127.0.0.1:8080"
)
