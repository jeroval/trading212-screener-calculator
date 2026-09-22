"""Configuration des journaux NDJSON conformes à Elastic Common Schema."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any


ECS_VERSION = "9.4.0"
SERVICE_NAME = "portfolio-studio"
LOG_MAX_BYTES = 5_000_000
LOG_BACKUP_COUNT = 5

LOGGER = logging.getLogger("portfolio_studio.connector")
ACCESS_LOGGER = logging.getLogger("portfolio_studio.access")
UPSTREAM_LOGGER = logging.getLogger("portfolio_studio.upstream")
HISTORY_LOGGER = logging.getLogger("portfolio_studio.history")
FRONTEND_LOGGER = logging.getLogger("portfolio_studio.frontend")
DASHBOARD_LOGGER = logging.getLogger("portfolio_studio.dashboard")

LOGGER_DATASETS = (
    (LOGGER, "connector"),
    (ACCESS_LOGGER, "access"),
    (UPSTREAM_LOGGER, "upstream"),
    (HISTORY_LOGGER, "history"),
    (FRONTEND_LOGGER, "frontend"),
    (DASHBOARD_LOGGER, "dashboard"),
)
ALL_LOGGERS = tuple(logger for logger, _dataset in LOGGER_DATASETS)
for application_logger in ALL_LOGGERS:
    application_logger.propagate = False


def merge_log_fields(target: dict[str, Any], source: dict[str, Any]) -> None:
    """Fusionne récursivement des champs ECS sans écraser un groupe existant."""
    for key, value in source.items():
        if isinstance(value, dict) and isinstance(target.get(key), dict):
            merge_log_fields(target[key], value)
        else:
            target[key] = value


class ECSJsonFormatter(logging.Formatter):
    """Produit une ligne JSON conforme aux conventions Elastic Common Schema."""

    def __init__(self, service_version: int) -> None:
        super().__init__()
        self.service_version = str(service_version)

    def format(self, record: logging.LogRecord) -> str:
        timestamp = datetime.fromtimestamp(record.created, timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        dataset = record.name.removeprefix("portfolio_studio.") or "connector"
        document: dict[str, Any] = {
            "@timestamp": timestamp,
            "ecs": {"version": ECS_VERSION},
            "log": {"level": record.levelname.lower(), "logger": record.name},
            "service": {"name": SERVICE_NAME, "version": self.service_version},
            "process": {"thread": {"name": record.threadName}},
            "event": {"kind": "event", "module": SERVICE_NAME, "dataset": f"{SERVICE_NAME}.{dataset}"},
            "message": record.getMessage(),
        }
        fields = getattr(record, "ecs_fields", None)
        if isinstance(fields, dict):
            merge_log_fields(document, fields)
        if record.exc_info:
            exception = record.exc_info[1]
            merge_log_fields(document, {
                "error": {
                    "type": type(exception).__name__ if exception else "Exception",
                    "message": str(exception) if exception else record.getMessage(),
                    "stack_trace": self.formatException(record.exc_info),
                }
            })
        return json.dumps(document, ensure_ascii=False, separators=(",", ":"), default=str)


def log_frontend_event(payload: dict[str, Any], request_id: str) -> None:
    """Journalise uniquement la liste blanche des diagnostics du navigateur."""
    level_name = str(payload.get("level", "info")).lower()
    level = {
        "debug": logging.DEBUG,
        "info": logging.INFO,
        "warning": logging.WARNING,
        "error": logging.ERROR,
    }.get(level_name, logging.INFO)
    allowed = ("event", "message", "source", "line", "column", "stack", "route", "protocol", "userAgent", "status", "durationMs")
    safe = {}
    for key in allowed:
        if key not in payload:
            continue
        value = payload[key]
        if isinstance(value, (str, int, float, bool)):
            safe[key] = str(value)[:4000] if isinstance(value, str) else value

    event = str(safe.get("event", ""))
    target_logger = DASHBOARD_LOGGER if event.startswith(("dashboard_", "calculation_", "chart_", "panel_")) else FRONTEND_LOGGER
    message = str(safe.get("message") or event or "Événement interface")
    ecs_fields: dict[str, Any] = {
        "event": {
            "action": event or "frontend-event",
            "category": ["application"],
            "type": ["error"] if level >= logging.ERROR else ["info"],
            "outcome": "failure" if level >= logging.ERROR else "success",
        },
        "http": {"request": {"id": request_id}},
        "custom": {"frontend": {
            key: value for key, value in safe.items()
            if key not in {"event", "message", "route", "userAgent", "stack"}
        }},
    }
    if safe.get("route"):
        ecs_fields["url"] = {"path": safe["route"]}
    if safe.get("userAgent"):
        ecs_fields["user_agent"] = {"original": safe["userAgent"]}
    if safe.get("stack"):
        ecs_fields["error"] = {"message": message, "stack_trace": safe["stack"]}
    target_logger.log(level, message, extra={"ecs_fields": ecs_fields})


def configure_ecs_logging(log_directory: Path, debug: bool, service_version: int) -> dict[str, Path]:
    """Configure la rotation et retourne les chemins de chaque jeu de données."""
    log_directory.mkdir(parents=True, exist_ok=True)
    level = logging.DEBUG if debug else logging.INFO
    formatter = ECSJsonFormatter(service_version)
    error_path = log_directory / "errors.ndjson"
    error_handler = RotatingFileHandler(
        error_path,
        maxBytes=LOG_MAX_BYTES,
        backupCount=LOG_BACKUP_COUNT,
        encoding="utf-8",
    )
    error_handler.setLevel(logging.WARNING)
    error_handler.setFormatter(formatter)
    paths = {
        "connector": log_directory / "connector.ndjson",
        "access": log_directory / "access.ndjson",
        "upstream": log_directory / "trading212-api.ndjson",
        "history": log_directory / "history.ndjson",
        "frontend": log_directory / "frontend.ndjson",
        "dashboard": log_directory / "dashboard.ndjson",
        "errors": error_path,
    }
    for application_logger, dataset in LOGGER_DATASETS:
        application_logger.setLevel(level)
        application_logger.handlers.clear()
        file_handler = RotatingFileHandler(
            paths[dataset],
            maxBytes=LOG_MAX_BYTES,
            backupCount=LOG_BACKUP_COUNT,
            encoding="utf-8",
        )
        file_handler.setLevel(level)
        file_handler.setFormatter(formatter)
        application_logger.addHandler(file_handler)
        application_logger.addHandler(error_handler)
    stream_handler = logging.StreamHandler()
    stream_handler.setLevel(level)
    stream_handler.setFormatter(formatter)
    LOGGER.addHandler(stream_handler)
    return paths
