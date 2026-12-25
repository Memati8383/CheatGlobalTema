import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _tree(tmp):
    os.makedirs(os.path.join(tmp, 'Roketatar Tema'))
    os.makedirs(os.path.join(tmp, 'Roketatar Discord'))
    for name in ('tema', 'discord'):
        d = 'Roketatar Tema' if name == 'tema' else 'Roketatar Discord'
        with open(os.path.join(tmp, d, 'manifest.json'), 'w', encoding='utf-8') as f:
            json.dump({'manifest_version': 3, 'version': '1.0.5', 'name': name}, f)
    for fn in ('build_update.py', 'crxlib.py'):
        shutil.copy2(os.path.join(ROOT, fn), os.path.join(tmp, fn))


def _run(tmp, *args):
    env = dict(os.environ)
    env.pop('KEYS_DIR', None)
    env['SIBLING_REPO'] = os.path.join(tmp, 'sibling')
    os.makedirs(env['SIBLING_REPO'], exist_ok=True)
    return subprocess.run([sys.executable, os.path.join(tmp, 'build_update.py'), *args],
                          cwd=tmp, capture_output=True, text=True, env=env)


def _ver(tmp, d):
    with open(os.path.join(tmp, d, 'manifest.json'), encoding='utf-8') as f:
        return json.load(f)['version']


class BumpTargetTests(unittest.TestCase):
    def test_tema_hedefi_discord_manifestine_dokunmaz(self):
        tmp = tempfile.mkdtemp(prefix='rkbump-')
        try:
            _tree(tmp)
            r = _run(tmp, '--bump', 'tema')
            # KEYS_DIR yok: pack asamasinda durur; bump oncesi tamamlanmis olmali.
            self.assertNotEqual(r.returncode, 0)
            self.assertEqual(_ver(tmp, 'Roketatar Tema'), '1.0.6')
            self.assertEqual(_ver(tmp, 'Roketatar Discord'), '1.0.5')
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_all_hedefi_ikisini_de_artirir(self):
        tmp = tempfile.mkdtemp(prefix='rkbump-')
        try:
            _tree(tmp)
            r = _run(tmp, '--bump', 'minor', 'all')
            self.assertNotEqual(r.returncode, 0)
            self.assertEqual(_ver(tmp, 'Roketatar Tema'), '1.1.0')
            self.assertEqual(_ver(tmp, 'Roketatar Discord'), '1.1.0')
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_gecersiz_arguman_hata(self):
        tmp = tempfile.mkdtemp(prefix='rkbump-')
        try:
            _tree(tmp)
            r = _run(tmp, '--bump', 'banana')
            self.assertNotEqual(r.returncode, 0)
            self.assertIn('gecersiz arguman', r.stderr + r.stdout)
            self.assertEqual(_ver(tmp, 'Roketatar Tema'), '1.0.5')
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    unittest.main()
