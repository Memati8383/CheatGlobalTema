import importlib.util
import os
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _load():
    spec = importlib.util.spec_from_file_location('gen_stats', os.path.join(ROOT, 'scripts', 'gen_stats.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class GenStatsTests(unittest.TestCase):
    def test_mevcut_stats_temiz(self):
        gs = _load()
        self.assertEqual(gs.check_all(gs.compute_stats()), [])

    def test_sayi_kayarsa_check_fail(self):
        gs = _load()
        stats = gs.compute_stats()
        stats['tests']['python'] += 1
        problems = gs.check_all(stats)
        self.assertTrue(problems, 'stats kayması yakalanmalı')
        self.assertTrue(any('doküman güncel değil' in p or 'stats.json' in p for p in problems))


if __name__ == '__main__':
    unittest.main()
