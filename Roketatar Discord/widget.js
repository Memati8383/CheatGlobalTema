/**
 * Roketatar Discord Widget — CheatGlobal sayfalarına enjekte edilen cam panel.
 *
 * Akış: Lanyard WebSocket → varlık (Spotify / Rustify / YouTube / oyun) → DOM.
 * Yanında karaoke motoru var: söz kaynakları (LRCLIB, lrc.red, lrcmux, LyricsDB),
 * zamanlama/offset kalibrasyonu ve 5 satırlık ya da kayan (constellation) sahne.
 * Tüm durum chrome.storage.local + localStorage'da tutulur; içerik shadow DOM'da
 * çizilir, sayfanın CSS'inden etkilenmez.
 */
(function () {
    'use strict';

    // Saf ayrıştırma yardımcıları — lib/discord-lyrics.js (window.__rkLyrics).
    const {
        esc,
        render5LineHtml,
        norm,
        parseLastLrcTime,
        isLrcComplete,
        isAcceptableLyrics,
        chooseBetterLyrics,
        VERSION_MISMATCH_RE,
        findBestLrcMatch,
        rankLrcCandidates,
        convertPlainLyricsToTimedLines,
        estimateVocalDuration,
        injectInstrumentalBreaks,
        parseLRC,
        parseLrcRed,
        stripWordTags,
        linesToLrc
    } = window.__rkLyrics || {};

    // Saf yardımcılar: lib/ dosyasından (tek global window.__rkPure).
    const { cleanSongTitle, detectLyricsLang, countSyllables, TITLE_NOISE_WORDS, TITLE_BRACKET_NOISE_RE } = window.__rkPure || {};

    function formatDuration(ms) {
        if (!ms || ms < 0 || isNaN(ms)) return '00:00';
        const sec = Math.floor(ms / 1000);
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }

    function rkWidgetVersion() {
        try {
            if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.getManifest === 'function') {
                return String(chrome.runtime.getManifest().version || '');
            }
        } catch (_) {
            /* yut */
        }
        return '';
    }

})();
// ---- Sessiz hata görünürlüğü: konsolda iz bırak, davranışı değiştirme ----
window.addEventListener('error', (e) => {
    try {
        console.warn('[Roketatar] hata:', e.message, e.filename, e.lineno);
    } catch (_) {
        /* yut */
    }
});
window.addEventListener('unhandledrejection', (e) => {
    try {
        console.warn('[Roketatar] yakalanmayan promise:', e.reason);
    } catch (_) {
        /* yut */
    }
});
