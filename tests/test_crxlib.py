import unittest

import crxlib


class CrxlibTests(unittest.TestCase):
    def test_bozuk_magic_ayni_hata(self):
        for fn in (crxlib.crx_zip_offset,):
            with self.assertRaises(ValueError) as cm:
                fn(b'NOPE' + b'\x00' * 20)
            self.assertIn('Cr24', str(cm.exception))

    def test_kesik_baslik_ayni_hata(self):
        with self.assertRaises(ValueError):
            crxlib.crx_zip_offset(b'Cr24\x03\x00\x00\x00')
        with self.assertRaises(ValueError):
            crxlib.crx_zip_offset(b'Cr24\x02\x00\x00\x00\x00')

    def test_bilinmeyen_surum(self):
        with self.assertRaises(ValueError) as cm:
            crxlib.crx_zip_offset(b'Cr24\x09\x00\x00\x00' + b'\x00' * 8)
        self.assertIn('bilinmeyen CRX', str(cm.exception))

    def test_build_ayni_kutuphaneyi_kullanir(self):
        import build_update
        self.assertIs(build_update.crx_entries, crxlib.crx_entries)
        self.assertIs(build_update.crx_manifest_version, crxlib.crx_manifest_version)
        self.assertIs(build_update.canonical_bytes, crxlib.canonical_bytes)
        self.assertIs(build_update.sha256_file, crxlib.sha256_file)
        self.assertIs(build_update.is_pack_excluded, crxlib.is_pack_excluded)

    def test_chrome_metadata_haric(self):
        # Chrome unpacked eklenti yuklerken _metadata/ uretir; CRX'e girmez, dizin taramasindan da dusmeli.
        self.assertTrue(crxlib.is_pack_excluded('_metadata/generated_indexed_rulesets/_ruleset1'))
        self.assertTrue(crxlib.is_pack_excluded('_metadata\\generated_indexed_rulesets\\_ruleset1'))
        self.assertFalse(crxlib.is_pack_excluded('css/theme-01-palettes.css'))

    def test_verify_kaynak_kopya_tasimaz(self):
        with open('verify.py', encoding='utf-8') as f:
            src = f.read()
        self.assertIn('from crxlib import', src)
        self.assertNotIn('def crx_entries', src)
        self.assertNotIn('def crx_zip_offset', src)
        self.assertNotIn('def sha256_file', src)


if __name__ == '__main__':
    unittest.main()
