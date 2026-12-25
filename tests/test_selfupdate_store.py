import json
import os
import subprocess
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SU_DIRS = ['Roketatar Tema', 'Roketatar Discord']

NODE_SCRIPT = r'''
const fs = require('node:fs');
const vm = require('node:vm');

function load(storePath, suPath) {
  const sandbox = {
    console, atob: globalThis.atob, btoa: globalThis.btoa, TextEncoder,
    setTimeout, clearTimeout,
    chrome: {
      runtime: { getManifest: () => ({ version: '1.0.0' }), reload: () => {},
                 onInstalled: { addListener() {} }, onStartup: { addListener() {} } },
      storage: { local: { get: async () => ({}), set: async () => {}, remove: async () => {} } },
      tabs: { query: async () => [], sendMessage() {}, reload() {} },
      alarms: { create() {}, onAlarm: { addListener() {} } },
    },
    fetch: async () => ({ ok: false }),
    crypto: { subtle: { importKey: async () => 1, verify: async () => false, digest: async () => new ArrayBuffer(32) } },
    self: {},
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(storePath, 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(suPath, 'utf8'), sandbox);
  return Object.keys(sandbox.self.__rkTestExports || {}).sort();
}

const [storePath, suPath] = process.argv.slice(2);
process.stdout.write(JSON.stringify(load(storePath, suPath)));
'''

EXPECTED_NAMES = {
    'rkCmpVer', 'rkParseVer', 'rkShouldUpdate', 'rkStageUpdate', 'rkCommitVerified',
    'rkStartupState', 'rkClearStaging', 'rkRollback', 'rkGetStore', 'rkVerifyManifest',
    'rkSha256Hex',
}


def exported_names(ext_dir):
    # .cjs: kok package.json "type": "module" altinda CommonJS surucu (require icin)
    driver = os.path.join(ROOT, 'tests', '_su_names.cjs')
    with open(driver, 'w', encoding='utf-8') as f:
        f.write(NODE_SCRIPT)
    try:
        proc = subprocess.run(
            ['node', driver, os.path.join(ROOT, ext_dir, 'update-store.js'),
             os.path.join(ROOT, ext_dir, 'self-update.js')],
            capture_output=True, text=True, encoding='utf-8', errors='replace', cwd=ROOT,
        )
    finally:
        try:
            os.remove(driver)
        except OSError:
            pass
    if proc.returncode != 0:
        raise AssertionError('node düştü: ' + proc.stderr[-2000:])
    return set(json.loads(proc.stdout.strip()))


class SelfUpdateExportContractTests(unittest.TestCase):
    """Mantık testleri update-store.js'te (tests/store.test.mjs); burada yalnız isim sözleşmesi."""

    def test_tema_export_isimleri(self):
        self.assertTrue(EXPECTED_NAMES.issubset(exported_names('Roketatar Tema')))

    def test_discord_export_isimleri(self):
        self.assertTrue(EXPECTED_NAMES.issubset(exported_names('Roketatar Discord')))

    def test_store_modulu_yuklenir(self):
        self.assertTrue(exported_names('Roketatar Discord'))


if __name__ == '__main__':
    unittest.main()
