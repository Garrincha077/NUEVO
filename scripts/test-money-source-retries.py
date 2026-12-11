#!/usr/bin/env python3
"""Exercise the Money source transport without hitting official providers."""
import hashlib
import pathlib
import runpy
import urllib.error
import unittest
from unittest.mock import MagicMock, patch

SOURCE = pathlib.Path(__file__).with_name('build-global-money-v2.py')
fetch = runpy.run_path(str(SOURCE))['fetch']
URL = 'https://official.example/data?opaque_query=redact'


def http_error(status):
    return urllib.error.HTTPError(URL, status, 'test', None, None)


def response(payload):
    reply = MagicMock()
    reply.__enter__.return_value = reply
    reply.read.return_value = payload
    reply.geturl.return_value = URL
    reply.headers = {'Content-Type': 'text/csv'}
    return reply


class MoneySourceTransport(unittest.TestCase):
    def test_transient_failure_then_original_bytes(self):
        raw = b'x' * 51
        with patch('urllib.request.urlopen', side_effect=[
                TimeoutError(), http_error(503), response(raw)]) as open_url, patch('time.sleep') as delay:
            data, provenance = fetch(URL, 'text/csv', timeout=45)
        self.assertEqual(open_url.call_count, 3)
        self.assertEqual([x.args[0] for x in delay.call_args_list], [1, 3])
        self.assertEqual(data, raw)
        self.assertEqual(provenance['sha256'], hashlib.sha256(raw).hexdigest())
        self.assertEqual(provenance['url'], URL)

    def test_exhaustion_fails_closed_and_omits_query(self):
        with patch('urllib.request.urlopen', side_effect=[
                http_error(503), TimeoutError(), urllib.error.URLError(TimeoutError())]) as open_url, patch('time.sleep'):
            with self.assertRaisesRegex(RuntimeError, r'official[.]example/data: TimeoutError after 3 attempts') as exc:
                fetch(URL)
        self.assertEqual(open_url.call_count, 3)
        self.assertNotIn('opaque_query', str(exc.exception))

    def test_permission_denial_not_retried(self):
        with patch('urllib.request.urlopen', side_effect=http_error(403)) as open_url, patch('time.sleep') as delay:
            with self.assertRaisesRegex(RuntimeError, 'HTTP 403'):
                fetch(URL)
        self.assertEqual(open_url.call_count, 1)
        delay.assert_not_called()

    def test_invalid_payload_not_retried(self):
        with patch('urllib.request.urlopen', return_value=response(b'x')) as open_url, patch('time.sleep') as delay:
            with self.assertRaisesRegex(ValueError, 'Implausibly small response'):
                fetch(URL)
        self.assertEqual(open_url.call_count, 1)
        delay.assert_not_called()


if __name__ == '__main__':
    unittest.main(verbosity=2)
