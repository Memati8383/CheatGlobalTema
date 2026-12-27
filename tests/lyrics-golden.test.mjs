import test from 'node:test';
import { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

// G4b karakterizasyonu (discord lyric parse alt sistemi) — taşıma ÖNCESİ yeşil, taşımada DEĞİŞMEZ.
const dom = new JSDOM('<!DOCTYPE html><body></body>', {
    url: 'https://cheatglobal.com/',
    runScripts: 'outside-only',
    pretendToBeVisual: true
});
dom.window.eval(readFileSync('Roketatar Discord/lib/discord-pure.js', 'utf8'));
dom.window.eval(readFileSync('Roketatar Discord/lib/discord-lyrics.js', 'utf8'));
try {
    dom.window.eval(readFileSync('Roketatar Discord/widget.js', 'utf8'));
} catch (_) {}
const T = dom.window.__rkTestExports || {};
const J = (v) => JSON.parse(JSON.stringify(v));

const LRC = '[00:01.00] one\n[00:03.50] two words\n[00:05.00] end';

test('lyrics golden: norm boşlukları sadeleştirir', () => {
    assert.equal(T.norm('  Foo   Bar  '), 'foo bar');
});

test('lyrics golden: parseLRC zaman damgaları', () => {
    assert.deepEqual(J(T.parseLRC(LRC, 8)), {
        lines: [
            { time: 1, text: 'one' },
            { time: 3.5, text: 'two words' },
            { time: 5, text: 'end' }
        ],
        headerOffsetMs: 0
    });
    assert.deepEqual(J(T.parseLRC('[00:01.00][00:04.00] rep', 8)), {
        lines: [
            { time: 1, text: 'rep' },
            { time: 4, text: 'rep' }
        ],
        headerOffsetMs: 0
    });
});

test('lyrics golden: injectInstrumentalBreaks kısa aralığa dokunmaz', () => {
    assert.deepEqual(
        J(
            T.injectInstrumentalBreaks(
                [
                    { time: 1, text: 'a' },
                    { time: 5, text: 'b' }
                ],
                10
            )
        ),
        [
            { time: 1, text: 'a' },
            { time: 5, text: 'b' }
        ]
    );
});

test('lyrics golden: findBestLrcMatch tam eşleşmeyi döndürür', () => {
    const best = T.findBestLrcMatch([{ syncedLyrics: LRC, duration: 8 }], 'Song', 'Art', 8);
    assert.equal(best && best.syncedLyrics, LRC);
});

const L = dom.window.__rkLyrics;

// --- sürüm/süre/kapsama koruma kuralları (4 yamalı regresyon) ---

test('lyrics golden: feat. ayırıcıda durur, başlığı yemez', () => {
    const P = dom.window.__rkPure;
    assert.equal(P.cleanSongTitle('Eminem ft. Rihanna - Love The Way You Lie'), 'Eminem - Love The Way You Lie');
    assert.equal(P.cleanSongTitle('Song feat. X'), 'Song');
    assert.equal(P.cleanSongTitle('Get Lucky (feat. Pharrell Williams)'), 'Get Lucky');
});

test('lyrics golden: süre farkı 45 sn üstü kayıt elenir', () => {
    const res = [{ trackName: 'Get Lucky', artistName: 'Daft Punk', duration: 366, syncedLyrics: '[00:10.00]a\n[06:00.00]b' }];
    assert.equal(L.findBestLrcMatch(res, 'Get Lucky', 'Daft Punk', 248), null);
});

test('lyrics golden: cover/remix kaydı elenir', () => {
    const rmx = [{ trackName: 'Aerodynamic [Daft Punk rmx]', artistName: 'Daft Punk', duration: 208, syncedLyrics: '[00:10.00]a\n[03:00.00]b' }];
    assert.equal(L.findBestLrcMatch(rmx, 'Aerodynamic', 'Daft Punk', 208), null);
    const live = [
        { trackName: 'Creep (Live)', artistName: 'Radiohead', albumName: 'Live at X', duration: 238, syncedLyrics: '[00:10.00]a\n[03:50.00]b' },
        { trackName: 'Creep', artistName: 'Radiohead', duration: 238, syncedLyrics: '[00:10.00]a\n[03:50.00]b' }
    ];
    assert.equal(L.findBestLrcMatch(live, 'Creep', 'Radiohead', 238).trackName, 'Creep');
});

test('lyrics golden: sanatçı bilinmiyorsa cover kaydı elenir', () => {
    const res = [
        { trackName: 'Blinding Lights', artistName: 'Fame on Fire', albumName: 'Cover', duration: 200, syncedLyrics: '[00:10.00]a\n[03:00.00]b' },
        { trackName: 'Blinding Lights', artistName: 'The Weeknd', duration: 200, syncedLyrics: '[00:10.00]a\n[03:00.00]b' }
    ];
    const best = L.findBestLrcMatch(res, 'Blinding Lights', '', 200);
    assert.equal(best && best.artistName, 'The Weeknd');
});

test('lyrics golden: /api/get sonucu süre/kapsama süzgecinden geçer', () => {
    const ok = { syncedLyrics: '[00:10.00]a\n[03:55.00]b', duration: 240 };
    assert.equal(L.isAcceptableLyrics(ok, 238), true);
    const wrongVersion = { syncedLyrics: '[00:10.00]a\n[06:00.00]b', duration: 366 };
    assert.equal(L.isAcceptableLyrics(wrongVersion, 248), false);
    const metaOffButFits = { syncedLyrics: '[00:10.00]a\n[04:15.00]b', duration: 301 };
    assert.equal(L.isAcceptableLyrics(metaOffButFits, 245), true);
    assert.equal(L.isAcceptableLyrics({ plainLyrics: 'x', duration: 366 }, 248), false);
    // süre tutuyor ama sözler şarkıyı aşıyor (kapsama %187) → yine red
    const overrun = { syncedLyrics: '[00:10.00]a\n[03:45.00]b', duration: 120 };
    assert.equal(L.isAcceptableLyrics(overrun, 120), false);
    // enstrümantal kayıt geçerli cevaptır (söz alanları boş olsa da)
    assert.equal(L.isAcceptableLyrics({ instrumental: true, duration: 276 }, 275), true);
});

test('lyrics golden: lrc.red kelime damgaları satır damgasına iner', () => {
    const raw = "[ti:Creep]\n\n[00:19.76]<00:19.76>When <00:20.11>you were <00:20.33>here\n[00:24.59]<00:24.59>Couldn't <00:25.03>look";
    const parsed = L.parseLrcRed(raw, 0);
    assert.deepEqual(J(parsed.lines.filter((l) => !l.isInstrumental).map((l) => l.text)), ['When you were here', "Couldn't look"]);
    assert.equal(parsed.lines.find((l) => !l.isInstrumental).time, 19.76);
});

test('lyrics golden: lrcmux satırları LRC metnine döner', () => {
    const lrc = L.linesToLrc([
        { text: 'Bak', start: 26165 },
        { text: 'Krld kolum', start: 29147 }
    ]);
    assert.equal(lrc, '[00:26.16]Bak\n[00:29.15]Krld kolum');
    assert.equal(L.parseLRC(lrc, 0).lines.filter((l) => !l.isInstrumental).length, 2);
});

test('lyrics golden: kapsama %130 üstü cezalandırılır', () => {
    const res = [
        { trackName: 'X', artistName: 'Y', duration: 200, syncedLyrics: '[00:10.00]a\n[04:30.00]b' },
        { trackName: 'X', artistName: 'Y', duration: 200, syncedLyrics: '[00:10.00]a\n[03:10.00]b' }
    ];
    const best = L.findBestLrcMatch(res, 'X', 'Y', 200);
    assert.equal(L.parseLastLrcTime(best.syncedLyrics), 190);
});

after(() => dom.window.close());
