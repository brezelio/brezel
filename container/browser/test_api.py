import json
import os
import threading
import unittest
from http.client import HTTPConnection
from unittest.mock import Mock, patch

import api


class BrowserTest(unittest.TestCase):
    @patch('api.Profile')
    @patch('api.command', return_value={'ok': True, 'result': {'native': True}})
    def test_transfer_credentials_never_reach_browser(self, command, profile):
        with api.Server(('127.0.0.1', 0), api.Handler) as server:
            server.dispatch({'command': 'start', 'args': {'native_profile': 'a' * 64, 'transfer': {'key': 'private'}}})
            profile.assert_called_once_with('a' * 64, None)
            profile.return_value.restore.assert_called_once_with(required=False)
            command.assert_called_once_with({'command': 'start', 'args': {'native': True}})

    @patch('api.Profile')
    @patch('api.command', return_value={'ok': True, 'result': {'native': True}})
    def test_group_storage_matches_cleanup_and_cannot_target_another_profile(self, command, profile):
        with api.Server(('127.0.0.1', 0), api.Handler) as server:
            archive = 'browser-profiles/system/' + 'a' * 64 + '.tar.gz.enc'
            def start(identifier):
                return server.dispatch({'command': 'start', 'args': {'native_profile': identifier, 'transfer': {'group_archive': archive}}})
            self.assertEqual(start('b' * 64)['code'], 'invalid')
            self.assertTrue(start('a' * 64)['ok'])
            profile.assert_called_once_with('a' * 64, archive)
            command.assert_called_once_with({'command': 'start', 'args': {'native': True}})

    @patch('api.clean')
    @patch('api.command', return_value={'ok': True, 'result': {}})
    def test_failed_save_blocks_commands_until_retry(self, command, clean):
        with api.Server(('127.0.0.1', 0), api.Handler) as server:
            profile = server.profile = Mock()
            profile.save.side_effect = [OSError(), None]
            self.assertFalse(server.release())
            clean.assert_not_called()
            self.assertEqual(server.dispatch({'command': 'start'})['code'], 'save_failed')
            self.assertTrue(server.release())
            clean.assert_called_once()
            self.assertIsNone(server.profile)

    @patch('api.command', return_value={'ok': True, 'result': {}})
    def test_idle_and_ownership(self, command):
        with api.Server(('127.0.0.1', 0), api.Handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                def post(path, body, authorized=True):
                    headers = {'X-Brezel-Instance': 'local', 'Authorization': 'Bearer ' + os.environ['TOKEN']}
                    client = HTTPConnection(*server.server_address, timeout=3)
                    try:
                        client.request('POST', path, json.dumps(body), headers if authorized else {})
                        return client.getresponse().status
                    finally:
                        client.close()

                start = {'kind': 'browser', 'key': 'a'}
                self.assertEqual(post(api.ROOT, start, False), 403)
                self.assertEqual(post(api.ROOT, start), 200)
                self.assertEqual(post(api.ROOT, dict(start, key='b')), 429)
                path = server.path + '/browser'
                server.touched -= 60
                touched = server.touched
                self.assertEqual(post(path, {'command': 'frame'}), 200)
                self.assertEqual(server.touched, touched)
                self.assertEqual(post(path, {'command': 'input'}), 200)
                self.assertGreater(server.touched, touched)
                server.touched -= api.IDLE + 1
                server.service_actions()
                command.assert_called_with({'command': 'close'})
                self.assertEqual(post(api.ROOT, dict(start, key='b')), 200)
                self.assertEqual(post(path, {'command': 'input'}), 404)
            finally:
                server.shutdown()


if __name__ == '__main__':
    unittest.main()
