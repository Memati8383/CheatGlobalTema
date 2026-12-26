import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { createUpdateStore } = require('../update-store.cjs');

const sha = (v) =>
    createHash('sha256')
        .update(Buffer.isBuffer(v) ? v : Buffer.from(String(v)))
        .digest('hex');

function makeDeps(files, initialStore = {}) {
    const state = { store: { ...initialStore }, setCalls: 0 };
    const get = (name) => (name in files ? files[name] : null);
    const deps = {
        storage: {
            get: async (k) => (k in state.store ? { [k]: state.store[k] } : {}),
            set: async (o) => {
                state.setCalls++;
                Object.assign(state.store, o);
            }
        },
        fetchText: async (url) => get(url.split('/').pop()),
        fetchBuf: async (url) => get(url.split('/').pop()),
        verify: async () => true,
        sha256Hex: async (buf) => sha(Buffer.from(buf)),
        now: () => 1000
    };
    return { deps, state };
}

function validFiles(version = '2.0.0', tamper = false) {
    const crx = Buffer.from('CRX-BYTES');
    const fileContent = 'console.log(1)';
    return {
        'crx.sha256': sha(crx) + '\n',
        'crx.sha256.sig': 'sig',
        'c.crx': crx,
        'build_manifest.json': JSON.stringify({
            alg: 'sha256',
            files: { 'a.js': sha(fileContent) },
            version
        }),
        'build_manifest.json.sig': 'sig',
        'a.js': tamper ? 'console.log(1)//tampered' : fileContent
    };
}

test('bozuk hash: staging silinir, verified degismez, set cagrisi 0', async () => {
    const verified = { version: '1.0.0', crx_sha256: 'a'.repeat(64), ts: 1 };
    const { deps, state } = makeDeps(validFiles('2.0.0', true), { rk_update_verified: verified });
    const store = createUpdateStore(deps);

    const r = await store.stage('https://example.test/ext/', 'c.crx');
    assert.equal(r.ok, false);
    assert.equal(store.getStaging(), null);

    const c = await store.commit();
    assert.equal(c, null);
    assert.equal(state.setCalls, 0);
    assert.deepEqual(state.store.rk_update_verified, verified);
});

test('gecen tur: verified + prev tek set ile yazilir', async () => {
    const { deps, state } = makeDeps(validFiles('2.0.0'));
    const store = createUpdateStore(deps);

    const r = await store.stage('https://example.test/ext/', 'c.crx');
    assert.equal(r.ok, true);
    assert.equal(r.version, '2.0.0');

    const committed = await store.commit();
    assert.equal(committed.version, '2.0.0');
    assert.equal(state.setCalls, 1);
    assert.equal(state.store.rk_update_verified.version, '2.0.0');
    assert.equal(state.store.rk_update_verified_prev, null);
});

test('prev tek nesil: ikinci commit onceki verified i prev e koyar', async () => {
    const v1 = { version: '1.0.0', crx_sha256: 'a'.repeat(64), ts: 1 };
    const { deps, state } = makeDeps(validFiles('2.0.0'), { rk_update_verified: v1 });
    const store = createUpdateStore(deps);
    await store.stage('https://example.test/ext/', 'c.crx');
    await store.commit();

    assert.ok(state.store.rk_update_verified_prev);
    assert.equal(state.store.rk_update_verified_prev.version, '1.0.0');
    assert.equal(Array.isArray(state.store.rk_update_verified_prev), false);
});

test('yarida hata: pointer donmez', async () => {
    const files = validFiles('2.0.0');
    delete files['a.js']; // indirme/hash adiminda patlar
    const { deps, state } = makeDeps(files);
    const store = createUpdateStore(deps);

    const r = await store.stage('https://example.test/ext/', 'c.crx');
    assert.equal(r.ok, false);
    assert.equal(store.getStaging(), null);
    assert.equal(await store.commit(), null);
    assert.equal(state.setCalls, 0);
    assert.equal('rk_update_verified' in state.store, false);
});

test('rollback acik cagriyla prev e doner', async () => {
    const v1 = { version: '1.0.0', crx_sha256: 'a'.repeat(64), ts: 1 };
    const { deps, state } = makeDeps(validFiles('2.0.0'), { rk_update_verified: v1 });
    const store = createUpdateStore(deps);
    await store.stage('https://example.test/ext/', 'c.crx');
    await store.commit();
    assert.equal(state.store.rk_update_verified.version, '2.0.0');

    const back = await store.rollback();
    assert.equal(back.version, '1.0.0');
    assert.equal(state.store.rk_update_verified.version, '1.0.0');
});

test('downgrade kilidi: ayni/dusuk surum atlanir, yuksek surum devam eder', () => {
    const src = readFileSync(new URL('../Roketatar Tema/self-update.js', import.meta.url), 'utf8');
    const sandbox = {
        chrome: {
            runtime: { getManifest: () => ({ version: '1.0.0' }) },
            storage: { local: { get: async () => ({}), set: () => {}, remove: async () => {} } },
            tabs: { query: async () => [] },
            alarms: { create: () => {}, onAlarm: { addListener: () => {} } }
        },
        fetch: async () => ({ ok: false }),
        setTimeout,
        clearTimeout,
        console,
        atob: globalThis.atob,
        TextEncoder,
        self: {}
    };
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox);
    const should = sandbox.self.__rkTestExports.rkShouldUpdate;

    assert.equal(should('1.0.0', '1.0.0'), false); // aynı sürüm → atla
    assert.equal(should('0.9.9', '1.0.0'), false); // düşük sürüm → atla
    assert.equal(should('1.0.1', '1.0.0'), true); // yüksek sürüm → devam
    assert.equal(should('2.0.0-beta', '1.0.0'), true);
});

test('iki ardisik rollback baslangic durumuna doner (takas)', async () => {
    const v1 = { version: '1.0.0', crx_sha256: 'a'.repeat(64), ts: 1 };
    const { deps, state } = makeDeps(validFiles('2.0.0'), { rk_update_verified: v1 });
    const store = createUpdateStore(deps);
    await store.stage('https://example.test/ext/', 'c.crx');
    await store.commit(); // verified=2.0.0, prev=1.0.0

    const a = await store.rollback();
    assert.equal(a.version, '1.0.0');
    assert.equal(state.store.rk_update_verified.version, '1.0.0');
    assert.equal(state.store.rk_update_verified_prev.version, '2.0.0');

    const b = await store.rollback();
    assert.equal(b.version, '2.0.0');
    assert.equal(state.store.rk_update_verified.version, '2.0.0');
    assert.equal(state.store.rk_update_verified_prev.version, '1.0.0');
    assert.notEqual(state.store.rk_update_verified.version, '1.0.0');
});
