#!/usr/bin/env python3
"""Serveur local sécurisé pour le mode connecté Trading 212.

Les identifiants sont conservés uniquement en mémoire et ne sont jamais
écrits sur disque, dans les journaux ou dans les fichiers de l'application.
"""

from __future__ import annotations

import argparse
import base64
import csv
import io
import json
import logging
import re
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from datetime import date, datetime, timedelta, timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parent.parent
LOG_DIR = ROOT / "logs"
CACHE_DIR = ROOT / "cache" / "tiingo"
YAHOO_CACHE_DIR = ROOT / "cache" / "yahoo"
LOGGER = logging.getLogger("portfolio_studio.connector")
ACCESS_LOGGER = logging.getLogger("portfolio_studio.access")
UPSTREAM_LOGGER = logging.getLogger("portfolio_studio.upstream")
HISTORY_LOGGER = logging.getLogger("portfolio_studio.history")
FRONTEND_LOGGER = logging.getLogger("portfolio_studio.frontend")
TIINGO_LOGGER = logging.getLogger("portfolio_studio.tiingo")
YAHOO_LOGGER = logging.getLogger("portfolio_studio.yahoo")
ALL_LOGGERS = (LOGGER, ACCESS_LOGGER, UPSTREAM_LOGGER, HISTORY_LOGGER, FRONTEND_LOGGER, TIINGO_LOGGER, YAHOO_LOGGER)
for app_logger in ALL_LOGGERS:
    app_logger.propagate = False
CONNECTOR_VERSION = 4
TIINGO_UPSTREAM = "https://api.tiingo.com"
TIINGO_HOURLY_BUDGET = 45
UPSTREAMS = {
    "demo": "https://demo.trading212.com/api/v0",
    "live": "https://live.trading212.com/api/v0",
}


