// Roketatar — ortak otomatik güncelleme modülü (service worker)
// background.js tarafından importScripts() ile yüklenir (önce update-store.js).
//
// Fail-closed akış: crx.sha256.sig -> CRX hash -> build_manifest.json.sig -> her dosya hash'i.
// Herhangi biri tutmazsa staging silinir, kayıtlı `verified` kaydına DOKUNULMAZ, reload YOK.
// Hepsi geçerse tek yazmayla verified (+ önceki nesil) yazılır, SONRA reload edilir.
// Durum makinesi update-store.js içindedir (saf mantık, chrome.* yok, adaptörle enjekte edilir).
'use strict';

const RK_VERIFIED_KEY = 'rk_update_verified';
const RK_VERIFIED_PREV_KEY = 'rk_update_verified_prev';
const RK_PENDING_RELOAD_KEY = 'rk_pending_tab_reload';
const RK_LAST_RELOAD_KEY = 'rk_last_reload';
const RK_RELOAD_WINDOW_MS = 10 * 60 * 1000;
const RK_FORUM_TAB_URLS = ['*://cheatglobal.com/*', '*://*.cheatglobal.com/*'];

// ---------------------------------------------------------------- sürüm karşılaştırma

// Segment sayısı sınırsız; "-" sonrası prerelease; hatalı girdi sessizce 0 olmaz, throw eder.
function rkParseVer(v) {
    const s = String(v == null ? '' : v).trim();
    if (!s) throw new Error('rkParseVer: bos surum');
    const dash = s.indexOf('-');
    const core = dash === -1 ? s : s.slice(0, dash);
    const pre = dash === -1 ? null : s.slice(dash + 1);
    if (!core) throw new Error('rkParseVer: gecersiz surum ' + s);
    const nums = core.split('.').map((seg) => {
        if (!/^\d+$/.test(seg)) throw new Error('rkParseVer: numerik olmayan segment ' + seg);
        return parseInt(seg, 10);
    });
    let preParts = null;
    if (pre !== null) {
        if (!pre) throw new Error('rkParseVer: bos prerelease ' + s);
        preParts = pre.split('.').map((p) => {
            if (p === '') throw new Error('rkParseVer: bos prerelease segmenti ' + s);
            return p;
        });
    }
    return { nums, pre: preParts };
}

function rkCmpPrerelease(a, b) {
    if (!a && !b) return 0;
    if (!a) return 1; // prerelease yok -> release, prerelease'ten büyük
    if (!b) return -1;
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) {
        const x = a[i];
        const y = b[i];
        if (x === undefined) return -1;
        if (y === undefined) return 1;
        const xn = /^\d+$/.test(x);
        const yn = /^\d+$/.test(y);
        if (xn && yn) {
            const xi = parseInt(x, 10);
            const yi = parseInt(y, 10);
            if (xi !== yi) return xi < yi ? -1 : 1;
        } else if (xn !== yn) {
            return xn ? -1 : 1; // numerik < alfanumerik
        } else if (x !== y) {
            return x < y ? -1 : 1;
        }
    }
    return 0;
}

function rkCmpVer(a, b) {
    const pa = rkParseVer(a);
    const pb = rkParseVer(b);
    const n = Math.max(pa.nums.length, pb.nums.length);
    for (let i = 0; i < n; i++) {
        const x = pa.nums[i] || 0;
        const y = pb.nums[i] || 0;
        if (x !== y) return x > y ? 1 : -1;
    }
    return rkCmpPrerelease(pa.pre, pb.pre);
}

// ---------------------------------------------------------------- imza & sha256

// Ed25519 SPKI açık anahtar (base64) — keys/update_signing.pub ile aynı pin.
// GENERATED — elle düzenlemeyin (scripts/gen_pubkey_const.py)
const RK_UPDATE_PUBKEY_SPKI = 'MCowBQYDK2VwAyEAjieGbqXxDbGzNp4ViJqEMwueF5o4mXXrGNhP2ZBGCKI=';

