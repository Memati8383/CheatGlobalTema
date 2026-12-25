import hashlib
import os
import shutil
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Aynı CRX iki yerde takip edilir:
#   <kök>/<Ad>.crx            -> release.yml yükler (dizin adı + .crx)
#   <kök>/crx/<slug>.crx      -> kardeş repo crx/ aynası (update_url codebase)
# İkisi de aynı paket; biri bozulursa sessiz ıraksama oluşur.
PARITY = [
    ('Roketatar Tema.crx', 'crx/roketatar-tema.crx'),
    ('Roketatar Discord.crx', 'crx/roketatar-discord.crx'),
]


def _sha(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def parity_problems(root):
    out = []
    for a, b in PARITY:
        pa = os.path.join(root, *a.split('/'))
        pb = os.path.join(root, *b.split('/'))
        if not os.path.isfile(pa):
            out.append('eksik: ' + a)
        elif not os.path.isfile(pb):
            out.append('eksik: ' + b)
        elif _sha(pa) != _sha(pb):
            out.append('CRX paritesi bozuk: %s != %s' % (a, b))
    return out


class CrxParityTests(unittest.TestCase):
    def test_kopyalar_ayni(self):
        self.assertEqual(parity_problems(ROOT), [])

    def test_kopya_bozulunca_yakalanir(self):
        tmp = tempfile.mkdtemp(prefix='rkcrxparity-')
        try:
            for rel in ('Roketatar Tema.crx', 'Roketatar Discord.crx',
                        'crx/roketatar-tema.crx', 'crx/roketatar-discord.crx'):
                src = os.path.join(ROOT, *rel.split('/'))
                dst = os.path.join(tmp, *rel.split('/'))
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                shutil.copy2(src, dst)
            # bir kopyanın son baytını boz
            p = os.path.join(tmp, 'crx', 'roketatar-tema.crx')
            with open(p, 'ab') as f:
                f.write(b'\x00')
            problems = parity_problems(tmp)
            self.assertEqual(len(problems), 1, problems)
            self.assertIn('CRX paritesi bozuk', problems[0])
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    unittest.main()