class Trading212Error(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


class TiingoError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


class ConnectorServer(ThreadingHTTPServer):
    def __init__(self, address: tuple[str, int]) -> None:
        super().__init__(address, ConnectorHandler)
        self.credentials: tuple[str, str] | None = None
        self.environment = "live"
        self.credentials_lock = threading.Lock()
        self.history_lock = threading.Lock()
        self.history_job: dict[str, Any] | None = None
        self.history_cancel = threading.Event()
        self.tiingo_token: str | None = None
        self.tiingo_lock = threading.Lock()
        self.tiingo_rate_lock = threading.RLock()
        self.tiingo_cache_lock = threading.RLock()
        self.market_cache_lock = threading.RLock()
        self.tiingo_requests = load_tiingo_request_times()

    def set_credentials(self, api_key: str, secret: str, environment: str) -> None:
        with self.credentials_lock:
            self.credentials = (api_key, secret)
            self.environment = environment
        LOGGER.info("Session API établie environment=%s", environment)

    def clear_credentials(self) -> None:
        self.history_cancel.set()
        with self.credentials_lock:
            self.credentials = None
        with self.history_lock:
            self.history_job = None
        LOGGER.info("Session API et tâche historique effacées de la mémoire")

    def session(self) -> tuple[tuple[str, str] | None, str]:
        with self.credentials_lock:
            return self.credentials, self.environment

    def set_tiingo_token(self, token: str) -> None:
        with self.tiingo_lock:
            self.tiingo_token = token
        LOGGER.info("Session API Tiingo établie")

    def clear_tiingo_token(self) -> None:
        with self.tiingo_lock:
            self.tiingo_token = None
        LOGGER.info("Session API Tiingo effacée de la mémoire")

    def tiingo_session(self) -> str | None:
        with self.tiingo_lock:
            return self.tiingo_token

    def tiingo_usage(self) -> dict[str, Any]:
        with self.tiingo_rate_lock:
            self._prune_tiingo_requests()
            used = len(self.tiingo_requests)
            next_reset = self.tiingo_requests[0] + 3600 if self.tiingo_requests else None
            return {
                "usedLastHour": used,
                "budgetPerHour": TIINGO_HOURLY_BUDGET,
                "remaining": TIINGO_HOURLY_BUDGET - used,
                "nextResetAt": datetime.fromtimestamp(next_reset, timezone.utc).isoformat() if next_reset else None,
                "resetInSeconds": max(0, int(next_reset - time.time()) + 1) if next_reset else 0,
            }

    def reserve_tiingo_request(self) -> None:
        with self.tiingo_rate_lock:
            self._prune_tiingo_requests()
            if len(self.tiingo_requests) >= TIINGO_HOURLY_BUDGET:
                raise TiingoError(
                    HTTPStatus.TOO_MANY_REQUESTS,
                    "Budget local Tiingo atteint (45 appels maximum par heure). Réessayez plus tard.",
                )
            self.tiingo_requests.append(time.time())
            save_tiingo_request_times(self.tiingo_requests)

    def _prune_tiingo_requests(self) -> None:
        threshold = time.time() - 3600
        self.tiingo_requests = [value for value in self.tiingo_requests if value >= threshold]

    def start_history(self, start: date, end: date) -> None:
        credentials, environment = self.session()
        if credentials is None:
            raise Trading212Error(HTTPStatus.UNAUTHORIZED, "Aucune session Trading 212 active.")
        with self.history_lock:
            if self.history_job and self.history_job.get("status") == "running":
                raise Trading212Error(HTTPStatus.CONFLICT, "Une synchronisation historique est déjà en cours.")
            self.history_cancel = threading.Event()
            self.history_job = {
                "status": "running",
                "message": "Préparation des rapports historiques…",
                "progress": 0,
                "reportCount": len(report_ranges(start, end)),
            }
        threading.Thread(
            target=history_worker,
            args=(self, credentials, environment, start, end, self.history_cancel),
            daemon=True,
        ).start()

    def update_history(self, **values: Any) -> None:
        with self.history_lock:
            if self.history_job is not None:
                self.history_job.update(values)

    def history_status(self, include_rows: bool = False) -> dict[str, Any]:
        with self.history_lock:
            if self.history_job is None:
                return {"status": "idle", "message": "Aucune synchronisation historique."}
            return {
                key: value for key, value in self.history_job.items()
                if include_rows or key != "rows"
            }


class ConnectorHandler(SimpleHTTPRequestHandler):
    server: ConnectorServer

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        self.request_id = secrets.token_hex(5)
        self.request_started = time.monotonic()
        self.response_status = 0
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self) -> None:
        self.send_header("X-Request-ID", self.request_id)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        super().end_headers()

    def send_response(self, code: int, message: str | None = None) -> None:
        self.response_status = code
        super().send_response(code, message)

    def log_message(self, fmt: str, *args: Any) -> None:
        # Ne journalise jamais un corps de requête ou un en-tête sensible.
        path = self.path.split("?", 1)[0]
        if ACCESS_LOGGER.handlers:
            duration_ms = (time.monotonic() - self.request_started) * 1000
            ACCESS_LOGGER.info(
                "request_id=%s method=%s path=%s status=%s duration_ms=%.1f content_length=%s user_agent=%s",
                self.request_id, self.command, path, self.response_status or "?", duration_ms,
                self.headers.get("Content-Length", "0"),
                self.headers.get("User-Agent", "absent").replace("\n", " ").replace("\r", " ")[:200],
            )
        else:
            super().log_message("%s %s", self.command, path)

    def do_GET(self) -> None:  # noqa: N802
        parsed = urllib.parse.urlsplit(self.path)
        if parsed.path == "/api/tiingo/status":
            self.send_json({
                "available": True,
                "connected": self.server.tiingo_session() is not None,
                "version": CONNECTOR_VERSION,
                "rateLimit": self.server.tiingo_usage(),
            })
            return
        if parsed.path == "/api/tiingo/prices":
            if not self.valid_local_request():
                return
            token = self.server.tiingo_session()
            if token is None:
                self.send_json({"error": "Aucune session Tiingo active."}, HTTPStatus.UNAUTHORIZED)
                return
            try:
                query = urllib.parse.parse_qs(parsed.query)
                ticker = validate_tiingo_ticker(query.get("ticker", [""])[0])
                start = validate_optional_date(query.get("from", [""])[0])
                end = validate_optional_date(query.get("to", [""])[0])
                if not start or not end:
                    raise TiingoError(HTTPStatus.BAD_REQUEST, "Les dates de début et de fin sont requises pour limiter les appels Tiingo.")
                if start > end:
                    raise TiingoError(HTTPStatus.BAD_REQUEST, "Période Tiingo invalide.")
                self.send_json(fetch_tiingo_prices(self.server, token, ticker, start, end))
            except TiingoError as error:
                self.send_json({"error": str(error)}, error.status)
            return
        if self.path == "/api/trading212/status":
            credentials, environment = self.server.session()
            self.send_json({
                "available": True,
                "connected": credentials is not None,
                "environment": environment,
                "version": CONNECTOR_VERSION,
            })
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
        if self.path == "/api/trading212/history/status":
            if not self.valid_local_request():
                return
            self.send_json(self.server.history_status())
            return
        if self.path == "/api/trading212/history/result":
            if not self.valid_local_request():
                return
            result = self.server.history_status(include_rows=True)
            if result.get("status") != "complete":
                self.send_json({"error": "Le rapport historique n’est pas encore prêt."}, HTTPStatus.CONFLICT)
                return
            self.send_json(result)
            return
        super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        if self.path in {"/api/market/plan/estimate", "/api/market/plan/sync"}:
            if not self.valid_local_request():
                return
            try:
                payload = self.read_json()
                if not isinstance(payload, dict):
                    raise TiingoError(HTTPStatus.BAD_REQUEST, "Plan de marché invalide.")
                items = validate_market_plan(payload.get("items"))
                if self.path.endswith("/estimate"):
                    with self.server.market_cache_lock:
                        self.send_json(estimate_market_plan(self.server, items))
                    return
                try:
                    max_requests = int(payload.get("maxRequests", 12))
                except (TypeError, ValueError):
                    raise TiingoError(HTTPStatus.BAD_REQUEST, "Plafond de synchronisation invalide.") from None
                if not 1 <= max_requests <= TIINGO_HOURLY_BUDGET:
                    raise TiingoError(HTTPStatus.BAD_REQUEST, "Le plafond doit être compris entre 1 et 45 appels.")
                self.send_json(sync_market_plan(self.server, self.server.tiingo_session(), items, max_requests))
            except TiingoError as error:
                self.send_json({"error": str(error), "rateLimit": self.server.tiingo_usage()}, error.status)
            except (json.JSONDecodeError, UnicodeDecodeError):
                self.send_json({"error": "Requête JSON invalide."}, HTTPStatus.BAD_REQUEST)
            return
        if self.path in {"/api/tiingo/plan/estimate", "/api/tiingo/plan/sync"}:
            if not self.valid_local_request():
                return
            try:
                payload = self.read_json()
                if not isinstance(payload, dict):
                    raise TiingoError(HTTPStatus.BAD_REQUEST, "Plan Tiingo invalide.")
                items = validate_tiingo_plan(payload.get("items"))
                if self.path.endswith("/estimate"):
                    with self.server.tiingo_cache_lock:
                        estimate = estimate_tiingo_plan(self.server, items)
                    self.send_json(estimate)
                    return
                token = self.server.tiingo_session()
                if token is None:
                    raise TiingoError(HTTPStatus.UNAUTHORIZED, "Aucune session Tiingo active.")
                try:
                    max_requests = int(payload.get("maxRequests", 45))
                except (TypeError, ValueError):
                    raise TiingoError(HTTPStatus.BAD_REQUEST, "Plafond de synchronisation invalide.") from None
                if not 1 <= max_requests <= TIINGO_HOURLY_BUDGET:
                    raise TiingoError(HTTPStatus.BAD_REQUEST, "Le plafond doit être compris entre 1 et 45 appels.")
                self.send_json(sync_tiingo_plan(self.server, token, items, max_requests))
            except TiingoError as error:
                self.send_json({"error": str(error)}, error.status)
            except (json.JSONDecodeError, UnicodeDecodeError):
                self.send_json({"error": "Requête JSON invalide."}, HTTPStatus.BAD_REQUEST)
            return
        if self.path == "/api/tiingo/connect":
            if not self.valid_local_request():
                return
            try:
                token = str(self.read_json().get("token", "")).strip()
                if not token or len(token) > 512:
                    raise TiingoError(HTTPStatus.BAD_REQUEST, "Jeton API Tiingo requis.")
                fetch_tiingo_connection(self.server, token)
                self.server.set_tiingo_token(token)
                self.send_json({
                    "connected": True,
                    "syncedAt": datetime.now(timezone.utc).isoformat(),
                    "rateLimit": self.server.tiingo_usage(),
                })
            except TiingoError as error:
                self.send_json({"error": str(error)}, error.status)
            except (json.JSONDecodeError, UnicodeDecodeError):
                self.send_json({"error": "Requête JSON invalide."}, HTTPStatus.BAD_REQUEST)
            return
        if self.path == "/api/debug/client-log":
            if not self.valid_local_request():
                return
            try:
                log_frontend_event(self.read_json(), self.request_id)
                self.send_json({"logged": True}, HTTPStatus.ACCEPTED)
            except (Trading212Error, json.JSONDecodeError, UnicodeDecodeError):
                self.send_json({"error": "Événement de diagnostic invalide."}, HTTPStatus.BAD_REQUEST)
            return
        if self.path == "/api/trading212/history/sync":
            if not self.valid_local_request():
                return
            try:
                payload = self.read_json()
                start = date.fromisoformat(str(payload.get("from", "")))
                end = date.fromisoformat(str(payload.get("to", "")))
                if start > end or end > datetime.now(timezone.utc).date():
                    raise ValueError
                self.server.start_history(start, end)
                self.send_json(self.server.history_status(), HTTPStatus.ACCEPTED)
            except ValueError:
                self.send_json({"error": "Période historique invalide."}, HTTPStatus.BAD_REQUEST)
            except Trading212Error as error:
                self.send_json({"error": str(error)}, error.status)
            return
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
        if self.path == "/api/tiingo/session":
            if not self.valid_local_request():
                return
            self.server.clear_tiingo_token()
            self.send_json({"connected": False})
            return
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
        fetch_site = self.headers.get("Sec-Fetch-Site", "")
        host_parts = urllib.parse.urlsplit(f"//{host}")
        source = origin or (f"{urllib.parse.urlsplit(referer).scheme}://{urllib.parse.urlsplit(referer).netloc}" if referer else "")
        source_parts = urllib.parse.urlsplit(source) if source else None
        loopback_hosts = {"127.0.0.1", "localhost", "::1"}
        marker_valid = marker == "1"
        host_valid = host_parts.hostname in loopback_hosts
        source_valid = not source or (
            source_parts is not None
            and source_parts.scheme == "http"
            and source_parts.hostname in loopback_hosts
            and source_parts.port == host_parts.port
        )
        fetch_valid = not fetch_site or fetch_site in {"same-origin", "none"}
        ACCESS_LOGGER.debug(
            "Contrôle local marker=%s host=%s source=%s sec_fetch_site=%s",
            marker_valid, host_parts.hostname or "absent",
            source_parts.hostname if source_parts else "absente", fetch_site or "absent",
        )
        if not (marker_valid and host_valid and source_valid and fetch_valid):
            ACCESS_LOGGER.warning(
                "Requête locale refusée method=%s path=%s marker=%s host_ok=%s source_ok=%s fetch_ok=%s",
                self.command, self.path.split("?", 1)[0], marker_valid, host_valid, source_valid, fetch_valid,
            )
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


