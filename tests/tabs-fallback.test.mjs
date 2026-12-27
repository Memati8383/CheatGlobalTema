import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function makeSandbox(queryImpl) {
    const sandbox = {
        chrome: {
            runtime: { getManifest: () => ({ version: '1.0.0' }), reload: () => {} },
            storage: { local: { get: async () => ({}), set: async () => {}, remove: async () => {} } },
            tabs: { query: queryImpl, sendMessage: () => {}, reload: () => {} },
            alarms: { create: () => {}, onAlarm: { addListener: () => {} } }
        },
        fetch: async () => ({ ok: false, status: 0, text: async () => '' }),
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
    sandbox.RKUpdateStore = sandbox.self.RKUpdateStore;
    vm.runInContext(readFileSync(new URL('../Roketatar Tema/self-update.js', import.meta.url), 'utf8'), sandbox);
    return sandbox;
}

test('tabs.query url filtresi boş -> tüm sekmeler host eşleşmesiyle süzülür', async () => {
    const all = [
        { id: 1, url: 'https://cheatglobal.com/threads/x.1/' },
        { id: 2, url: 'https://evil.example/' },
        { id: 3, url: 'https://sub.cheatglobal.com/y' },
        { id: 4, url: '' }
    ];
    const sandbox = makeSandbox(async (q) => (q && q.url ? [] : all));
    const tabs = await sandbox.rkQueryForumTabs();
    assert.deepEqual(
        tabs.map((t) => t.id),
        [1, 3]
    );
});

test('tabs.query url filtresi doluysa doğrudan onu kullanır', async () => {
    const filtered = [{ id: 9, url: 'https://cheatglobal.com/' }];
    let calls = 0;
    const sandbox = makeSandbox(async (q) => {
        calls++;
        return q && q.url ? filtered : [];
    });
    const tabs = await sandbox.rkQueryForumTabs();
    assert.deepEqual(
        tabs.map((t) => t.id),
        [9]
    );
    assert.equal(calls, 1);
});
