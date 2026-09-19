#!/usr/bin/env python3
"""Serveur local sécurisé pour le mode connecté Trading 212.

Les identifiants sont conservés uniquement en mémoire et ne sont jamais
écrits sur disque, dans les journaux ou dans les fichiers de l'application.
"""

from __future__ import annotations

import argparse
import base64
import json
import threading
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parent.parent
UPSTREAMS = {
    "demo": "https://demo.trading212.com/api/v0",
    "live": "https://live.trading212.com/api/v0",
}


class Trading212Error(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


class ConnectorServer(ThreadingHTTPServer):
    def __init__(self, address: tuple[str, int]) -> None:
        super().__init__(address, ConnectorHandler)
        self.credentials: tuple[str, str] | None = None
        self.environment = "live"
        self.credentials_lock = threading.Lock()

    def set_credentials(self, api_key: str, secret: str, environment: str) -> None:
        with self.credentials_lock:
            self.credentials = (api_key, secret)
            self.environment = environment

    def clear_credentials(self) -> None:
        with self.credentials_lock:
            self.credentials = None

    def session(self) -> tuple[tuple[str, str] | None, str]:
        with self.credentials_lock:
            return self.credentials, self.environment


class ConnectorHandler(SimpleHTTPRequestHandler):
    server: ConnectorServer

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        super().end_headers()

    def log_message(self, fmt: str, *args: Any) -> None:
        # Ne journalise jamais un corps de requête ou un en-tête sensible.
        super().log_message("%s %s", self.command, self.path.split("?", 1)[0])

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/api/trading212/status":
            credentials, environment = self.server.session()
            self.send_json({"available": True, "connected": credentials is not None, "environment": environment})
            return
        if self.path == "/api/trading212/snapshot":
            if not self.valid_local_request():
                return
            credentials, environment = self.server.session()
            if credentials is None:
                self.send_json({"error": "Aucune session Trading 212 active."}, HTTPStatus.UNAUTHORIZED)
                return
            self.send_snapshot(credentials, environment)
            return
        super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        if self.path != "/api/trading212/connect":
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        if not self.valid_local_request():
            return
        try:
            payload = self.read_json()
            api_key = str(payload.get("apiKey", "")).strip()
            secret = str(payload.get("secret", "")).strip()
            environment = str(payload.get("environment", "live"))
            if not api_key or not secret:
                raise Trading212Error(HTTPStatus.BAD_REQUEST, "Clé API et secret requis.")
            if environment not in UPSTREAMS:
                raise Trading212Error(HTTPStatus.BAD_REQUEST, "Environnement API invalide.")
            snapshot = fetch_snapshot((api_key, secret), environment)
            self.server.set_credentials(api_key, secret, environment)
            self.send_json(snapshot)
        except Trading212Error as error:
            self.send_json({"error": str(error)}, error.status)
        except (json.JSONDecodeError, UnicodeDecodeError):
            self.send_json({"error": "Requête JSON invalide."}, HTTPStatus.BAD_REQUEST)

    def do_DELETE(self) -> None:  # noqa: N802
        if self.path != "/api/trading212/session":
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        if not self.valid_local_request():
            return
        self.server.clear_credentials()
        self.send_json({"connected": False})

    def valid_local_request(self) -> bool:
        marker = self.headers.get("X-Portfolio-Request")
        host = self.headers.get("Host", "")
        origin = self.headers.get("Origin")
        referer = self.headers.get("Referer", "")
        source = origin or (f"{urllib.parse.urlsplit(referer).scheme}://{urllib.parse.urlsplit(referer).netloc}" if referer else "")
        if marker != "1" or source != f"http://{host}":
            self.send_json({"error": "Requête locale refusée."}, HTTPStatus.FORBIDDEN)
            return False
        return True

    def read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 16_384:
            raise Trading212Error(HTTPStatus.BAD_REQUEST, "Taille de requête invalide.")
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def send_snapshot(self, credentials: tuple[str, str], environment: str) -> None:
        try:
            self.send_json(fetch_snapshot(credentials, environment))
        except Trading212Error as error:
            self.send_json({"error": str(error)}, error.status)

    def send_json(self, payload: Any, status: int = HTTPStatus.OK) -> None:
        data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)


def upstream_json(path: str, credentials: tuple[str, str], environment: str) -> Any:
    api_key, secret = credentials
    token = base64.b64encode(f"{api_key}:{secret}".encode("utf-8")).decode("ascii")
    request = urllib.request.Request(
        UPSTREAMS[environment] + path,
        headers={"Authorization": f"Basic {token}", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        messages = {
            401: "Identifiants Trading 212 refusés.",
            403: "Permission insuffisante ou restriction IP active.",
            408: "Trading 212 a expiré la requête.",
            429: "Limite d’appels Trading 212 atteinte. Réessayez plus tard.",
        }
        raise Trading212Error(error.code, messages.get(error.code, f"Trading 212 a répondu avec l’erreur HTTP {error.code}.")) from None
    except (urllib.error.URLError, TimeoutError):
        raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Connexion à Trading 212 impossible.") from None


def fetch_snapshot(credentials: tuple[str, str], environment: str) -> dict[str, Any]:
    account = upstream_json("/equity/account/summary", credentials, environment)
    positions = upstream_json("/equity/positions", credentials, environment)
    if not isinstance(account, dict) or not isinstance(positions, list):
        raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Réponse Trading 212 inattendue.")
    return {
        "connected": True,
        "environment": environment,
        "syncedAt": datetime.now(timezone.utc).isoformat(),
        "account": account,
        "positions": positions,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Connecteur local Portfolio Studio pour Trading 212")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-open", action="store_true", help="Ne pas ouvrir le navigateur automatiquement")
    args = parser.parse_args()
    server = ConnectorServer(("127.0.0.1", args.port))
    print(f"Portfolio Studio connecté : http://127.0.0.1:{args.port}/")
    print("Les clés restent uniquement en mémoire. Ctrl+C pour arrêter et les effacer.")
    if not args.no_open:
        threading.Timer(0.5, lambda: webbrowser.open(f"http://127.0.0.1:{args.port}/#data")).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.clear_credentials()
        server.server_close()


if __name__ == "__main__":
    main()
