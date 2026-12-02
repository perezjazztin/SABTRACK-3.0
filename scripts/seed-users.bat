@echo off
setlocal
REM ==============================================================
REM SABTRACK 3.0 — Baseline Development Accounts & Schedules Seeder
REM ==============================================================

set DISABLE_SQLALCHEMY_CEXT=1
cd /d "%~dp0\.."

set "PYTHON_EXE=apps\api\.venv\Scripts\python.exe"
if not exist "%PYTHON_EXE%" (
    if exist ".venv\Scripts\python.exe" (
        set "PYTHON_EXE=.venv\Scripts\python.exe"
    ) else (
        where python >nul 2>&1
        if errorlevel 1 (
            echo [ERROR] Python executable not found. Create apps\api\.venv or add python to PATH.
            exit /b 1
        )
        set "PYTHON_EXE=python"
    )
)

echo [SABTRACK] Running baseline development seeding...
"%PYTHON_EXE%" scripts\seed-users.py %*
if %ERRORLEVEL% neq 0 (
    echo.
    echo [ERROR] Baseline development seeding failed.
    exit /b %ERRORLEVEL%
)
