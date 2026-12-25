import base64
import hashlib
import io
import json
import os
import struct
import sys
import tempfile
import unittest
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import build_update as bu  # noqa: E402

from cryptography.hazmat.primitives import serialization  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import ed25519  # noqa: E402


def _make_crx(version, crx_ver=3):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('manifest.json', json.dumps({'manifest_version': 3, 'version': version}))
    zip_bytes = buf.getvalue()
    if crx_ver == 3:
        proto = b'\x00' * 12  # sahte CrxFileHeader
        return b'Cr24' + struct.pack('<II', 3, len(proto)) + proto + zip_bytes
    pub = os.urandom(16)
    sig = os.urandom(24)
    return b'Cr24' + struct.pack('<I', 2) + struct.pack('<II', len(pub), len(sig)) + pub + sig + zip_bytes


class CanonicalTests(unittest.TestCase):
    def test_canonical_bytes_sirali_ve_bosluksuz(self):
        a = bu.canonical_bytes({'b': 1, 'a': {'z': 2, 'y': 3}})
        self.assertEqual(a, b'{"a":{"y":3,"z":2},"b":1}')
        self.assertFalse(a.endswith(b'\n'))

    def test_canonical_bytes_deterministik(self):
        obj = {'alg': 'sha256', 'files': {'x.css': 'ab' * 32, 'a.js': 'cd' * 32}, 'version': '1.0.0'}
        self.assertEqual(bu.canonical_bytes(obj), bu.canonical_bytes(dict(obj)))

    def test_canonical_utf8_kaçışsız(self):
        out = bu.canonical_bytes({'not': 'Türkçe ş'})
        self.assertIn('Türkçe ş'.encode('utf-8'), out)


class ReferencedFilesTests(unittest.TestCase):
    def test_referans_listesi_toplanir_sirali(self):
        man = {
            'icons': {'16': 'icon16.png', '128': 'icon128.png'},
            'content_scripts': [{'css': ['a.css', 'b.css'], 'js': ['x.js']}],
            'background': {'service_worker': 'background.js'},
            'action': {'default_popup': 'popup.html', 'default_icon': {'16': 'i16.png'}},
        }
        got = bu.manifest_referenced_files(man)
        self.assertEqual(got, sorted(got))
        self.assertEqual(set(got), {'icon16.png', 'icon128.png', 'a.css', 'b.css', 'x.js',
                                    'background.js', 'popup.html', 'i16.png'})

    def test_url_referanslari_haric(self):
        man = {'icons': {'16': 'https://example.com/i.png'}, 'background': {'service_worker': 'bg.js'}}
        self.assertEqual(bu.manifest_referenced_files(man), ['bg.js'])

    def test_build_manifest_hash_ve_surum(self):
        with tempfile.TemporaryDirectory() as d:
            with open(os.path.join(d, 'bg.js'), 'w', encoding='utf-8') as f:
                f.write('console.log(1)')
            with open(os.path.join(d, 'manifest.json'), 'w', encoding='utf-8') as f:
                json.dump({'manifest_version': 3, 'version': '4.5.6',
                           'background': {'service_worker': 'bg.js'}}, f)
            bm = bu.build_manifest(d)
            self.assertEqual(bm['alg'], 'sha256')
            self.assertEqual(bm['version'], '4.5.6')
            with open(os.path.join(d, 'bg.js'), 'rb') as f:
                expect = hashlib.sha256(f.read()).hexdigest()
            self.assertEqual(bm['files']['bg.js'], expect)

    def test_eksik_referans_systemexit(self):
        with tempfile.TemporaryDirectory() as d:
            with open(os.path.join(d, 'manifest.json'), 'w', encoding='utf-8') as f:
                json.dump({'manifest_version': 3, 'version': '1.0.0',
                           'background': {'service_worker': 'yok.js'}}, f)
            with self.assertRaises(SystemExit):
                bu.build_manifest(d)


