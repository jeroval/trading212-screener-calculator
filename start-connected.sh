#!/bin/sh
set -eu
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
CONNECTOR="$SCRIPT_DIR/scripts/trading212_connector.py"
RESTART=0
DEBUG_FLAG=

for option in "$@"; do
    case "$option" in
        --restart) RESTART=1 ;;
        --debug) DEBUG_FLAG=--debug ;;
        *) echo "Option inconnue : $option" >&2; exit 2 ;;
    esac
done

if [ "$RESTART" -eq 1 ]; then
    # Expression ancrée : ne cible que le connecteur de ce projet.
    pkill -f "^python3 $CONNECTOR( |$)" 2>/dev/null || true
    attempts=0
    while python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/trading212/status', timeout=.3).read()" >/dev/null 2>&1; do
        attempts=$((attempts + 1))
        [ "$attempts" -ge 20 ] && { echo "Impossible d’arrêter l’ancien connecteur." >&2; exit 1; }
        sleep .1
    done
fi

# Si Portfolio Studio tourne déjà, ouvre simplement sa page sans tenter de
# démarrer un second serveur sur le même port.
if python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/trading212/status', timeout=1).read()" >/dev/null 2>&1; then
    python3 -c "import webbrowser; webbrowser.open('http://127.0.0.1:8000/')"
    exit 0
fi

exec python3 "$CONNECTOR" $DEBUG_FLAG
