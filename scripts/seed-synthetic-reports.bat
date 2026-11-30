@echo off
setlocal
echo ========================================================
echo   SABTRACK 3.0 - Synthetic Waste Report Generator
echo ========================================================
echo.

cd /d "%~dp0\.."

if not exist "apps\api\.venv\Scripts\python.exe" (
    echo [ERROR] Virtual environment not found at apps\api\.venv\Scripts\python.exe
    exit /b 1
)

apps\api\.venv\Scripts\python.exe scripts\seed-synthetic-reports.py %*
if %ERRORLEVEL% neq 0 (
    echo.
    echo [ERROR] Synthetic report generation failed.
    exit /b %ERRORLEVEL%
)

echo.
echo [DONE] Synthetic dataset ready for analytics testing.
