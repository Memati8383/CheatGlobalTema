// Roketatar Discord — lirik ayrıştırma ve eşleştirme katmanı.
// Saf fonksiyonlardan oluşur: LRC okuma, aday puanlama, düz sözü zamanlama, 5 satırlık
// sahne HTML'i burada üretilir. Ana widget IIFE'sine bağımlı değildir; yardımcı
// fonksiyonları (dil, hece, 5 satır penceresi) window.__rkPure'dan alır.
(function (root) {
    'use strict';
    const __pure = root.__rkPure || {};
    const detectLyricsLang = __pure.detectLyricsLang;
    const countSyllables = __pure.countSyllables;
    const get5LineWindow =
        typeof __pure.get5LineWindow === 'function'
            ? __pure.get5LineWindow
            : function (lines, activeIdx) {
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
              };
    // Enjeksiyon: ana IIFE 'strict match' tercihini getter ile bağlar.
    let getStrictMatch = () => false;

    function norm(str) {
        if (!str) return '';
        return str
            .toString()
            .toLowerCase()
            .replace(/ı/g, 'i')
            .replace(/ğ/g, 'g')
            .replace(/ü/g, 'u')
            .replace(/ş/g, 's')
            .replace(/ö/g, 'o')
            .replace(/ç/g, 'c')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

})(typeof window !== 'undefined' ? window : globalThis);
