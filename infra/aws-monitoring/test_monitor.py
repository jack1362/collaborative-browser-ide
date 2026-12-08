import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

import monitor


class EndpointTests(unittest.TestCase):
    def test_valid_responses(self):
        for endpoint, path, body in [
            ("frontend", "/", b"<html><title>Collab IDE</title></html>"),
            ("backend", "/health", b'{"status":"ok"}'),
        ]:
            with self.subTest(endpoint=endpoint), patch.object(monitor, "HTTPSConnection") as https:
                connection = https.return_value
                response = connection.getresponse.return_value
                response.status = 200
                response.read.return_value = body

                self.assertIsNotNone(monitor.check_endpoint("example.com", endpoint, path))
                https.assert_called_once_with("example.com", timeout=5)
                self.assertEqual(connection.request.call_args.args, ("GET", path))
                connection.close.assert_called_once()

    def test_bad_responses_are_failures(self):
        for endpoint, status, body in [
            ("frontend", 200, b"<title>Cloudflare challenge</title>"),
            ("frontend", 302, b""),
            ("backend", 200, b"<html>SPA fallback</html>"),
            ("backend", 200, b'{"status":"down"}'),
            ("backend", 503, b'{"status":"ok"}'),
        ]:
            with self.subTest(endpoint=endpoint, status=status), patch.object(monitor, "HTTPSConnection") as https:
                response = https.return_value.getresponse.return_value
                response.status = status
                response.read.return_value = body
                with self.assertLogs(monitor.logger, level="WARNING"):
                    self.assertIsNone(monitor.check_endpoint("example.com", endpoint, "/"))

    def test_timeout_is_a_failure(self):
        with patch.object(monitor, "HTTPSConnection") as https:
            https.return_value.getresponse.side_effect = TimeoutError("timed out")
            with self.assertLogs(monitor.logger, level="WARNING"):
                self.assertIsNone(monitor.check_endpoint("example.com", "backend", "/health"))
            https.return_value.close.assert_called_once()


class HandlerTests(unittest.TestCase):
    def test_mixed_results_publish_independent_metrics_and_heartbeat(self):
        boto3 = SimpleNamespace(client=Mock())
        env = {"SITE_ORIGIN": "https://example.com", "METRIC_NAMESPACE": "Test/Uptime"}
        with (
            patch.dict(sys.modules, {"boto3": boto3}),
            patch.dict(os.environ, env),
            patch.object(monitor, "check_endpoint", side_effect=[0.0, None]) as check,
        ):
            self.assertEqual(monitor.handler({}, None), {"frontend": True, "backend": False})
        self.assertEqual([call.args for call in check.call_args_list], [
            ("example.com", "frontend", "/"),
            ("example.com", "backend", "/health"),
        ])
        boto3.client.assert_called_once_with("cloudwatch")
        publish = boto3.client.return_value.put_metric_data
        publish.assert_called_once()
        self.assertEqual(publish.call_args.kwargs["Namespace"], "Test/Uptime")
        metrics = publish.call_args.kwargs["MetricData"]
        self.assertEqual(
            [(row["MetricName"], row.get("Dimensions", [{}])[0].get("Value"), row["Value"]) for row in metrics],
            [("Available", "frontend", 100), ("ResponseTime", "frontend", 0), ("Available", "backend", 0),
             ("CheckCompleted", None, 1)],
        )


if __name__ == "__main__":
    unittest.main()
