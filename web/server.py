"""Serve the local MiniPrint build on loopback."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import build_site

if __name__ == '__main__':
    handler = partial(SimpleHTTPRequestHandler, directory=str(build_site.build()))
    ThreadingHTTPServer(('127.0.0.1', 8765), handler).serve_forever()
