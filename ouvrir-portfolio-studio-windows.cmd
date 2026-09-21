@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

set "PYTHON_COMMAND="
where py >nul 2>&1
if not errorlevel 1 set "PYTHON_COMMAND=py -3"

if not defined PYTHON_COMMAND (
    where python >nul 2>&1
    if not errorlevel 1 set "PYTHON_COMMAND=python"
)

if not defined PYTHON_COMMAND (
    where python3 >nul 2>&1
    if not errorlevel 1 set "PYTHON_COMMAND=python3"
)

if not defined PYTHON_COMMAND goto :python_missing

%PYTHON_COMMAND% -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>&1
if errorlevel 1 goto :python_missing

%PYTHON_COMMAND% -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/trading212/status', timeout=1).read()" >nul 2>&1
if not errorlevel 1 (
    %PYTHON_COMMAND% -c "import webbrowser; webbrowser.open('http://127.0.0.1:8000/#data')"
    exit /b 0
)

echo Portfolio Studio demarre sur http://127.0.0.1:8000/
echo Laissez cette fenetre ouverte. Ctrl+C arrete le connecteur.
%PYTHON_COMMAND% -u -m server.trading212_connector %*
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" pause
exit /b %EXIT_CODE%

:python_missing
echo Portfolio Studio necessite Python 3.10 ou une version plus recente.
echo Installez Python depuis https://www.python.org/downloads/windows/
echo Pendant l'installation, cochez "Add python.exe to PATH".
pause
exit /b 1
