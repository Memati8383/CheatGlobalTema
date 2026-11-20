// Roketatar Tema — Windows bildirim köprüsü (service worker)
// Her bildirim türü kendi ikonu, rengi, süresi ve benzersiz kimliğiyle oluşturulur.
const ROKETATAR_LINK_PREFIX = 'roketatarNotif:';

const NOTIFY_TYPES = {
    message: { icon: 'notify-message.png', duration: 7000, priority: 2 },
    thread: { icon: 'notify-thread.png', duration: 7000, priority: 2 },
    admin: { icon: 'notify-admin.png', duration: 12000, priority: 2 },
    offline: { icon: 'notify-offline.png', duration: 9000, priority: 1 },
    test: { icon: 'notify-test.png', duration: 6000, priority: 1 }
};
const DEFAULT_KIND = 'test';
const FALLBACK_ICON = 'icon128.png';

// Aynı türden aynı içerikli bildirimler üst üste biniyorsa tekrar göstermeyi engelle
const recentFingerprints = new Map();
const FINGERPRINT_TTL_MS = 6000;

function roketatarStoreLink(id, href) {
    try {
        chrome.storage.local.set({ [ROKETATAR_LINK_PREFIX + id]: href });
    } catch (_) {
        console.warn('[Roketatar] storage hatası:', _);
    }
}

function roketatarRemoveLink(id, cb) {
    const key = ROKETATAR_LINK_PREFIX + id;
    try {
        chrome.storage.local.get(key, (data) => {
            const href = (data && data[key]) || '';
            chrome.storage.local.remove(key, () => {
                if (cb) cb(href);
            });
        });
    } catch (_) {
        if (cb) cb('');
    }
}

function roketatarOpenLink(id) {
    roketatarRemoveLink(id, (href) => {
        try {
            chrome.notifications.clear(id);
        } catch (_) {
            /* yut */
        }
        if (href) {
            try {
                chrome.tabs.create({ url: href });
            } catch (_) {
                /* yut */
            }
        }
    });
}

function scheduleAutoDismiss(id, ms) {
    // Windows'ta requireInteraction:false zaten toast'u kapatır; bu süre Action Center'daki
    // kalıntıyı da temizler. Worker uyursa OS kapatması devreye girer.
    try {
        setTimeout(
            () => {
                try {
                    chrome.notifications.clear(id);
                } catch (_) {
                    /* yut */
                }
                roketatarRemoveLink(id);
            },
            Math.max(1000, ms | 0)
        );
    } catch (_) {
        /* yut */
    }
}

function roketatarCreate(id, options, done) {
    chrome.notifications.create(id, options, () => {
        const err = chrome.runtime.lastError;
        if (!err) {
            done(true);
            return;
        }
        // Eski Chrome butonları veya yüksek priority'yi reddederse sade sürüme düş
        const safe = {
            type: 'basic',
            iconUrl: options.iconUrl,
            title: options.title,
            message: options.message
        };
        chrome.notifications.create(id, safe, () => {
            const err2 = chrome.runtime.lastError;
            done(!err2);
        });
    });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.type !== 'roketatar-notify') return false;
    if (sender.id !== chrome.runtime.id) return false;

    const kind = NOTIFY_TYPES[msg.kind] ? msg.kind : DEFAULT_KIND;
    const spec = NOTIFY_TYPES[kind];

    const title = String(msg.title || 'Roketatar');
    const message = String(msg.body || msg.message || '');
    const context = String(msg.context || 'CheatGlobal');

    // Aynı bildirimi birkaç saniye içinde tekrar üretme (periyodik tarama gürültüsü)
    const fp = kind + '|' + title + '|' + message;
    const now = Date.now();
    for (const [k, t] of recentFingerprints) {
        if (now - t > FINGERPRINT_TTL_MS) recentFingerprints.delete(k);
    }
    if (recentFingerprints.has(fp)) {
        try {
            sendResponse({ ok: true, id: null, deduped: true });
        } catch (_) {
            /* yut */
        }
        return false;
    }
    recentFingerprints.set(fp, now);

    const id = 'rk-' + kind + '-' + now + '-' + Math.random().toString(36).slice(2, 8);

    const duration = typeof msg.duration === 'number' && msg.duration > 0 ? msg.duration : spec.duration;

    (async () => {
        const iconUrl = await roketatarResolveIcon(msg, spec);
        const options = {
            type: 'basic',
            iconUrl,
            title,
            message,
            contextMessage: context,
            priority: spec.priority,
            requireInteraction: false,
            silent: false
        };
        if (msg.href && Array.isArray(msg.buttons) && msg.buttons.length) {
            options.buttons = msg.buttons.slice(0, 2).map((b) => ({
                title: String((b && b.title) || 'Aç').slice(0, 24)
            }));
        }
        if (msg.href) roketatarStoreLink(id, msg.href);

        roketatarCreate(id, options, (ok) => {
            if (ok) scheduleAutoDismiss(id, duration);
            try {
                sendResponse({ ok, id: ok ? id : null });
            } catch (_) {
                /* yut */
            }
        });
    })();
    return true;
});