def upstream_json(
    path: str,
    credentials: tuple[str, str],
    environment: str,
    method: str = "GET",
    payload: dict[str, Any] | None = None,
) -> Any:
    started = time.monotonic()
    api_key, secret = credentials
    token = base64.b64encode(f"{api_key}:{secret}".encode("utf-8")).decode("ascii")
    headers = {"Authorization": f"Basic {token}", "Accept": "application/json"}
    data = None
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(UPSTREAMS[environment] + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            result = json.load(response)
            UPSTREAM_LOGGER.info(
                "method=%s endpoint=%s environment=%s status=%s duration_ms=%.1f rate_limit=%s rate_remaining=%s rate_reset=%s response_type=%s response_count=%s",
                method, path.split("?", 1)[0], environment, response.status,
                (time.monotonic() - started) * 1000,
                response.headers.get("x-ratelimit-limit", "absent"),
                response.headers.get("x-ratelimit-remaining", "absent"),
                response.headers.get("x-ratelimit-reset", "absent"),
                type(result).__name__, len(result) if isinstance(result, list) else "n/a",
            )
            return result
    except urllib.error.HTTPError as error:
        UPSTREAM_LOGGER.warning(
            "method=%s endpoint=%s environment=%s status=%s duration_ms=%.1f rate_remaining=%s rate_reset=%s",
            method, path.split("?", 1)[0], environment, error.code,
            (time.monotonic() - started) * 1000,
            error.headers.get("x-ratelimit-remaining", "absent") if error.headers else "absent",
            error.headers.get("x-ratelimit-reset", "absent") if error.headers else "absent",
        )
        messages = {
            401: "Identifiants Trading 212 refusés.",
            403: "Permission insuffisante ou restriction IP active. Pour l’historique, activez la permission « history ».",
            408: "Trading 212 a expiré la requête.",
            429: "Limite d’appels Trading 212 atteinte. Réessayez plus tard.",
        }
        raise Trading212Error(error.code, messages.get(error.code, f"Trading 212 a répondu avec l’erreur HTTP {error.code}.")) from None
    except (urllib.error.URLError, TimeoutError):
        UPSTREAM_LOGGER.exception(
            "Échec réseau method=%s endpoint=%s environment=%s duration_ms=%.1f",
            method, path.split("?", 1)[0], environment, (time.monotonic() - started) * 1000,
        )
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


def tiingo_json(server: ConnectorServer, path: str, token: str, params: dict[str, str] | None = None) -> Any:
    """Appelle Tiingo sans placer le jeton dans l'URL ni dans les journaux."""
    started = time.monotonic()
    query = urllib.parse.urlencode(params or {})
    url = TIINGO_UPSTREAM + path + (f"?{query}" if query else "")
    request = urllib.request.Request(
        url,
        headers={"Authorization": f"Token {token}", "Accept": "application/json"},
        method="GET",
    )
    server.reserve_tiingo_request()
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            result = json.load(response)
            TIINGO_LOGGER.info(
                "method=GET endpoint=%s status=%s duration_ms=%.1f response_type=%s response_count=%s",
                path, response.status, (time.monotonic() - started) * 1000,
                type(result).__name__, len(result) if isinstance(result, list) else "n/a",
            )
            return result
    except urllib.error.HTTPError as error:
        TIINGO_LOGGER.warning(
            "method=GET endpoint=%s status=%s duration_ms=%.1f",
            path, error.code, (time.monotonic() - started) * 1000,
        )
        messages = {
            400: "Requête Tiingo invalide.",
            401: "Jeton API Tiingo refusé.",
            403: "Accès Tiingo refusé pour ce jeton ou ce type de données.",
            404: "Symbole introuvable chez Tiingo.",
            429: "Limite d’appels Tiingo atteinte. Réessayez plus tard.",
        }
        status = error.code if 400 <= error.code < 600 else HTTPStatus.BAD_GATEWAY
        raise TiingoError(status, messages.get(error.code, f"Tiingo a répondu avec l’erreur HTTP {error.code}.")) from None
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
        TIINGO_LOGGER.exception(
            "Échec réseau ou réponse invalide endpoint=%s duration_ms=%.1f",
            path, (time.monotonic() - started) * 1000,
        )
        raise TiingoError(HTTPStatus.BAD_GATEWAY, "Connexion à Tiingo impossible.") from None


def fetch_tiingo_connection(server: ConnectorServer, token: str) -> None:
    result = tiingo_json(server, "/api/test/", token)
    if not isinstance(result, dict):
        raise TiingoError(HTTPStatus.BAD_GATEWAY, "Réponse de validation Tiingo inattendue.")


def validate_tiingo_ticker(value: str) -> str:
    ticker = value.strip().upper()
    if not re.fullmatch(r"[A-Z0-9][A-Z0-9.\-^:]{0,31}", ticker):
        raise TiingoError(HTTPStatus.BAD_REQUEST, "Symbole Tiingo invalide.")
    return ticker


def validate_optional_date(value: str) -> str:
    if not value:
        return ""
    try:
        return date.fromisoformat(value).isoformat()
    except ValueError:
        raise TiingoError(HTTPStatus.BAD_REQUEST, "Date Tiingo invalide.") from None


def load_tiingo_request_times() -> list[float]:
    path = CACHE_DIR / "request-budget.json"
    try:
        values = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(values, list):
            threshold = time.time() - 3600
            return [float(value) for value in values if float(value) >= threshold]
    except (OSError, ValueError, TypeError, json.JSONDecodeError):
        pass
    return []


def save_tiingo_request_times(values: list[float]) -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = CACHE_DIR / "request-budget.json"
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(values, separators=(",", ":")), encoding="utf-8")
    temporary.replace(path)


