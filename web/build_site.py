"""Build the static site without running package install scripts."""
from pathlib import Path
import base64
import hashlib
import json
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
# Use Emscripten's postMessage mailbox path and preallocate the worker pool.
# Fail the build rather than silently dropping the workaround on a dependency update.
def patch_runtime(filename, replacements):
    script = vendor / filename
    source = script.read_text(encoding='utf-8')
    for before, after in replacements:
        if source.count(before) != 1:
            raise ValueError(f'Unexpected runtime in {filename}: {before}')
        source = source.replace(before, after)
    script.write_text(source, encoding='utf-8')

patch_runtime('soffice.js', [
    ('pthreadPoolSize=4', 'pthreadPoolSize=8'),
    ('typeof Atomics.waitAsync==="function"', 'false'),
])
patch_runtime('browser.worker.global.js', [
    ('self.Module={mainScriptUrlOrBlob:',
     'self.Module={preRun:[()=>Object.assign(self.Module.ENV||{},'
     '{MAX_CONCURRENCY:"1",VCL_NO_THREAD_IMPORT:"1",VCL_NO_THREAD_SCALE:"1",'
     'SC_NO_THREADED_CALCULATION:"1",SV_APP_CPUTHREADS:"1"})],mainScriptUrlOrBlob:'),
])
# Only changes to the patched converter itself invalidate the large downloads.
office_revision = hashlib.sha256()
for asset in sorted([*vendor.glob('browser.*'), *vendor.glob('soffice.*')]):
    office_revision.update(asset.name.encode())
    with asset.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            office_revision.update(chunk)
sw = out / 'sw.js'
revision = hashlib.sha256(b''.join(p.read_bytes() for p in sorted((root/'web/public').iterdir()) if p.is_file()))
revision.update(Path(__file__).read_bytes())
pdf_assets = ['documents.js', 'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs']
for folder in ['standard_fonts', 'wasm']:
    pdf_assets.extend(p.relative_to(out).as_posix() for p in sorted((vendor/folder).iterdir())
                      if not p.name.startswith('LICENSE'))
sw.write_text(sw.read_text().replace('miniprint-site-v2','miniprint-site-'+revision.hexdigest()[:12])
              .replace('miniprint-office-v1', 'miniprint-office-'+office_revision.hexdigest()[:16])
              .replace('const pdfAssets=[]', 'const pdfAssets='+json.dumps(pdf_assets)))
