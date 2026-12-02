@echo off
setlocal
REM ==============================================================
REM SABTRACK 3.0 — Database Migration and Complete Seeding Runner
REM ==============================================================

set DISABLE_SQLALCHEMY_CEXT=1
cd /d "%~dp0\.."

set "PYTHON_EXE=%CD%\apps\api\.venv\Scripts\python.exe"
if not exist "%PYTHON_EXE%" (
    if exist "%CD%\.venv\Scripts\python.exe" (
        set "PYTHON_EXE=%CD%\.venv\Scripts\python.exe"
    ) else (
        where python >nul 2>&1
        if errorlevel 1 (
            echo [ERROR] Python executable not found. Create apps\api\.venv or add python to PATH.
            exit /b 1
        )
        set "PYTHON_EXE=python"
    )
)

echo [SABTRACK] Running Alembic migrations to upgrade schema to head...
pushd apps\api
"%PYTHON_EXE%" -m alembic upgrade head
if %ERRORLEVEL% neq 0 (
    popd
    echo.
    echo [ERROR] Alembic migrations failed.
    echo Please verify that PostgreSQL is running and DATABASE_URL in apps\api\.env (or shell env) is correct.
    exit /b %ERRORLEVEL%
)
popd

echo.
echo [SABTRACK] Seeding complete demonstration dataset...
"%PYTHON_EXE%" scripts\seed-demo.py %*
if %ERRORLEVEL% neq 0 (
    echo.
    echo [ERROR] Demonstration seeding failed.
    exit /b %ERRORLEVEL%
)

echo.
echo ==============================================================
echo [SUCCESS] Database initialized, migrated, and seeded!
echo ==============================================================
