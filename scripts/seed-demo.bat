@echo off
setlocal
REM ==============================================================
REM SABTRACK 3.0 — Complete Demonstration Dataset Seeder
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

echo [SABTRACK] Running demonstration dataset command...
"%PYTHON_EXE%" scripts\seed-demo.py %*
if %ERRORLEVEL% neq 0 (
    echo.
    echo [ERROR] Demonstration dataset operation failed.
    exit /b %ERRORLEVEL%
)
