"""Run the complete browser suite on loopback, without contacting GitHub Pages."""
import functools
import http.server
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import sys
import threading

ROOT = Path(__file__).resolve().parents[2]
TESTS = ROOT / 'web/tests'


class TestServer(http.server.ThreadingHTTPServer):
    # Two uncached browser contexts request the entire PWA concurrently.
    request_queue_size = 128


class Handler(http.server.SimpleHTTPRequestHandler):
    def handle(self):
        try:
            super().handle()
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            # Playwright may close the tab while a static asset is in flight.
            return

    def log_message(self, *args):
        pass


def main():
    for config in ('jsconfig.json', 'worker.json'):
        subprocess.run(['node', 'web/node_modules/typescript/bin/tsc', '-p', ROOT / 'web' / config],
                       cwd=ROOT, check=True)
    for script in ('build_site.py', 'tests/qa/fixtures.py'):
        subprocess.run([sys.executable, ROOT / 'web' / script], cwd=ROOT, check=True)
    for script in ('raster.mjs', 'printer.mjs', 'session.mjs', 'state.mjs', 'update.cjs'):
        subprocess.run(['node', TESTS / script], cwd=ROOT, check=True)

    handler = functools.partial(Handler, directory=ROOT / 'build/public-site')
    suites = sorted(path for path in (TESTS / 'qa').glob('*.cjs') if path.stem != 'common')
    suites.extend(TESTS / f'{name}.cjs' for name in ('check', 'dashboard', 'feedback', 'mobile-bar', 'limit', 'webkit'))
    with TestServer(('127.0.0.1', 0), handler) as server:
        url = f'http://127.0.0.1:{server.server_port}/'

        def run(script):
            result = subprocess.run(['node', script, url], cwd=ROOT)
            print('FAIL' if result.returncode else 'PASS', script.name, flush=True)
            return result.returncode

        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with ThreadPoolExecutor(max_workers=2) as pool:
                results = list(pool.map(run, suites))
        finally:
            server.shutdown()
    return int(any(results))


if __name__ == '__main__':
    sys.exit(main())
