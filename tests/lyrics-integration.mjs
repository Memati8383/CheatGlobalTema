// Widget.js entegrasyon testi — gerçek fetchLyrics akışı jsdom içinde sürülür.
// Kullanım: node tests/lyrics-integration.mjs
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><body></body>', {
    url: 'https://cheatglobal.com/',
    runScripts: 'outside-only',
    pretendToBeVisual: true
});
const w = dom.window;
// Ağ ve depolama shim'leri: arka plan yok → doğrudan fetch yolu
w.fetch = (...a) => globalThis.fetch(...a);
w.chrome = undefined;
w.eval(readFileSync('Roketatar Discord/lib/discord-pure.js', 'utf8'));
w.eval(readFileSync('Roketatar Discord/lib/discord-lyrics.js', 'utf8'));
try {
    w.eval(readFileSync('Roketatar Discord/widget.js', 'utf8'));
} catch (e) {
    // DOM'a bağlı kısımlar patlayabilir; __rkTestExports zaten atanmış olur
}
const T = w.__rkTestExports || {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cases = [
    { id: 't1', song: 'Creep', artist: 'Radiohead', dur: 238, expect: 'synced', label: 'LRCLIB düz kayıt' },
    { id: 't2', song: 'Şımarık', artist: 'Tarkan', dur: 227, expect: 'synced', label: 'TR — lrcmux/lrc.red' },
    { id: 't3', song: 'Time', artist: 'Hans Zimmer', dur: 275, expect: 'instrumental', label: 'enstrümantal' },
    { id: 't4', song: 'Some Totally Nonexistent Song 9z4', artist: 'Nobody At All', dur: 190, expect: 'empty', label: 'olmayan şarkı' }
];

let pass = 0;
for (const c of cases) {
    if (typeof T.fetchLyrics !== 'function') {
        console.log('✘ test hook yok — widget.js yüklenemedi');
        process.exit(1);
    }
    T.setLyricsFlags({ spotify: true, youtube: true });
    await T.fetchLyrics(c.id, c.song, c.artist, '', c.dur, 'spotify');
    await sleep(50);
    const lines = T.getLyricsLines() || [];
    const texts = lines.map((l) => l.text);
    let ok = false;
    if (c.expect === 'synced') ok = lines.length > 1;
    else if (c.expect === 'instrumental') ok = lines.length === 1 && texts[0] === '♪';
    else if (c.expect === 'empty') ok = lines.length === 0;
    if (ok) pass++;
    console.log(`${ok ? '✔' : '✘'} ${c.label} — ${c.artist} / ${c.song}: ${lines.length} satır${lines.length ? ' | ilk: ' + JSON.stringify(texts.slice(0, 2)) : ''}`);
}
console.log(`\nEntegrasyon: ${pass}/${cases.length} geçti`);
dom.window.close();
process.exit(pass === cases.length ? 0 : 1);
