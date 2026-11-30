"""Offline transport regression tests; no source access or production writes."""
import importlib.util
import pathlib
import unittest
from unittest.mock import MagicMock, patch
import urllib.error

spec = importlib.util.spec_from_file_location(
    "fiscal_capture", pathlib.Path(__file__).with_name("capture-prospective-fiscal-inputs.py"))
capture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(capture)


class FiscalFetchTests(unittest.TestCase):
    def test_read_timeout_then_success_returns_exact_bytes(self):
        failed = MagicMock()
        failed.__enter__.return_value.read.side_effect = TimeoutError("read timed out")
        response = MagicMock()
        response.__enter__.return_value.read.return_value = b"DATE,VALUE\n2026-10-01,1\n"
        response.__enter__.return_value.status = 200
        response.__enter__.return_value.headers = {"Content-Type": "text/csv"}
        with patch.object(capture.urllib.request, "urlopen", side_effect=[failed, response]) as open_url, patch.object(capture.time, "sleep") as sleep:
            self.assertEqual(capture.fetch(capture.fred_url("GDP")), (b"DATE,VALUE\n2026-10-01,1\n", 200, "text/csv"))
            self.assertEqual(open_url.call_count, 2)
            sleep.assert_called_once_with(2)

    def test_exhaustion_is_fail_closed_and_bounded(self):
        with patch.object(capture.urllib.request, "urlopen", side_effect=TimeoutError("read timed out")) as open_url, patch.object(capture.time, "sleep") as sleep:
            with self.assertRaisesRegex(RuntimeError, "exhausted after 3 attempts"):
                capture.fetch(capture.fred_url("GDP"))
            self.assertEqual(open_url.call_count, 3)
            self.assertEqual([c.args[0] for c in sleep.call_args_list], [2, 4])

    def test_permanent_http_error_is_not_retried(self):
        url = capture.fred_url("GDP")
        with patch.object(capture.urllib.request, "urlopen", side_effect=urllib.error.HTTPError(url, 404, "not found", {}, None)) as open_url, patch.object(capture.time, "sleep") as sleep:
            with self.assertRaises(urllib.error.HTTPError):
                capture.fetch(url)
            open_url.assert_called_once()
            sleep.assert_not_called()


if __name__ == "__main__":
    unittest.main()
