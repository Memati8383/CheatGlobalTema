import base64
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import hashlib

from cryptography.hazmat.primitives import serialization  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import ed25519  # noqa: E402

SIBLING = os.path.abspath(os.path.join(ROOT, '..', 'CheatGlobalTema'))


def _sign(priv, raw):
    return base64.b64encode(priv.sign(raw))


class RepoCopy:
    """verify.py'yi izole bir kopyada çalıştırmak için yardımcı."""

    def __init__(self):
        self.dir = tempfile.mkdtemp(prefix='rkverify-')
        for item in ('verify.py', 'build_update.py', 'crxlib.py', 'scripts', 'README.md', 'keys',
                     'Roketatar Tema', 'Roketatar Discord',
                     'update_tema.xml', 'update_discord.xml',
                     'Roketatar Tema.crx', 'Roketatar Discord.crx',
                     'update-store.cjs'):
            src = os.path.join(ROOT, item)
            dst = os.path.join(self.dir, item)
            if os.path.isdir(src):
                shutil.copytree(src, dst)
            elif os.path.isfile(src):
                shutil.copy2(src, dst)

    def run(self, *args):
        env = dict(os.environ)
        env['SIBLING_REPO'] = SIBLING
        env['PYTHONIOENCODING'] = 'utf-8'
        return subprocess.run([sys.executable, os.path.join(self.dir, 'verify.py'), *args],
                              cwd=self.dir, capture_output=True, text=True,
                              encoding='utf-8', errors='replace', env=env)

    def gen_key(self):
        priv = ed25519.Ed25519PrivateKey.generate()
        pub = priv.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        with open(os.path.join(self.dir, 'keys', 'update_signing.pub'), 'wb') as f:
            f.write(pub)
        # G3: SPKI sabitlerini yeni anahtarla senkronla (verify.py bunları denetler).
        spki = base64.b64encode(bytes.fromhex('302a300506032b6570032100') + pub).decode()
        bu = os.path.join(self.dir, 'build_update.py')
        with open(bu, encoding='utf-8') as f:
            src = f.read()
        src = re.sub(r'(UPDATE_PUBKEY_SPKI_B64\s*=\s*["\'])[A-Za-z0-9+/=]+(["\'])',
                     lambda m: m.group(1) + spki + m.group(2), src, count=1)
        with open(bu, 'w', encoding='utf-8', newline='') as f:
            f.write(src)
        for ext in ('Roketatar Tema', 'Roketatar Discord'):
            su = os.path.join(self.dir, ext, 'self-update.js')
            with open(su, encoding='utf-8') as f:
                s = f.read()
            s = re.sub(r'(RK_UPDATE_PUBKEY_SPKI\s*=\s*["\'])[A-Za-z0-9+/=]+(["\'])',
                       lambda m: m.group(1) + spki + m.group(2), s, count=1)
            with open(su, 'w', encoding='utf-8', newline='') as f:
                f.write(s)
            # build_manifest dosya hash'ini de güncelle (resign_both önce bunu imzalar).
            bp = os.path.join(self.dir, ext, 'build_manifest.json')
            with open(bp, encoding='utf-8') as f:
                bm = json.load(f)
            bm['files']['self-update.js'] = hashlib.sha256(s.encode('utf-8')).hexdigest()
            with open(bp, 'w', encoding='utf-8', newline='') as f:
                f.write(json.dumps(bm, sort_keys=True, separators=(',', ':'), ensure_ascii=False))
        return priv

    def resign_both(self, priv):
        for ext in ('Roketatar Tema', 'Roketatar Discord'):
            self.resign(priv, ext)

    def resign(self, priv, ext, manifest_raw=None, bm_obj=None):
        d = os.path.join(self.dir, ext)
        mp = os.path.join(d, 'manifest.json')
        if manifest_raw is None:
            with open(mp, 'rb') as f:
                manifest_raw = f.read()
        else:
            with open(mp, 'wb') as f:
                f.write(manifest_raw)
        with open(mp + '.sig', 'wb') as f:
            f.write(_sign(priv, manifest_raw))
        bp = os.path.join(d, 'build_manifest.json')
        if bm_obj is None:
            with open(bp, 'rb') as f:
                bm_raw = f.read()
        else:
            bm_raw = json.dumps(bm_obj, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
            with open(bp, 'wb') as f:
                f.write(bm_raw)
        with open(bp + '.sig', 'wb') as f:
            f.write(_sign(priv, bm_raw))
        cp = os.path.join(d, 'crx.sha256')
        if os.path.isfile(cp):
            with open(cp, 'rb') as f:
                c_raw = f.read()
            with open(cp + '.sig', 'wb') as f:
                f.write(_sign(priv, c_raw))

    def cleanup(self):
        shutil.rmtree(self.dir, ignore_errors=True)


class VerifyGateTests(unittest.TestCase):
    def setUp(self):
        self.repo = RepoCopy()

    def tearDown(self):
        self.repo.cleanup()

    def test_temiz_kopya_strict_gecer(self):
        r = self.repo.run('--strict')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('TEMİZ', r.stdout)

    def test_bozuk_imza_reddedilir(self):
        p = os.path.join(self.repo.dir, 'Roketatar Tema', 'manifest.json.sig')
        with open(p, 'wb') as f:
            f.write(base64.b64encode(b'\x00' * 64))
        r = self.repo.run('--strict')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('İMZA GEÇERSİZ', r.stdout)

    def test_sig_yoksa_strict_hata(self):
        os.remove(os.path.join(self.repo.dir, 'Roketatar Discord', 'manifest.json.sig'))
        r = self.repo.run('--strict')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('yok', r.stdout)

    def test_yinelenen_json_anahtari_reddedilir(self):
        priv = self.repo.gen_key()
        self.repo.resign_both(priv)
        d = os.path.join(self.repo.dir, 'Roketatar Tema')
        with open(os.path.join(d, 'manifest.json'), 'rb') as f:
            raw = f.read()
        dup = raw.replace(b'"version":', b'"version": "0.0.1",\n  "version":', 1)
        self.repo.resign(priv, 'Roketatar Tema', manifest_raw=dup)
        r = self.repo.run('--strict')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('yinelenen anahtar', r.stdout)

    def test_kuyruk_copu_reddedilir(self):
        priv = self.repo.gen_key()
        d = os.path.join(self.repo.dir, 'Roketatar Tema')
        with open(os.path.join(d, 'manifest.json'), 'rb') as f:
            raw = f.read()
        self.repo.resign(priv, 'Roketatar Tema', manifest_raw=raw + b'\n')
        r = self.repo.run('--strict')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('İMZA GEÇERSİZ', r.stdout)

    def test_surum_kaymasi_yakalanir(self):
        priv = self.repo.gen_key()
        self.repo.resign_both(priv)
        d = os.path.join(self.repo.dir, 'Roketatar Tema')
        with open(os.path.join(d, 'manifest.json'), encoding='utf-8') as f:
            man = json.load(f)
        cur_ver = man['version']
        parts = cur_ver.split('.')
        new_ver = '.'.join(parts[:-1] + [str(int(parts[-1]) + 1)])
        man['version'] = new_ver
        raw = (json.dumps(man, ensure_ascii=False, indent=2) + '\n').encode('utf-8')
        bp = os.path.join(d, 'build_manifest.json')
        with open(bp, encoding='utf-8') as f:
            bm = json.load(f)
        bm['version'] = new_ver
        self.repo.resign(priv, 'Roketatar Tema', manifest_raw=raw, bm_obj=bm)
        # update xml'i de yeni sürüme çek ki tek hata CRX paritesi olsun
        xmlp = os.path.join(self.repo.dir, 'update_tema.xml')
        with open(xmlp, encoding='utf-8') as f:
            s = f.read()
        with open(xmlp, 'w', encoding='utf-8') as f:
            f.write(s.replace("version='%s'" % cur_ver, "version='%s'" % new_ver))
        r = self.repo.run('--strict')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('SÜRÜM KAYMASI', r.stdout + r.stderr)

    def test_self_update_drift_yakalanir(self):
        p = os.path.join(self.repo.dir, 'Roketatar Discord', 'self-update.js')
        with open(p, 'a', encoding='utf-8') as f:
            f.write('\n// drift\n')
        r = self.repo.run('--strict')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('ayrışmış', r.stdout + r.stderr)

    def test_update_store_cjs_drift_yakalanir(self):
        # .cjs aynası da drift setinde: tek bayt degisince --strict fail (fail-closed).
        p = os.path.join(self.repo.dir, 'update-store.cjs')
        with open(p, 'a', encoding='utf-8') as f:
            f.write('\n// drift\n')
        r = self.repo.run('--strict')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('update-store.js ayrışmış', r.stdout + r.stderr)

    def test_update_store_js_drift_yakalanir(self):
        p = os.path.join(self.repo.dir, 'Roketatar Tema', 'update-store.js')
        with open(p, 'a', encoding='utf-8') as f:
            f.write('\n// drift\n')
        r = self.repo.run('--strict')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('update-store.js ayrışmış', r.stdout + r.stderr)

    def test_self_update_bayt_eklenirse_signer_yoksa_hata(self):
        p = os.path.join(self.repo.dir, 'Roketatar Tema', 'self-update.js')
        with open(p, 'ab') as f:
            f.write(b' ')
        r = self.repo.run('--strict')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('self-update.js', r.stdout + r.stderr)

    def test_crx_icindeki_dosya_bozulursa_hata(self):
        cp = os.path.join(self.repo.dir, 'Roketatar Tema.crx')
        with open(cp, 'rb') as f:
            data = f.read()
        import io
        import zipfile
        import struct
        hdr = struct.unpack('<I', data[8:12])[0]
        off = 12 + hdr
        zin = zipfile.ZipFile(io.BytesIO(data[off:]))
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zout:
            for n in zin.namelist():
                content = zin.read(n)
                if n == 'background.js':
                    content = content + b'//tamper'
                zout.writestr(n, content)
        with open(cp, 'wb') as f:
            f.write(data[:off] + buf.getvalue())
        r = self.repo.run('--strict')
        self.assertNotEqual(r.returncode, 0)

    def test_crx_sha256_bozulursa_hata(self):
        p = os.path.join(self.repo.dir, 'Roketatar Tema', 'crx.sha256')
        with open(p, 'rb') as f:
            raw = f.read()
        with open(p, 'wb') as f:
            f.write(raw.replace(raw.strip()[:1], b'1' if raw.strip()[:1] != b'1' else b'0', 1))
        r = self.repo.run('--strict')
        self.assertNotEqual(r.returncode, 0)

    def test_self_referans_hata(self):
        priv = self.repo.gen_key()
        self.repo.resign_both(priv)
        d = os.path.join(self.repo.dir, 'Roketatar Tema')
        bp = os.path.join(d, 'build_manifest.json')
        with open(bp, encoding='utf-8') as f:
            bm = json.load(f)
        bm['files']['build_manifest.json'] = '0' * 64
        with open(bp, 'w', encoding='utf-8') as f:
            json.dump(bm, f, sort_keys=True, separators=(',', ':'), ensure_ascii=False)
        # bm'yi yeni içerikle tekrar imzala
        with open(bp, 'rb') as f:
            raw = f.read()
        with open(bp + '.sig', 'wb') as f:
            f.write(_sign(priv, raw))
        r = self.repo.run('--strict')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('self-referans', r.stdout + r.stderr)

    def test_sig_only_surum_kaymasi_varken_gecer(self):
        import hashlib
        priv = self.repo.gen_key()
        self.repo.resign_both(priv)
        d = os.path.join(self.repo.dir, 'Roketatar Tema')
        mp = os.path.join(d, 'manifest.json')
        with open(mp, encoding='utf-8') as f:
            man = json.load(f)
        man['version'] = '5.11.36'
        raw = (json.dumps(man, ensure_ascii=False, indent=2) + chr(10)).encode('utf-8')
        with open(mp, 'wb') as f:
            f.write(raw)
        bp = os.path.join(d, 'build_manifest.json')
        with open(bp, encoding='utf-8') as f:
            bm = json.load(f)
        bm['version'] = '5.11.36'
        bm['files']['manifest.json'] = hashlib.sha256(raw).hexdigest()
        self.repo.resign(priv, 'Roketatar Tema', manifest_raw=raw, bm_obj=bm)
        r = self.repo.run('--sig-only')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        r2 = self.repo.run('--strict')
        self.assertNotEqual(r2.returncode, 0)

    def test_spki_senkoru_bozulursa_hata(self):
        # G3: build_update.py sabiti bozulur -> fail-closed
        bu = os.path.join(self.repo.dir, 'build_update.py')
        with open(bu, encoding='utf-8') as f:
            src = f.read()
        bad = src.replace('UPDATE_PUBKEY_SPKI_B64 = "', 'UPDATE_PUBKEY_SPKI_B64 = "A', 1)
        self.assertNotEqual(bad, src)
        with open(bu, 'w', encoding='utf-8', newline='') as f:
            f.write(bad)
        r = self.repo.run('--strict')
        self.assertNotEqual(r.returncode, 0, r.stdout)
        self.assertIn('SPKI senkronu', r.stdout)

    def test_spki_senkoru_self_update_bozulursa_hata(self):
        # G3: self-update.js sabiti bozulur -> fail-closed
        su = os.path.join(self.repo.dir, 'Roketatar Tema', 'self-update.js')
        with open(su, encoding='utf-8') as f:
            src = f.read()
        bad = re.sub(r"(RK_UPDATE_PUBKEY_SPKI\s*=\s*')[A-Za-z0-9+/=]+", r"\1AAAA", src, count=1)
        self.assertNotEqual(bad, src)
        with open(su, 'w', encoding='utf-8', newline='') as f:
            f.write(bad)
        r = self.repo.run('--strict')
        self.assertNotEqual(r.returncode, 0, r.stdout)
        self.assertIn('SPKI senkronu', r.stdout)


if __name__ == '__main__':
    unittest.main()
