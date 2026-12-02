"""Install a verified user-only bundle and move Desktop shortcuts without replacing a running app."""
import hashlib
import os
import plistlib
import re
import shutil
import subprocess as sp
import tempfile
from pathlib import Path

src = Path(__file__).resolve().parents[2] / 'dist/tauri-lab/Egorov Shell Lab.app'
name = 'Egorov chat 1.0.app'
legacy = 'Egorov Chat — Tauri.app'
apps = Path.home() / 'Applications'
desktop = Path.home() / 'Desktop'
releases = apps / '.egorov-tauri-releases'
link = desktop / name
proxy = desktop / 'Egorov chat 1.0 — через прокси.command'
old_proxy = desktop / 'Егоров чат Tauri через прокси.command'
script = Path(__file__).with_name('home-proxy.command')


def check(app, current=True):
    with (app / 'Contents/Info.plist').open('rb') as f:
        info = plistlib.load(f)
    assert info['CFBundleIdentifier'] == 'local.egorov.shell-lab'
    assert (app / 'Contents/Resources' / info['CFBundleIconFile']).is_file()
    if current:
        assert info['CFBundleShortVersionString'] == '1.0.0' and info['CFBundleDisplayName'] == 'Egorov chat 1.0'
    sp.run(['/usr/bin/codesign', '--verify', '--strict', str(app)], check=True)


def managed_link(entry, bundle_name):
    if not entry.is_symlink():
        return False
    dest = entry.resolve()
    return dest == apps / bundle_name or (dest.name == bundle_name and dest.parent.parent == releases
                                          and re.fullmatch(r'[0-9a-f]{64}', dest.parent.name) is not None)


def managed_proxy(entry):
    if entry.is_symlink() or not entry.is_file():
        return False
    with entry.open('rb') as f:
        return b'# Egorov Tauri home launcher v1.' in f.read(120)


check(src)
apps.mkdir(exist_ok=True)
if releases.is_symlink():
    raise SystemExit('Unexpected releases directory')
if os.path.lexists(link) and not managed_link(link, name):
    raise SystemExit('Desktop name is occupied; left untouched')
if os.path.lexists(proxy) and not managed_proxy(proxy):
    raise SystemExit('Proxy launcher name occupied; not replaced')

# Immutable releases keep the old app's staticRoot, helper and signature valid until normal quit.
contents = src / 'Contents'
identity = ['Info.plist', '_CodeSignature/CodeResources', 'MacOS/egorov-shell-lab']
build_id = hashlib.sha256(b''.join((contents / item).read_bytes() for item in identity)).hexdigest()
target = releases / build_id / name
if target.is_symlink() or target.parent.is_symlink():
    raise SystemExit('Unexpected release link')
target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(prefix='.tauri-stage-', dir=target.parent) as stage:
    staged = Path(stage) / name
    sp.run(['/usr/bin/ditto', str(src), str(staged)], check=True)
    check(staged)
    if target.exists():
        check(target)
    else:
        os.rename(staged, target)
with tempfile.TemporaryDirectory(prefix='.egorov-link-', dir=desktop) as tmp:
    new = Path(tmp) / name
    new.symlink_to(target, target_is_directory=True)
    os.replace(new, link)
    staged = Path(tmp) / proxy.name
    shutil.copyfile(script, staged)
    staged.chmod(0o700)
    os.replace(staged, proxy)
check(link)
print(link, '→', target)
print(proxy)

# Remove only the previous generated access points, never their installed bundles.
old_link = desktop / legacy
if managed_link(old_link, legacy):
    old_link.unlink()
if managed_proxy(old_proxy):
    old_proxy.unlink()
