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

})(typeof self !== 'undefined' ? self : globalThis);
