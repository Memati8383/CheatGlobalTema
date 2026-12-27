import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { createUpdateStore, transition, shouldReload, STATUS_APPLIED_NEEDS_RELOAD, STATUS_UP_TO_DATE, STATUS_REJECTED } = require('../update-store.cjs');

// --- durum makinesi: 'doğrulandı' != 'uygulandı' ---
test('transition: bozuk zincir REJECTED, yeni sürüm APPLIED_NEEDS_RELOAD, eşit UP_TO_DATE', () => {
    assert.equal(transition(false, 0), STATUS_REJECTED);
    assert.equal(transition(true, 1), STATUS_APPLIED_NEEDS_RELOAD);
    assert.equal(transition(true, 0), STATUS_UP_TO_DATE);
    assert.equal(transition(true, -1), STATUS_UP_TO_DATE);
});

test('shouldReload yalnız APPLIED_NEEDS_RELOAD için true', () => {
    assert.equal(shouldReload(STATUS_APPLIED_NEEDS_RELOAD), true);
    assert.equal(shouldReload(STATUS_UP_TO_DATE), false);
    assert.equal(shouldReload(STATUS_REJECTED), false);
    assert.equal(shouldReload('dogrulanamadi'), false);
});

// --- adaptör testi: hatasız zincirde reload, bozuk zincirde reload YOK ---
function makeSandbox({ stageResult }) {
    const calls = { reload: 0, set: 0 };
    const sandbox = {
        chrome: {
            runtime: {
                getManifest: () => ({ version: '1.0.0' }),
                reload: () => {
                    calls.reload++;
                }
            },
            storage: {
                local: {
                    get: async () => ({}),
                    set: async () => {
                        calls.set++;
                    },
                    remove: async () => {}
                }
            },
            tabs: { query: async () => [], sendMessage: () => {} },
            alarms: { create: () => {}, onAlarm: { addListener: () => {} } }
        },
        fetch: async () => ({ ok: false, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0) }),
        setTimeout: (fn) => {
            fn();
            return 0;
        },
        clearTimeout: () => {},
        console: { warn: () => {}, log: () => {} },
        atob: globalThis.atob,
        btoa: globalThis.btoa,
        TextEncoder,
        self: {}
    };
    vm.createContext(sandbox);
    vm.runInContext(readFileSync(new URL('../Roketatar Tema/update-store.js', import.meta.url), 'utf8'), sandbox);
    // self === globalThis olmadığı için store'u global'e de bağla ve adaptör sahtesiyle değiştir.
    const realStore = sandbox.self.RKUpdateStore;
    sandbox.RKUpdateStore = {
        ...realStore,
        createUpdateStore: () => ({
            stage: async () => stageResult,
            commit: async () => (stageResult.ok ? { version: stageResult.version } : null),
            clearStaging: () => {},
            rollback: async () => null
        })
    };
    vm.runInContext(readFileSync(new URL('../Roketatar Tema/self-update.js', import.meta.url), 'utf8'), sandbox);
    return { sandbox, calls };
}

test('adaptör: zincir kırık -> reload 0, durum REJECTED', async () => {
    const { sandbox, calls } = makeSandbox({ stageResult: { ok: false, error: 'hash uyuşmazlığı' } });
    await sandbox.rkCheckSelfUpdate('https://example.test/ext/manifest.json', 'c.crx');
    assert.equal(calls.reload, 0);
    assert.equal(sandbox.rkGetLastStatus(), 'REJECTED');
});

test('adaptör: zincir doğrulandı + yeni sürüm -> reload 1, durum APPLIED_NEEDS_RELOAD', async () => {
    const { sandbox, calls } = makeSandbox({ stageResult: { ok: true, version: '1.0.1' } });
    await sandbox.rkCheckSelfUpdate('https://example.test/ext/manifest.json', 'c.crx');
    assert.equal(sandbox.rkGetLastStatus(), 'APPLIED_NEEDS_RELOAD');
    assert.equal(calls.reload, 1);
});

test('adaptör: doğrulandı ama sürüm eşit -> reload 0', async () => {
    const { sandbox, calls } = makeSandbox({ stageResult: { ok: true, version: '1.0.0' } });
    await sandbox.rkCheckSelfUpdate('https://example.test/ext/manifest.json', 'c.crx');
    assert.equal(calls.reload, 0);
});