class SignatureTests(unittest.TestCase):
    def test_imza_uret_ve_dogrula(self):
        priv = ed25519.Ed25519PrivateKey.generate()
        pub = priv.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        raw = b'{"hello":"world"}'
        sig = base64.b64encode(priv.sign(raw))
        with tempfile.TemporaryDirectory() as d:
            sp = os.path.join(d, 'x.sig')
            with open(sp, 'wb') as f:
                f.write(sig)
            ok, why = bu.verify_sig_bytes(pub, raw, sp)
            self.assertTrue(ok, why)

    def test_bozuk_imza_reddedilir(self):
        priv = ed25519.Ed25519PrivateKey.generate()
        pub = priv.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        raw = b'{"hello":"world"}'
        sig = bytearray(priv.sign(raw))
        sig[0] ^= 0xFF
        with tempfile.TemporaryDirectory() as d:
            sp = os.path.join(d, 'x.sig')
            with open(sp, 'wb') as f:
                f.write(base64.b64encode(bytes(sig)))
            ok, why = bu.verify_sig_bytes(pub, raw, sp)
            self.assertFalse(ok)
            self.assertEqual(why, 'İMZA GEÇERSİZ')

    def test_yanlis_anahtar_reddedilir(self):
        priv = ed25519.Ed25519PrivateKey.generate()
        other = ed25519.Ed25519PrivateKey.generate().public_key()
        pub = other.public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        raw = b'payload'
        with tempfile.TemporaryDirectory() as d:
            sp = os.path.join(d, 'x.sig')
            with open(sp, 'wb') as f:
                f.write(base64.b64encode(priv.sign(raw)))
            ok, why = bu.verify_sig_bytes(pub, raw, sp)
            self.assertFalse(ok)
            self.assertEqual(why, 'İMZA GEÇERSİZ')

    def test_sonda_bosluk_eklenen_imza_gecersiz(self):
        priv = ed25519.Ed25519PrivateKey.generate()
        pub = priv.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        raw = b'{"version":"1.0.0"}'
        with tempfile.TemporaryDirectory() as d:
            sp = os.path.join(d, 'x.sig')
            with open(sp, 'wb') as f:
                f.write(base64.b64encode(priv.sign(raw)))
            ok, why = bu.verify_sig_bytes(pub, raw + b'\n', sp)
            self.assertFalse(ok)
            self.assertEqual(why, 'İMZA GEÇERSİZ')

    def test_ham_64_bayt_imza_kabul_edilir(self):
        priv = ed25519.Ed25519PrivateKey.generate()
        pub = priv.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        raw = b'raw-bytes'
        with tempfile.TemporaryDirectory() as d:
            sp = os.path.join(d, 'x.sig')
            with open(sp, 'wb') as f:
                f.write(priv.sign(raw))
            ok, why = bu.verify_sig_bytes(pub, raw, sp)
            self.assertTrue(ok, why)

    def test_eksik_imza_dosyasi(self):
        pub = b'\x00' * 32
        ok, why = bu.verify_sig_bytes(pub, b'x', '/tmp/olmayan-imza.sig')
        self.assertFalse(ok)
        self.assertEqual(why, 'yok')


class CrxHeaderTests(unittest.TestCase):
    def test_crx3_surum(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, 'a.crx')
            with open(p, 'wb') as f:
                f.write(_make_crx('5.11.35', 3))
            self.assertEqual(bu.crx_manifest_version(p), '5.11.35')

    def test_crx2_surum(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, 'b.crx')
            with open(p, 'wb') as f:
                f.write(_make_crx('3.3.33', 2))
            self.assertEqual(bu.crx_manifest_version(p), '3.3.33')

    def test_bozuk_magic(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, 'c.crx')
            with open(p, 'wb') as f:
                f.write(b'NOPE' + b'\x00' * 20)
            with self.assertRaises(ValueError):
                bu.crx_manifest_version(p)

    def test_bilinmeyen_surum(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, 'd.crx')
            with open(p, 'wb') as f:
                f.write(b'Cr24' + struct.pack('<I', 9) + b'\x00' * 8)
            with self.assertRaises(ValueError):
                bu.crx_manifest_version(p)


class KeyFileTests(unittest.TestCase):
    def test_pinli_pub_anahtar_32_bayt(self):
        with open(os.path.join(ROOT, 'keys', 'update_signing.pub'), 'rb') as f:
            raw = f.read()
        self.assertEqual(len(raw), 32)
        # SPKI sabitine karşılık gelmeli
        self.assertEqual(
            base64.b64encode(raw).decode(),
            'jieGbqXxDbGzNp4ViJqEMwueF5o4mXXrGNhP2ZBGCKI='
        )


class CheckTagTests(unittest.TestCase):
    @staticmethod
    def _manifest_version(ext):
        with open(os.path.join(ROOT, ext, 'manifest.json'), encoding='utf-8') as f:
            return bu.json.load(f)['version']

    def test_tema_dogru(self):
        self.assertEqual(bu.do_check_tag('tema-v' + self._manifest_version('Roketatar Tema')), 0)

    def test_discord_dogru(self):
        self.assertEqual(bu.do_check_tag('discord-v' + self._manifest_version('Roketatar Discord')), 0)

    def test_tema_yanlis_surum(self):
        tv = self._manifest_version('Roketatar Tema')
        self.assertNotEqual(bu.do_check_tag('tema-v' + tv + '.1'), 0)

    def test_oneksiz_tag(self):
        self.assertNotEqual(bu.do_check_tag('v5.11.35'), 0)
        self.assertNotEqual(bu.do_check_tag(''), 0)


if __name__ == '__main__':
    unittest.main()