def tiingo_cache_path(ticker: str) -> Path:
    return CACHE_DIR / f"{ticker}.json"


def load_tiingo_cache(ticker: str) -> dict[str, Any]:
    try:
        payload = json.loads(tiingo_cache_path(ticker).read_text(encoding="utf-8"))
        if payload.get("ticker") == ticker and isinstance(payload.get("prices"), list) and isinstance(payload.get("ranges"), list):
            return payload
    except (OSError, ValueError, TypeError, json.JSONDecodeError, AttributeError):
        pass
    return {"ticker": ticker, "prices": [], "ranges": []}


def save_tiingo_cache(payload: dict[str, Any]) -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = tiingo_cache_path(payload["ticker"])
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    temporary.replace(path)


def merge_date_ranges(ranges: list[list[str]]) -> list[list[str]]:
    parsed = sorted((date.fromisoformat(start), date.fromisoformat(end)) for start, end in ranges)
    merged: list[list[date]] = []
    for start, end in parsed:
        if not merged or start > merged[-1][1] + timedelta(days=1):
            merged.append([start, end])
        else:
            merged[-1][1] = max(merged[-1][1], end)
    return [[start.isoformat(), end.isoformat()] for start, end in merged]


def missing_date_ranges(start: str, end: str, cached: list[list[str]]) -> list[tuple[str, str]]:
    wanted_start, wanted_end = date.fromisoformat(start), date.fromisoformat(end)
    cursor = wanted_start
    missing: list[tuple[str, str]] = []
    for range_start_text, range_end_text in merge_date_ranges(cached):
        range_start, range_end = date.fromisoformat(range_start_text), date.fromisoformat(range_end_text)
        if range_end < cursor or range_start > wanted_end:
            continue
        if range_start > cursor:
            missing.append((cursor.isoformat(), min(wanted_end, range_start - timedelta(days=1)).isoformat()))
        cursor = max(cursor, range_end + timedelta(days=1))
        if cursor > wanted_end:
            break
    if cursor <= wanted_end:
        missing.append((cursor.isoformat(), wanted_end.isoformat()))
    return missing


def validate_tiingo_plan(raw_items: Any) -> list[dict[str, str]]:
    if not isinstance(raw_items, list) or not raw_items:
        raise TiingoError(HTTPStatus.BAD_REQUEST, "Sélectionnez au moins un titre à suivre.")
    if len(raw_items) > 100:
        raise TiingoError(HTTPStatus.BAD_REQUEST, "Le plan est limité à 100 titres.")
    today = datetime.now(timezone.utc).date().isoformat()
    items: list[dict[str, str]] = []
    seen: set[str] = set()
    for raw in raw_items:
        if not isinstance(raw, dict):
            raise TiingoError(HTTPStatus.BAD_REQUEST, "Ligne de plan Tiingo invalide.")
        ticker = validate_tiingo_ticker(str(raw.get("ticker", "")))
        start = validate_optional_date(str(raw.get("from", "")))
        end = validate_optional_date(str(raw.get("to", today)))
        if not start or not end or start > end or end > today:
            raise TiingoError(HTTPStatus.BAD_REQUEST, f"Période invalide pour {ticker}.")
        if ticker in seen:
            raise TiingoError(HTTPStatus.BAD_REQUEST, f"Le symbole {ticker} apparaît plusieurs fois dans le plan.")
        seen.add(ticker)
        items.append({"ticker": ticker, "from": start, "to": end})
    return items


