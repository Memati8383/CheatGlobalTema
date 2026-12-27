import test from 'node:test';
import { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

// Spotlight (Ctrl+K) arama sonuçları: kullanıcı girdisi DOM'a metin olarak düşmeli.
// Kaçış enjeksiyon anında (vxEsc) yapılır; saklama anında değil.
const dom = new JSDOM('<!DOCTYPE html><body></body>', {
    url: 'https://cheatglobal.com/',
    runScripts: 'outside-only',
    pretendToBeVisual: true
});
try {
    dom.window.eval(readFileSync('Roketatar Tema/soft-theme.js', 'utf8'));
} catch (_) {}

const { window } = dom;
const { document } = window;

function shadow() {
    const host = document.getElementById('soft-spotlight-modal');
    return host && host.shadowRoot;
}

function openSpotlight() {
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    return shadow().querySelector('#spotlight-results');
}

function typeQuery(q) {
    const inp = shadow().querySelector('#spotlight-input');
    assert.ok(inp, 'spotlight input yok');
    inp.value = q;
    inp.dispatchEvent(new window.Event('input', { bubbles: true }));
    return shadow().querySelector('#spotlight-results');
}

test('spotlight: widget shadow root içinde (host DOM kirlenmez)', () => {
    openSpotlight();
    const host = document.getElementById('soft-spotlight-modal');
    assert.ok(host && host.shadowRoot, 'shadow root yok');
    assert.equal(document.querySelector('#spotlight-input'), null, 'input host DOM icinde olmamali');
});

test('spotlight: <img onerror> girdisi metin olarak düşer, img oluşmaz', () => {
    openSpotlight();
    const box = typeQuery('<img src=x onerror=alert(1)>');
    assert.equal(box.querySelectorAll('img').length, 0);
    assert.ok(box.textContent.includes('<img src=x onerror=alert(1)>'));
});

test('spotlight: "><svg onload> girdisi metin olarak düşer, svg oluşmaz', () => {
    openSpotlight();
    const box = typeQuery('"><svg onload=alert(1)>');
    assert.equal(box.querySelectorAll('svg').length, 0);
    assert.ok(box.textContent.includes('"><svg onload=alert(1)>'));
});

test('spotlight: öznitelik bağlamı — href tırnakla kaçılır, sahte öznitelik enjekte edilemez', () => {
    openSpotlight();
    const box = typeQuery('" onmouseover="alert(1)');
    const link = box.querySelector('.spotlight-item--user');
    assert.ok(link, 'kullanıcı sonucu yok');
    // href encodeURIComponent ile kodlanır (tırnak %22), data-action bozulmamış kalır.
    assert.equal(link.getAttribute('href'), '/members/?username=%22%20onmouseover%3D%22alert(1)');
    assert.equal(link.getAttribute('data-action'), 'user');
    assert.equal(link.getAttribute('onmouseover'), null);
});

after(() => {
    window.close();
});
