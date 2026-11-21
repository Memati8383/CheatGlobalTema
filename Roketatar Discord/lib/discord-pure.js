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
    function detectLyricsLang(texts) {
        let letters = 0,
            special = 0,
            trHits = 0;
        const trWord = /^(ve|bir|bu|ben|sen|biz|siz|için|icin|çok|cok|sana|bana|seni|beni|değil|degil|gibi|kadar|artık|artik|yok|neden|şimdi|simdi|hala)$/i;
        for (const t of texts) {
            const s = String(t || '');
            const lm = s.match(/\p{L}/gu);
            letters += lm ? lm.length : 0;
            const sm = s.match(/[ığşİĞŞ]/g);
            special += sm ? sm.length : 0;
            for (const w of s.split(/\s+/)) {
                if (trWord.test(w.replace(/[^\p{L}]/gu, ''))) trHits++;
            }
        }
        if (letters === 0) return 'other';
        return special / letters >= 0.012 || trHits >= 4 ? 'tr' : 'other';
    }

    function countSyllables(word, lang) {
        const w = String(word || '')
            .toLowerCase()
            .replace(/[^\p{L}]/gu, '');
        if (!w) return 0;
        if (lang === 'tr') {
            // Türkçede her ünlü bir hecedir
            const v = w.match(/[aeıioöuüâîû]/g);
            return Math.max(1, v ? v.length : 0);
        }
        // İngilizce & diğerleri: ünlü grupları, sondaki sessiz "e" düşülür
        const groups = w.match(/[aeiouyáàâäãåéèêëíìîïóòôöõúùûüıø]+/g);
        let n = groups ? groups.length : 0;
        if (n > 1 && /[^aeiouy]e$/.test(w) && !/[^aeiouy]le$/.test(w)) n -= 1;
        return Math.max(1, n);
    }
    // 5-Dizeli Pencere Hesaplayıcı (2 Önceki, 1 Aktif, 2 Sonraki)
    function get5LineWindow(lines, activeIdx) {
        const slots = [];
        for (let offset = -2; offset <= 2; offset++) {
            const idx = activeIdx + offset;
            if (idx >= 0 && idx < lines.length) {
                slots.push({ text: lines[idx].text, idx: idx, offset: offset });
            } else {
                slots.push({ text: '', idx: -1, offset: offset });
            }
        }
        return slots;
    }

    // Birim testleri için dışa açık (davranış değişmez).

    root.__rkPure = Object.assign(root.__rkPure || {}, { cleanSongTitle, detectLyricsLang, countSyllables, get5LineWindow, TITLE_NOISE_WORDS, TITLE_BRACKET_NOISE_RE });
})(typeof window !== 'undefined' ? window : globalThis);
