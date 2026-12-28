// Canlı LRCLIB denetimi — şarkı sözü sisteminin farklı şarkılar üzerindeki gerçek davranışı.
// Kullanım: node tests/lyrics-live-audit.mjs
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><body></body>', {
    url: 'https://cheatglobal.com/',
    runScripts: 'outside-only',
    pretendToBeVisual: true
});
dom.window.eval(readFileSync('Roketatar Discord/lib/discord-pure.js', 'utf8'));
dom.window.eval(readFileSync('Roketatar Discord/lib/discord-lyrics.js', 'utf8'));
const P = dom.window.__rkPure;
const L = dom.window.__rkLyrics;

const UA = { 'User-Agent': 'Roketatar-LyricsAudit/1.0 (https://cheatglobal.com)' };

// ---- tarih / LRCLIB gerçek akışı ----
async function api(url) {
    const t = Date.now();
    try {
        const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(9000) });
        const ms = Date.now() - t;
        const raw = await r.text().catch(() => '');
        let json = null;
        try {
            json = raw ? JSON.parse(raw) : null;
        } catch (_) {}
        if (!r.ok) return { ok: false, status: r.status, ms, json: null, text: raw };
        return { ok: true, status: r.status, ms, json, text: raw };
    } catch (e) {
        return { ok: false, status: 0, ms: Date.now() - t, json: null };
    }
}

function getLyricsCacheKey(song, artist) {
    return 'rk-lyr-' + L.norm(`${song} ${artist}`);
}

