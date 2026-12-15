@echo off
chcp 65001 >nul
title InterviewOS - Local RTX GPU Digital Human (LiveTalking :8010)
cd /d "%~dp0services\digital-human\LiveTalking"
echo [LiveTalking] Starting RTX GPU Wav2Lip WebRTC digital human server on http://127.0.0.1:8010 ...
python app.py --config interviewos_config.yaml
pause
