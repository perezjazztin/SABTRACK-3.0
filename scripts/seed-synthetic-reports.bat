@echo off
setlocal
echo ========================================================
echo   SABTRACK 3.0 - Synthetic Waste Report Generator
echo ========================================================
echo.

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

"%PYTHON_EXE%" scripts\seed-synthetic-reports.py %*
if %ERRORLEVEL% neq 0 (
    echo.
    echo [ERROR] Synthetic report generation failed.
    exit /b %ERRORLEVEL%
)

echo.
echo [DONE] Synthetic dataset ready for analytics testing.