// widget.js'teki fetchLyrics akışının birebir kopyası (ağ katmanı api() ile)
async function runFlow({ song, artist, dur: durationSec }) {
    const cleanTitle = P.cleanSongTitle(song);
    const cleanArt = P.cleanSongTitle(artist);
    const enc = encodeURIComponent;
    let data = null;
    const log = [];
    const steps = [];

    const searchStep = async (label, query, title, art) => {
        if (L.isLrcComplete(data, durationSec)) return;
        // v2 özet araması + kazanan adaylar için tam kayıt (widget.js ile aynı akış)
        const res = await api(`https://lrclib.net/api/v2/search?${query}`);
        log.push({ label, status: res.status, ms: res.ms, n: Array.isArray(res.json) ? res.json.length : 0 });
        steps.push(label);
        if (!Array.isArray(res.json)) return;
        const ranked = L.rankLrcCandidates(res.json, title, art, durationSec);
        for (const cand of ranked.slice(0, 3)) {
            const full = await api(`https://lrclib.net/api/get/${cand.id}`);
            if (!full || !full.ok || !full.json) continue;
            const best = L.findBestLrcMatch([full.json], title, art, durationSec);
            if (!best) continue;
            data = L.chooseBetterLyrics(data, best, durationSec);
            if (L.isLrcComplete(data, durationSec)) return;
        }
    };

    const hasRealArtist = Boolean(cleanArt && !/^(youtube|premid|music|vevo|watch together)$/i.test(cleanArt));
    if (hasRealArtist) {
        const base = `track_name=${enc(cleanTitle)}&artist_name=${enc(cleanArt)}`;
        if (durationSec > 0) {
            const r = await api(`https://lrclib.net/api/get?${base}&duration=${Math.round(durationSec)}`);
            log.push({ label: 'get+duration', status: r.status, ms: r.ms, n: r.json ? 1 : 0 });
            steps.push('get+duration');
            if (r.ok && r.json) data = r.json;
        }
        if (!data || (!data.syncedLyrics && !data.plainLyrics)) {
            const r = await api(`https://lrclib.net/api/get?${base}`);
            log.push({ label: 'get', status: r.status, ms: r.ms, n: r.json ? 1 : 0 });
            steps.push('get');
            if (r.ok && r.json) data = r.json;
        }
        // /api/get eşleştirme süzgecinden geçmez: süre/kapsama kapısı (widget.js ile aynı)
        if (data && !L.isAcceptableLyrics(data, durationSec)) data = null;
        await searchStep('search-base', base, cleanTitle, cleanArt);
    }
    await searchStep('search-q', `q=${enc(hasRealArtist ? `${cleanTitle} ${cleanArt}` : cleanTitle)}`, cleanTitle, hasRealArtist ? cleanArt : '');
    if (hasRealArtist && !L.isLrcComplete(data, durationSec)) {
        const primaryArt = cleanArt.split(/\s+(?:feat\.|ft\.|with|x|&)\s+/i)[0].trim();
        if (primaryArt && primaryArt !== cleanArt) {
            await searchStep('search-primary', `q=${enc(`${cleanTitle} ${primaryArt}`)}`, cleanTitle, primaryArt);
        }
    }
    if (!L.isLrcComplete(data, durationSec) && (cleanTitle.includes('/') || cleanTitle.includes(' - '))) {
        const altTitle = cleanTitle.split(/[\/\-]/)[0].trim();
        if (altTitle && altTitle.length >= 2) {
            await searchStep('search-alt', `q=${enc(hasRealArtist ? `${altTitle} ${cleanArt}` : altTitle)}`, altTitle, hasRealArtist ? cleanArt : '');
        }
    }
    if (!L.isLrcComplete(data, durationSec)) {
        const bareTitle = cleanTitle
            .replace(/\s*[\[\(][^\]\)]*[\]\)]\s*/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        if (bareTitle && bareTitle !== cleanTitle && bareTitle.length >= 2) {
            await searchStep('search-bare', `q=${enc(hasRealArtist ? `${bareTitle} ${cleanArt}` : bareTitle)}`, bareTitle, hasRealArtist ? cleanArt : '');
        }
    }

    // 8. lrcmux (Deezer + KuGou + YouTube Music)
    if (!L.isLrcComplete(data, durationSec) && (!data || !data.syncedLyrics)) {
        const dur = durationSec > 0 ? `&duration=${Math.round(durationSec)}` : '';
        const mx = await api(`https://api.lrcmux.dev/get?title=${enc(cleanTitle)}&artist=${enc(cleanArt || '')}${dur}`);
        log.push({ label: 'lrcmux', status: mx.status, ms: mx.ms, n: mx.json && Array.isArray(mx.json.lines) ? mx.json.lines.length : 0 });
        if (mx.ok && mx.json && Array.isArray(mx.json.lines)) {
            const srcId = (mx.json.meta && mx.json.meta.source && mx.json.meta.source.id) || '';
            const trCharRe = /[çğışöüÇĞİÖŞÜ]/;
            const textAll = mx.json.lines.map((l) => (l && l.text) || '').join(' ');
            if (!(srcId === 'kugou' && trCharRe.test(`${cleanTitle} ${cleanArt || ''}`) && !trCharRe.test(textAll))) {
                const lrc = L.linesToLrc(mx.json.lines);
                if (lrc && (lrc.match(/^\[\d{2}:\d{2}/gm) || []).length >= 2) {
                    data = { syncedLyrics: lrc, plainLyrics: null, duration: durationSec, trackName: cleanTitle, artistName: cleanArt, source: 'lrcmux' };
                }
            }
        }
    }

    // 9. lrc.red (ISRC anahtarlı)
    if (!L.isLrcComplete(data, durationSec) && (!data || !data.syncedLyrics)) {
        const sr = await api(`https://lrc.red/search.json?q=${enc(`${cleanTitle} ${cleanArt || ''}`.trim())}`);
        const hits = sr.ok && sr.json && Array.isArray(sr.json.hits) ? sr.json.hits : [];
        let pick = null;
        if (hits.length) {
            const nt = L.norm(cleanTitle);
            const cands = hits.filter((h) => {
                const ht = L.norm(h.title);
                return ht && (ht.includes(nt) || nt.includes(ht) || nt.split(' ').some((w) => w.length > 3 && ht.includes(w)));
            });
            const pool = (cands.length ? cands : hits).slice().sort((a, b) => Math.abs((a.duration || 0) - durationSec) - Math.abs((b.duration || 0) - durationSec));
            pick = pool[0];
            if (pick && pick.duration && Math.abs(pick.duration - durationSec) > 12) pick = null;
        }
        log.push({ label: 'lrcred-search', status: sr.status, ms: sr.ms, n: hits.length });
        if (pick && pick.isrc) {
            const lf = await api(`https://lrc.red/s/${pick.isrc}.lrc`);
            log.push({ label: 'lrcred-lrc', status: lf.status, ms: lf.ms, n: lf.text ? 1 : 0 });
            if (lf.ok && lf.text) {
                data = { syncedLyrics: L.stripWordTags(lf.text), plainLyrics: null, duration: durationSec, trackName: cleanTitle, artistName: cleanArt, source: 'lrcred' };
            }
        }
    }

    // 10. lyricsdb (son çare)
    if (!data || (!data.syncedLyrics && !data.plainLyrics)) {
        const dur = durationSec > 0 ? `&duration=${Math.round(durationSec)}` : '';
        let dbTitle = cleanTitle;
        if (cleanArt) {
            const escArt = cleanArt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            dbTitle = dbTitle.replace(new RegExp(`^\\s*${escArt}\\s*[-–—|]\\s*`, 'i'), '').trim() || dbTitle;
        }
        const db = await api(`https://lyricsdb.kollod.dev/api/lyrics/fuzzy?title=${enc(dbTitle)}&artist=${enc(cleanArt || '')}&format=lrc&translation=none&pronunciation=none${dur}`);
        log.push({ label: 'lyricsdb', status: db.status, ms: db.ms, n: db.text ? 1 : 0 });
        if (db.ok && db.text && /\[\d{2}:\d{2}/.test(db.text)) {
            data = { syncedLyrics: db.text, plainLyrics: null, duration: durationSec, trackName: cleanTitle, artistName: cleanArt, source: 'lyricsdb' };
        }
    }

    // parse aşaması
    let parsedLines = [];
    let autoMs = 0;
    let mode = 'none';
    if (data && data.syncedLyrics) {
        const parsed = L.parseLRC(data.syncedLyrics, durationSec || data.duration || 0);
        parsedLines = parsed.lines;
        autoMs = Math.max(-2000, Math.min(2000, -parsed.headerOffsetMs));
        mode = 'synced';
    } else if (data && data.plainLyrics) {
        parsedLines = L.convertPlainLyricsToTimedLines(data.plainLyrics, durationSec || data.duration || 0);
        mode = 'plain';
    }
    return { data, parsedLines, autoMs, mode, log, steps, cleanTitle, cleanArt };
}

// ---- şarkı matrisi: (şarkı, sanatçı, süre sn, beklenen) ----
const SONGS = [
    // Türkçe
    { song: 'Şanışer - Ayy', artist: 'Şanışer', dur: 216, note: 'slash başlık' },
    { song: 'Sagopa Kajmer - Galiba', artist: 'Sagopa Kajmer', dur: 245, note: 'TR rap' },
    { song: 'Sezen Aksu - Hadi Bakalım', artist: 'Sezen Aksu', dur: 262, note: 'TR klasik' },
    { song: 'Ezhel - Felaket', artist: 'Ezhel', dur: 199, note: 'TR trap' },
    { song: 'Tarkan - Kuzu Kuzu', artist: 'Tarkan', dur: 259, note: 'TR pop' },
    { song: 'mor ve ötesi - Bir Derdim Var', artist: 'mor ve ötesi', dur: 227, note: 'TR rock, ö/ü' },
    // İngilizce
    { song: 'Linkin Park - In The End', artist: 'Linkin Park', dur: 217, note: 'klasik' },
    { song: 'Radiohead - Creep', artist: 'Radiohead', dur: 238, note: 'klasik' },
    { song: 'Billie Eilish - bad guy', artist: 'Billie Eilish', dur: 194, note: 'küçük harf' },
    { song: 'The Weeknd - Blinding Lights', artist: 'The Weeknd', dur: 200, note: 'pop' },
    { song: 'Daft Punk - Get Lucky (feat. Pharrell Williams)', artist: 'Daft Punk', dur: 248, note: 'feat parantez' },
    { song: 'Nirvana - Smells Like Teen Spirit', artist: 'Nirvana', dur: 301, note: 'uzun' },
    // Zor / kenar
    { song: 'Eminem - Lose Yourself', artist: 'Eminem', dur: 326, note: 'uzun rap' },
    { song: 'Linkin Park - In The End (Official Music Video)', artist: 'Linkin Park', dur: 217, note: 'gürültülü başlık' },
    { song: 'Radiohead - Creep (Live)', artist: 'Radiohead', dur: 260, note: 'canlı sürüm' },
    { song: 'Bowie - Heroes', artist: 'David Bowie', dur: 371, note: 'yanlış sanatçı adı' },
    { song: 'Blinding Lights', artist: 'YouTube', dur: 200, note: 'sanatçı yok (YouTube)' },
    { song: 'Some Totally Nonexistent Song 9x7', artist: 'Nobody At All', dur: 190, note: 'olmayan şarkı' },
    { song: 'Ayy / Ben Hala Rüyada', artist: 'Şanışer', dur: 216, note: 'çift başlık' },
    { song: 'Tarkan - Kuzu Kuzu', artist: 'Tarkan', dur: 120, note: 'yanlış süre (kısa)' },
    { song: 'Tarkan - Kuzu Kuzu', artist: 'Tarkan', dur: 400, note: 'yanlış süre (uzun)' },
    { song: 'Mozart - Requiem', artist: 'Mozart', dur: 300, note: 'enstrümantal riski' }
];

function scoreSong(r, spec) {
    // 0-10: arama isabeti, senkron varlığı, kapsama, satır sayısı, süre uyumu, sıra
    const d = r.data;
    if (!d) return { s: 0, why: 'sonuç yok' };
    const isSynced = Boolean(d.syncedLyrics);
    if (!r.parsedLines.length) return { s: 1, why: 'parse boş' };
    let s = 2; // veri geldi
    const cov = spec.dur > 45 ? L.parseLastLrcTime(d.syncedLyrics || '') / spec.dur : 1;
    const durDiff = d.duration ? Math.abs(d.duration - spec.dur) : 999;
    if (isSynced) s += 2.5;
    else s += 0.5;
    if (isSynced && cov >= 0.75) s += 2;
    else if (isSynced && cov >= 0.55) s += 1;
    else if (!isSynced) s += 0.5;
    if (r.parsedLines.length >= 20) s += 1.2;
    else if (r.parsedLines.length >= 10) s += 0.6;
    if (durDiff <= 4) s += 1.3;
    else if (durDiff <= 10) s += 0.6;
    else s -= 1;
    // sanatçı/başlık doğru mu (yanlış eşleşme cezası)
    if (d.trackName && d.artistName) s += 1;
    // mükemmel eşleşme kontrolü (dosya başlığı)
    return { s: Math.max(0, Math.min(10, Math.round(s * 10) / 10)), why: `${r.mode} ${r.parsedLines.length} satır, cov ${(cov * 100).toFixed(0)}%, Δdur ${durDiff}s` };
}

// ---- birim kenar testleri ----
const unit = [];
{
    const eq = (name, got, exp) => unit.push({ name, pass: JSON.stringify(got) === JSON.stringify(exp), got, exp });

    // parseLRC biçimleri
    const p1 = L.parseLRC('[00:01.5]a\n[00:02.250]b\n[01:00,50]c', 0).lines.filter((x) => !x.isInstrumental);
    eq('parseLRC: .5/.250/,50 karışık', p1, [
        { time: 1.5, text: 'a' },
        { time: 2.25, text: 'b' },
        { time: 60.5, text: 'c' }
    ]);

    // [mm:ss:xx] formatı (timeReg destekliyor, ama temizleme regex'i destekliyor mu?)
    const p2 = L.parseLRC('[00:05:50]hello', 0).lines.filter((x) => !x.isInstrumental);
    eq('parseLRC: [mm:ss:xx] temizleniyor', p2, [{ time: 5.5, text: 'hello' }]);

    // çoklu zaman damgası
    const p3 = L.parseLRC('[00:01.00][00:30.00][01:00.00] nakarat', 90).lines.filter((x) => !x.isInstrumental);
    eq(
        'parseLRC: çoklu ts + sıralama',
        p3.map((x) => x.time),
        [1, 30, 60]
    );

    // header offset
    const p4 = L.parseLRC('[offset:+500]\n[00:01.00]x', 0);
    eq('parseLRC: offset okunuyor', p4.headerOffsetMs, 500);

    // negatif/sapık zaman damgası
    const p5 = L.parseLRC('[99:59.99]late', 60).lines.filter((x) => !x.isInstrumental);
    eq('parseLRC: 99:59 sonrası', p5.length >= 1 && p5[0].time, 5999.99);

    // boş satır = ♪
    const p6 = L.parseLRC('[00:01.00]\n[00:10.00]söz', 0).lines;
    eq(
        'parseLRC: boş damgalı satır ♪',
        p6.map((x) => x.text),
        ['♪', 'söz']
    );

    // sıralama bozuk LRC
    const p7 = L.parseLRC('[00:30.00]b\n[00:05.00]a', 0).lines.filter((x) => !x.isInstrumental);
    eq(
        'parseLRC: sıralama düzeltiyor',
        p7.map((x) => x.text),
        ['a', 'b']
    );

    // tanınmayan/biçimsiz damga yutulmuyor mu
    const p8 = L.parseLRC('[ar:Sanatçı]\n[ti:Başlık]\n[00:01.00]ok', 0).lines;
    eq('parseLRC: metadata satırları atılıyor', p8, [{ time: 1, text: 'ok' }]);

    // 3 haneli frac [mm:ss.xxx] (LRCLIB kullanıyor)
    const p9 = L.parseLRC('[00:12.345]x', 0).lines.filter((x) => !x.isInstrumental);
    eq('parseLRC: milisaniye 3 hane', p9[0].time, 12.345);

    // plain → timed
    const pl = L.convertPlainLyricsToTimedLines('satır bir\nsatır iki\nsatır üç', 200);
    eq('plain→timed: 3 satır üretildi', pl.length, 3);
    eq('plain→timed: artan zaman', pl[0].time < pl[1].time && pl[1].time < pl[2].time, true);

    // plain: metadata satırı atılıyor mu
    const pl2 = L.convertPlainLyricsToTimedLines('[Verse 1]\nabc\ndef', 200);
    eq('plain→timed: [Verse 1] etiketi', pl2.length, 2);

    // süre yok → varsayılan
    const pl3 = L.convertPlainLyricsToTimedLines('a\nb\nc\nd', 0);
    eq('plain→timed: süre yok varsayılan', pl3.length, 4);

    // Türkçe hece
    eq('countSyllables TR: İstanbul', P.countSyllables('İstanbul', 'tr'), 3);
    eq('countSyllables TR: güzel', P.countSyllables('güzel', 'tr'), 2);
    eq('countSyllables EN: beautiful', P.countSyllables('beautiful', 'other'), 3);
    eq('countSyllables EN: the', P.countSyllables('the', 'other'), 1);

    // dil tespiti
    eq('detectLyricsLang: TR metin', P.detectLyricsLang(['seni çok sevdim, ışığım', 'bir gün değil']), 'tr');
    eq('detectLyricsLang: EN metin', P.detectLyricsLang(['I never felt this way before', 'and you know it']), 'other');

    // başlık temizliği
    eq('cleanSongTitle: gürültü', P.cleanSongTitle('In The End (Official Music Video)'), 'In The End');
    eq('cleanSongTitle: feat', P.cleanSongTitle('Get Lucky (feat. Pharrell Williams)'), 'Get Lucky');
    eq('cleanSongTitle: "- Official Video"', P.cleanSongTitle('Creep - Official Video'), 'Creep');
    eq('cleanSongTitle: boş', P.cleanSongTitle(''), '');

    // isLrcComplete
    eq('isLrcComplete: kısa şarkı', L.isLrcComplete({ syncedLyrics: '[00:10.00]tam' }, 20), true);
    eq('isLrcComplete: uzun şarkı yarıda', L.isLrcComplete({ syncedLyrics: '[00:30.00]yarım' }, 200), false);
    eq('isLrcComplete: senkronsuz', L.isLrcComplete({ plainLyrics: 'x' }, 20), false);

    // chooseBetterLyrics
    const a = { syncedLyrics: '[00:10.00]kısa' };
    const b = { syncedLyrics: '[03:10.00]uzun' };
    eq('chooseBetterLyrics: kapsama önceliği', L.chooseBetterLyrics(a, b, 200), b);
    eq('chooseBetterLyrics: mevcut varsa yoksa boş', L.chooseBetterLyrics(null, null, 200), null);

    // findBestLrcMatch: sanatçı yanlışı elenir
    const res = [
        { trackName: 'Creep', artistName: 'Radiohead', duration: 238, syncedLyrics: '[00:20.00]a\n[00:200.00]b' },
        { trackName: 'Creep', artistName: 'Cover Band', duration: 238, syncedLyrics: '[00:20.00]a\n[00:200.00]b' }
    ];
    const best = L.findBestLrcMatch(res, 'Creep', 'Radiohead', 238);
    eq('findBestLrcMatch: doğru sanatçı seçilir', best && best.artistName, 'Radiohead');

    // instrumental elenir
    const resI = [{ trackName: 'Creep', artistName: 'Radiohead', duration: 238, instrumental: true, syncedLyrics: '[00:01.00]x' }];
    eq('findBestLrcMatch: instrumental elenir', L.findBestLrcMatch(resI, 'Creep', 'Radiohead', 238), null);

    // canlı sürüm cezası
    const resL = [
        { trackName: 'Creep', artistName: 'Radiohead', duration: 238, syncedLyrics: '[00:20.00]a\n[00:230.00]b' },
        { trackName: 'Creep (Live)', artistName: 'Radiohead', albumName: 'Live at X', duration: 238, syncedLyrics: '[00:20.00]a\n[00:230.00]b' }
    ];
    const bestL = L.findBestLrcMatch(resL, 'Creep', 'Radiohead', 238);
    eq('findBestLrcMatch: canlı sürüm cezalanır', bestL && bestL.trackName, 'Creep');

    // süre uyumu en yüksek olan
    const resD = [
        { trackName: 'Song', artistName: 'Art', duration: 200, syncedLyrics: '[00:10.00]a\n[00:190.00]b' },
        { trackName: 'Song', artistName: 'Art', duration: 202, syncedLyrics: '[00:10.00]a\n[00:190.00]b' }
    ];
    const bestD = L.findBestLrcMatch(resD, 'Song', 'Art', 199);
    eq('findBestLrcMatch: süreye en yakın', bestD && bestD.duration, 200);

    // sanatçı boş → başlık eşleşmesiyle bulmalı
    const resNoArt = [{ trackName: 'Blinding Lights', artistName: 'The Weeknd', duration: 200, syncedLyrics: '[00:10.00]a\n[00:190.00]b' }];
    const bestNA = L.findBestLrcMatch(resNoArt, 'Blinding Lights', '', 200);
    eq('findBestLrcMatch: sanatçı boş → 15 puan', bestNA && bestNA.artistName, 'The Weeknd');

    // başlık kelime oranı ile eşleşme
    const resW = [{ trackName: 'In The End', artistName: 'Linkin Park', duration: 217, syncedLyrics: '[00:10.00]a' }];
    const bestW = L.findBestLrcMatch(resW, 'In The End (Remastered)', 'Linkin Park', 217);
    eq('findBestLrcMatch: kelime oranı yeterli (en az 0.5)', Boolean(bestW), true);

    // yüksek kapsama bonusu cutoff
    const resCov = [
        { trackName: 'X', artistName: 'Y', duration: 200, syncedLyrics: '[00:01.00]a\n[02:00.00]b' }, // %60 → yarım
        { trackName: 'X', artistName: 'Y', duration: 200, syncedLyrics: '[00:01.00]a\n[03:10.00]b' } // %95 → tam
    ];
    const bestCov = L.findBestLrcMatch(resCov, 'X', 'Y', 200);
    eq('findBestLrcMatch: tam kapsama tercih edilir', bestCov && L.parseLastLrcTime(bestCov.syncedLyrics), 190);
    eq('parseLastLrcTime: geçersiz [00:190.00] → 0', L.parseLastLrcTime('[00:190.00]x'), 0);

    // netlik: esc
    eq('esc: XSS', L.esc('<a href="x">&</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');

    // enstrümantal enjeksiyon
    const inj = L.injectInstrumentalBreaks(
        [
            { time: 12, text: 'intro var' },
            { time: 13, text: 'boşluktan önce' },
            { time: 40, text: 'sonra' }
        ],
        100
    );
    unit.push({
        name: 'injectInstrumentalBreaks: intro + uzun boşluk ♪',
        pass: inj.some((x) => x.text === '♪' && x.time === 0) && inj.filter((x) => x.text === '♪').length >= 2,
        got: inj,
        exp: '♪ >=2'
    });

    // norm: Türkçe karakter
    eq('norm: TR karakter çevirir', L.norm('ÇĞİÖŞÜ ıığş'), 'cgiosu iigs');
}

// ---- rapor ----
const mode = process.argv[2] || 'unit';

async function main() {
    console.log('=== BİRİM KENAR TESTLERİ ===');
    let up = 0;
    for (const u of unit) {
        console.log(`${u.pass ? '✔' : '✘'} ${u.name}${u.pass ? '' : `\n    got: ${JSON.stringify(u.got)}\n    exp: ${JSON.stringify(u.exp)}`}`);
        if (u.pass) up++;
    }
    console.log(`Birim: ${up}/${unit.length} geçti\n`);

    if (mode === 'unit') return;

    console.log('=== CANLI ŞARKI MATRİSİ ===');
    const rows = [];
    const only = process.argv[3] ? new RegExp(process.argv[3], 'i') : null;
    for (const spec of SONGS.filter((x) => !only || only.test(x.song + ' ' + x.artist + ' ' + x.note))) {
        await new Promise((z) => setTimeout(z, 900));
        const r = await runFlow(spec);
        const sc = scoreSong(r, spec);
        const d = r.data;
        const row = {
            song: spec.song,
            note: spec.note,
            dur: spec.dur,
            mode: r.mode,
            lines: r.parsedLines.length,
            matchedTrack: d ? d.trackName : null,
            matchedArtist: d ? d.artistName : null,
            matchedDur: d ? d.duration : null,
            cov: d && d.syncedLyrics && spec.dur > 45 ? Math.round((L.parseLastLrcTime(d.syncedLyrics) / spec.dur) * 100) : null,
            steps: r.steps.length,
            statuses: r.log.map((x) => x.status).join(','),
            ms: r.log.reduce((a, b) => a + b.ms, 0),
            score: sc.s,
            why: sc.why
        };
        rows.push(row);
        console.log(
            `${String(row.score).padStart(4)} | ${spec.song} — ${spec.artist} | ${row.mode} ${row.lines} satır | ${row.matchedArtist || '-'} / ${row.matchedTrack || '-'} | ${row.ms}ms | HTTP ${row.statuses}`
        );
    }

    const avg = rows.reduce((a, b) => a + b.score, 0) / rows.length;
    console.log(`\nSatır: ${rows.length}  Ortalama puan: ${avg.toFixed(2)}/10`);
    console.log(
        'En zayıf 5:',
        rows
            .slice()
            .sort((a, b) => a.score - b.score)
            .slice(0, 5)
            .map((r) => `${r.score} ${r.song} (${r.why})`)
            .join('\n  ')
    );
    console.log('\nJSON:' + JSON.stringify(rows));
}

main().then(
    () => {
        dom.window.close();
    },
    (e) => {
        console.error('FATAL', e);
        dom.window.close();
    }
);
