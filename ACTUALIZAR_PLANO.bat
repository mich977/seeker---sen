@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================================
echo   ACTUALIZADOR DEL BUSCADOR SEN
echo ============================================================
echo.

if "%~1"=="" (
    echo Buscando el PDF mas reciente en la carpeta del proyecto...
    python construir_buscador.py
) else (
    echo Procesando archivo arrastrado: "%~1"
    python construir_buscador.py --pdf "%~1"
)

echo.
if errorlevel 1 (
    echo [ERROR] Ocurrio un problema al generar el Buscador SEN.
) else (
    echo [OK] Buscador actualizado en la carpeta Buscador_SEN\
    echo     Abre Buscador_SEN\index.html en Chrome o Edge.
)
echo.
pause
