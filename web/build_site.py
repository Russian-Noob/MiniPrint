"""Build the static MiniPrint site using only local assets."""
from pathlib import Path
import hashlib
import shutil

root = Path(__file__).resolve().parents[1]
source = root / 'web/public'
out = root / 'build/public-site'
# Remove obsolete generated converters from previous builds.
vendor = out / 'vendor'
if vendor.exists():
    if vendor.resolve() != root / 'build/public-site/vendor':
        raise ValueError('Unexpected vendor path')
    shutil.rmtree(vendor)
(out / 'documents.js').unlink(missing_ok=True)
shutil.copytree(source, out, dirs_exist_ok=True)
shutil.copyfile(root / 'web/LICENSE-lucide', out / 'LICENSE-lucide.txt')
revision = hashlib.sha256()
for asset in sorted(source.iterdir()):
    if asset.is_file():
        revision.update(asset.read_bytes())
for filename in ('sw.js', 'index.html'):
    asset = out / filename
    text = asset.read_text(encoding='utf-8')
    asset.write_bytes(text.replace('miniprint-site-v3', 'miniprint-site-'+revision.hexdigest()[:12]).encode())
