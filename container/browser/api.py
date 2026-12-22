"""Local single-slot adapter for the Brezel browser service API."""
import asyncio
import json
import os
import re
import secrets
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

from brezel_browserd import protocol

ROOT = '/v1/sandboxes'
IDLE = 15 * 60


def command(request):
    raw = json.dumps(request, ensure_ascii=False).encode()
    if len(raw) > protocol.MAX_REQUEST_BYTES:
        return protocol.error('request_too_large', 'Browser request too large')
    try:
        return json.loads(asyncio.run(asyncio.wait_for(protocol.call(raw), 150)))
    except (TimeoutError, OSError, ValueError):
        return protocol.error('unavailable', 'Browser daemon unavailable')


class Server(HTTPServer):
    # Serialize ownership changes and commands. Never attach a new key to a warm browser.
    key = None
    path = None
    touched = 0

    def release(self):
        if not command({'command': 'close'}).get('ok'):
            return False
        self.key = self.path = None
        return True

    def service_actions(self):
        if self.key and time.monotonic() - self.touched >= IDLE:
            self.release()


class Handler(BaseHTTPRequestHandler):
    timeout = 10

    def reply(self, status, value):
        body = json.dumps(value).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if not secrets.compare_digest(self.headers.get('Authorization', ''), 'Bearer ' + os.environ['TOKEN']) or self.headers.get('X-Brezel-Instance') != 'local':
            return self.reply(403, {'error': 'Forbidden'})
        server = self.server
        if self.command == 'DELETE':
            if self.path == server.path and not server.release():
                return self.reply(503, {'error': 'Browser close failed'})
            return self.reply(200, {})
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= protocol.MAX_REQUEST_BYTES:
                raise ValueError
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError
        except ValueError:
            return self.reply(400, {'error': 'Invalid browser request'})
        if self.path == ROOT:
            key = data.get('key')
            if data.get('kind') != 'browser' or not isinstance(key, str) or not re.fullmatch('[a-zA-Z0-9-]{1,64}', key):
                return self.reply(400, {'error': 'Expected browser and sandbox key'})
            if server.key and key != server.key:
                return self.reply(429, {'error': 'Browser occupied'})
            if not server.key:
                if not server.release():
                    return self.reply(503, {'error': 'Browser unavailable'})
                server.key = key
                server.path = ROOT + '/sbx-' + secrets.token_hex(8)
            server.touched = time.monotonic()
            return self.reply(200, {'id': server.path.split('/')[-1]})
        if not server.path or self.path != server.path + '/browser':
            return self.reply(404, {'error': 'Browser gone'})
        response = command(data)
        if data.get('command') not in ('frame', 'ping'):
            server.touched = time.monotonic()
        if response.get('ok'):
            return self.reply(200, response['result'])
        status = {'busy': 429, 'timeout': 504, 'not_running': 503}.get(response.get('code'), 422)
        self.reply(status, response)

    do_DELETE = do_POST


if __name__ == '__main__':
    Server(('0.0.0.0', 8080), Handler).serve_forever()
