import http.client
import json
import re
import threading
import tempfile
import unittest
from datetime import date
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from scripts.trading212_connector import (
    ConnectorServer,
    TiingoError,
    fetch_tiingo_prices,
    history_worker,
    log_frontend_event,
    missing_date_ranges,
    report_payload,
    report_ranges,
    sync_tiingo_plan,
    validate_tiingo_plan,
)


class ConnectorSecurityTests(unittest.TestCase):
    def setUp(self):
        self.server = ConnectorServer(("127.0.0.1", 0))
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.clear_credentials()
        self.server.clear_tiingo_token()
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
            })
        connection.request(method, path, body=body, headers=headers)
        response = connection.getresponse()
        payload = json.loads(response.read())
        connection.close()
        return response.status, payload

    def test_rejects_cross_origin_connection(self):
        status, _ = self.request("POST", "/api/trading212/connect", "{}", trusted=False)
        self.assertEqual(status, 403)
        self.assertIsNone(self.server.credentials)

    def test_accepts_same_origin_get_without_origin_or_referer(self):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        connection.request("GET", "/api/trading212/history/status", headers={
            "X-Portfolio-Request": "1",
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

    def test_tiingo_status_exposes_quota_without_consuming_it(self):
        before = self.server.tiingo_usage()["usedLastHour"]
        status, payload = self.request("GET", "/api/tiingo/status")
        self.assertEqual(status, 200)
        self.assertEqual(payload["rateLimit"]["budgetPerHour"], 45)
        self.assertEqual(payload["rateLimit"]["usedLastHour"], before)
        self.assertEqual(payload["rateLimit"]["remaining"], 45 - before)
        self.assertEqual(self.server.tiingo_usage()["usedLastHour"], before)

    def test_history_requires_an_authenticated_session(self):
        body = json.dumps({"from": "2025-01-01", "to": "2025-12-31"})
        status, payload = self.request("POST", "/api/trading212/history/sync", body)
        self.assertEqual(status, 401)
        self.assertIn("session", payload["error"])

    @patch("scripts.trading212_connector.fetch_snapshot")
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

    @patch("scripts.trading212_connector.fetch_tiingo_connection")
    def test_tiingo_token_stays_in_memory_and_disconnect_clears_it(self, validate_token):
        body = json.dumps({"token": "TEST_TIINGO_TOKEN"})
        status, payload = self.request("POST", "/api/tiingo/connect", body)
        self.assertEqual(status, 200)
        self.assertTrue(payload["connected"])
        self.assertEqual(self.server.tiingo_token, "TEST_TIINGO_TOKEN")
        validate_token.assert_called_once_with(self.server, "TEST_TIINGO_TOKEN")

        status, payload = self.request("DELETE", "/api/tiingo/session")
        self.assertEqual(status, 200)
        self.assertFalse(payload["connected"])
        self.assertIsNone(self.server.tiingo_token)


class TiingoCacheAndBudgetTests(unittest.TestCase):
    def test_plan_rejects_duplicate_symbols_before_any_download(self):
        with self.assertRaises(TiingoError):
            validate_tiingo_plan([
                {"ticker": "AAPL", "from": "2026-01-01", "to": "2026-02-01"},
                {"ticker": "aapl", "from": "2026-01-01", "to": "2026-02-01"},
            ])

    def test_missing_ranges_only_include_uncached_dates(self):
        missing = missing_date_ranges("2026-01-01", "2026-01-31", [
            ["2026-01-01", "2026-01-10"],
            ["2026-01-20", "2026-01-31"],
        ])
        self.assertEqual(missing, [("2026-01-11", "2026-01-19")])

    def test_hard_budget_stays_below_fifty_requests_per_hour(self):
        with tempfile.TemporaryDirectory() as directory, patch("scripts.trading212_connector.CACHE_DIR", Path(directory)):
            server = ConnectorServer(("127.0.0.1", 0))
            try:
                for _ in range(45):
                    server.reserve_tiingo_request()
                self.assertEqual(server.tiingo_usage()["remaining"], 0)
                with self.assertRaises(TiingoError):
                    server.reserve_tiingo_request()
            finally:
                server.server_close()

    @patch("scripts.trading212_connector.tiingo_json")
    def test_plan_is_cancelled_before_download_when_budget_is_insufficient(self, tiingo_json):
        with tempfile.TemporaryDirectory() as directory, patch("scripts.trading212_connector.CACHE_DIR", Path(directory)):
            server = ConnectorServer(("127.0.0.1", 0))
            try:
                for _ in range(45):
                    server.reserve_tiingo_request()
                with self.assertRaises(TiingoError):
                    sync_tiingo_plan(server, "TOKEN", [{
                        "ticker": "AAPL", "from": "2026-01-01", "to": "2026-01-31",
                    }])
                tiingo_json.assert_not_called()
            finally:
                server.server_close()

    @patch("scripts.trading212_connector.tiingo_json")
    def test_plan_respects_per_sync_request_ceiling_before_download(self, tiingo_json):
        with tempfile.TemporaryDirectory() as directory, patch("scripts.trading212_connector.CACHE_DIR", Path(directory)):
            server = ConnectorServer(("127.0.0.1", 0))
            try:
                with self.assertRaises(TiingoError):
                    sync_tiingo_plan(server, "TOKEN", [
                        {"ticker": "AAPL", "from": "2026-01-01", "to": "2026-01-31"},
                        {"ticker": "MSFT", "from": "2026-01-01", "to": "2026-01-31"},
                    ], max_requests=1)
                tiingo_json.assert_not_called()
            finally:
                server.server_close()

    @patch("scripts.trading212_connector.tiingo_json")
    def test_second_identical_price_query_uses_cache_without_api_call(self, tiingo_json):
        tiingo_json.return_value = [{
            "date": "2026-01-02T00:00:00.000Z",
            "close": 100,
            "adjClose": 99,
            "divCash": 0,
            "splitFactor": 1,
        }]

        class FakeServer:
            tiingo_cache_lock = threading.Lock()

            @staticmethod
            def tiingo_usage():
                return {"usedLastHour": 1, "budgetPerHour": 45, "remaining": 44}

        with tempfile.TemporaryDirectory() as directory, patch("scripts.trading212_connector.CACHE_DIR", Path(directory)):
            first = fetch_tiingo_prices(FakeServer(), "TOKEN", "AAPL", "2026-01-01", "2026-01-05")
            second = fetch_tiingo_prices(FakeServer(), "TOKEN", "AAPL", "2026-01-01", "2026-01-05")
        self.assertEqual(first["apiRequests"], 1)
        self.assertTrue(second["cacheHit"])
        self.assertEqual(second["apiRequests"], 0)
        self.assertEqual(tiingo_json.call_count, 1)


class HistoricalReportTests(unittest.TestCase):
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

    @patch("scripts.trading212_connector.download_report")
    @patch("scripts.trading212_connector.upstream_json")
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
        output = "\n".join(captured.output)
        self.assertIn("safe_event", output)
        self.assertNotIn("MUST_NOT_BE_LOGGED", output)
        self.assertNotIn("Total", output)


class PriorityPortfolioTests(unittest.TestCase):
    def test_priority_allocation_contains_the_ten_isins_and_totals_one_hundred_percent(self):
        source = (Path(__file__).resolve().parent.parent / "app.js").read_text(encoding="utf-8")
        block = source.split("const PRIORITY_PORTFOLIO = [", 1)[1].split("];", 1)[0]
        weights = [int(value) for value in re.findall(r"targetWeight:\s*(\d+)", block)]
        isins = set(re.findall(r"isin:\s*'([A-Z0-9]{12})'", block))
        self.assertEqual(len(weights), 10)
        self.assertEqual(sum(weights), 100)
        self.assertEqual(isins, {
            "IE00BYVQ9F29", "NL0011683594", "IE00BM67HM91", "IE00BDFBTQ78", "IE00BGYWFS63",
            "LU0290357176", "IE000JXFRNI0", "LU1645380442", "IE00B4ND3602", "IE00BZ1NCS44",
        })

if __name__ == "__main__":
    unittest.main()
