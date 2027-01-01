"""Sirve la web compilada (dist/) con las mismas reglas que vercel.json (redirecciones y rewrites con
origen exacto), para probar en local lo mismo que se publica.

    node tools/web-build.js
    python3 -I tools/servir-web.py [carpeta del repositorio] [puerto]     (por defecto: . 8650)

Con una tercera dirección (la del emulador de cuentas de Firebase), lo que es del acceso se le pide a ella y sale en la
misma web que la app, como hace vercel.json con /__/auth/ cuando se entra por el dominio propio.

Con WEB_REGISTRO=archivo apunta ahí lo que se le pide y lo que contesta, con la hora.
"""
import http.server
import json
import os
import re
import socketserver
import sys
import time
import urllib.error
import urllib.request

REPO = sys.argv[1] if len(sys.argv) > 1 else '.'
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8650
CUENTAS = sys.argv[3].rstrip('/') if len(sys.argv) > 3 else ''
REGISTRO = os.environ.get('WEB_REGISTRO', '')
DE_CUENTAS = ('/emulator/', '/identitytoolkit.googleapis.com/', '/securetoken.googleapis.com/')
CONF = json.load(open(os.path.join(REPO, 'vercel.json'), encoding='utf-8'))
DIST = os.path.join(REPO, CONF.get('outputDirectory', 'dist'))
# Cada redirección: su dirección («:nombre(a|b)» vale por una de esas palabras), a dónde lleva y, si la lleva, solo en qué web
REDIRECTS = [(re.compile(re.sub(r':(\w+)\(([^)]*)\)', r'(?P<\1>\2)', r['source'])), r['destination'],
              [re.compile(h['value']) for h in r.get('has', []) if h['type'] == 'host']) for r in CONF.get('redirects', [])]
REWRITES = {r['source']: r['destination'] for r in CONF.get('rewrites', [])}


class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = dict(http.server.SimpleHTTPRequestHandler.extensions_map, **{
        '.js': 'application/javascript; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2',
        '.webp': 'image/webp', '.svg': 'image/svg+xml'})

    def __init__(self, *a, **k):
        super().__init__(*a, directory=DIST, **k)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *a):
        pass

    def apunta(self, que):
        if REGISTRO:
            t = time.time()
            with open(REGISTRO, 'a', encoding='utf-8') as f:
                f.write('%s.%03d %s\n' % (time.strftime('%M:%S', time.gmtime(t)), t % 1 * 1000, que))

    def parse_request(self):
        bien = super().parse_request()
        if bien:
            self.apunta('pide %s %s' % (self.command, self.path[:60]))
        return bien

    def log_request(self, code='-', size='-'):
        self.apunta('contesta %s a %s' % (int(code), self.path[:60]))

    def route(self):
        path, sep, query = self.path.partition('?')
        host = (self.headers.get('Host') or '').split(':')[0]
        for source, dest, hosts in REDIRECTS:
            m = source.fullmatch(path)
            if not m or not all(h.fullmatch(host) for h in hosts):
                continue
            for k, v in m.groupdict().items():
                dest = dest.replace(':' + k, v)
            if query and '#' not in dest:
                dest += '?' + query
            self.send_response(307)
            self.send_header('Location', dest)
            self.end_headers()
            return False
        # Vercel mira primero los archivos y, si no hay, aplica los rewrites
        fs_path = os.path.join(DIST, path.lstrip('/'))
        if not os.path.exists(fs_path) and path in REWRITES:
            self.path = REWRITES[path] + sep + query
        return True

    def cuentas(self):
        if not CUENTAS or not self.path.startswith(DE_CUENTAS):
            return False
        cuerpo = self.rfile.read(int(self.headers.get('Content-Length') or 0)) or None
        cabeceras = {k: v for k, v in self.headers.items() if k.lower() not in ('host', 'connection', 'accept-encoding')}
        pide = urllib.request.Request(CUENTAS + self.path, cuerpo, cabeceras, method=self.command)
        try:
            r = urllib.request.build_opener(urllib.request.ProxyHandler({})).open(pide)
        except urllib.error.HTTPError as e:
            r = e
        datos = r.read()
        self.send_response(r.status)
        for k, v in r.headers.items():
            if k.lower() not in ('connection', 'keep-alive', 'transfer-encoding', 'content-length', 'cache-control'):
                self.send_header(k, v)
        self.send_header('Content-Length', str(len(datos)))
        self.end_headers()
        self.wfile.write(datos)
        return True

    def do_GET(self):
        if not self.cuentas() and self.route():
            super().do_GET()

    def do_HEAD(self):
        if self.route():
            super().do_HEAD()

    def do_POST(self):
        if not self.cuentas():
            self.send_error(405)

    do_OPTIONS = do_POST


class S(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 512  # ver serve.py

    def server_bind(self):
        # Sin averiguar cómo se llama este equipo en la red: no hace falta y macOS pide permiso para eso
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]


if not os.path.isdir(DIST):
    sys.exit('No existe %s: ejecuta antes «node tools/web-build.js»' % DIST)
print('Web compilada en http://127.0.0.1:%d (portada en /, app en /app)' % PORT, flush=True)
S(('127.0.0.1', PORT), H).serve_forever()
