import http.client
import json
import os
import threading
import tempfile
import unittest
from datetime import date
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from server import trading212_connector
from server.ecs_logging import (
    ALL_LOGGERS,
    ECS_VERSION,
    configure_ecs_logging as configure_real_ecs_logging,
    log_frontend_event,
)
from server.trading212_connector import (
    ConnectorServer,
    MAX_UPSTREAM_JSON_BYTES,
    RATE_LIMIT_STATE,
    SNAPSHOT_SCHEMA_VERSION,
    SafeReportRedirectHandler,
    Trading212Error,
    configure_logging,
    download_report,
    fetch_snapshot,
    fetch_recent_activity,
    history_worker,
    report_payload,
    report_ranges,
    save_daily_snapshot,
    load_snapshots,
    rate_limit_snapshot,
    record_rate_limit,
    validate_report_url,
    upstream_json,
)


class StructuredLoggingTests(unittest.TestCase):
    def test_logging_falls_back_to_user_state_if_project_logs_are_unwritable(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            project_logs = root / "project-logs"
            state_home = root / "user-state"

            def configure_with_permission_error(log_directory, debug, version):
                if log_directory == project_logs:
                    raise PermissionError("project logs are not writable")
                return configure_real_ecs_logging(log_directory, debug, version)

            with (
                patch.object(trading212_connector, "LOG_DIR", project_logs),
                patch.dict(os.environ, {"XDG_STATE_HOME": str(state_home)}),
                patch.object(
                    trading212_connector,
                    "configure_ecs_logging",
                    side_effect=configure_with_permission_error,
                ),
            ):
                paths = configure_logging(debug=False)

            self.assertEqual(paths["errors"], state_home / "portfolio-studio" / "logs" / "errors.ndjson")
            self.assertTrue(paths["errors"].exists())
            handlers = {handler for logger in ALL_LOGGERS for handler in logger.handlers}
            for logger in ALL_LOGGERS:
                logger.handlers.clear()
            for handler in handlers:
                handler.close()

    def test_access_log_is_ecs_json_and_contains_no_credentials(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with patch("server.trading212_connector.LOG_DIR", root):
                paths = configure_logging(debug=False)
                server = ConnectorServer(("127.0.0.1", 0))
                thread = threading.Thread(target=server.serve_forever, daemon=True)
                thread.start()
                try:
                    connection = http.client.HTTPConnection("127.0.0.1", server.server_address[1], timeout=3)
                    connection.request("GET", "/api/trading212/status", headers={"User-Agent": "integration-test"})
                    response = connection.getresponse()
                    response.read()
                    connection.close()
                    self.assertEqual(response.status, 200)
                finally:
                    server.shutdown()
                    server.server_close()
                    thread.join(timeout=2)

                handlers = {handler for logger in ALL_LOGGERS for handler in logger.handlers}
                try:
                    for handler in handlers:
                        handler.flush()
                    document = json.loads(paths["access"].read_text(encoding="utf-8").splitlines()[-1])
                    self.assertEqual(document["ecs"]["version"], ECS_VERSION)
                    self.assertEqual(document["service"]["name"], "portfolio-studio")
                    self.assertEqual(document["event"]["dataset"], "portfolio-studio.access")
                    self.assertGreaterEqual(document["event"]["duration"], 0)
                    self.assertEqual(document["http"]["request"]["method"], "GET")
                    self.assertEqual(document["http"]["response"]["status_code"], 200)
                    self.assertEqual(document["url"]["path"], "/api/trading212/status")
                    self.assertEqual(document["user_agent"]["original"], "integration-test")
                    self.assertNotIn("api_key", json.dumps(document))
                    self.assertNotIn("secret", json.dumps(document))
                finally:
                    for logger in ALL_LOGGERS:
                        logger.handlers.clear()
                    for handler in handlers:
                        handler.close()


class ConnectorSecurityTests(unittest.TestCase):
    def setUp(self):
        self.server = ConnectorServer(("127.0.0.1", 0))
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.clear_credentials()
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)

    def request(self, method, path, body=None, trusted=True):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        headers = {"Content-Type": "application/json"}
        if trusted:
            headers.update({
                "Origin": f"http://127.0.0.1:{self.port}",
                "X-Portfolio-Request": "1",
                "X-Portfolio-Token": self.server.request_token,
            })
        connection.request(method, path, body=body, headers=headers)
        response = connection.getresponse()
        payload = json.loads(response.read())
        connection.close()
        return response.status, payload

    def raw_request(self, method, path, headers=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        connection.request(method, path, headers=headers or {})
        response = connection.getresponse()
        body = response.read()
        result = response.status, dict(response.getheaders()), body
        connection.close()
        return result

    def test_rejects_cross_origin_connection(self):
        status, _ = self.request("POST", "/api/trading212/connect", "{}", trusted=False)
        self.assertEqual(status, 403)
        self.assertIsNone(self.server.credentials)

    def test_accepts_same_origin_get_without_origin_or_referer(self):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        connection.request("GET", "/api/trading212/history/status", headers={
            "X-Portfolio-Request": "1",
            "X-Portfolio-Token": self.server.request_token,
            "Sec-Fetch-Site": "same-origin",
        })
        response = connection.getresponse()
        payload = json.loads(response.read())
        connection.close()
        self.assertEqual(response.status, 200)
        self.assertEqual(payload["status"], "idle")

    def test_rejects_explicit_cross_site_marker(self):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        connection.request("GET", "/api/trading212/history/status", headers={
            "Origin": "https://example.invalid",
            "X-Portfolio-Request": "1",
            "X-Portfolio-Token": self.server.request_token,
            "Sec-Fetch-Site": "cross-site",
        })
        response = connection.getresponse()
        response.read()
        connection.close()
        self.assertEqual(response.status, 403)

    def test_status_exposes_connector_version(self):
        status, payload = self.request("GET", "/api/trading212/status")
        self.assertEqual(status, 200)
        self.assertGreaterEqual(payload["version"], 2)
        self.assertEqual(payload["requestToken"], self.server.request_token)

    def test_sensitive_routes_require_the_ephemeral_connector_token(self):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        connection.request("GET", "/api/trading212/history/status", headers={
            "Origin": f"http://127.0.0.1:{self.port}",
            "X-Portfolio-Request": "1",
            "X-Portfolio-Token": "invalid-token",
            "Sec-Fetch-Site": "same-origin",
        })
        response = connection.getresponse()
        response.read()
        connection.close()
        self.assertEqual(response.status, 403)

    def test_static_files_disable_stale_browser_cache(self):
        paths = (
            "/",
            "/index.html",
            "/assets/css/base.css",
            "/assets/css/features.css",
            "/assets/css/data-imports.css",
            "/assets/css/shell.css",
            "/assets/css/responsive.css",
            "/assets/css/card.css",
            "/assets/js/shell.js",
            "/assets/js/shell.js?v=security-test",
            "/assets/js/app/core.js",
            "/assets/js/app/account-core.js",
            "/assets/js/app/trading212-api.js",
            "/assets/js/app/bootstrap.js",
            "/assets/js/workers/csv-worker.js",
            "/assets/js/generated/views-bundle.js",
            "/assets/js/translations/en-gb.js",
            "/assets/js/i18n.js",
            "/src/views/dashboard/summary.html",
            "/src/views/legal/legal.html",
            "/.well-known/security.txt",
        )
        for path in paths:
            with self.subTest(path=path):
                connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
                connection.request("GET", path)
                response = connection.getresponse()
                response.read()
                connection.close()
                self.assertEqual(response.status, 200)
                self.assertEqual(response.getheader("Cache-Control"), "no-cache")

    def test_static_server_blocks_sensitive_paths_and_traversal(self):
        paths = (
            "/.git/config",
            "/local-data/portfolio-snapshots.json",
            "/logs/",
            "/manual_data/private.csv",
            "/server/trading212_connector.py",
            "/tests/test_trading212_connector.py",
            "/.env",
            "/assets/%2e%2e/local-data/portfolio-snapshots.json",
            "/assets/..%5Clocal-data%5Cportfolio-snapshots.json",
            "/assets/%252e%252e/local-data/portfolio-snapshots.json",
            "/%2e%2e/%2e%2e/Windows/win.ini",
            "/src/views/%2e%2e/%2e%2e/.git/config",
            "/.well-known/%2e%2e/.git/config",
        )
        for method in ("GET", "HEAD"):
            for path in paths:
                with self.subTest(method=method, path=path):
                    status, _, _ = self.raw_request(method, path)
                    self.assertEqual(status, 404)

    def test_static_server_rejects_dns_rebinding_host(self):
        for host in ("attacker.example:8000", "localhost.attacker.example:8000"):
            with self.subTest(host=host):
                status, _, _ = self.raw_request("GET", "/index.html", {"Host": host})
                self.assertEqual(status, 403)

    def test_browser_security_headers_are_present_and_banner_is_minimal(self):
        status, headers, _ = self.raw_request("GET", "/index.html")
        self.assertEqual(status, 200)
        self.assertIn("default-src 'none'", headers["Content-Security-Policy"])
        self.assertIn("script-src 'self'", headers["Content-Security-Policy"])
        self.assertIn("frame-ancestors 'none'", headers["Content-Security-Policy"])
        self.assertIn("worker-src 'self'", headers["Content-Security-Policy"])
        self.assertEqual(headers["Permissions-Policy"], "camera=(), microphone=(), geolocation=(), payment=(), usb=()")
        self.assertEqual(headers["Cross-Origin-Opener-Policy"], "same-origin")
        self.assertEqual(headers["Cross-Origin-Resource-Policy"], "same-origin")
        self.assertNotIn("Access-Control-Allow-Origin", headers)
        self.assertNotIn("Python", headers["Server"])

    def test_history_requires_an_authenticated_session(self):
        body = json.dumps({"from": "2025-01-01", "to": "2025-12-31"})
        status, payload = self.request("POST", "/api/trading212/history/sync", body)
        self.assertEqual(status, 401)
        self.assertIn("session", payload["error"])

    @patch("server.trading212_connector.fetch_recent_activity")
    def test_recent_activity_endpoint_requires_session_and_then_uses_cache(self, fetch_recent_activity):
        status, _ = self.request("GET", "/api/trading212/activity")
        self.assertEqual(status, 401)
        self.server.set_credentials("KEY", "SECRET", "demo")
        fetch_recent_activity.return_value = {
            "syncedAt": "2026-09-20T10:00:00Z",
            "scope": "latest-50-per-category",
            "orders": {"items": [], "hasMore": False, "count": 0},
            "dividends": {"items": [], "hasMore": False, "count": 0},
            "transactions": {"items": [], "hasMore": False, "count": 0},
        }
        first_status, first = self.request("GET", "/api/trading212/activity")
        second_status, second = self.request("GET", "/api/trading212/activity")
        self.assertEqual((first_status, second_status), (200, 200))
        self.assertFalse(first["cached"])
        self.assertTrue(second["cached"])
        fetch_recent_activity.assert_called_once()

    @patch("server.trading212_connector.fetch_snapshot")
    def test_credentials_stay_in_memory_and_disconnect_clears_them(self, fetch_snapshot):
        fetch_snapshot.return_value = {
            "connected": True,
            "environment": "demo",
            "syncedAt": "2026-01-01T00:00:00+00:00",
            "account": {},
            "positions": [],
        }
        body = json.dumps({"apiKey": "TEST_KEY", "secret": "TEST_SECRET", "environment": "demo"})
        status, payload = self.request("POST", "/api/trading212/connect", body)
        self.assertEqual(status, 200)
        self.assertTrue(payload["connected"])
        self.assertEqual(self.server.credentials, ("TEST_KEY", "TEST_SECRET"))

        status, payload = self.request("DELETE", "/api/trading212/session")
        self.assertEqual(status, 200)
        self.assertFalse(payload["connected"])
        self.assertIsNone(self.server.credentials)

class HistoricalReportTests(unittest.TestCase):
    @patch("server.trading212_connector.urllib.request.urlopen")
    def test_upstream_rejects_declared_oversized_json_before_reading(self, urlopen):
        class OversizedResponse:
            status = 200
            headers = {"Content-Length": str(MAX_UPSTREAM_JSON_BYTES + 1)}

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def read(self, _limit):
                raise AssertionError("Une réponse déclarée trop grande ne doit pas être lue")

        urlopen.return_value = OversizedResponse()
        with self.assertRaises(Trading212Error) as raised:
            upstream_json("/equity/positions", ("KEY", "SECRET"), "demo")
        self.assertEqual(raised.exception.status, 502)

    @patch("server.trading212_connector.urllib.request.urlopen")
    def test_upstream_rejects_every_non_allowlisted_endpoint(self, urlopen):
        for method, path in (
            ("POST", "/equity/orders/market"),
            ("DELETE", "/equity/orders/123"),
            ("GET", "/arbitrary/proxy-target"),
        ):
            with self.subTest(method=method, path=path), self.assertRaises(Trading212Error) as raised:
                upstream_json(path, ("KEY", "SECRET"), "demo", method=method)
            self.assertEqual(raised.exception.status, 403)
        urlopen.assert_not_called()

    def test_report_download_rejects_local_private_and_non_https_destinations(self):
        for url in (
            "http://reports.example/history.csv",
            "https://127.0.0.1/history.csv",
            "https://[::1]/history.csv",
            "https://10.0.0.1/history.csv",
            "https://reports.example:8443/history.csv",
            "https://user:password@reports.example/history.csv",
        ):
            with self.subTest(url=url), self.assertRaises(Trading212Error):
                validate_report_url(url)

    @patch("server.trading212_connector.socket.getaddrinfo")
    def test_report_download_accepts_only_public_https_resolution(self, getaddrinfo):
        getaddrinfo.return_value = [(2, 1, 6, "", ("93.184.216.34", 443))]
        self.assertEqual(
            validate_report_url("https://reports.example/history.csv"),
            "https://reports.example/history.csv",
        )

    def test_report_redirect_revalidates_destination(self):
        handler = SafeReportRedirectHandler()
        with self.assertRaises(Trading212Error):
            handler.redirect_request(None, None, 302, "Found", {}, "https://127.0.0.1/history.csv")

    @patch("server.trading212_connector.urllib.request.build_opener")
    def test_unsafe_report_url_is_rejected_before_network_access(self, build_opener):
        with self.assertRaises(Trading212Error):
            download_report("https://127.0.0.1/history.csv")
        build_opener.assert_not_called()

    @patch("server.trading212_connector.validate_report_url")
    @patch("server.trading212_connector.urllib.request.build_opener")
    def test_successful_report_download_parses_csv(self, build_opener, validate_url):
        class FakeResponse:
            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def geturl(self):
                return "https://reports.example/history.csv"

            def read(self, _limit):
                return b"Action,Total\nDeposit,100\n"

        build_opener.return_value.open.return_value = FakeResponse()

        self.assertEqual(
            download_report("https://reports.example/history.csv"),
            [{"Action": "Deposit", "Total": "100"}],
        )
        self.assertEqual(validate_url.call_count, 2)

    def test_long_period_is_split_into_annual_reports_without_gaps(self):
        ranges = report_ranges(date(2023, 6, 14), date(2026, 9, 19))
        self.assertEqual(ranges[0], (date(2023, 6, 14), date(2024, 6, 13)))
        self.assertEqual(ranges[-1][1], date(2026, 9, 19))
        for previous, current in zip(ranges, ranges[1:]):
            self.assertEqual(previous[1].toordinal() + 1, current[0].toordinal())

    def test_report_requests_every_historical_category(self):
        payload = report_payload(date(2025, 1, 1), date(2025, 12, 31))
        self.assertEqual(payload["timeFrom"], "2025-01-01T00:00:00Z")
        self.assertEqual(payload["timeTo"], "2025-12-31T23:59:59Z")
        self.assertTrue(all(payload["dataIncluded"].values()))

    @patch("server.trading212_connector.download_report")
    @patch("server.trading212_connector.upstream_json")
    def test_worker_downloads_finished_report(self, upstream_json, download_report):
        upstream_json.side_effect = [
            {"reportId": 42},
            [{"reportId": 42, "status": "Finished", "downloadLink": "https://reports.example/test.csv"}],
        ]
        download_report.return_value = [{"Action": "Deposit", "Time (UTC)": "2025-01-02 12:00:00", "Total": "100"}]
        job = {"status": "running"}

        class FakeServer:
            def update_history(self, **values):
                job.update(values)

        cancel = SimpleNamespace(is_set=lambda: False, wait=lambda _seconds: False)
        history_worker(FakeServer(), ("TEST_KEY", "TEST_SECRET"), "demo", date(2025, 1, 1), date(2025, 12, 31), cancel)
        self.assertEqual(job["status"], "complete")
        self.assertEqual(job["rowCount"], 1)
        self.assertEqual(job["rows"][0]["Action"], "Deposit")


class MaintainedApiReportTests(unittest.TestCase):
    def tearDown(self):
        RATE_LIMIT_STATE.clear()

    def test_rate_limit_snapshot_keeps_only_public_counters(self):
        record_rate_limit("/equity/positions?ticker=TEST", {
            "x-ratelimit-limit": "50",
            "x-ratelimit-period": "60",
            "x-ratelimit-remaining": "47",
            "x-ratelimit-reset": "1770000000",
            "x-ratelimit-used": "3",
            "authorization": "MUST_NOT_BE_STORED",
        })
        quota = rate_limit_snapshot()[0]
        self.assertEqual(quota["endpoint"], "/equity/positions")
        self.assertEqual(quota["remaining"], 47)
        self.assertNotIn("authorization", quota)
        self.assertNotIn("MUST_NOT_BE_STORED", json.dumps(quota))

    @patch("server.trading212_connector.upstream_json")
    def test_recent_activity_uses_exactly_three_read_only_requests(self, upstream_json):
        upstream_json.side_effect = [
            {"items": [{"id": 1}], "nextPagePath": "/next/orders"},
            {"items": [{"reference": "DIV"}], "nextPagePath": None},
            {"items": [], "nextPagePath": None},
        ]
        payload = fetch_recent_activity(("KEY", "SECRET"), "demo")
        self.assertEqual(upstream_json.call_count, 3)
        self.assertEqual(
            [call.args[0] for call in upstream_json.call_args_list],
            [
                "/equity/history/orders?limit=50",
                "/equity/history/dividends?limit=50",
                "/equity/history/transactions?limit=50",
            ],
        )
        self.assertTrue(payload["orders"]["hasMore"])
        self.assertEqual(payload["dividends"]["count"], 1)

    @patch("server.trading212_connector.reference_data")
    @patch("server.trading212_connector.upstream_json")
    def test_snapshot_keeps_core_data_when_pending_orders_are_forbidden(self, upstream_json, reference_data):
        def response(path, *_args, **_kwargs):
            if path == "/equity/account/summary":
                return {"currency": "EUR", "totalValue": 100}
            if path == "/equity/positions":
                return []
            if path == "/equity/orders":
                raise Trading212Error(403, "Permission insuffisante")
            raise AssertionError(path)
        upstream_json.side_effect = response
        reference_data.return_value = {"instruments": [], "exchanges": []}
        with patch("server.trading212_connector.save_daily_snapshot"):
            snapshot = fetch_snapshot(("KEY", "SECRET"), "demo")
        self.assertTrue(snapshot["connected"])
        self.assertEqual(snapshot["pendingOrders"], [])
        self.assertEqual(len(snapshot["warnings"]), 1)
        self.assertIn("Permission insuffisante", snapshot["warnings"][0])

    @patch("server.trading212_connector.upstream_json")
    def test_recent_activity_preserves_other_categories_after_one_failure(self, upstream_json):
        upstream_json.side_effect = [
            Trading212Error(403, "Permission history absente"),
            {"items": [{"reference": "DIV"}], "nextPagePath": None},
            {"items": [{"type": "DEPOSIT"}], "nextPagePath": None},
        ]
        payload = fetch_recent_activity(("KEY", "SECRET"), "demo")
        self.assertTrue(payload["orders"]["unavailable"])
        self.assertEqual(payload["dividends"]["count"], 1)
        self.assertEqual(payload["transactions"]["count"], 1)
        self.assertEqual(len(payload["warnings"]), 1)


class DiagnosticLogTests(unittest.TestCase):
    def test_frontend_log_discards_unapproved_sensitive_fields(self):
        with self.assertLogs("portfolio_studio.frontend", level="INFO") as captured:
            log_frontend_event({
                "level": "info",
                "event": "safe_event",
                "message": "Message autorisé",
                "secret": "MUST_NOT_BE_LOGGED",
                "apiKey": "MUST_NOT_BE_LOGGED",
                "rows": [{"Total": "123"}],
            }, "request-test")
        record = captured.records[0]
        serialized = json.dumps(record.ecs_fields)
        self.assertEqual(record.ecs_fields["event"]["action"], "safe_event")
        self.assertNotIn("MUST_NOT_BE_LOGGED", serialized)
        self.assertNotIn("Total", serialized)

    def test_dashboard_diagnostics_use_the_dedicated_logger(self):
        with self.assertLogs("portfolio_studio.dashboard", level="WARNING") as captured:
            log_frontend_event({
                "level": "warning",
                "event": "chart_partial_data",
                "message": "Courbe partielle",
                "source": "summary.capital",
            }, "request-dashboard")
        record = captured.records[0]
        self.assertEqual(record.ecs_fields["event"]["action"], "chart_partial_data")
        self.assertEqual(record.ecs_fields["custom"]["frontend"]["source"], "summary.capital")


class LocalSnapshotTests(unittest.TestCase):
    def test_daily_snapshot_is_sanitized_and_replaced_without_credentials(self):
        snapshot = {
            "syncedAt": "2026-09-20T08:00:00+00:00",
            "account": {
                "currency": "EUR", "totalValue": 1200,
                "investments": {"currentValue": 1000, "totalCost": 900, "unrealizedProfitLoss": 100},
                "cash": {"availableToTrade": 200},
            },
            "positions": [{
                "instrument": {"ticker": "TEST", "isin": "XX0000000000"},
                "quantity": 2, "currentPrice": 500,
                "walletImpact": {"currentValue": 1000, "totalCost": 900, "unrealizedProfitLoss": 100},
            }],
            "apiKey": "MUST_NOT_BE_STORED", "secret": "MUST_NOT_BE_STORED",
        }
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with patch("server.trading212_connector.LOCAL_DATA_DIR", root), patch("server.trading212_connector.SNAPSHOT_FILE", root / "portfolio-snapshots.json"):
                save_daily_snapshot(snapshot)
                snapshot["syncedAt"] = "2026-09-20T18:00:00+00:00"
                snapshot["account"]["totalValue"] = 1250
                save_daily_snapshot(snapshot)
                records = load_snapshots()
                raw = (root / "portfolio-snapshots.json").read_text(encoding="utf-8")
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["schemaVersion"], SNAPSHOT_SCHEMA_VERSION)
        self.assertEqual(records[0]["totalValue"], 1250)
        self.assertNotIn("MUST_NOT_BE_STORED", raw)

    def test_legacy_snapshot_is_migrated_and_future_schema_is_ignored(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / "portfolio-snapshots.json"
            path.write_text(json.dumps([
                {"date": "2026-09-19", "totalValue": 100},
                {"schemaVersion": 999, "date": "2026-09-20", "totalValue": 200},
            ]), encoding="utf-8")
            with patch("server.trading212_connector.SNAPSHOT_FILE", path):
                records = load_snapshots()
        self.assertEqual(records, [{
            "schemaVersion": SNAPSHOT_SCHEMA_VERSION,
            "date": "2026-09-19",
            "totalValue": 100,
        }])

    def test_concurrent_snapshot_writes_do_not_lose_days(self):
        errors = []
        errors_lock = threading.Lock()

        def write_snapshot(day):
            try:
                save_daily_snapshot({
                    "syncedAt": f"2026-09-{day:02d}T12:00:00+00:00",
                    "account": {"currency": "EUR", "totalValue": day},
                    "positions": [],
                })
            except Exception as error:  # pragma: no cover - diagnostic de thread
                with errors_lock:
                    errors.append(error)

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / "portfolio-snapshots.json"
            with patch("server.trading212_connector.LOCAL_DATA_DIR", root), patch("server.trading212_connector.SNAPSHOT_FILE", path):
                threads = [threading.Thread(target=write_snapshot, args=(day,)) for day in range(1, 13)]
                for thread in threads:
                    thread.start()
                for thread in threads:
                    thread.join(timeout=5)
                records = load_snapshots()
                raw = json.loads(path.read_text(encoding="utf-8"))

        self.assertFalse(errors)
        self.assertTrue(all(not thread.is_alive() for thread in threads))
        self.assertEqual(len(records), 12)
        self.assertEqual(len(raw), 12)
        self.assertEqual([item["date"] for item in records], sorted(item["date"] for item in records))


if __name__ == "__main__":
    unittest.main()
