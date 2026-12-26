import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createUpdateStore, K_PROBE, FULL_SCAN_MAX_MS } = require('../update-store.cjs');

const NOW = 1_000_000_000;

function makeProbeDeps({ probeRecord, probeResponse }) {
    const state = { store: { ...(probeRecord ? { [K_PROBE]: probeRecord } : {}) } };
    const calls = { requests: 0, bytes: 0 };
    const deps = {
        storage: {
            get: async (k) => (k in state.store ? { [k]: state.store[k] } : {}),
            set: async (o) => {
                Object.assign(state.store, o);
            }
        },
        fetchText: async () => null,
        fetchBuf: async () => null,
        verify: async () => true,
        sha256Hex: async () => '0'.repeat(64),
        now: () => NOW,
        fetchConditional: async (url, etag) => {
            calls.requests++;
            const r = typeof probeResponse === 'function' ? probeResponse(url, etag) : probeResponse;
            calls.bytes += r && typeof r.body === 'string' ? r.body.length : 0;
            return r;
        }
    };
    return { deps, state, calls };
}

const freshProbe = () => ({ etag: '"e1"', version: '1.0.0', fullTs: NOW - 1000, checkedTs: NOW - 1000 });

test('sürüm eşit: 1 istek, indirilen bayt < 2 KB, needFull false', async () => {
    const manifest = JSON.stringify({ manifest_version: 3, version: '1.0.0', description: 'x'.repeat(200) });
    const { deps, calls } = makeProbeDeps({
        probeRecord: freshProbe(),
        probeResponse: { status: 200, ok: true, body: manifest, etag: '"e2"' }
    });
    const store = createUpdateStore(deps);
    const r = await store.probe('https://example.test/ext/', '1.0.0');

    assert.equal(r.needFull, false);
    assert.equal(r.reason, 'version-equal');
    assert.equal(calls.requests, 1);
    assert.ok(calls.bytes < 2048, 'indirilen bayt: ' + calls.bytes);
    const rec = await store.readProbe();
    assert.equal(rec.etag, '"e2"');
});

test('304: 1 istek, 0 bayt, needFull false', async () => {
    const { deps, calls } = makeProbeDeps({
        probeRecord: freshProbe(),
        probeResponse: { status: 304, ok: false, body: null, etag: '"e1"' }
    });
    const store = createUpdateStore(deps);
    const r = await store.probe('https://example.test/ext/', '1.0.0');

    assert.equal(r.needFull, false);
    assert.equal(r.reason, '304');
    assert.equal(calls.requests, 1);
    assert.equal(calls.bytes, 0);
});

test('sürüm değişti: tam tarama gerekli, 1 istek', async () => {
    const { deps, calls } = makeProbeDeps({
        probeRecord: freshProbe(),
        probeResponse: { status: 200, ok: true, body: JSON.stringify({ version: '1.0.1' }), etag: '"e2"' }
    });
    const store = createUpdateStore(deps);
    const r = await store.probe('https://example.test/ext/', '1.0.0');

    assert.equal(r.needFull, true);
    assert.equal(r.reason, 'version-changed');
    assert.equal(calls.requests, 1);
});

test('12 saat dolduysa zorunlu tam tarama, istek yok', async () => {
    const stale = { etag: '"e1"', version: '1.0.0', fullTs: NOW - FULL_SCAN_MAX_MS - 1 };
    const { deps, calls } = makeProbeDeps({ probeRecord: stale, probeResponse: { status: 304 } });
    const store = createUpdateStore(deps);
    const r = await store.probe('https://example.test/ext/', '1.0.0');

    assert.equal(r.needFull, true);
    assert.equal(r.reason, 'full-12h');
    assert.equal(calls.requests, 0);
});

test('markScanned: fullTs + hash + sürüm kaydı yazılır', async () => {
    const { deps, state } = makeProbeDeps({ probeRecord: freshProbe(), probeResponse: { status: 304 } });
    const store = createUpdateStore(deps);
    await store.markScanned('1.0.1', 'a'.repeat(64));

    assert.equal(state.store[K_PROBE].fullTs, NOW);
    assert.equal(state.store[K_PROBE].version, '1.0.1');
    assert.equal(state.store[K_PROBE].crx_sha256, 'a'.repeat(64));
});

test('geçersiz JSON gövdesi: parse hatası uyarılır, tam tarama gerekir', async () => {
    const { deps } = makeProbeDeps({
        probeRecord: freshProbe(),
        probeResponse: { status: 200, ok: true, body: 'not-json{', etag: '"e2"' }
    });
    const store = createUpdateStore(deps);
    const r = await store.probe('https://example.test/ext/', '1.0.0');

    assert.equal(r.needFull, true);
    assert.equal(r.reason, 'version-changed');
});

test('koşullu istek adaptörü yoksa tam tarama', async () => {
    const { deps } = makeProbeDeps({ probeRecord: freshProbe(), probeResponse: { status: 304 } });
    delete deps.fetchConditional;
    const store = createUpdateStore(deps);
    const r = await store.probe('https://example.test/ext/', '1.0.0');

    assert.equal(r.needFull, true);
    assert.equal(r.reason, 'no-conditional-adapter');
});