def estimate_tiingo_plan(server: ConnectorServer, items: list[dict[str, str]]) -> dict[str, Any]:
    results = []
    required = 0
    for item in items:
        cached = load_tiingo_cache(item["ticker"])
        missing = missing_date_ranges(item["from"], item["to"], cached["ranges"])
        required += len(missing)
        results.append({
            **item,
            "missingRanges": [{"from": start, "to": end} for start, end in missing],
            "requiredRequests": len(missing),
            "cached": not missing,
        })
    usage = server.tiingo_usage()
    return {
        "items": results,
        "requiredRequests": required,
        "canSync": required <= usage["remaining"],
        "rateLimit": usage,
    }


def sync_tiingo_plan(
    server: ConnectorServer,
    token: str,
    items: list[dict[str, str]],
    max_requests: int = TIINGO_HOURLY_BUDGET,
) -> dict[str, Any]:
    # Le verrou commun empêche une autre fenêtre d'altérer le cache ou de
    # consommer le budget entre l'estimation et le lancement du lot.
    with server.tiingo_cache_lock, server.tiingo_rate_lock:
        estimate = estimate_tiingo_plan(server, items)
        required = estimate["requiredRequests"]
        if required > max_requests:
            raise TiingoError(
                HTTPStatus.TOO_MANY_REQUESTS,
                f"Synchronisation annulée avant tout appel : {required} requis, plafond du lot fixé à {max_requests}.",
            )
        if required > estimate["rateLimit"]["remaining"]:
            raise TiingoError(
                HTTPStatus.TOO_MANY_REQUESTS,
                f"Synchronisation annulée avant tout appel : {required} requis, seulement {estimate['rateLimit']['remaining']} disponibles.",
            )
        results = []
        for item in items:
            result = fetch_tiingo_prices_locked(server, token, item["ticker"], item["from"], item["to"])
            results.append({
                "ticker": item["ticker"],
                "from": item["from"],
                "to": item["to"],
                "priceCount": result["count"],
                "apiRequests": result["apiRequests"],
                "cacheHit": result["cacheHit"],
            })
        return {
            "items": results,
            "apiRequests": sum(item["apiRequests"] for item in results),
            "rateLimit": server.tiingo_usage(),
        }


def validate_yahoo_symbol(value: str) -> str:
    symbol = value.strip().upper()
    if not re.fullmatch(r"[A-Z0-9][A-Z0-9.\-^=:]{0,63}", symbol):
        raise TiingoError(HTTPStatus.BAD_REQUEST, "Symbole Yahoo Finance invalide.")
    return symbol


def validate_market_plan(raw_items: Any) -> list[dict[str, str]]:
    if not isinstance(raw_items, list) or not raw_items:
        raise TiingoError(HTTPStatus.BAD_REQUEST, "Sélectionnez au moins un titre à suivre.")
    if len(raw_items) > 100:
        raise TiingoError(HTTPStatus.BAD_REQUEST, "Le plan est limité à 100 titres.")
    today = datetime.now(timezone.utc).date().isoformat()
    items: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for raw in raw_items:
        if not isinstance(raw, dict):
            raise TiingoError(HTTPStatus.BAD_REQUEST, "Ligne de fournisseur invalide.")
        provider = str(raw.get("provider", "tiingo")).lower()
        if provider not in {"tiingo", "yahoo"}:
            raise TiingoError(HTTPStatus.BAD_REQUEST, "Fournisseur de cours invalide.")
        ticker = validate_tiingo_ticker(str(raw.get("ticker", ""))) if provider == "tiingo" else validate_yahoo_symbol(str(raw.get("ticker", "")))
        start = validate_optional_date(str(raw.get("from", "")))
        end = validate_optional_date(str(raw.get("to", today)))
        if not start or not end or start > end or end > today:
            raise TiingoError(HTTPStatus.BAD_REQUEST, f"Période invalide pour {ticker}.")
        key = (provider, ticker)
        if key in seen:
            raise TiingoError(HTTPStatus.BAD_REQUEST, f"Le symbole {ticker} apparaît plusieurs fois pour {provider}.")
        seen.add(key)
        items.append({"provider": provider, "ticker": ticker, "from": start, "to": end})
    return items


def yahoo_cache_path(symbol: str) -> Path:
    safe_name = urllib.parse.quote(symbol, safe="")
    return YAHOO_CACHE_DIR / f"{safe_name}.json"


def load_yahoo_cache(symbol: str) -> dict[str, Any]:
    try:
        payload = json.loads(yahoo_cache_path(symbol).read_text(encoding="utf-8"))
        if payload.get("ticker") == symbol and isinstance(payload.get("prices"), list) and isinstance(payload.get("ranges"), list):
            return payload
    except (OSError, ValueError, TypeError, json.JSONDecodeError, AttributeError):
        pass
    return {"ticker": symbol, "prices": [], "ranges": [], "metadata": {}}


def save_yahoo_cache(payload: dict[str, Any]) -> None:
    YAHOO_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = yahoo_cache_path(payload["ticker"])
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    temporary.replace(path)