function rkB64ToBytes(b64) {
    const bin = atob(String(b64 || '').replace(/\s+/g, ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

async function rkVerifyManifest(rawText, sigB64) {
    try {
        if (!sigB64) return false;
        const key = await crypto.subtle.importKey('spki', rkB64ToBytes(RK_UPDATE_PUBKEY_SPKI), { name: 'Ed25519' }, false, ['verify']);
        const rawBytes = new TextEncoder().encode(String(rawText));
        return await crypto.subtle.verify({ name: 'Ed25519' }, key, rkB64ToBytes(sigB64.trim()), rawBytes);
    } catch (_) {
        return false;
    }
}

function rkHex(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
    return out;
}

async function rkSha256Hex(buf) {
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return rkHex(new Uint8Array(digest));
}

async function rkFetchText(url) {
    try {
        const res = await fetch(url + '?t=' + Date.now(), { cache: 'no-store' });
        if (!res.ok) return null;
        return await res.text();
    } catch (_) {
        return null;
    }
}

// Koşullu istek: If-None-Match ile ETag; 304'te gövde yok, bayt indirilmez.
// cache-buster (?t=) YOK — ETag/304'u bozar.
async function rkFetchConditional(url, etag) {
    try {
        const headers = {};
        if (etag) headers['If-None-Match'] = String(etag);
        const res = await fetch(url, { cache: 'no-store', headers });
        if (res.status === 304) return { status: 304, ok: false, body: null, etag: etag || null };
        const body = await res.text();
        const newEtag = res.headers && typeof res.headers.get === 'function' ? res.headers.get('etag') : null;
        return { status: res.status, ok: !!res.ok, body, etag: newEtag };
    } catch (_) {
        return { status: 0, ok: false, body: null, etag: null };
    }
}

async function rkFetchBuf(url) {
    try {
        const res = await fetch(url + '?t=' + Date.now(), { cache: 'no-store' });
        if (!res.ok) return null;
        return await res.arrayBuffer();
    } catch (_) {
        return null;
    }
}

// Downgrade kilidi kararı: yalnız daha yüksek sürüm güncelleme sayılır.
function rkShouldUpdate(remoteVersion, localVersion) {
    return rkCmpVer(remoteVersion, localVersion) > 0;
}

// Reload kararı tek yerden: yalnızca zincir uçtan uca doğrulanınca true.
function rkShouldReload(status) {
    return status === RK_STATUS_APPLIED_NEEDS_RELOAD;
}

// ---------------------------------------------------------------- adaptör (store'a geçirilir)

let RK_STORE = null;

function rkGetStore() {
    if (RK_STORE) return RK_STORE;
    if (typeof RKUpdateStore === 'undefined') return null;
    RK_STORE = RKUpdateStore.createUpdateStore({
        storage: {
            get: (k) => chrome.storage.local.get(k),
            set: (o) => chrome.storage.local.set(o)
        },
        fetchText: rkFetchText,
        fetchBuf: rkFetchBuf,
        verify: rkVerifyManifest,
        sha256Hex: rkSha256Hex,
        fetchConditional: rkFetchConditional,
        now: () => Date.now()
    });
    return RK_STORE;
}

// Dışa açık ince sarmalayıcılar (davranış store içinde).
async function rkStageUpdate(baseUrl, crxName) {
    const s = rkGetStore();
    if (!s) return { ok: false, error: 'store yok' };
    const r = await s.stage(baseUrl, crxName);
    if (!r.ok) console.warn('[rk] güncelleme doğrulanamadı: ' + r.error);
    return r;
}

async function rkCommitVerified() {
    const s = rkGetStore();
    if (!s) return false;
    return (await s.commit()) !== null;
}

function rkClearStaging() {
    const s = rkGetStore();
    if (s) s.clearStaging();
}

async function rkRollback() {
    // prev'e dönüş yalnız bu açık çağrıyla olur; otomatik downgrade yoktur.
    const s = rkGetStore();
    if (!s) return null;
    return await s.rollback();
}

async function rkStartupState() {
    try {
        const g = await chrome.storage.local.get(RK_VERIFIED_KEY);
        const v = g && g[RK_VERIFIED_KEY];
        if (!v || !v.version || !v.crx_sha256) return 'unverified';
        if (String(v.version) !== String(chrome.runtime.getManifest().version)) return 'unverified';
        return 'verified';
    } catch (_) {
        return 'unverified';
    }
}

// ---------------------------------------------------------------- döngü

// Durum adları update-store.js ile aynıdır: doğrulandı != uygulandı.
// "güncellendi" yalnızca APPLIED_NEEDS_RELOAD ile birlikte söylenir:
// doğrulandı — yeniden yükleme sonrası etkin.
const RK_STATUS_REJECTED = 'REJECTED';
const RK_STATUS_APPLIED_NEEDS_RELOAD = 'APPLIED_NEEDS_RELOAD';

let RK_LAST_STATUS = 'idle';
function rkGetLastStatus() {
    return RK_LAST_STATUS;
}

// Forum sekmelerini al. chrome.tabs.query({url}) 'tabs' izni istemez; host_permissions
// (*://cheatglobal.com/*, *://*.cheatglobal.com/*) URL alanını görmeye yeter.
// Boş dönerse tüm sekmeleri çekip host eşleşmesiyle süz (fallback).
const RK_FORUM_HOST_RE = /^https?:\/\/([^.]+\.)*cheatglobal\.com(\/|$)/i;
async function rkQueryForumTabs() {
    try {
        const filtered = await chrome.tabs.query({ url: RK_FORUM_TAB_URLS });
        if (filtered && filtered.length) return filtered;
    } catch (_) {
        /* yut */
    }
    try {
        const all = await chrome.tabs.query({});
        return (all || []).filter((t) => t && RK_FORUM_HOST_RE.test(String(t.url || '')));
    } catch (_) {
        return [];
    }
}

async function rkCheckSelfUpdate(manifestUrl, crxName) {
    try {
        const baseUrl = manifestUrl.replace(/[^/]*$/, '');
        const local = chrome.runtime.getManifest().version;

        // Hafif sonda: tek koşullu istek. 304 ya da sürüm eşitse tam indirme yok.
        const store = rkGetStore();
        if (store && typeof store.probe === 'function') {
            const pr = await store.probe(baseUrl, local);
            if (!pr.needFull) {
                RK_LAST_STATUS = 'UP_TO_DATE';
                return;
            }
        }

        const st = await rkStageUpdate(baseUrl, crxName || 'crx.crx');
        if (!st.ok) {
            RK_LAST_STATUS = RK_STATUS_REJECTED;
            return;
        }

        let cmp;
        try {
            cmp = rkCmpVer(st.version, local);
        } catch (e) {
            console.warn('[rk] sürüm ayrıştırılamadı: ' + String((e && e.message) || e));
            rkClearStaging();
            RK_LAST_STATUS = RK_STATUS_REJECTED;
            return;
        }

        // Downgrade kilidi: aynı veya daha düşük sürüm atlanır (geri dönüş yalnız rkRollback).
        if (cmp <= 0) {
            if (cmp === 0) {
                await rkCommitVerified(); // kurulu sürüm doğrulandı
                if (store && typeof store.markScanned === 'function') {
                    try {
                        await store.markScanned(st.version, st.crx_sha256);
                    } catch (_) {
                        console.warn('[Roketatar] doğrulama adımı hatası:', _);
                    }
                }
                RK_LAST_STATUS = 'guncel';
            } else {
                rkClearStaging(); // eski sürüm immutably atlanır
                RK_LAST_STATUS = 'guncel';
            }
            return;
        }

        // Aynı sürüme art arda reload'u engelle: son reload edilen sürüm + zaman, 10 dk pencere.
        try {
            const g = await chrome.storage.local.get(RK_LAST_RELOAD_KEY);
            const last = g && g[RK_LAST_RELOAD_KEY];
            if (last && last.version === st.version && Date.now() - Number(last.ts || 0) < RK_RELOAD_WINDOW_MS) {
                RK_LAST_STATUS = 'guncel';
                return;
            }
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }

        if (!(await rkCommitVerified())) return; // yazma başarısız -> reload yok
        if (store && typeof store.markScanned === 'function') {
            try {
                await store.markScanned(st.version, st.crx_sha256);
            } catch (_) {
                console.warn('[Roketatar] doğrulama adımı hatası:', _);
            }
        }
        // Üç aşamalı kapı: stage ok -> commit ok -> durum APPLIED_NEEDS_RELOAD.
        // rkShouldReload false dönerse reload çağrılmaz.
        RK_LAST_STATUS = RK_STATUS_APPLIED_NEEDS_RELOAD;
        if (!rkShouldReload(RK_LAST_STATUS)) return;
        try {
            chrome.storage.local.set({ [RK_LAST_RELOAD_KEY]: { version: st.version, ts: Date.now() } });
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        try {
            const tabs = await rkQueryForumTabs();
            for (const t of tabs) {
                try {
                    chrome.tabs.sendMessage(t.id, { type: 'RK_PAGE_RELOAD' });
                } catch (_) {
                    /* yut */
                }
            }
        } catch (_) {
            /* yut */
        }
        try {
            chrome.storage.local.set({ [RK_PENDING_RELOAD_KEY]: Date.now() });
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        setTimeout(() => {
            try {
                chrome.runtime.reload();
            } catch (_) {
                /* yut */
            }
        }, 1200);
    } catch (_) {
        /* yut */
    }
}

function rkInitSelfUpdate(manifestUrl, crxName) {
    (async () => {
        const state = await rkStartupState();
        if (state !== 'verified') {
            // İlk doğrulama: kurulu sürümün kendisi doğrulanırsa verified yazılır.
            await rkCheckSelfUpdate(manifestUrl, crxName);
            if ((await rkStartupState()) !== 'verified') {
                console.warn('[rk] doğrulanmamış durum — güncelleme döngüsü başlamıyor');
                return;
            }
        }
        try {
            // Jitter: ilk tetikleme 3-5 dk arası rastgele; periyot 3 dk.
            chrome.alarms.create('rk-self-update', {
                delayInMinutes: 3 + Math.random() * 2,
                periodInMinutes: 3
            });
            chrome.alarms.onAlarm.addListener((a) => {
                if (a && a.name === 'rk-self-update') rkCheckSelfUpdate(manifestUrl, crxName);
            });
            chrome.runtime.onInstalled.addListener(() => {
                rkCheckSelfUpdate(manifestUrl, crxName);
            });
            chrome.runtime.onStartup.addListener(() => {
                rkCheckSelfUpdate(manifestUrl, crxName);
            });
        } catch (_) {
            /* yut */
        }
        rkCheckSelfUpdate(manifestUrl, crxName);
    })();
}

// Kendini yeniledikten sonra açık forum sekmelerini bir kez yenile (content script yeniden yüklensin).
(async function rkHandlePendingReload() {
    try {
        const data = await chrome.storage.local.get(RK_PENDING_RELOAD_KEY);
        const ts = Number(data && data[RK_PENDING_RELOAD_KEY]) || 0;
        if (!ts) return;
        await chrome.storage.local.remove(RK_PENDING_RELOAD_KEY);
        if (Date.now() - ts > 120000) return;
        setTimeout(async () => {
            try {
                const tabs = await rkQueryForumTabs();
                for (const t of tabs) {
                    try {
                        chrome.tabs.reload(t.id);
                    } catch (_) {
                        /* yut */
                    }
                }
            } catch (_) {
                /* yut */
            }
        }, 900);
    } catch (_) {
        /* yut */
    }
})();

// Birim testleri için dışa açık (davranış değişmez).
try {
    self.__rkTestExports = Object.assign(self.__rkTestExports || {}, {
        rkCmpVer,
        rkParseVer,
        rkShouldUpdate,
        rkShouldReload,
        rkCheckSelfUpdate,
        rkGetLastStatus,
        rkQueryForumTabs,
        rkStageUpdate,
        rkCommitVerified,
        rkStartupState,
        rkClearStaging,
        rkRollback,
        rkGetStore,
        rkVerifyManifest,
        rkSha256Hex
    });
} catch (_) {
    console.warn('[Roketatar] doğrulama adımı hatası:', _);
}
