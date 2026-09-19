import http.client
import json
import threading
import unittest
from unittest.mock import patch

from scripts.trading212_connector import ConnectorServer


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


if __name__ == "__main__":
    unittest.main()
