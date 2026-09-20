import http.client
import json
import threading
import tempfile
import unittest
from datetime import date
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from scripts.trading212_connector import (
    ConnectorServer,
    RATE_LIMIT_STATE,
    Trading212Error,
    fetch_snapshot,
    fetch_recent_activity,
    history_worker,
    log_frontend_event,
    report_payload,
    report_ranges,
    save_daily_snapshot,
    load_snapshots,
    rate_limit_snapshot,
    record_rate_limit,
)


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

    def test_static_files_disable_stale_browser_cache(self):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        connection.request("GET", "/views/summary.html")
        response = connection.getresponse()
        response.read()
        connection.close()
        self.assertEqual(response.status, 200)
        self.assertEqual(response.getheader("Cache-Control"), "no-cache")

    def test_history_requires_an_authenticated_session(self):
        body = json.dumps({"from": "2025-01-01", "to": "2025-12-31"})
        status, payload = self.request("POST", "/api/trading212/history/sync", body)
        self.assertEqual(status, 401)
        self.assertIn("session", payload["error"])

    @patch("scripts.trading212_connector.fetch_recent_activity")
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

    @patch("scripts.trading212_connector.upstream_json")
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

    @patch("scripts.trading212_connector.reference_data")
    @patch("scripts.trading212_connector.upstream_json")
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
        with patch("scripts.trading212_connector.save_daily_snapshot"):
            snapshot = fetch_snapshot(("KEY", "SECRET"), "demo")
        self.assertTrue(snapshot["connected"])
        self.assertEqual(snapshot["pendingOrders"], [])
        self.assertEqual(len(snapshot["warnings"]), 1)
        self.assertIn("Permission insuffisante", snapshot["warnings"][0])

    @patch("scripts.trading212_connector.upstream_json")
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
        output = "\n".join(captured.output)
        self.assertIn("safe_event", output)
        self.assertNotIn("MUST_NOT_BE_LOGGED", output)
        self.assertNotIn("Total", output)

    def test_dashboard_diagnostics_use_the_dedicated_logger(self):
        with self.assertLogs("portfolio_studio.dashboard", level="WARNING") as captured:
            log_frontend_event({
                "level": "warning",
                "event": "chart_partial_data",
                "message": "Courbe partielle",
                "source": "summary.capital",
            }, "request-dashboard")
        output = "\n".join(captured.output)
        self.assertIn("chart_partial_data", output)
        self.assertIn("summary.capital", output)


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
            with patch("scripts.trading212_connector.LOCAL_DATA_DIR", root), patch("scripts.trading212_connector.SNAPSHOT_FILE", root / "portfolio-snapshots.json"):
                save_daily_snapshot(snapshot)
                snapshot["syncedAt"] = "2026-09-20T18:00:00+00:00"
                snapshot["account"]["totalValue"] = 1250
                save_daily_snapshot(snapshot)
                records = load_snapshots()
                raw = (root / "portfolio-snapshots.json").read_text(encoding="utf-8")
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["totalValue"], 1250)
        self.assertNotIn("MUST_NOT_BE_STORED", raw)


if __name__ == "__main__":
    unittest.main()
