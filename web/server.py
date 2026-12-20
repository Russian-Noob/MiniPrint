from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import base64, io, json, os, subprocess, tempfile, threading, zipfile
import xml.etree.ElementTree as ET
import pypdfium2 as pdf

ROOT = Path(__file__).resolve().parent
os.chdir(ROOT / 'public')
lock = threading.Lock()

def convert(data, ext):
    with tempfile.TemporaryDirectory() as tmp:
        source = Path(tmp)/('input.'+ext)
        source.write_bytes(data)
        if ext != 'pdf':
            with zipfile.ZipFile(source) as z:
                if sum(i.file_size for i in z.infolist()) > 80000000:
                    raise ValueError()
                for name in z.namelist():
                    if any(s in name.lower() for s in ('vba','embeddings/','activex/','externallinks/','connections.xml')):
                        raise ValueError()
                    if name.endswith('.rels'):
                        for rel in ET.fromstring(z.read(name)):
                            if rel.get('TargetMode')=='External' and not rel.get('Type','').endswith('/hyperlink'):
                                raise ValueError()
            dest = Path(tmp)/'out.pdf'
            subprocess.run(['pwsh','-NoProfile','-NonInteractive','-File',str(ROOT/'office.ps1'),str(source),str(dest)],check=True,timeout=90)
            source = dest
        pages = []
        with pdf.PdfDocument(str(source)) as doc:
            if not 1 <= len(doc) <= 40:
                raise ValueError()
            for page in doc:
                width,height = page.get_size()
                if not 0.1 <= height/width <= 5:
                    raise ValueError()
                buf = io.BytesIO()
                page.render(scale=960/width).to_pil().save(buf,'PNG')
                pages.append('data:image/png;base64,'+base64.b64encode(buf.getvalue()).decode())
                page.close()
        return pages

class Handler(SimpleHTTPRequestHandler):
    def do_POST(self):
        host = self.headers.get('Host')
        ext = self.path.removeprefix('/convert/')
        if (host not in ('localhost:8765','127.0.0.1:8765') or self.headers.get('Origin')!='http://'+host
            or self.headers.get('X-MiniPrint')!='1' or ext not in ('pdf','xlsx','docx')):
            return self.send_error(403)
        if not lock.acquire(False):
            return self.send_error(409)
        try:
            self.connection.settimeout(30)
            size = int(self.headers['Content-Length'])
            if not 0 < size <= 20000000:
                return self.send_error(413)
            body = json.dumps(convert(self.rfile.read(size),ext)).encode()
            self.send_response(200)
            self.send_header('Content-Type','application/json')
            self.send_header('Cache-Control','no-store')
            self.send_header('Content-Length',str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except Exception:
            self.send_error(422)
        finally:
            lock.release()

if __name__ == '__main__':
    ThreadingHTTPServer(('127.0.0.1',8765),Handler).serve_forever()
