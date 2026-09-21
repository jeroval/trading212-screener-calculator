#!/bin/sh
set -eu

PROJECT_DIRECTORY=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$PROJECT_DIRECTORY"

if command -v python3 >/dev/null 2>&1; then
    PYTHON_COMMAND=python3
elif command -v python >/dev/null 2>&1; then
    PYTHON_COMMAND=python
else
    echo "Portfolio Studio nécessite Python 3.10 ou une version plus récente." >&2
    echo "Installez Python avec le gestionnaire de paquets de votre distribution." >&2
    exit 1
fi

if ! "$PYTHON_COMMAND" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)'; then
    echo "Portfolio Studio nécessite Python 3.10 ou une version plus récente." >&2
    exit 1
fi

if "$PYTHON_COMMAND" -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/trading212/status', timeout=1).read()" >/dev/null 2>&1; then
    exec "$PYTHON_COMMAND" -c "import webbrowser; webbrowser.open('http://127.0.0.1:8000/#data')"
fi

echo "Portfolio Studio démarre sur http://127.0.0.1:8000/"
echo "Laissez ce terminal ouvert. Ctrl+C arrête le connecteur."
exec "$PYTHON_COMMAND" -u -m server.trading212_connector "$@"