// Bildirim ikonu: uzak görsele (ör. yönetici avatarı) izin ver, başarısızsa tür ikonuna düş
const rkIconCache = new Map();
const RK_ICON_CACHE_TTL_MS = 10 * 60 * 1000;

async function roketatarResolveIcon(msg, spec) {
    const raw = String(msg.iconFile || '').trim();
    if (/^https?:\/\//i.test(raw)) {
        const hit = rkIconCache.get(raw);
        if (hit && Date.now() - hit.ts < RK_ICON_CACHE_TTL_MS) return hit.data;
        try {
            const res = await fetch(raw, { credentials: 'omit' });
            if (res.ok) {
                const blob = await res.blob();
                if ((blob.type || '').startsWith('image/')) {
                    const buf = new Uint8Array(await blob.arrayBuffer());
                    let binary = '';
                    for (let i = 0; i < buf.length; i += 0x8000) {
                        binary += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
                    }
                    const data = 'data:' + blob.type + ';base64,' + btoa(binary);
                    if (rkIconCache.size > 100) rkIconCache.clear();
                    rkIconCache.set(raw, { data, ts: Date.now() });
                    return data;
                }
            }
        } catch (_) {
            console.warn('[Roketatar] fetch/parse hatası:', _);
        }
        return chrome.runtime.getURL(spec.icon || FALLBACK_ICON);
    }
    if (raw) return chrome.runtime.getURL(raw);
    return chrome.runtime.getURL(spec.icon || FALLBACK_ICON);
}

chrome.notifications.onClicked.addListener((id) => {
    roketatarOpenLink(id);
});

chrome.notifications.onButtonClicked.addListener((id, buttonIndex) => {
    roketatarOpenLink(id);
});

chrome.notifications.onClosed.addListener((id) => {
    roketatarRemoveLink(id);
});

// ---------------------------------------------------------------- konu medya embed indirme (YouTube)
// Akış: içerik betiği video kimliğini yollar → burada ilgili YouTube istemcisiyle
// oynatıcı yanıtı çözülür → en iyi akış chrome.downloads ile indirilir.

const RK_UA_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const RK_UA_ANDROID_VR = 'com.google.android.apps.youtube.vr.oculus/1.62.27 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip';
const RK_YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const RK_EMBED_CACHE_TTL_MS = 5 * 60 * 1000;
const rkEmbedCache = new Map();

// YouTube istemci adayları: biri reddederse sıradakine geçilir.
// ANDROID_VR başta: 2026 itibarıyla PoToken istemeyen, akış URL'i döndüren istemci.
// WEB_EMBEDDED_PLAYER/ANDROID artık PoToken ya da oturum istiyor — yedekte duruyor.
const RK_YT_CLIENTS = [
    {
        name: 'ANDROID_VR',
        version: '1.62.27',
        num: '28',
        ua: RK_UA_ANDROID_VR,
        extra: {
            androidSdkVersion: 32,
            osName: 'Android',
            osVersion: '12L',
            userAgent: RK_UA_ANDROID_VR
        }
    },
    { name: 'WEB_EMBEDDED_PLAYER', version: '2.20250101.00.00', num: '56', ua: RK_UA_DESKTOP },
    {
        name: 'ANDROID',
        version: '19.35.36',
        num: '3',
        ua: 'com.google.android.youtube/19.35.36 (Linux; U; Android 11) gzip',
        extra: { androidSdkVersion: 30, osName: 'Android', osVersion: '11' }
    }
];

async function rkYtEmbedContext(videoId) {
    // Embed sayfasından geçerli innertube anahtarı + sürüm çekilir (sabit anahtar gömülmez).
    const res = await fetch('https://www.youtube.com/embed/' + encodeURIComponent(videoId) + '?hl=tr', {
        headers: { 'User-Agent': RK_UA_DESKTOP },
        credentials: 'omit'
    });
    if (!res.ok) return null;
    const html = await res.text();
    const km = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
    const vm = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/);
    return { key: km ? km[1] : '', version: vm ? vm[1] : '' };
}

