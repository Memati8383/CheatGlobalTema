import test from 'node:test';
import { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

// G4b karakterizasyonu (notify alt sistemi) — taşıma ÖNCESİ yeşil olmalı, taşımada DEĞİŞMEZ.
const dom = new JSDOM('<!DOCTYPE html><body></body>', {
    url: 'https://cheatglobal.com/',
    runScripts: 'outside-only',
    pretendToBeVisual: true
});
dom.window.eval(readFileSync('Roketatar Tema/lib/theme-pure.js', 'utf8'));
dom.window.eval(readFileSync('Roketatar Tema/lib/theme-notify.js', 'utf8'));
dom.window.eval(readFileSync('Roketatar Tema/soft-theme.js', 'utf8'));
const T = dom.window.__rkTestExports || {};

test('notify golden: varsayılan ayar anlık görüntüsü', () => {
    assert.equal(typeof T.vxAdminSettings, 'function');
    assert.deepEqual(JSON.parse(JSON.stringify(T.vxAdminSettings())), {
        enabled: true,
        adminOnly: false,
        offline: false,
        sound: true,
        newThread: true,
        newMessage: true
    });
    assert.equal(T.vxIsAdminNotifyEnabled(), true);
});

test('notify golden: localStorage anahtarları ayarı sürer', () => {
    const ls = dom.window.localStorage;
    ls.setItem('roketatar-admin-notify-scope-v1', 'admin');
    ls.setItem('roketatar-admin-notify-offline-v1', '1');
    ls.setItem('roketatar-admin-notify-sound-v1', '0');
    ls.setItem('roketatar-newthread-notify-enabled-v1', '0');
    ls.setItem('roketatar-admin-notify-offline-v1', '1');
    const s = T.vxAdminSettings();
    assert.equal(s.adminOnly, true);
    assert.equal(s.offline, true);
    assert.equal(s.sound, false);
    assert.equal(s.newThread, false);
    assert.equal(s.newMessage, true);
    ls.clear();
});

test('notify golden: izin durumu (jsdom: Notification yok) nesne şekli', () => {
    const p = T.vxNotifyPermState();
    assert.deepEqual(JSON.parse(JSON.stringify(p)), {
        text: 'Tarayıcı desteklemiyor',
        label: 'destek yok',
        ok: false,
        canAsk: false
    });
});

test('notify golden: popover yokken kapatma sessiz', () => {
    assert.doesNotThrow(() => T.vxCloseNotifyPopover());
});

after(() => dom.window.close());
