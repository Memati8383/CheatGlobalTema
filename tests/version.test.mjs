import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// self-update.js'i tarayıcı global'i olmadan yükle: chrome yoksa modül patlamamalı.
const src = readFileSync(new URL('../Roketatar Tema/self-update.js', import.meta.url), 'utf8');
const sandbox = {
    chrome: {
        runtime: { getManifest: () => ({ version: '1.0.0' }) },
        storage: { local: { get: async () => ({}), set: () => {}, remove: async () => {} } },
        tabs: { query: async () => [] },
        alarms: { create: () => {}, onAlarm: { addListener: () => {} } },
        notifications: { onClicked: { addListener: () => {} } }
    },
    fetch: async () => ({ ok: false }),
    setTimeout,
    clearTimeout,
    console,
    self: {},
    atob: globalThis.atob,
    btoa: globalThis.btoa,
    TextEncoder
};
vm.createContext(sandbox);
vm.runInContext(src, sandbox);

test('rkCmpVer sürüm karşılaştırması', () => {
    const cmp = sandbox.rkCmpVer;
    assert.equal(cmp('1.2.3', '1.2.3'), 0);
    assert.equal(cmp('1.2.4', '1.2.3'), 1);
    assert.equal(cmp('1.2.2', '1.2.3'), -1);
    assert.equal(cmp('2.0.0', '1.99.99'), 1);
    assert.equal(cmp('1.10.0', '1.9.9'), 1);
});

test('rkCmpVer semver: prerelease < release < 4 segman < minor < major', () => {
    const cmp = sandbox.rkCmpVer;
    const chain = ['5.11.35-beta', '5.11.35', '5.11.35.1', '5.11.36', '6.0.0'];
    for (let i = 0; i < chain.length; i++) {
        for (let j = 0; j < chain.length; j++) {
            const got = cmp(chain[i], chain[j]);
            const want = i === j ? 0 : i < j ? -1 : 1;
            assert.equal(got, want, `${chain[i]} vs ${chain[j]}`);
        }
    }
});

test('rkCmpVer 4+ segment ve eksik segment 0 sayilir', () => {
    const cmp = sandbox.rkCmpVer;
    assert.equal(cmp('1.2.3.4.5', '1.2.3.4.5'), 0);
    assert.equal(cmp('1.2', '1.2.0.0'), 0);
    assert.equal(cmp('1.2.0.0.1', '1.2'), 1);
    assert.equal(cmp('10.0.0', '9.99.99'), 1);
});

test('rkCmpVer prerelease: numerik < alfanumerik, sayisal karsilastirma', () => {
    const cmp = sandbox.rkCmpVer;
    assert.equal(cmp('1.0.0-alpha', '1.0.0-beta'), -1);
    assert.equal(cmp('1.0.0-1', '1.0.0-alpha'), -1);
    assert.equal(cmp('1.0.0-alpha.10', '1.0.0-alpha.9'), 1);
    assert.equal(cmp('1.0.0-alpha.1', '1.0.0-alpha'), 1);
});

test('rkCmpVer bozuk girdi throw eder', () => {
    const cmp = sandbox.rkCmpVer;
    assert.throws(() => cmp('1.x.3', '1.0.0'));
    assert.throws(() => cmp('', '1.0.0'));
    assert.throws(() => cmp('1.0.0-', '1.0.0'));
    assert.throws(() => cmp('1..0', '1.0.0'));
});

test('downgrade kilidi: rkShouldUpdate esit/dusuk surumde false', () => {
    const should = sandbox.self.__rkTestExports?.rkShouldUpdate;
    assert.equal(typeof should, 'function');
    assert.equal(should('1.2.3', '1.2.3'), false);
    assert.equal(should('1.2.2', '1.2.3'), false);
    assert.equal(should('1.2.4', '1.2.3'), true);
});
