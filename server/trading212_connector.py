#!/usr/bin/env python3
"""Serveur local sécurisé pour le mode connecté Trading 212.

Les identifiants sont conservés uniquement en mémoire et ne sont jamais
écrits sur disque, dans les journaux ou dans les fichiers de l'application.
"""

from __future__ import annotations

import argparse
import base64
import csv
import ipaddress
import io
import json
import os
import secrets
import socket
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from datetime import date, datetime, timedelta, timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from server.ecs_logging import (
    ACCESS_LOGGER,
    HISTORY_LOGGER,
    LOGGER,
    UPSTREAM_LOGGER,
    configure_ecs_logging,
    log_frontend_event,
)


ROOT = Path(__file__).resolve().parent.parent
LOG_DIR = ROOT / "logs"
LOCAL_DATA_DIR = ROOT / "local-data"
SNAPSHOT_FILE = LOCAL_DATA_DIR / "portfolio-snapshots.json"
SNAPSHOT_SCHEMA_VERSION = 1
CONNECTOR_VERSION = 8
REFERENCE_CACHE_SECONDS = 86_400
ACTIVITY_CACHE_SECONDS = 300
MAX_UPSTREAM_JSON_BYTES = 25_000_000
MAX_REPORT_BYTES = 50_000_000
MAX_HISTORY_ROWS = 250_000
UPSTREAMS = {
    "demo": "https://demo.trading212.com/api/v0",
    "live": "https://live.trading212.com/api/v0",
}
ALLOWED_UPSTREAM_REQUESTS = frozenset({
    ("GET", "/equity/account/summary"),
    ("GET", "/equity/positions"),
    ("GET", "/equity/orders"),
    ("GET", "/equity/metadata/instruments"),
    ("GET", "/equity/metadata/exchanges"),
    ("GET", "/equity/history/orders"),
    ("GET", "/equity/history/dividends"),
    ("GET", "/equity/history/transactions"),
    ("GET", "/equity/history/exports"),
    ("POST", "/equity/history/exports"),
})

RATE_LIMIT_LOCK = threading.Lock()
RATE_LIMIT_STATE: dict[str, dict[str, Any]] = {}
REFERENCE_CACHE_LOCK = threading.Lock()
REFERENCE_CACHE: dict[str, dict[str, Any]] = {}
SNAPSHOT_WRITE_LOCK = threading.Lock()