def yahoo_chart(symbol: str, start: str, end: str) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    start_date, end_date = date.fromisoformat(start), date.fromisoformat(end)
    period1 = int(datetime(start_date.year, start_date.month, start_date.day, tzinfo=timezone.utc).timestamp())
    exclusive_end = end_date + timedelta(days=1)
    period2 = int(datetime(exclusive_end.year, exclusive_end.month, exclusive_end.day, tzinfo=timezone.utc).timestamp())
    path = f"/v8/finance/chart/{urllib.parse.quote(symbol, safe='')}"
    query = urllib.parse.urlencode({
        "period1": period1,
        "period2": period2,
        "interval": "1d",
        "events": "div,splits",
        "includeAdjustedClose": "true",
    })
    request = urllib.request.Request(
        f"https://query1.finance.yahoo.com{path}?{query}",
        headers={"Accept": "application/json", "User-Agent": "Mozilla/5.0 PortfolioStudio/1.0"},
        method="GET",
    )
    started = time.monotonic()
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            payload = json.load(response)
            YAHOO_LOGGER.info(
                "method=GET endpoint=/v8/finance/chart/{symbol} status=%s duration_ms=%.1f symbol=%s",
                response.status, (time.monotonic() - started) * 1000, symbol,
            )
    except urllib.error.HTTPError as error:
        YAHOO_LOGGER.warning(
            "method=GET endpoint=/v8/finance/chart/{symbol} status=%s duration_ms=%.1f symbol=%s",
            error.code, (time.monotonic() - started) * 1000, symbol,
        )
        message = "Yahoo Finance a temporairement limité les appels." if error.code == 429 else f"Yahoo Finance a répondu avec l’erreur HTTP {error.code}."
        raise TiingoError(error.code, message) from None
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
        YAHOO_LOGGER.exception("Échec Yahoo symbol=%s duration_ms=%.1f", symbol, (time.monotonic() - started) * 1000)
        raise TiingoError(HTTPStatus.BAD_GATEWAY, "Connexion à Yahoo Finance impossible.") from None
    chart = payload.get("chart", {}) if isinstance(payload, dict) else {}
    if chart.get("error"):
        description = str(chart["error"].get("description", "Symbole indisponible"))
        raise TiingoError(HTTPStatus.NOT_FOUND, f"Yahoo Finance : {description}.")
    results = chart.get("result") or []
    if not results:
        raise TiingoError(HTTPStatus.NOT_FOUND, "Symbole introuvable chez Yahoo Finance.")
    result = results[0]
    timestamps = result.get("timestamp") or []
    indicators = result.get("indicators") or {}
    quote = (indicators.get("quote") or [{}])[0]
    adjusted = (indicators.get("adjclose") or [{}])[0].get("adjclose") or []
    events = result.get("events") or {}
    event_day = lambda value: datetime.fromtimestamp(int(value), timezone.utc).date().isoformat()
    dividends = {event_day(item.get("date", key)): item for key, item in (events.get("dividends") or {}).items()}
    splits = {event_day(item.get("date", key)): item for key, item in (events.get("splits") or {}).items()}
    rows = []
    for index, timestamp in enumerate(timestamps):
        day = datetime.fromtimestamp(timestamp, timezone.utc).date().isoformat()
        dividend = dividends.get(day, {})
        split = splits.get(day, {})
        numerator, denominator = split.get("numerator"), split.get("denominator")
        split_factor = (float(numerator) / float(denominator)) if numerator and denominator else 1
        value = lambda key: quote.get(key, [None] * len(timestamps))[index] if index < len(quote.get(key, [])) else None
        rows.append({
            "date": f"{day}T00:00:00Z",
            "open": value("open"), "high": value("high"), "low": value("low"), "close": value("close"),
            "volume": value("volume"), "adjClose": adjusted[index] if index < len(adjusted) else value("close"),
            "divCash": dividend.get("amount", 0), "splitFactor": split_factor,
        })
    meta = result.get("meta") or {}
    metadata = {
        "symbol": str(meta.get("symbol", symbol)),
        "name": str(meta.get("longName") or meta.get("shortName") or symbol),
        "currency": str(meta.get("currency", "")),
        "exchange": str(meta.get("exchangeName", "")),
        "instrumentType": str(meta.get("instrumentType", "")),
    }
    return rows, metadata


def fetch_yahoo_prices_locked(symbol: str, start: str, end: str) -> dict[str, Any]:
    cached = load_yahoo_cache(symbol)
    missing = missing_date_ranges(start, end, cached["ranges"])
    api_requests = 0
    for missing_start, missing_end in missing:
        rows, metadata = yahoo_chart(symbol, missing_start, missing_end)
        known = {str(row.get("date", ""))[:10]: row for row in cached["prices"] if isinstance(row, dict)}
        known.update({str(row.get("date", ""))[:10]: row for row in rows if isinstance(row, dict) and row.get("date")})
        cached["prices"] = [known[key] for key in sorted(known)]
        cached["ranges"] = merge_date_ranges([*cached["ranges"], [missing_start, missing_end]])
        cached["metadata"] = metadata
        cached["updatedAt"] = datetime.now(timezone.utc).isoformat()
        save_yahoo_cache(cached)
        api_requests += 1
    selected = [row for row in cached["prices"] if start <= str(row.get("date", ""))[:10] <= end]
    return {
        "ticker": symbol, "count": len(selected), "prices": selected,
        "cacheHit": api_requests == 0, "apiRequests": api_requests,
        "metadata": cached.get("metadata", {}),
    }


def estimate_market_plan(server: ConnectorServer, items: list[dict[str, str]]) -> dict[str, Any]:
    results, counts = [], {"tiingo": 0, "yahoo": 0}
    for item in items:
        cached = load_tiingo_cache(item["ticker"]) if item["provider"] == "tiingo" else load_yahoo_cache(item["ticker"])
        missing = missing_date_ranges(item["from"], item["to"], cached["ranges"])
        counts[item["provider"]] += len(missing)
        results.append({
            **item, "requiredRequests": len(missing), "cached": not missing,
            "missingRanges": [{"from": start, "to": end} for start, end in missing],
        })
    usage = server.tiingo_usage()
    return {
        "items": results,
        "requiredRequests": sum(counts.values()),
        "requestsByProvider": counts,
        "canSync": counts["tiingo"] <= usage["remaining"],
        "tiingoRateLimit": usage,
    }


