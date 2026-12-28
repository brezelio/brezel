"""Fixed-target HTTP proxy for the local MCP fixture; never forwards arbitrary URLs."""
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class Proxy(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path != 'http://dashboard:8080/mcp':
            return self.send_error(403)
        client = HTTPConnection('dashboard', 8080, timeout=5)
        try:
            headers = {k: v for k, v in self.headers.items() if not k.lower().startswith('proxy-')}
            client.request(self.command, '/mcp', self.rfile.read(int(self.headers.get('Content-Length', 0))), headers)
            response = client.getresponse()
            self.send_response(response.status)
            for k, v in response.getheaders():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(response.read())
        finally:
            client.close()

    do_DELETE = do_POST


ThreadingHTTPServer(('', 3128), Proxy).serve_forever()
