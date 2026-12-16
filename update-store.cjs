// Roketatar — güncelleme depo durum makinesi (saf mantık, chrome.* yok).
// Tüm I/O adaptörden gelir: { storage:{get,set}, fetchText, fetchBuf, verify, sha256Hex, now,
// fetchConditional(url, etag) -> { status, ok, body, etag } }
// Test: tests/store.test.mjs (sahte adaptör).
(function (root) {
    'use strict';

    const K_VERIFIED = 'rk_update_verified';
    const K_PREV = 'rk_update_verified_prev';
    const K_PROBE = 'rk_update_probe'; // { etag, version, crx_sha256, fullTs, checkedTs }
    const FULL_SCAN_MAX_MS = 12 * 60 * 60 * 1000; // tam tarama en fazla 12 saatte bir zorunlu

    // Durum adları: 'doğrulandı' ile 'uygulandı' ayrı şeylerdir.
    // Zincir uçtan uca doğrulandıysa APPLIED_NEEDS_RELOAD döner; reload YALNIZ bu durumda çağrılır.
    const STATUS_UP_TO_DATE = 'UP_TO_DATE';
    const STATUS_APPLIED_NEEDS_RELOAD = 'APPLIED_NEEDS_RELOAD';
    const STATUS_REJECTED = 'REJECTED';
    const STATUS_LABELS = {
        [STATUS_UP_TO_DATE]: 'güncel',
        [STATUS_APPLIED_NEEDS_RELOAD]: 'doğrulandı — yeniden yükleme sonrası etkin',
        [STATUS_REJECTED]: 'doğrulanamadı'
    };

    // Zincir sonucu → durum. stage() false ise REJECTED (reload yok).
    function transition(stageOk, cmp) {
        if (!stageOk) return STATUS_REJECTED;
        if (cmp > 0) return STATUS_APPLIED_NEEDS_RELOAD;
        return STATUS_UP_TO_DATE;
    }

    function shouldReload(status) {
        return status === STATUS_APPLIED_NEEDS_RELOAD;
    }

    function createUpdateStore(deps) {
        let staging = null; // doğrulanmış yük; commit edilmeden yalnızca burada durur

        function now() {
            return depTime();
        }
        function depTime() {
            return deps && typeof deps.now === 'function' ? deps.now() : Date.now();
        }

        // Sıra: crx.sha256.sig -> CRX hash -> build_manifest.json.sig -> her dosya hash'i.
        async function stage(baseUrl, crxName) {
            staging = null;
            try {
                const crxShaRaw = await deps.fetchText(baseUrl + 'crx.sha256');
                const crxShaSig = await deps.fetchText(baseUrl + 'crx.sha256.sig');
                if (!crxShaRaw || !crxShaSig) throw new Error('crx.sha256/sig yok');
                if (!(await deps.verify(crxShaRaw, crxShaSig))) throw new Error('crx.sha256 imzası doğrulanamadı');
                const wantSha = crxShaRaw.trim().toLowerCase();

                const crxBuf = await deps.fetchBuf(baseUrl + crxName);
                if (crxBuf === null || crxBuf === undefined) throw new Error('CRX indirilemedi');
                const gotSha = await deps.sha256Hex(crxBuf);
                if (gotSha !== wantSha) throw new Error('CRX sha256 uyuşmuyor');

                const bmRaw = await deps.fetchText(baseUrl + 'build_manifest.json');
                const bmSig = await deps.fetchText(baseUrl + 'build_manifest.json.sig');
                if (!bmRaw || !bmSig) throw new Error('build_manifest/sig yok');
                if (!(await deps.verify(bmRaw, bmSig))) throw new Error('build_manifest imzası doğrulanamadı');
                let bm;
                try {
                    bm = JSON.parse(bmRaw);
                } catch (_) {
                    throw new Error('build_manifest JSON değil');
                }
                if (!bm || !bm.version || !bm.files) throw new Error('build_manifest şeması geçersiz');

                const names = Object.keys(bm.files);
                if (names.length === 0) throw new Error('build_manifest boş');
                for (const rel of names) {
                    const buf = await deps.fetchBuf(baseUrl + rel);
                    if (buf === null || buf === undefined) throw new Error('dosya indirilemedi: ' + rel);
                    const h = await deps.sha256Hex(buf);
                    if (h !== String(bm.files[rel] || '').toLowerCase()) {
                        throw new Error('dosya hash uyuşmazlığı: ' + rel);
                    }
                }

                staging = { version: String(bm.version), crx_sha256: gotSha, ts: depTime() };
                return { ok: true, version: staging.version, crx_sha256: gotSha };
            } catch (e) {
                staging = null; // staging dizinini sil
                return { ok: false, error: String((e && e.message) || e) };
            }
        }

        function getStaging() {
            return staging;
        }

        function clearStaging() {
            staging = null;
        }

        // ---- hafif sürüm sondası: tek koşullu istek (If-None-Match) ----
        // Sürüm eşitse veya 304 ise tam indirme yok. Tam tarama en fazla 12 saatte bir zorunlu.
        async function readProbe() {
            const g = await deps.storage.get(K_PROBE);
            return (g && g[K_PROBE]) || null;
        }

        async function probe(baseUrl, localVersion) {
            const prev = await readProbe();
            const forceFull = !prev || depTime() - Number(prev.fullTs || 0) >= FULL_SCAN_MAX_MS;
            if (forceFull) return { needFull: true, reason: 'full-12h', requests: 0, bytes: 0 };
            if (typeof deps.fetchConditional !== 'function') {
                return { needFull: true, reason: 'no-conditional-adapter', requests: 0, bytes: 0 };
            }
            const res = await deps.fetchConditional(baseUrl + 'manifest.json', prev.etag || null);
            if (!res || res.status === 304) {
                await deps.storage.set({ [K_PROBE]: { ...prev, checkedTs: depTime() } });
                return { needFull: false, reason: '304', requests: 1, bytes: 0 };
            }
            const body = res && typeof res.body === 'string' ? res.body : '';
            if (res.ok && body) {
                let v = null;
                try {
                    v = JSON.parse(body).version;
                } catch (_) {
                    console.warn('[Roketatar] fetch/parse hatası:', _);
                }
                if (v && String(v) === String(localVersion)) {
                    await deps.storage.set({
                        [K_PROBE]: {
                            ...prev,
                            etag: res.etag || prev.etag || null,
                            version: String(v),
                            checkedTs: depTime()
                        }
                    });
                    return { needFull: false, reason: 'version-equal', requests: 1, bytes: body.length };
                }
            }
            return { needFull: true, reason: 'version-changed', requests: 1, bytes: body.length };
        }

        // Tam tarama tamamlandı: fullTs + son doğrulanmış hash kaydı.
        async function markScanned(version, crxSha256) {
            const prev = (await readProbe()) || {};
            await deps.storage.set({
                [K_PROBE]: {
                    etag: prev.etag || null,
                    version: version || prev.version || null,
                    crx_sha256: crxSha256 || prev.crx_sha256 || null,
                    checkedTs: depTime(),
                    fullTs: depTime()
                }
            });
        }

        async function readVerified() {
            const g = await deps.storage.get(K_VERIFIED);
            return (g && g[K_VERIFIED]) || null;
        }

        async function readPrev() {
            const g = await deps.storage.get(K_PREV);
            return (g && g[K_PREV]) || null;
        }

        // Hepsi geçtiyse: TEK yazmayla verified + önceki nesil (prev). Prev tek nesil.
        async function commit() {
            if (!staging) return null; // yarıda hata -> pointer dönmez
            const g = await deps.storage.get(K_VERIFIED);
            const prev = (g && g[K_VERIFIED]) || null;
            await deps.storage.set({ [K_VERIFIED]: staging, [K_PREV]: prev });
            return staging;
        }

        // prev'e dönüş yalnız AÇIK çağrıyla (rollback); otomatik downgrade yok.
        // Takas: verified <-> prev (ikinci rollback başlangıç durumuna döner, kendine değil).
        async function rollback() {
            const g = await deps.storage.get(K_VERIFIED);
            const cur = (g && g[K_VERIFIED]) || null;
            const prev = await readPrev();
            if (!prev) return null;
            await deps.storage.set({ [K_VERIFIED]: prev, [K_PREV]: cur });
            return prev;
        }

        return {
            stage,
            getStaging,
            clearStaging,
            readVerified,
            readPrev,
            commit,
            rollback,
            probe,
            markScanned,
            readProbe,
            transition,
            shouldReload
        };
    }

    const api = {
        createUpdateStore,
        K_VERIFIED,
        K_PREV,
        STATUS_UP_TO_DATE,
        STATUS_APPLIED_NEEDS_RELOAD,
        STATUS_REJECTED,
        STATUS_LABELS,
        transition,
        shouldReload,
        K_PROBE,
        FULL_SCAN_MAX_MS
    };
    root.RKUpdateStore = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