class Trading212Error(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


class ConnectorServer(ThreadingHTTPServer):
    def __init__(self, address: tuple[str, int]) -> None:
        super().__init__(address, ConnectorHandler)
        self.credentials: tuple[str, str] | None = None
        # Capacité éphémère propre à ce processus. Elle complète les
        # contrôles Host/Origin/Fetch-Metadata et empêche un autre site de piloter
        # les routes sensibles du connecteur local.
        self.request_token = secrets.token_urlsafe(32)
        self.environment = "live"
        self.credentials_lock = threading.Lock()
        self.history_lock = threading.Lock()
        self.history_job: dict[str, Any] | None = None
        self.history_cancel = threading.Event()
        self.activity_lock = threading.Lock()
        self.activity_cache: dict[str, Any] | None = None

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
        with self.activity_lock:
            self.activity_cache = None
        with RATE_LIMIT_LOCK:
            RATE_LIMIT_STATE.clear()
        LOGGER.info("Session API et tâche historique effacées de la mémoire")

    def session(self) -> tuple[tuple[str, str] | None, str]:
        with self.credentials_lock:
            return self.credentials, self.environment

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

    def recent_activity(self) -> dict[str, Any]:
        credentials, environment = self.session()
        if credentials is None:
            raise Trading212Error(HTTPStatus.UNAUTHORIZED, "Aucune session Trading 212 active.")
        with self.activity_lock:
            cached = self.activity_cache
            if cached and time.monotonic() - float(cached.get("cachedAt", 0)) < ACTIVITY_CACHE_SECONDS:
                return {**cached["payload"], "cached": True}
        payload = fetch_recent_activity(credentials, environment)
        with self.activity_lock:
            self.activity_cache = {"cachedAt": time.monotonic(), "payload": payload}
        return {**payload, "cached": False}


class ConnectorHandler(SimpleHTTPRequestHandler):
    server: ConnectorServer
    server_version = "PortfolioStudio"
    sys_version = ""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        self.request_id = secrets.token_hex(5)
        self.request_started = time.monotonic()
        self.response_status = 0
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self) -> None:
        if not any(header.lower().startswith(b"cache-control:") for header in getattr(self, "_headers_buffer", [])):
            self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Request-ID", self.request_id)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; "
            "base-uri 'none'; form-action 'self'; frame-ancestors 'none'; worker-src 'self'",
        )
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()")
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Permitted-Cross-Domain-Policies", "none")
        self.send_header("X-XSS-Protection", "0")
        super().end_headers()

    def version_string(self) -> str:
        return self.server_version

    def send_response(self, code: int, message: str | None = None) -> None:
        self.response_status = code
        super().send_response(code, message)

    def log_message(self, fmt: str, *args: Any) -> None:
        # Ne journalise jamais un corps de requête ou un en-tête sensible.
        path = self.path.split("?", 1)[0]
        if ACCESS_LOGGER.handlers:
            duration_ms = (time.monotonic() - self.request_started) * 1000
            status = self.response_status or 0
            raw_content_length = self.headers.get("Content-Length", "0") or "0"
            content_length = int(raw_content_length) if raw_content_length.isdigit() else 0
            user_agent = self.headers.get("User-Agent", "absent").replace("\n", " ").replace("\r", " ")[:200]
            ACCESS_LOGGER.info(
                "%s %s %s", self.command, path, status or "?",
                extra={"ecs_fields": {
                    "event": {
                        "action": "http-request",
                        "category": ["web"],
                        "type": ["access"],
                        "outcome": "success" if status and status < 400 else "failure",
                        "duration": round(duration_ms * 1_000_000),
                    },
                    "http": {
                        "request": {"id": self.request_id, "method": self.command, "body": {"bytes": content_length}},
                        "response": {"status_code": status},
                    },
                    "url": {"path": path},
                    "source": {"address": self.client_address[0]},
                    "user_agent": {"original": user_agent},
                }},
            )
        else:
            super().log_message("%s %s", self.command, path)

    def do_GET(self) -> None:  # noqa: N802
        parsed = urllib.parse.urlsplit(self.path)
        if self.path == "/api/trading212/status":
            if not self.valid_loopback_host():
                return
            credentials, environment = self.server.session()
            self.send_json({
                "available": True,
                "connected": credentials is not None,
                "environment": environment,
                "version": CONNECTOR_VERSION,
                "requestToken": self.server.request_token,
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
        if self.path == "/api/trading212/activity":
            if not self.valid_local_request():
                return
            try:
                self.send_json(self.server.recent_activity())
            except Trading212Error as error:
                self.send_json({"error": str(error)}, error.status)
            return
        self.serve_static(head_only=False)

    def do_HEAD(self) -> None:  # noqa: N802
        self.serve_static(head_only=True)

    def do_POST(self) -> None:  # noqa: N802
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
        if self.path != "/api/trading212/session":
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        if not self.valid_local_request():
            return
        self.server.clear_credentials()
        self.send_json({"connected": False})

    def valid_local_request(self) -> bool:
        marker = self.headers.get("X-Portfolio-Request")
        supplied_token = self.headers.get("X-Portfolio-Token", "")
        host = self.headers.get("Host", "")
        origin = self.headers.get("Origin")
        referer = self.headers.get("Referer", "")
        fetch_site = self.headers.get("Sec-Fetch-Site", "")
        host_parts = urllib.parse.urlsplit(f"//{host}")
        source = origin or (f"{urllib.parse.urlsplit(referer).scheme}://{urllib.parse.urlsplit(referer).netloc}" if referer else "")
        source_parts = urllib.parse.urlsplit(source) if source else None
        loopback_hosts = {"127.0.0.1", "localhost", "::1"}
        marker_valid = marker == "1"
        token_valid = bool(supplied_token) and secrets.compare_digest(
            supplied_token, self.server.request_token
        )
        host_valid = host_parts.hostname in loopback_hosts
        source_valid = not source or (
            source_parts is not None
            and source_parts.scheme == "http"
            and source_parts.hostname in loopback_hosts
            and source_parts.port == host_parts.port
        )
        fetch_valid = not fetch_site or fetch_site in {"same-origin", "none"}
        ACCESS_LOGGER.debug(
            "Contrôle local marker=%s token=%s host=%s source=%s sec_fetch_site=%s",
            marker_valid, token_valid, host_parts.hostname or "absent",
            source_parts.hostname if source_parts else "absente", fetch_site or "absent",
            extra={"ecs_fields": {
                "event": {"action": "local-request-validation", "category": ["authentication"], "type": ["info"]},
                "http": {"request": {"id": self.request_id, "method": self.command}},
                "url": {"path": self.path.split("?", 1)[0]},
                "labels": {
                    "marker_valid": str(marker_valid).lower(),
                    "token_valid": str(token_valid).lower(),
                    "host_valid": str(host_valid).lower(),
                    "source_valid": str(source_valid).lower(),
                    "fetch_valid": str(fetch_valid).lower(),
                },
            }},
        )
        if not (marker_valid and token_valid and host_valid and source_valid and fetch_valid):
            ACCESS_LOGGER.warning(
                "Requête locale refusée method=%s path=%s marker=%s token_ok=%s host_ok=%s source_ok=%s fetch_ok=%s",
                self.command, self.path.split("?", 1)[0], marker_valid, token_valid,
                host_valid, source_valid, fetch_valid,
                extra={"ecs_fields": {
                    "event": {
                        "action": "local-request-validation",
                        "category": ["authentication"],
                        "type": ["denied"],
                        "outcome": "failure",
                    },
                    "http": {"request": {"id": self.request_id, "method": self.command}},
                    "url": {"path": self.path.split("?", 1)[0]},
                    "labels": {
                        "marker_valid": str(marker_valid).lower(),
                        "token_valid": str(token_valid).lower(),
                        "host_valid": str(host_valid).lower(),
                        "source_valid": str(source_valid).lower(),
                        "fetch_valid": str(fetch_valid).lower(),
                    },
                }},
            )
            self.send_json({"error": "Requête locale refusée."}, HTTPStatus.FORBIDDEN)
            return False
        return True

    def valid_loopback_host(self) -> bool:
        try:
            hostname = urllib.parse.urlsplit(f"//{self.headers.get('Host', '')}").hostname
        except ValueError:
            hostname = None
        if hostname in {"127.0.0.1", "localhost", "::1"}:
            return True
        self.send_error(HTTPStatus.FORBIDDEN, "Hôte local refusé.")
        return False

    def static_target(self) -> Path | None:
        try:
            decoded = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path, errors="strict")
        except (UnicodeDecodeError, ValueError):
            return None
        if "\x00" in decoded:
            return None
        if decoded == "/.well-known/security.txt":
            security_file = (ROOT / ".well-known" / "security.txt").resolve()
            return security_file if security_file.is_file() else None
        relative = Path("index.html") if decoded == "/" else Path(decoded.lstrip("/"))
        if any(part in {"", ".", ".."} or part.startswith(".") for part in relative.parts):
            return None
        candidate = (ROOT / relative).resolve()
        allowed_roots = ((ROOT / "assets").resolve(), (ROOT / "src" / "views").resolve())
        allowed = candidate == (ROOT / "index.html").resolve() or any(
            candidate.is_relative_to(directory) for directory in allowed_roots
        )
        return candidate if allowed and candidate.is_file() else None

    def serve_static(self, head_only: bool) -> None:
        if not self.valid_loopback_host():
            return
        target = self.static_target()
        if target is None:
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        self.path = "/" + target.relative_to(ROOT).as_posix()
        if head_only:
            super().do_HEAD()
        else:
            super().do_GET()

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
    endpoint = urllib.parse.urlsplit(path).path
    if (method, endpoint) not in ALLOWED_UPSTREAM_REQUESTS:
        raise Trading212Error(HTTPStatus.FORBIDDEN, "Endpoint Trading 212 non autorisé par le connecteur en lecture seule.")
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
            declared_length = response.headers.get("Content-Length")
            if declared_length and declared_length.isdigit() and int(declared_length) > MAX_UPSTREAM_JSON_BYTES:
                raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Réponse Trading 212 anormalement volumineuse.")
            raw = response.read(MAX_UPSTREAM_JSON_BYTES + 1)
            if len(raw) > MAX_UPSTREAM_JSON_BYTES:
                raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Réponse Trading 212 anormalement volumineuse.")
            try:
                result = json.loads(raw.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Réponse Trading 212 invalide.") from None
            record_rate_limit(path, response.headers)
            duration_ms = (time.monotonic() - started) * 1000
            UPSTREAM_LOGGER.info(
                "method=%s endpoint=%s environment=%s status=%s duration_ms=%.1f rate_limit=%s rate_remaining=%s rate_reset=%s response_type=%s response_count=%s",
                method, path.split("?", 1)[0], environment, response.status,
                duration_ms,
                response.headers.get("x-ratelimit-limit", "absent"),
                response.headers.get("x-ratelimit-remaining", "absent"),
                response.headers.get("x-ratelimit-reset", "absent"),
                type(result).__name__, len(result) if isinstance(result, list) else "n/a",
                extra={"ecs_fields": {
                    "event": {
                        "action": "trading212-api-request",
                        "category": ["web"],
                        "type": ["access"],
                        "outcome": "success",
                        "duration": round(duration_ms * 1_000_000),
                    },
                    "http": {"request": {"method": method}, "response": {"status_code": response.status}},
                    "url": {"domain": urllib.parse.urlsplit(UPSTREAMS[environment]).hostname, "path": path.split("?", 1)[0]},
                    "service": {"target": {"name": "trading212-api"}, "environment": environment},
                    "custom": {"trading212": {
                        "rate_limit": response.headers.get("x-ratelimit-limit"),
                        "rate_remaining": response.headers.get("x-ratelimit-remaining"),
                        "rate_reset": response.headers.get("x-ratelimit-reset"),
                        "response_type": type(result).__name__,
                        "response_count": len(result) if isinstance(result, list) else None,
                    }},
                }},
            )
            return result
    except urllib.error.HTTPError as error:
        record_rate_limit(path, error.headers)
        duration_ms = (time.monotonic() - started) * 1000
        UPSTREAM_LOGGER.warning(
            "method=%s endpoint=%s environment=%s status=%s duration_ms=%.1f rate_remaining=%s rate_reset=%s",
            method, path.split("?", 1)[0], environment, error.code,
            duration_ms,
            error.headers.get("x-ratelimit-remaining", "absent") if error.headers else "absent",
            error.headers.get("x-ratelimit-reset", "absent") if error.headers else "absent",
            extra={"ecs_fields": {
                "event": {
                    "action": "trading212-api-request",
                    "category": ["web"],
                    "type": ["access", "error"],
                    "outcome": "failure",
                    "duration": round(duration_ms * 1_000_000),
                },
                "http": {"request": {"method": method}, "response": {"status_code": error.code}},
                "url": {"domain": urllib.parse.urlsplit(UPSTREAMS[environment]).hostname, "path": path.split("?", 1)[0]},
                "service": {"target": {"name": "trading212-api"}, "environment": environment},
                "error": {"type": "HTTPError", "message": str(error.reason or error)},
                "custom": {"trading212": {
                    "rate_remaining": error.headers.get("x-ratelimit-remaining") if error.headers else None,
                    "rate_reset": error.headers.get("x-ratelimit-reset") if error.headers else None,
                }},
            }},
        )
        messages = {
            401: "Identifiants Trading 212 refusés.",
            403: "Permission insuffisante ou restriction IP active. Pour l’historique, activez la permission « history ».",
            408: "Trading 212 a expiré la requête.",
            429: "Limite d’appels Trading 212 atteinte. Réessayez plus tard.",
        }
        raise Trading212Error(error.code, messages.get(error.code, f"Trading 212 a répondu avec l’erreur HTTP {error.code}.")) from None
    except (urllib.error.URLError, TimeoutError):
        duration_ms = (time.monotonic() - started) * 1000
        UPSTREAM_LOGGER.exception(
            "Échec réseau method=%s endpoint=%s environment=%s duration_ms=%.1f",
            method, path.split("?", 1)[0], environment, duration_ms,
            extra={"ecs_fields": {
                "event": {
                    "action": "trading212-api-request",
                    "category": ["network"],
                    "type": ["error"],
                    "outcome": "failure",
                    "duration": round(duration_ms * 1_000_000),
                },
                "http": {"request": {"method": method}},
                "url": {"domain": urllib.parse.urlsplit(UPSTREAMS[environment]).hostname, "path": path.split("?", 1)[0]},
                "service": {"target": {"name": "trading212-api"}, "environment": environment},
            }},
        )
        raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Connexion à Trading 212 impossible.") from None


def record_rate_limit(path: str, headers: Any) -> None:
    """Conserve uniquement les compteurs de quota, jamais les en-têtes sensibles."""
    endpoint = path.split("?", 1)[0]
    values: dict[str, Any] = {"endpoint": endpoint, "observedAt": datetime.now(timezone.utc).isoformat()}
    names = {
        "limit": "x-ratelimit-limit",
        "period": "x-ratelimit-period",
        "remaining": "x-ratelimit-remaining",
        "reset": "x-ratelimit-reset",
        "used": "x-ratelimit-used",
    }
    for target, header in names.items():
        raw = headers.get(header) if headers else None
        if raw is None:
            continue
        try:
            values[target] = int(raw)
        except (TypeError, ValueError):
            values[target] = str(raw)[:64]
    with RATE_LIMIT_LOCK:
        RATE_LIMIT_STATE[endpoint] = values


def rate_limit_snapshot() -> list[dict[str, Any]]:
    with RATE_LIMIT_LOCK:
        return [dict(value) for _, value in sorted(RATE_LIMIT_STATE.items())]


def optional_upstream(
    path: str,
    credentials: tuple[str, str],
    environment: str,
    warnings: list[str],
    fallback: Any,
) -> Any:
    try:
        return upstream_json(path, credentials, environment)
    except Trading212Error as error:
        warnings.append(f"{path.split('?', 1)[0]} : {error}")
        return fallback


def reference_data(
    credentials: tuple[str, str], environment: str, positions: list[dict[str, Any]], warnings: list[str]
) -> dict[str, Any]:
    now = time.monotonic()
    with REFERENCE_CACHE_LOCK:
        cached = REFERENCE_CACHE.get(environment)
        fresh = cached and now - float(cached.get("cachedAt", 0)) < REFERENCE_CACHE_SECONDS
    if not fresh:
        instruments = optional_upstream("/equity/metadata/instruments", credentials, environment, warnings, [])
        exchanges = optional_upstream("/equity/metadata/exchanges", credentials, environment, warnings, [])
        if isinstance(instruments, list) and isinstance(exchanges, list) and (instruments or exchanges):
            cached = {"cachedAt": now, "instruments": instruments, "exchanges": exchanges}
            with REFERENCE_CACHE_LOCK:
                REFERENCE_CACHE[environment] = cached
    cached = cached or {"cachedAt": now, "instruments": [], "exchanges": []}
    tickers = {
        str(position.get("instrument", {}).get("ticker", ""))
        for position in positions if isinstance(position, dict) and isinstance(position.get("instrument"), dict)
    }
    held = [item for item in cached.get("instruments", []) if isinstance(item, dict) and item.get("ticker") in tickers]
    schedule_ids = {item.get("workingScheduleId") for item in held if item.get("workingScheduleId") is not None}
    relevant_exchanges = []
    for exchange in cached.get("exchanges", []):
        if not isinstance(exchange, dict):
            continue
        schedules = exchange.get("workingSchedules") if isinstance(exchange.get("workingSchedules"), list) else []
        matching = [schedule for schedule in schedules if isinstance(schedule, dict) and schedule.get("id") in schedule_ids]
        if matching:
            relevant_exchanges.append({"id": exchange.get("id"), "name": exchange.get("name"), "workingSchedules": matching})
    return {
        "instruments": held,
        "exchanges": relevant_exchanges,
        "cachedAt": datetime.now(timezone.utc).isoformat(),
        "cacheTtlSeconds": REFERENCE_CACHE_SECONDS,
    }


def first_history_page(path: str, credentials: tuple[str, str], environment: str) -> dict[str, Any]:
    payload = upstream_json(f"{path}?limit=50", credentials, environment)
    if not isinstance(payload, dict) or not isinstance(payload.get("items"), list):
        raise Trading212Error(HTTPStatus.BAD_GATEWAY, f"Réponse historique inattendue pour {path}.")
    return {
        "items": payload["items"],
        "hasMore": bool(payload.get("nextPagePath")),
        "count": len(payload["items"]),
    }


def fetch_recent_activity(credentials: tuple[str, str], environment: str) -> dict[str, Any]:
    """Lit une seule page par catégorie pour garder une consommation prévisible de trois appels."""
    payload: dict[str, Any] = {
        "syncedAt": datetime.now(timezone.utc).isoformat(),
        "scope": "latest-50-per-category",
        "warnings": [],
    }
    for category in ("orders", "dividends", "transactions"):
        try:
            payload[category] = first_history_page(f"/equity/history/{category}", credentials, environment)
        except Trading212Error as error:
            payload[category] = {"items": [], "hasMore": False, "count": 0, "unavailable": True}
            payload["warnings"].append(f"{category} : {error}")
    payload["apiUsage"] = rate_limit_snapshot()
    return payload


def fetch_snapshot(credentials: tuple[str, str], environment: str) -> dict[str, Any]:
    account = upstream_json("/equity/account/summary", credentials, environment)
    positions = upstream_json("/equity/positions", credentials, environment)
    if not isinstance(account, dict) or not isinstance(positions, list):
        raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Réponse Trading 212 inattendue.")
    warnings: list[str] = []
    orders = optional_upstream("/equity/orders", credentials, environment, warnings, [])
    metadata = reference_data(credentials, environment, positions, warnings)
    snapshot = {
        "connected": True,
        "environment": environment,
        "syncedAt": datetime.now(timezone.utc).isoformat(),
        "account": account,
        "positions": positions,
        "pendingOrders": orders if isinstance(orders, list) else [],
        "metadata": metadata,
        "warnings": warnings,
        "apiUsage": rate_limit_snapshot(),
    }
    save_daily_snapshot(snapshot)
    snapshot["snapshots"] = load_snapshots()
    return snapshot


def numeric_value(value: Any) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def snapshot_position(position: dict[str, Any]) -> dict[str, Any]:
    instrument = position.get("instrument") if isinstance(position.get("instrument"), dict) else {}
    wallet = position.get("walletImpact") if isinstance(position.get("walletImpact"), dict) else {}
    return {
        "ticker": str(instrument.get("ticker", ""))[:64],
        "isin": str(instrument.get("isin", ""))[:32],
        "quantity": numeric_value(position.get("quantity")),
        "currentPrice": numeric_value(position.get("currentPrice")),
        "currentValue": numeric_value(wallet.get("currentValue")),
        "totalCost": numeric_value(wallet.get("totalCost")),
        "unrealizedProfitLoss": numeric_value(wallet.get("unrealizedProfitLoss")),
    }


def snapshot_record(snapshot: dict[str, Any]) -> dict[str, Any]:
    account = snapshot.get("account") if isinstance(snapshot.get("account"), dict) else {}
    investments = account.get("investments") if isinstance(account.get("investments"), dict) else {}
    cash = account.get("cash") if isinstance(account.get("cash"), dict) else {}
    positions = snapshot.get("positions") if isinstance(snapshot.get("positions"), list) else []
    return {
        "schemaVersion": SNAPSHOT_SCHEMA_VERSION,
        "date": str(snapshot.get("syncedAt", ""))[:10],
        "syncedAt": str(snapshot.get("syncedAt", "")),
        "currency": str(account.get("currency", "EUR"))[:8],
        "totalValue": numeric_value(account.get("totalValue")) if account.get("totalValue") is not None else numeric_value(investments.get("currentValue")) + numeric_value(cash.get("availableToTrade", cash.get("total"))),
        "investments": {
            "currentValue": numeric_value(investments.get("currentValue")),
            "totalCost": numeric_value(investments.get("totalCost")),
            "unrealizedProfitLoss": numeric_value(investments.get("unrealizedProfitLoss")),
        },
        "cashAvailable": numeric_value(cash.get("availableToTrade", cash.get("total"))),
        "positions": [snapshot_position(position) for position in positions if isinstance(position, dict)],
    }


def load_snapshots() -> list[dict[str, Any]]:
    try:
        payload = json.loads(SNAPSHOT_FILE.read_text(encoding="utf-8"))
        if isinstance(payload, list):
            records = []
            for item in payload:
                if not isinstance(item, dict) or not item.get("date"):
                    continue
                # Les fichiers antérieurs à la v1 n'avaient pas de version.
                # Ils ont la même structure utile et sont migrés à la lecture.
                version = item.get("schemaVersion", SNAPSHOT_SCHEMA_VERSION)
                if version != SNAPSHOT_SCHEMA_VERSION:
                    continue
                records.append({**item, "schemaVersion": SNAPSHOT_SCHEMA_VERSION})
            return records[-3660:]
    except FileNotFoundError:
        pass
    except (OSError, json.JSONDecodeError):
        LOGGER.exception("Lecture des instantanés locaux impossible path=%s", SNAPSHOT_FILE)
    return []


def save_daily_snapshot(snapshot: dict[str, Any]) -> None:
    record = snapshot_record(snapshot)
    if not record["date"]:
        return
    temporary: Path | None = None
    try:
        # Le serveur traite les requêtes dans plusieurs threads. Le verrou couvre
        # toute la séquence lecture-modification-écriture pour éviter une perte.
        with SNAPSHOT_WRITE_LOCK:
            records = load_snapshots()
            by_date = {str(item.get("date")): item for item in records}
            by_date[record["date"]] = record
            LOCAL_DATA_DIR.mkdir(parents=True, exist_ok=True)
            LOCAL_DATA_DIR.chmod(0o700)
            temporary = SNAPSHOT_FILE.with_name(
                f".{SNAPSHOT_FILE.name}.{secrets.token_hex(6)}.tmp"
            )
            temporary.write_text(
                json.dumps(
                    [by_date[key] for key in sorted(by_date)],
                    ensure_ascii=False,
                    separators=(",", ":"),
                ),
                encoding="utf-8",
            )
            temporary.chmod(0o600)
            temporary.replace(SNAPSHOT_FILE)
            temporary = None
            SNAPSHOT_FILE.chmod(0o600)
        LOGGER.debug("Instantané quotidien enregistré date=%s positions=%s", record["date"], len(record["positions"]))
    except OSError:
        LOGGER.exception("Écriture de l’instantané local impossible path=%s", SNAPSHOT_FILE)
    finally:
        if temporary is not None:
            try:
                temporary.unlink(missing_ok=True)
            except OSError:
                LOGGER.debug("Nettoyage du fichier temporaire impossible path=%s", temporary)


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


def validate_report_url(url: str) -> str:
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Lien de téléchargement historique invalide.")
    try:
        port = parsed.port or 443
    except ValueError:
        raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Lien de téléchargement historique invalide.") from None
    if port != 443:
        raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Port de téléchargement historique non autorisé.")
    hostname = parsed.hostname.rstrip(".").lower()
    try:
        literal_addresses = [ipaddress.ip_address(hostname.split("%", 1)[0])]
    except ValueError:
        try:
            literal_addresses = [
                ipaddress.ip_address(item[4][0].split("%", 1)[0])
                for item in socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
            ]
        except (socket.gaierror, ValueError):
            raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Hôte du rapport historique introuvable.") from None
    if not literal_addresses or any(not address.is_global for address in literal_addresses):
        raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Destination du rapport historique non autorisée.")
    return url


class SafeReportRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request: Any, file_pointer: Any, code: int, message: str, headers: Any, new_url: str) -> Any:
        validate_report_url(new_url)
        return super().redirect_request(request, file_pointer, code, message, headers, new_url)


def download_report(url: str) -> list[dict[str, str]]:
    validate_report_url(url)
    report_host = urllib.parse.urlsplit(url).hostname or "unknown"
    started = time.monotonic()
    opener = urllib.request.build_opener(SafeReportRedirectHandler())
    try:
        with opener.open(url, timeout=60) as response:
            validate_report_url(response.geturl())
            raw = response.read(MAX_REPORT_BYTES + 1)
    except (urllib.error.URLError, TimeoutError):
        raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Téléchargement du rapport historique impossible.") from None
    if len(raw) > MAX_REPORT_BYTES:
        raise Trading212Error(HTTPStatus.BAD_GATEWAY, "Le rapport historique dépasse 50 Mo.")
    text = raw.decode("utf-8-sig")
    rows = [dict(row) for row in csv.DictReader(io.StringIO(text))]
    HISTORY_LOGGER.info(
        "Rapport téléchargé host=%s bytes=%s rows=%s duration_ms=%.1f",
        report_host, len(raw), len(rows), (time.monotonic() - started) * 1000,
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
            report_rows = download_report(link)
            if len(rows) + len(report_rows) > MAX_HISTORY_ROWS:
                raise Trading212Error(
                    HTTPStatus.BAD_GATEWAY,
                    f"L’historique dépasse la limite de {MAX_HISTORY_ROWS:,} opérations.",
                )
            rows.extend(report_rows)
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


def configure_logging(debug: bool) -> dict[str, Path]:
    """Façade conservée pour le lanceur et les intégrations existantes."""
    try:
        return configure_ecs_logging(LOG_DIR, debug, CONNECTOR_VERSION)
    except OSError:
        state_home = Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state")
        fallback_log_dir = state_home / "portfolio-studio" / "logs"
        paths = configure_ecs_logging(fallback_log_dir, debug, CONNECTOR_VERSION)
        LOGGER.warning(
            "Le dossier de journaux du projet est inaccessible ; journaux déplacés vers %s",
            fallback_log_dir,
        )
        return paths


def run_server(port: int = 8000, open_browser: bool = True, debug: bool = False) -> None:
    """Démarre le serveur local depuis un lanceur ou la ligne de commande."""
    log_paths = configure_logging(debug)
    server = ConnectorServer(("127.0.0.1", port))
    LOGGER.info("Portfolio Studio connecté : http://127.0.0.1:%s/", port)
    LOGGER.info("Journaux : %s", ", ".join(str(path) for path in log_paths.values()))
    LOGGER.info("Mode debug : %s", "activé" if debug else "désactivé")
    LOGGER.info("Les clés restent uniquement en mémoire. Ctrl+C pour arrêter et les effacer.")
    if open_browser:
        threading.Timer(0.5, lambda: webbrowser.open(f"http://127.0.0.1:{port}/#data")).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.clear_credentials()
        server.server_close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Connecteur local Portfolio Studio pour Trading 212")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-open", action="store_true", help="Ne pas ouvrir le navigateur automatiquement")
    parser.add_argument("--debug", action="store_true", help="Activer les diagnostics détaillés anonymisés")
    args = parser.parse_args()
    run_server(port=args.port, open_browser=not args.no_open, debug=args.debug)


if __name__ == "__main__":
    main()
