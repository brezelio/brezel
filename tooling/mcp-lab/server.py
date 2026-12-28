"""Local MCP fixture. Run only on the isolated lab network."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class Server(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    dashboard = 'Demo'

    def reply(self, status, body=b'', mime='application/json'):
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        if status == 200:
            self.send_header('Mcp-Session-Id', 'lab')
        self.end_headers()
        self.wfile.write(body)

    def do_DELETE(self):
        self.reply(204 if self.headers.get('Mcp-Session-Id') == 'lab' else 400)

    def do_POST(self):
        msg = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        method = msg['method']
        params = msg.get('params', {})
        if method != 'initialize' and (self.headers.get('Mcp-Session-Id') != 'lab' or
                                       self.headers.get('MCP-Protocol-Version') != '2025-06-18'):
            return self.reply(404)
        if method == 'initialize':
            result = dict(protocolVersion='2025-06-18', capabilities={'tools': {}},
                          serverInfo=dict(name='Dashboard lab', version='1'))
        elif method == 'notifications/initialized':
            return self.reply(202)
        elif method == 'tools/list':
            names = ['get_dashboard', 'update_dashboard', 'delete_dashboard']
            result = {'tools': [dict(name=name, description=name.replace('_', ' '),
                                     inputSchema=dict(type='object', additionalProperties=False,
                                                      properties={'title': {'type': 'string'}} if name == 'update_dashboard' else {},
                                                      required=['title'] if name == 'update_dashboard' else [])) for name in names]}
        elif method == 'tools/call':
            if params['name'] == 'update_dashboard':
                Server.dashboard = params['arguments']['title']
            elif params['name'] != 'get_dashboard':
                return self.reply(403)
            result = dict(content=[dict(type='text', text=Server.dashboard)])
        else:
            return self.reply(400)
        data = json.dumps(dict(jsonrpc='2.0', id=msg['id'], result=result)).encode()
        if method == 'tools/call':
            return self.reply(200, b': ping\n\ndata: ' + data + b'\n\n', 'text/event-stream')
        self.reply(200, data)


ThreadingHTTPServer(('', 8080), Server).serve_forever()
