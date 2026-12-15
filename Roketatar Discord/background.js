// Roketatar Discord Widget - arka plan servis çalışanı
// İçerik betiğinden gelen ağ isteklerini (LRCLIB + Lanyard REST) sayfanın CORS/CSP kurallarından
// bağımsız olarak yapar. Yalnızca izin verilen iki sunucuya istek atar.
'use strict';

const ALLOWED_URL_PATTERNS = [
    /^https:\/\/lrclib\.net\/api\/(get|search|v2\/search)(\/|\?|$)/,
    /^https:\/\/api\.lrcmux\.dev\//,
    /^https:\/\/lrc\.red\//,
    /^https:\/\/lyricsdb\.kollod\.dev\/api\/lyrics(\?|$)/,
    /^https:\/\/api\.deezer\.com\/(search|track\/\d+)(\?|$)/,
    /^https:\/\/api\.lanyard\.rest\/v1\/users\/[^/?#]+$/
];
const REQUEST_TIMEOUT_MS = 9000;
// LRCLIB istemci kimliği: tanımlı istemci ~90 istek/dk, kimliksiz ~45 istek/dk.
const LYRICS_CLIENT_ID = 'rk-discord-widget-extension/1.0 (https://cheatglobal.com)';
// FILL: lrclib.net geliştirici portalından alınan genel Lrclib-App-Id (gizli değil, istemciye gömülebilir).
// Dolu olduğunda limit ~180 istek/dk + uygulama geneli ~6000 istek/dk olur.
const LYRICS_APP_ID = '';

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.action !== 'CG_FETCH_JSON') return; // başka mesajlara karışma
    if (sender.id !== chrome.runtime.id) return; // yalnızca bu eklentinin kendi bağlamları

    const url = String(msg.url || '');
    if (!ALLOWED_URL_PATTERNS.some((re) => re.test(url))) {
        sendResponse({ ok: false, status: 0, json: null, error: 'blocked' });
        return;
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
    const headers = { Accept: 'application/json' };
    if (url.startsWith('https://lrclib.net/')) {
        headers['Lrclib-Client'] = LYRICS_CLIENT_ID;
        if (LYRICS_APP_ID) headers['Lrclib-App-Id'] = LYRICS_APP_ID;
    }
    // lrcmux ve lrc.red istemci kimliği ister (User-Agent / kendi başlıkları)
    if (url.startsWith('https://api.lrcmux.dev/')) headers['X-User-Agent'] = LYRICS_CLIENT_ID;
    if (url.startsWith('https://lrc.red/')) headers['X-User-Agent'] = LYRICS_CLIENT_ID;
    // Deezer CORS başlığı göndermiyor; yalnız arka plan (host izinli) çağrısı çalışır

    fetch(url, { signal: ctrl.signal, headers })
        .then(async (res) => {
            let json = null;
            let text = null;
            try {
                const raw = await res.text();
                // LyricsDB gibi text/plain döndüren kaynaklar (LRC gövdesi) için ham metin de taşınır
                try {
                    json = raw ? JSON.parse(raw) : null;
                } catch (_) {
                    text = raw;
                }
            } catch (_) {
                console.warn('[Roketatar] fetch/parse hatası:', _);
            }
            // Sunucu saati (saat kayması düzeltmesi için) — Date header saniye hassasiyetinde
            const dateHeader = res.headers && res.headers.get ? res.headers.get('Date') : null;
            // 429'da gerçek bekleme süresi Retry-After'da gelir
            const retryAfter = res.headers && res.headers.get ? parseInt(res.headers.get('Retry-After') || '0', 10) || 0 : 0;
            sendResponse({ ok: res.ok, status: res.status, json, text, date: dateHeader, retryAfter });
        })
        .catch((err) => {
            sendResponse({ ok: false, status: 0, json: null, error: String((err && err.message) || err) });
        })
        .finally(() => clearTimeout(timer));

    return true; // yanıt asenkron
});

// Otomatik güncelleme — ortak modül (self-update.js)
importScripts('update-store.js', 'self-update.js');
rkInitSelfUpdate('https://raw.githubusercontent.com/Memati8383/CheatGlobalTema/main/Roketatar%20Discord/manifest.json', '../crx/roketatar-discord.crx');