def sync_market_plan(
    server: ConnectorServer,
    tiingo_token: str | None,
    items: list[dict[str, str]],
    max_requests: int,
) -> dict[str, Any]:
    with server.market_cache_lock, server.tiingo_cache_lock, server.tiingo_rate_lock:
        estimate = estimate_market_plan(server, items)
        required = estimate["requiredRequests"]
        tiingo_required = estimate["requestsByProvider"]["tiingo"]
        if required > max_requests:
            raise TiingoError(HTTPStatus.TOO_MANY_REQUESTS, f"Synchronisation annulée : {required} appels requis, plafond fixé à {max_requests}.")
        if tiingo_required and tiingo_token is None:
            raise TiingoError(HTTPStatus.UNAUTHORIZED, "Une ligne sélectionnée utilise Tiingo, mais aucune session Tiingo n’est active.")
        if tiingo_required > estimate["tiingoRateLimit"]["remaining"]:
            raise TiingoError(HTTPStatus.TOO_MANY_REQUESTS, "Quota Tiingo local insuffisant pour ce lot.")
        results = []
        for item in items:
            if item["provider"] == "tiingo":
                result = fetch_tiingo_prices_locked(server, tiingo_token or "", item["ticker"], item["from"], item["to"])
            else:
                result = fetch_yahoo_prices_locked(item["ticker"], item["from"], item["to"])
            results.append({
                "provider": item["provider"], "ticker": item["ticker"], "from": item["from"], "to": item["to"],
                "priceCount": result["count"], "apiRequests": result["apiRequests"], "cacheHit": result["cacheHit"],
                "metadata": result.get("metadata", {}),
            })
        return {
            "items": results,
            "apiRequests": sum(item["apiRequests"] for item in results),
            "requestsByProvider": {
                provider: sum(item["apiRequests"] for item in results if item["provider"] == provider)
                for provider in ("tiingo", "yahoo")
            },
            "tiingoRateLimit": server.tiingo_usage(),
        }


def fetch_tiingo_prices(server: ConnectorServer, token: str, ticker: str, start: str, end: str) -> dict[str, Any]:
    # Sérialise la lecture/fusion afin que deux fenêtres ne téléchargent pas la
    # même plage avant que la première ait eu le temps de remplir le cache.
    with server.tiingo_cache_lock:
        return fetch_tiingo_prices_locked(server, token, ticker, start, end)


def fetch_tiingo_prices_locked(server: ConnectorServer, token: str, ticker: str, start: str, end: str) -> dict[str, Any]:
    cached = load_tiingo_cache(ticker)
    missing = missing_date_ranges(start, end, cached["ranges"])
    api_requests = 0
    for missing_start, missing_end in missing:
        rows = tiingo_json(server, f"/tiingo/daily/{urllib.parse.quote(ticker, safe='')}/prices", token, {
            "resampleFreq": "daily",
            "startDate": missing_start,
            "endDate": missing_end,
        })
        if not isinstance(rows, list):
            raise TiingoError(HTTPStatus.BAD_GATEWAY, "Réponse de prix Tiingo inattendue.")
        known = {str(row.get("date", ""))[:10]: row for row in cached["prices"] if isinstance(row, dict)}
        known.update({str(row.get("date", ""))[:10]: row for row in rows if isinstance(row, dict) and row.get("date")})
        cached["prices"] = [known[key] for key in sorted(known)]
        cached["ranges"] = merge_date_ranges([*cached["ranges"], [missing_start, missing_end]])
        cached["updatedAt"] = datetime.now(timezone.utc).isoformat()
        save_tiingo_cache(cached)
        api_requests += 1
    selected = [row for row in cached["prices"] if start <= str(row.get("date", ""))[:10] <= end]
    return {
        "ticker": ticker,
        "count": len(selected),
        "prices": selected,
        "cacheHit": api_requests == 0,
        "apiRequests": api_requests,
        "rateLimit": server.tiingo_usage(),
    }


def report_ranges(start: date, end: date) -> list[tuple[date, date]]:
    """Découpe une période en blocs d'au plus un an, bornes incluses."""
    ranges = []
    current = start
    while current <= end:
        try:
            anniversary = current.replace(year=current.year + 1)
        except ValueError:  # 29 février
            anniversary = current.replace(year=current.year + 1, day=28)
        chunk_end = min(end, anniversary - timedelta(days=1))
        ranges.append((current, chunk_end))
        current = chunk_end + timedelta(days=1)
    return ranges


def report_payload(start: date, end: date) -> dict[str, Any]:
    return {
        "dataIncluded": {
            "includeDividends": True,
            "includeInterest": True,
            "includeOrders": True,
            "includeTransactions": True,
        },
        "timeFrom": f"{start.isoformat()}T00:00:00Z",
        "timeTo": f"{end.isoformat()}T23:59:59Z",
    }


def download_report(url: str) -> list[dict[str, str]]:
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname:
        raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Lien de téléchargement historique invalide.")
    started = time.monotonic()
    try:
        with urllib.request.urlopen(url, timeout=60) as response:
            raw = response.read(50_000_001)
    except (urllib.error.URLError, TimeoutError):
        raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Téléchargement du rapport historique impossible.") from None
    if len(raw) > 50_000_000:
        raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Le rapport historique dépasse 50 Mo.")
    text = raw.decode("utf-8-sig")
    rows = [dict(row) for row in csv.DictReader(io.StringIO(text))]
    HISTORY_LOGGER.info(
        "Rapport téléchargé host=%s bytes=%s rows=%s duration_ms=%.1f",
        parsed.hostname, len(raw), len(rows), (time.monotonic() - started) * 1000,
    )
    return rows


