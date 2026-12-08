@echo off
chcp 65001 >nul
cd /d "%~dp0"

python servidor_movil.py %*
if errorlevel 1 (
    echo.
    echo [ERROR] No se pudo iniciar el servidor movil.
    pause
)
