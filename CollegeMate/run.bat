@echo off
setlocal enabledelayedexpansion
title CollegeMate Assistant Launcher

echo ==================================================
echo   CollegeMate Assistant - Starting Server
echo ==================================================

cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Python is not installed or not on PATH.
    echo Please install Python 3.10+ from https://www.python.org/downloads/
    pause
    exit /b 1
)

if not exist ".venv" (
    echo Creating Python virtual environment...
    python -m venv .venv
)

call .venv\Scripts\activate.bat

echo Installing/verifying Python dependencies...
pip install -r backend\requirements.txt --quiet

echo Initializing SQLite Knowledge Base...
python backend\database.py

echo Starting Flask backend on http://127.0.0.1:5000 ...
start "" cmd /c "timeout /t 2 >nul & start http://127.0.0.1:5000"
python backend\app.py

endlocal