def history_worker(
    server: ConnectorServer,
    credentials: tuple[str, str],
    environment: str,
    start: date,
    end: date,
    cancel: threading.Event,
) -> None:
    try:
        ranges = report_ranges(start, end)
        HISTORY_LOGGER.info("Synchronisation démarrée from=%s to=%s reports=%s", start, end, len(ranges))
        report_ids: list[int] = []
        for index, (chunk_start, chunk_end) in enumerate(ranges):
            if cancel.is_set():
                return
            if index and cancel.wait(31):
                return
            server.update_history(
                message=f"Demande du rapport {index + 1}/{len(ranges)} ({chunk_start.year})…",
                progress=round(index / max(1, len(ranges)) * 45),
            )
            created = upstream_json(
                "/equity/history/exports", credentials, environment,
                method="POST", payload=report_payload(chunk_start, chunk_end),
            )
            report_id = created.get("reportId") if isinstance(created, dict) else None
            if not isinstance(report_id, int):
                raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Trading 212 n’a pas renvoyé d’identifiant de rapport.")
            report_ids.append(report_id)
            HISTORY_LOGGER.debug(
                "Rapport demandé index=%s/%s from=%s to=%s",
                index + 1, len(ranges), chunk_start, chunk_end,
            )

        wanted = set(report_ids)
        reports: dict[int, dict[str, Any]] = {}
        for attempt in range(10):
            if cancel.wait(8 if attempt == 0 else 61):
                return
            server.update_history(message="Trading 212 prépare les fichiers…", progress=min(90, 50 + attempt * 5))
            available = upstream_json("/equity/history/exports", credentials, environment)
            if not isinstance(available, list):
                raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Liste des rapports Trading 212 inattendue.")
            reports = {
                item.get("reportId"): item for item in available
                if isinstance(item, dict) and item.get("reportId") in wanted
            }
            HISTORY_LOGGER.debug(
                "Vérification rapports attempt=%s found=%s expected=%s statuses=%s",
                attempt + 1, len(reports), len(wanted),
                sorted(str(item.get("status", "unknown")) for item in reports.values()),
            )
            failed = [item for item in reports.values() if item.get("status") in {"Canceled", "Failed"}]
            if failed:
                raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Trading 212 n’a pas pu générer un rapport historique.")
            if len(reports) == len(wanted) and all(item.get("status") == "Finished" for item in reports.values()):
                break
        else:
            raise Trading212Error(HTTPStatus.GATEWAY_TIMEOUT, "La génération des rapports historiques a expiré.")

        rows: list[dict[str, str]] = []
        for report_id in report_ids:
            if cancel.is_set():
                return
            link = reports[report_id].get("downloadLink")
            if not isinstance(link, str) or not link:
                raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Lien du rapport historique absent.")
            rows.extend(download_report(link))
        server.update_history(
            status="complete",
            message=f"Historique prêt : {len(rows)} opération(s).",
            progress=100,
            rowCount=len(rows),
            rows=rows,
        )
        HISTORY_LOGGER.info("Synchronisation terminée rows=%s reports=%s", len(rows), len(report_ids))
    except Trading212Error as error:
        HISTORY_LOGGER.warning("Synchronisation interrompue status=%s error=%s", error.status, error)
        server.update_history(status="error", message=str(error), progress=0)
    except Exception:
        HISTORY_LOGGER.exception("Erreur inattendue pendant la synchronisation historique")
        server.update_history(status="error", message="Erreur inattendue pendant la synchronisation historique.", progress=0)


def log_frontend_event(payload: dict[str, Any], request_id: str) -> None:
    level_name = str(payload.get("level", "info")).lower()
    level = {"debug": logging.DEBUG, "info": logging.INFO, "warning": logging.WARNING, "error": logging.ERROR}.get(level_name, logging.INFO)
    allowed = ("event", "message", "source", "line", "column", "stack", "route", "protocol", "userAgent", "status", "durationMs")
    safe = {}
    for key in allowed:
        if key not in payload:
            continue
        value = payload[key]
        if isinstance(value, (str, int, float, bool)):
            safe[key] = str(value)[:4000] if isinstance(value, str) else value
    FRONTEND_LOGGER.log(level, "request_id=%s payload=%s", request_id, json.dumps(safe, ensure_ascii=False, separators=(",", ":")))


def configure_logging(debug: bool) -> dict[str, Path]:
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    level = logging.DEBUG if debug else logging.INFO
    formatter = logging.Formatter("%(asctime)s.%(msecs)03d %(levelname)s %(name)s thread=%(threadName)s %(message)s", datefmt="%Y-%m-%dT%H:%M:%S")
    error_path = LOG_DIR / "errors.log"
    error_handler = RotatingFileHandler(error_path, maxBytes=5_000_000, backupCount=5, encoding="utf-8")
    error_handler.setLevel(logging.WARNING)
    error_handler.setFormatter(formatter)
    paths = {
        "connector": LOG_DIR / "connector.log",
        "access": LOG_DIR / "access.log",
        "upstream": LOG_DIR / "trading212-api.log",
        "history": LOG_DIR / "history.log",
        "frontend": LOG_DIR / "frontend.log",
        "tiingo": LOG_DIR / "tiingo-api.log",
        "yahoo": LOG_DIR / "yahoo-finance.log",
        "errors": error_path,
    }
    for app_logger, name in zip(ALL_LOGGERS, ("connector", "access", "upstream", "history", "frontend", "tiingo", "yahoo")):
        app_logger.setLevel(level)
        app_logger.handlers.clear()
        file_handler = RotatingFileHandler(paths[name], maxBytes=5_000_000, backupCount=5, encoding="utf-8")
        file_handler.setLevel(level)
        file_handler.setFormatter(formatter)
        app_logger.addHandler(file_handler)
        app_logger.addHandler(error_handler)
    stream_handler = logging.StreamHandler()
    stream_handler.setLevel(level)
    stream_handler.setFormatter(formatter)
    LOGGER.addHandler(stream_handler)
    return paths


def main() -> None:
    parser = argparse.ArgumentParser(description="Connecteur local Portfolio Studio pour Trading 212 et Tiingo")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-open", action="store_true", help="Ne pas ouvrir le navigateur automatiquement")
    parser.add_argument("--debug", action="store_true", help="Activer les diagnostics détaillés anonymisés")
    args = parser.parse_args()
    log_paths = configure_logging(args.debug)
    server = ConnectorServer(("127.0.0.1", args.port))
    LOGGER.info("Portfolio Studio connecté : http://127.0.0.1:%s/", args.port)
    LOGGER.info("Journaux : %s", ", ".join(str(path) for path in log_paths.values()))
    LOGGER.info("Mode debug : %s", "activé" if args.debug else "désactivé")
    LOGGER.info("Les clés restent uniquement en mémoire. Ctrl+C pour arrêter et les effacer.")
    if not args.no_open:
        threading.Timer(0.5, lambda: webbrowser.open(f"http://127.0.0.1:{args.port}/#data")).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.clear_credentials()
        server.clear_tiingo_token()
        server.server_close()


if __name__ == "__main__":
    main()