async function rkYtPlayer(ctx, client, videoId) {
    const version = client.name === 'WEB_EMBEDDED_PLAYER' && ctx.version ? ctx.version : client.version;
    const c = { clientName: client.name, clientVersion: version, hl: 'tr', gl: 'TR', ...(client.extra || {}) };
    const url = 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false' + (ctx.key ? '&key=' + ctx.key : '');
    const res = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'User-Agent': client.ua,
            'X-Youtube-Client-Name': client.num,
            'X-Youtube-Client-Version': version
        },
        credentials: 'omit',
        body: JSON.stringify({ context: { client: c }, videoId, contentCheckOk: true, racyCheckOk: true })
    });
    if (!res.ok) return null;
    return res.json();
}

// streamingData içinden indirilebilir akışları çıkar; ilerici (sesli) varsa onu, yoksa
// en iyi video + en iyi ses çiftini döndür.
function rkYtPickStreams(data) {
    const sd = data && data.streamingData;
    if (!sd) return null;
    const title = (data.videoDetails && data.videoDetails.title) || '';
    const formats = (sd.formats || []).filter((f) => f && f.url);
    const audioBearing = formats.filter((f) => f.audioQuality || f.audioSampleRate);
    const mp4 = (a, b) => {
        const am = /mp4/i.test(a.mimeType || '');
        const bm = /mp4/i.test(b.mimeType || '');
        if (am !== bm) return am ? -1 : 1;
        return (b.height || 0) - (a.height || 0) || (b.bitrate || 0) - (a.bitrate || 0);
    };
    if (audioBearing.length) {
        const best = audioBearing.sort(mp4)[0];
        return {
            title,
            kind: 'progressive',
            url: best.url,
            ext: /webm/i.test(best.mimeType || '') ? 'webm' : 'mp4',
            quality: best.qualityLabel || best.quality || '',
            hasAudio: true
        };
    }
    const adaptive = (sd.adaptiveFormats || []).filter((f) => f && f.url);
    const videos = adaptive.filter((f) => /^video\//i.test(f.mimeType || '') && (f.height || 0) <= 1080).sort((a, b) => (b.height || 0) - (a.height || 0) || (b.bitrate || 0) - (a.bitrate || 0));
    const audios = adaptive.filter((f) => /^audio\//i.test(f.mimeType || '')).sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
    if (!videos.length) return null;
    const v = videos[0];
    return {
        title,
        kind: 'split',
        quality: v.qualityLabel || String(v.height || ''),
        video: { url: v.url, ext: /webm/i.test(v.mimeType || '') ? 'webm' : 'mp4' },
        audio: audios.length ? { url: audios[0].url, ext: 'm4a' } : null,
        hasAudio: false
    };
}

async function rkYtResolve(videoId) {
    const hit = rkEmbedCache.get(videoId);
    if (hit && Date.now() - hit.ts < RK_EMBED_CACHE_TTL_MS) return hit.data;
    const ctx = await rkYtEmbedContext(videoId).catch(() => null);
    for (const client of RK_YT_CLIENTS) {
        try {
            const data = await rkYtPlayer(ctx || { key: '', version: '' }, client, videoId);
            const pick = rkYtPickStreams(data);
            if (pick) {
                rkEmbedCache.set(videoId, { data: pick, ts: Date.now() });
                return pick;
            }
        } catch (_) {
            console.warn('[Roketatar] YouTube çözümleme adımı hatası:', _);
        }
    }
    return null;
}

function rkSanitizeFileName(name) {
    return (
        String(name || '')
            .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 80) || 'video'
    );
}

function rkChromeDownload(opts) {
    return new Promise((resolve) => {
        try {
            chrome.downloads.download(opts, (id) => {
                const err = chrome.runtime.lastError;
                resolve({ id: id || null, error: err ? err.message || 'indirme başlatılamadı' : '' });
            });
        } catch (_) {
            resolve({ id: null, error: 'downloads API yok' });
        }
    });
}

// YouTube dışı sağlayıcılar: sayfadaki doğrudan mp4 bağlantısını bul.
// og:video meta, <video>/<source> etiketi ve gömülü JSON'daki kaçışlı URL'ler.
function rkGenericCollectUrls(html) {
    const out = [];
    const push = (u) => {
        if (!u) return;
        let s = String(u)
            .replace(/\\u0026/g, '&')
            .replace(/\\\//g, '/')
            .replace(/&amp;/g, '&')
            .replace(/^"|"$/g, '');
        if (!/^https?:\/\//i.test(s)) return;
        if (!/\.mp4(?:[?#]|$)/i.test(s)) return;
        if (!out.includes(s)) out.push(s);
    };
    for (const m of html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:video(?::url|:secure_url)?|twitter:player:stream)["'][^>]*content=["']([^"']+)["']/gi)) {
        push(m[1]);
    }
    for (const m of html.matchAll(/<source[^>]+src=["']([^"']+)["']/gi)) push(m[1]);
    for (const m of html.matchAll(/https?:\\?\/\\?\/[^"'\s<>]+?\.mp4[^"'\s<>]*/gi)) push(m[0]);
    return out;
}

async function rkGenericResolve(url) {
    const res = await fetch(url, {
        headers: {
            'User-Agent': RK_UA_DESKTOP,
            'Accept-Language': 'tr,en;q=0.9',
            Accept: 'text/html,application/xhtml+xml'
        },
        credentials: 'omit'
    });
    if (!res.ok) return null;
    const html = await res.text();
    const urls = rkGenericCollectUrls(html);
    if (!urls.length) return null;
    return { url: urls[0] };
}

async function rkEmbedDownload(msg) {
    if (msg.provider === 'youtube') {
        const videoId = String(msg.videoId || '');
        if (!RK_YT_ID_RE.test(videoId)) return { ok: false, error: 'geçersiz video kimliği' };
        const pick = await rkYtResolve(videoId);
        if (!pick) return { ok: false, error: 'video akışı çözülemedi' };
        return rkYtDownloadPick(pick, videoId);
    }
    // Diğer sağlayıcılar: verilen sayfa bağlantısından doğrudan mp4 çıkar.
    let target = '';
    try {
        target = new URL(String(msg.url || '')).href;
    } catch (_) {
        target = '';
    }
    if (!target || !/^https?:\/\//i.test(target)) return { ok: false, error: 'geçersiz medya bağlantısı' };
    const pick = await rkGenericResolve(target).catch((e) => {
        console.warn('[Roketatar] genel medya çözümleme hatası:', e);
        return null;
    });
    if (!pick) return { ok: false, error: 'video akışı çözülemedi' };
    const base = rkSanitizeFileName((msg.name || msg.provider || 'video') + '-' + Date.now());
    const dl = await rkChromeDownload({ url: pick.url, filename: base + '.mp4' });
    if (dl.error) return { ok: false, error: dl.error };
    return { ok: true, filename: base + '.mp4' };
}

async function rkYtDownloadPick(pick, videoId) {
    const base = rkSanitizeFileName(pick.title || 'video-' + videoId);
    if (pick.kind === 'split') {
        const v = await rkChromeDownload({ url: pick.video.url, filename: base + ' [video].' + pick.video.ext });
        if (v.error) return { ok: false, error: v.error };
        if (pick.audio) {
            const a = await rkChromeDownload({ url: pick.audio.url, filename: base + ' [ses].m4a' });
            return { ok: true, filename: base + ' [video].' + pick.video.ext, split: true, audioError: a.error || '' };
        }
        return { ok: true, filename: base + ' [video].' + pick.video.ext, split: true };
    }
    const res = await rkChromeDownload({ url: pick.url, filename: base + '.' + pick.ext });
    if (res.error) return { ok: false, error: res.error };
    return { ok: true, filename: base + '.' + pick.ext };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.type !== 'rk-embed-download') return false;
    if (sender.id !== chrome.runtime.id) return false;
    rkEmbedDownload(msg)
        .then((r) => {
            try {
                sendResponse(r);
            } catch (_) {
                /* yut */
            }
        })
        .catch((e) => {
            console.warn('[Roketatar] embed indirme hatası:', e);
            try {
                sendResponse({ ok: false, error: 'beklenmeyen hata' });
            } catch (_) {
                /* yut */
            }
        });
    return true;
});

// Otomatik güncelleme — ortak modül (self-update.js)
importScripts('update-store.js', 'self-update.js');
rkInitSelfUpdate('https://raw.githubusercontent.com/Memati8383/CheatGlobalTema/main/Roketatar%20Tema/manifest.json', '../crx/roketatar-tema.crx');
