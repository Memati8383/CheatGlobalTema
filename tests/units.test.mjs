import test from 'node:test';
import { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

// soft-theme.js birim testleri: sanitizeMenuHtml güvenlik (negatif) vakaları.
const themeDom = new JSDOM('<!DOCTYPE html><body><div class="p-body"></div></body>', {
    url: 'https://cheatglobal.com/threads/x.1/',
    runScripts: 'outside-only',
    pretendToBeVisual: true
});
try {
    themeDom.window.eval(readFileSync('Roketatar Tema/lib/theme-pure.js', 'utf8'));
} catch (_) {}
try {
    themeDom.window.eval(readFileSync('Roketatar Tema/soft-theme.js', 'utf8'));
} catch (_) {}
const sanitizeMenuHtml = themeDom.window.__rkTestExports?.sanitizeMenuHtml;

test('sanitizeMenuHtml: onerror= temizlenir', () => {
    assert.equal(typeof sanitizeMenuHtml, 'function');
    const out = sanitizeMenuHtml('<img src=x onerror="alert(1)">');
    assert.ok(!/onerror/i.test(out), out);
});

test('sanitizeMenuHtml: javascript: URL temizlenir', () => {
    const out = sanitizeMenuHtml('<a href="javascript:alert(1)">x</a>');
    assert.ok(!/javascript:/i.test(out), out);
    assert.ok(/href/i.test(out) === false || !/javascript:/i.test(out), out);
});

test('sanitizeMenuHtml: srcdoc temizlenir', () => {
    const out = sanitizeMenuHtml('<iframe srcdoc="<script>alert(1)</script>"></iframe>');
    assert.ok(!/srcdoc/i.test(out), out);
    assert.ok(!/<iframe/i.test(out), out);
});

test('sanitizeMenuHtml: <script> ve <iframe> silinir', () => {
    const out = sanitizeMenuHtml('<div>ok<script>alert(1)</script><iframe src="x"></iframe></div>');
    assert.ok(!/<script/i.test(out), out);
    assert.ok(!/<iframe/i.test(out), out);
    assert.ok(/ok/.test(out), out);
});

test('sanitizeMenuHtml: modern on* (onclick) ve data-* korunur/temizlenir', () => {
    const out = sanitizeMenuHtml('<button onclick="hack()" data-x="1">b</button>');
    assert.ok(!/onclick/i.test(out), out);
    assert.ok(/data-x="1"/.test(out), out);
});

// widget.js birim testleri: cleanSongTitle, countSyllables.
const widgetDom = new JSDOM('<!DOCTYPE html><body></body>', {
    url: 'https://cheatglobal.com/',
    runScripts: 'outside-only',
    pretendToBeVisual: true
});
try {
    widgetDom.window.eval(readFileSync('Roketatar Discord/lib/discord-pure.js', 'utf8'));
} catch (_) {}
try {
    widgetDom.window.eval(readFileSync('Roketatar Discord/widget.js', 'utf8'));
} catch (_) {}
const { cleanSongTitle, countSyllables } = widgetDom.window.__rkTestExports || {};

test('cleanSongTitle: parantez gürültüsü ve feat. temizlenir', () => {
    assert.equal(cleanSongTitle('Song (Official Music Video)'), 'Song');
    assert.equal(cleanSongTitle('Song feat. Someone'), 'Song');
    assert.equal(cleanSongTitle('Song - Lyric Video'), 'Song');
});

test('cleanSongTitle: gerçek alt başlık korunur', () => {
    assert.equal(cleanSongTitle('Song (With Me)'), 'Song (With Me)');
});

test('countSyllables: Türkçe ünlü sayısı', () => {
    assert.equal(countSyllables('merhaba', 'tr'), 3);
    assert.equal(countSyllables('kitap', 'tr'), 2);
});

test('countSyllables: İngilizce temel vakalar', () => {
    assert.equal(countSyllables('hello', 'en'), 2);
    assert.equal(countSyllables('cat', 'en'), 1);
});

test('countSyllables: boş girdi 0', () => {
    assert.equal(countSyllables('', 'en'), 0);
});

// JSDOM pencerelerini kapat ki olay döngüsü boşalıp süreç bitsin.
after(() => {
    themeDom.window.close();
    widgetDom.window.close();
});
