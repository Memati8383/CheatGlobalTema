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

    function parseLastLrcTime(lrcText) {
        if (!lrcText || typeof lrcText !== 'string') return 0;
        const matches = [...lrcText.matchAll(/\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\]/g)];
        if (matches.length === 0) return 0;
        const last = matches[matches.length - 1];
        return parseInt(last[1], 10) * 60 + parseInt(last[2], 10);
    }

    function isLrcComplete(data, durationSec) {
        if (!data || !data.syncedLyrics) return false;
        if (durationSec > 45) {
            const lastSec = parseLastLrcTime(data.syncedLyrics);
            return lastSec / durationSec >= 0.7;
        }
        return true;
    }

    // /api/get doğrudan kayıt döndürürken findBestLrcMatch'in süzgeçlerinden geçmez.
    // Süre 45 sn'den fazla saparsa sözler şarkıya oturuyor mu diye kapsamaya bakılır;
    // süre tutsa bile sözlerin şarkıyı aşıp aşmadığı (%135 üstü) reddedilir.
    function isAcceptableLyrics(data, durationSec) {
        if (!data) return false;
        if (data.instrumental) return true; // söz yok ama kayıt geçerli: enstrümantal
        if (!data.syncedLyrics && !data.plainLyrics) return false;
        if (!(durationSec > 0)) return true;
        const metaOk = !(data.duration > 0) || Math.abs(data.duration - durationSec) <= MAX_DURATION_DRIFT_SEC;
        if (data.syncedLyrics && durationSec > 45) {
            const cov = parseLastLrcTime(data.syncedLyrics) / durationSec;
            if (cov > 1.35 || cov < 0.5) return false; // sözler şarkıya oturmuyor
            if (!metaOk && !(cov >= 0.75 && cov <= 1.2)) return false;
            return true;
        }
        return metaOk;
    }

    function chooseBetterLyrics(existing, candidate, durationSec) {
        if (!candidate) return existing;
        if (!existing) return candidate;

        const candSynced = Boolean(candidate.syncedLyrics);
        const existSynced = Boolean(existing.syncedLyrics);

        if (candSynced && !existSynced) return candidate;
        if (!candSynced && existSynced) return existing;

        if (candSynced && existSynced && durationSec > 45) {
            const candCov = parseLastLrcTime(candidate.syncedLyrics) / durationSec;
            const existCov = parseLastLrcTime(existing.syncedLyrics) / durationSec;
            if (candCov > existCov + 0.15) return candidate;
            if (existCov > candCov + 0.15) return existing;
            const candLines = (candidate.syncedLyrics.match(/\n/g) || []).length;
            const existLines = (existing.syncedLyrics.match(/\n/g) || []).length;
            if (candLines > existLines + 5) return candidate;
        }
        return existing;
    }

    const VERSION_MISMATCH_RE = /\b(live|canl[ıi]|remix|rmx|acoustic|akustik|instrumental|karaoke|sped up|slowed|nightcore|reverb|8d|cover|demo|taylor'?s version)\b/i;
    // Sanatçı adı bilinmiyorsa (YouTube kanalı vb.) bu etiketli kayıtlar kabul edilmez.
    const COVER_LABEL_RE = /\b(cover|karaoke|tribute|instrumental|remix|rmx|nightcore|sped up|slowed|8d|reverb|demo)\b/i;
    // Süre farkı bu eşiği aşan kayıt, şarkının başka bir sürümüdür: senkronu kaydırır, hiç almamak daha iyi.
    const MAX_DURATION_DRIFT_SEC = 45;

})(typeof window !== 'undefined' ? window : globalThis);
