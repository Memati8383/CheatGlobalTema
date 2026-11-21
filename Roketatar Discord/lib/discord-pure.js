// Roketatar Discord — saf metin yardımcıları.
// Başlık temizleme, dil tespiti, hece sayımı ve 5 satırlık pencere hesabı.
// Bağımlılığı yoktur; widget.js ve discord-lyrics.js ortak kullanır.
(function (root) {
    'use strict';

    // Parantez içindeki gürültüyü (official, lyrics, feat. ...) siler. Kelime sınırı kullanır; böylece
    // "Song (With Me)" gibi gerçek alt başlıklar korunur.
    const TITLE_NOISE_WORDS =
        'official|music video|lyric video|lyrics?|video|audio|klip|clip|visuali[sz]er|feat\\.?|ft\\.?|featuring|prod\\.?|remaster(?:ed)?(?:\\s+\\d{4})?|deluxe|radio edit|bonus track|hd|4k|mv|(?:album|single|radio|explicit|clean|extended|original)\\s+version';
    const TITLE_BRACKET_NOISE_RE = new RegExp('\\s*[\\[\\(][^\\]\\)]*\\b(?:' + TITLE_NOISE_WORDS + ')(?![\\p{L}\\d])[^\\]\\)]*[\\]\\)]', 'giu');

    function cleanSongTitle(title) {
        if (!title) return '';
        let out = String(title)
            .replace(TITLE_BRACKET_NOISE_RE, '')
            .replace(/\s+[-–—|]\s+(?:official|music video|lyric video|lyrics?|audio|video|klip|clip|visuali[sz]er|netd)\b.*$/gi, '')
            .replace(/\s+[-–—]\s+[^-–—]*\b(?:remaster(?:ed)?|version|single|deluxe|radio edit|bonus track)\b.*$/gi, '')
            .replace(/["'“”]/g, '');
        // feat./ft. yalnızca ayırıcıya (- – — | () kadar silinir.
        // "Eminem ft. Rihanna - Love The Way You Lie" → "Eminem - Love The Way You Lie" (başlık korunur).
        const noFeat = out.replace(/\s+(?:feat\.?|ft\.?|featuring)\s+[^-–—|(]*?(?=\s*[-–—|(]|\s*$)/gi, '');
        if (noFeat !== out) out = noFeat.replace(TITLE_BRACKET_NOISE_RE, '');
        return out.replace(/\s+/g, ' ').trim();
    }

    // ------------------------------------------------------------
    // Dil & hece yardımcıları (kelime zamanlaması için)
    // ------------------------------------------------------------
})(typeof window !== 'undefined' ? window : globalThis);
