"""Build the static site without running package install scripts."""
from pathlib import Path
import base64
import hashlib
import shutil
import subprocess
import tarfile

root = Path(__file__).resolve().parents[1]
out = root / 'build/public-site'
vendor = out / 'vendor'
shutil.copytree(root / 'web/public', out, dirs_exist_ok=True)
shutil.copyfile(root / 'web/LICENSE-lucide', out / 'LICENSE-lucide.txt')
vendor.mkdir(exist_ok=True)

def unpack(filename, url, digest, include):
    archive = root / 'build' / filename
    if not archive.exists():
        subprocess.run(['curl', '-fsSL', '--retry', '3', 'https://registry.npmjs.org/'+url,
                        '-o', str(archive)], check=True)
    if hashlib.sha512(archive.read_bytes()).digest() != base64.b64decode(digest):
        raise ValueError('Package integrity check failed')
    with tarfile.open(archive) as package:
        for entry in package:
            name = entry.name.removeprefix('package/')
            if entry.isfile() and include(name):
                target = vendor / (name if name.startswith(('cmaps/', 'standard_fonts/', 'wasm/')) and filename=='pdfjs.tgz' else Path(name).name)
                if vendor not in target.resolve().parents:
                    raise ValueError(name)
                target.parent.mkdir(parents=True, exist_ok=True)
                with target.open('wb') as dest:
                    shutil.copyfileobj(package.extractfile(entry), dest)

unpack('lo-browser.tgz', '@matbee/libreoffice-converter/-/libreoffice-converter-2.7.2.tgz',
       '62S8uLiFvwbXiCu3IfkO1cDjTyZWUy5nlMsTrmj3l+G5zf5fQcgpvzfRDR9wId+bduarrv11ZDb8Olz5zj4zJA==',
       lambda name: name in ['dist/browser.js','dist/browser.worker.global.js','wasm/soffice.js',
                             'wasm/soffice.data','wasm/soffice.wasm','wasm/soffice.worker.js'])
unpack('pdfjs.tgz', 'pdfjs-dist/-/pdfjs-dist-5.6.205.tgz',
       'tlUj+2IDa7G1SbvBNN74UHRLJybZDWYom+k6p5KIZl7huBvsA4APi6mKL+zCxd3tLjN5hOOEE9Tv7VdzO88pfg==',
       lambda name: name in ['build/pdf.min.mjs','build/pdf.worker.min.mjs','LICENSE']
       or name.startswith(('cmaps/', 'standard_fonts/', 'wasm/')))
sw = out / 'sw.js'
revision = hashlib.sha256(b''.join(p.read_bytes() for p in sorted((root/'web/public').iterdir()) if p.is_file()))
sw.write_text(sw.read_text().replace('miniprint-site-v2','miniprint-site-'+revision.hexdigest()[:12]))
