import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

// extras.js kendi setInterval'larını kurar (canlı sayaç, taslak taraması).
// window.close() bunları temizlemezse node --test sonsuza kadar açık kalır.
const doms = [];
after(() => {
    for (const d of doms) d.window.close();
});

const html = `<!DOCTYPE html><body>
<article class="message message--post">
  <div class="message-body bbWrapper">
    <img src="https://cheatglobal.com/data/attachments/1/photo.jpg">
    <video poster="https://cheatglobal.com/p.jpg" controls>
      <source src="https://cheatglobal.com/v/clip_720p.mp4" type="video/mp4">
      <source src="https://cheatglobal.com/v/clip_1080p.mp4" type="video/mp4">
    </video>
    <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ?si=abc" allowfullscreen></iframe>
    <a href="https://youtu.be/dQw4w9WgXcQ">aynı video bağlantısı</a>
  </div>
</article>
</body>`;

function boot(dom) {
    dom.window.chrome = {
        runtime: {
            id: 'rk-test',
            lastError: null,
            sendMessage: (msg, cb) => {
                dom.window.__sent.push(msg);
                cb({ ok: true, filename: 'test.mp4' });
            }
        }
    };
}

test('embed galerisi: iframe + bağlantı tek videoda birleşir', () => {
    const dom = new JSDOM(html, { url: 'https://cheatglobal.com/threads/x.1/', runScripts: 'outside-only', pretendToBeVisual: true });
    doms.push(dom);
    dom.window.__sent = [];
    boot(dom);
    dom.window.eval(readFileSync('Roketatar Tema/extras.js', 'utf8'));
    const doc = dom.window.document;

    const btn = doc.getElementById('rk-extra-gallery-btn');
    btn.click();

    const lb = doc.getElementById('rk-extra-lightbox');
    assert.ok(lb.classList.contains('is-open'));
    assert.equal(lb.querySelector('.rk-extra-lb-counter').textContent, '1 / 3');

    // 1: fotoğraf, 2: video (1080p seçilir), 3: YouTube embed
    lb.querySelector('.rk-extra-lb-next').click();
    assert.equal(lb.querySelector('.rk-extra-lb-video')?.getAttribute('src'), 'https://cheatglobal.com/v/clip_1080p.mp4');
    lb.querySelector('.rk-extra-lb-next').click();
    const embed = lb.querySelector('.rk-extra-lb-embed');
    assert.ok(embed, 'embed kartı yok');
    assert.equal(embed.getAttribute('href'), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.equal(embed.querySelector('img').getAttribute('src'), 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');

    // İndir → arka plana embed isteği gider
    lb.querySelector('.rk-extra-lb-download').click();
    assert.deepEqual(JSON.parse(JSON.stringify(dom.window.__sent)), [
        { type: 'rk-embed-download', provider: 'youtube', videoId: 'dQw4w9WgXcQ', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }
    ]);
    assert.match(lb.querySelector('.rk-extra-lb-note').textContent, /İndirme başladı/);
});

test('embed galerisi: shorts ve nocookie biçimleri de tanınır', () => {
    const only = `<!DOCTYPE html><body><article class="message message--post"><div class="message-body">
        <iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk"></iframe>
        <a href="https://www.youtube.com/shorts/zzzzzzzzzzz">kısa</a>
    </div></article></body>`;
    const dom = new JSDOM(only, { url: 'https://cheatglobal.com/threads/x.1/', runScripts: 'outside-only', pretendToBeVisual: true });
    doms.push(dom);
    dom.window.__sent = [];
    boot(dom);
    dom.window.eval(readFileSync('Roketatar Tema/extras.js', 'utf8'));
    const doc = dom.window.document;
    doc.getElementById('rk-extra-gallery-btn').click();
    const lb = doc.getElementById('rk-extra-lightbox');
    assert.equal(lb.querySelector('.rk-extra-lb-counter').textContent, '1 / 2');
    assert.equal(
        lb.querySelector('.rk-extra-lb-embed').getAttribute('href'),
        'https://www.youtube.com/watch?v=abcdefghijk'
    );
});

test('konu içi indirme düğmesi: video ve embed sarmalanır, tıklayınca indirir', () => {
    const dom = new JSDOM(html, { url: 'https://cheatglobal.com/threads/x.1/', runScripts: 'outside-only', pretendToBeVisual: true });
    doms.push(dom);
    dom.window.__sent = [];
    boot(dom);
    dom.window.eval(readFileSync('Roketatar Tema/extras.js', 'utf8'));
    const doc = dom.window.document;

    const wraps = doc.querySelectorAll('.rk-media-dl-wrap');
    assert.equal(wraps.length, 2, 'video + iframe sarmalanmalı');

    const btns = doc.querySelectorAll('.rk-media-dl-btn');
    assert.equal(btns.length, 2, 'her medyanın indirme düğmesi olmalı');

    // Video düğmesi: doğrudan fetch (jsdom'da fetch yok → sekme açma yolu), çökmeden dönmeli
    btns[0].click();
    // Embed düğmesi: arka plana embed indirme mesajı yollar
    btns[1].click();
    assert.deepEqual(JSON.parse(JSON.stringify(dom.window.__sent)), [
        { type: 'rk-embed-download', provider: 'youtube', videoId: 'dQw4w9WgXcQ', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }
    ]);
});

test('embed galerisi: ek sağlayıcılar (vimeo, streamable, dailymotion, x, twitch) tanınır', () => {
    const only = `<!DOCTYPE html><body><article class="message message--post"><div class="message-body">
        <a href="https://vimeo.com/76979871">v</a>
        <a href="https://streamable.com/moo">s</a>
        <a href="https://www.dailymotion.com/video/x8abcde">d</a>
        <a href="https://x.com/user/status/1234567890">x</a>
        <a href="https://clips.twitch.tv/SomeClipId">t</a>
    </div></article></body>`;
    const dom = new JSDOM(only, { url: 'https://cheatglobal.com/threads/x.1/', runScripts: 'outside-only', pretendToBeVisual: true });
    doms.push(dom);
    dom.window.__sent = [];
    boot(dom);
    dom.window.eval(readFileSync('Roketatar Tema/extras.js', 'utf8'));
    const doc = dom.window.document;
    doc.getElementById('rk-extra-gallery-btn').click();
    const lb = doc.getElementById('rk-extra-lightbox');
    assert.equal(lb.querySelector('.rk-extra-lb-counter').textContent, '1 / 5');
    const hrefs = [];
    for (let i = 0; i < 5; i++) {
        hrefs.push(lb.querySelector('.rk-extra-lb-embed')?.getAttribute('href'));
        lb.querySelector('.rk-extra-lb-next').click();
    }
    assert.deepEqual(hrefs, [
        'https://vimeo.com/76979871',
        'https://streamable.com/moo',
        'https://www.dailymotion.com/video/x8abcde',
        'https://x.com/i/status/1234567890',
        'https://clips.twitch.tv/SomeClipId'
    ]);
});
