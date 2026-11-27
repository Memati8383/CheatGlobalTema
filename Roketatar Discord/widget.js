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

    function resolveAssetUrl(appId, asset) {
        if (!asset) return null;
        if (asset.startsWith('mp:external/')) {
            return `https://media.discordapp.net/${asset.replace('mp:', '')}`;
        }
        if (asset.startsWith('spotify:')) {
            return `https://i.scdn.co/image/${asset.replace('spotify:', '')}`;
        }
        if (asset.startsWith('http://') || asset.startsWith('https://')) return asset;
        if (appId) return `https://cdn.discordapp.com/app-assets/${appId}/${asset}.png`;
        return null;
    }

    try {
        window.__rkTestExports = Object.assign(window.__rkTestExports || {}, {
            cleanSongTitle,
            detectLyricsLang,
            countSyllables,
            parseLRC,
            injectInstrumentalBreaks,
            findBestLrcMatch,
            norm,
            // Entegrasyon testi için: gerçek fetchLyrics akışını sürmek üzere test hook'ları
            fetchLyrics: (trackId, song, artist, album, dur, session) => fetchLyrics(trackId, song, artist, album, dur, session),
            getLyricsLines: () => currentLyricsLines,
            setLyricsFlags: (opts) => {
                if (!opts) return;
                if (typeof opts.spotify === 'boolean') isSpotifyLyricsEnabled = opts.spotify;
                if (typeof opts.youtube === 'boolean') isYouTubeLyricsEnabled = opts.youtube;
            }
        });
    } catch (_) {
        /* yut */
    }

    // Tek bir kelimenin zamanlama ağırlığı + ardından gelen nefes payı
    function wordTimingInfo(word, lang) {
        const trimmed = String(word || '').trim();
        const core = trimmed.replace(/^[(\[{"'“‘]+|[)\]},;:!?.…"'”’]+$/g, '');
        const syl = Math.max(1, countSyllables(core, lang));
        let weight = syl;
        // "Tavsi-", "ha-" gibi takılmalar kısa sürer
        if (/^[(\[]?\p{L}{1,6}-+[)\]]?[,.]?$/u.test(trimmed)) weight *= 0.6;
        // "yannnnn", "oooff" gibi uzatmalar daha uzun sürer
        if (/(\p{L})\1{2,}/iu.test(core)) weight *= 1.8;
        let pauseAfter = 0;
        if (/[.!?…]["')\]]?$/.test(trimmed)) pauseAfter = 0.2;
        else if (/[,;:]["')\]]?$/.test(trimmed)) pauseAfter = 0.11;
        return { syl, weight: Math.max(0.3, weight), pauseAfter };
    }

    function isInstrumentalLine(text) {
        if (!text) return true;
        const t = text.trim();
        if (!t) return true;
        return /^([♪♫♩♬\s\-_.,~*#]+|\((instrumental|solo|music|enstrümantal|beat drop|intro|outro|applause)\)|\[(instrumental|solo|music|enstrümantal|beat drop|intro|outro|applause)\])$/i.test(t);
    }

    function getActiveMusicSession(data) {
        if (!data) return null;

        // 1. Spotify Önceliği
        if (data.listening_to_spotify && data.spotify) {
            const sp = data.spotify;
            return {
                type: 'spotify',
                track_id: sp.track_id || sp.sync_id || sp.song,
                song: sp.song,
                artist: sp.artist,
                album: sp.album,
                album_art_url: sp.album_art_url,
                timestamps: sp.timestamps,
                badgeIcon: '🟢',
                badgeText: 'Spotify',
                badgeClass: 'rk-dw-badge-spotify'
            };
        }

        // 1b. Rustify (3. parti Spotify istemcisi) — Discord'da ayrı aktivite olarak görünür,
        //     Lanyard'ın spotify alanı boş gelir; details=şarkı, state=sanatçı.
        const rustifyAct = (data.activities || []).find((a) => a && /rustify/i.test(a.name || ''));
        if (rustifyAct && (rustifyAct.details || rustifyAct.state)) {
            const rs = rustifyAct;
            const rsImg = resolveAssetUrl(rs.application_id, rs.assets?.large_image) || rs.assets?.large_image || '';
            return {
                type: 'spotify',
                track_id: rs.details_url || rs.details + '_' + rs.state,
                song: rs.details || '',
                artist: rs.state || '',
                album: 'Spotify',
                album_art_url: rsImg,
                timestamps: rs.timestamps,
                badgeIcon: '🎵',
                badgeText: 'Rustify',
                badgeClass: 'rk-dw-badge-spotify'
            };
        }

        // 2. PreMiD YouTube & YouTube Music Entegrasyonu (Gelişmiş Başlık Ayrıştırma)
        const ytAct = (data.activities || []).find(
            (a) => (a.name === 'YouTube' || a.name === 'YouTube Music' || (a.name === 'PreMiD' && a.details) || a.name === 'Watch Together') && (a.details || a.state)
        );

        if (ytAct) {
            let rawDetails = (ytAct.details || '').trim();
            let rawState = (ytAct.state || '').trim();

            let artist = '';
            let song = rawDetails;

            // Çoklu ayraç desteği: hyphen (-), en-dash (–), em-dash (—), pipe (|), colon (:)
            const sepRegex = /\s+[-–—|:]\s+/;

            if (sepRegex.test(rawDetails)) {
                const parts = rawDetails.split(sepRegex);
                artist = parts[0].trim();
                song = parts.slice(1).join(' - ').trim();
            } else if (rawState && sepRegex.test(rawState)) {
                const parts = rawState.split(sepRegex);
                artist = parts[0].trim();
                song = parts.slice(1).join(' - ').trim();
            } else if (rawState) {
                if (/^by\s+/i.test(rawState)) {
                    artist = rawState.replace(/^by\s+/i, '').trim();
                } else if (!/^(playing|listening|watching|video|stream)/i.test(rawState) && !/\d+\s*(views|görüntülenme)/i.test(rawState)) {
                    artist = rawState;
                }
            }

            artist = artist
                .replace(/\s*-\s*Topic$/i, '')
                .replace(/VEVO$/i, '')
                .replace(/\s*[\[\(].*?[\]\)]/g, '')
                .trim();

            // Plak şirketi ve kanal isimlerini sanatçı olarak algılamayı önle
            if (/^(netd|pollen|vevo|wmg|sony|universal|warnermusic|muzik|müzik|records|entertainment|production|yapım)/i.test(artist.replace(/\s+/g, ''))) {
                artist = '';
            }

            const cleanSong = cleanSongTitle(song) || cleanSongTitle(rawDetails) || ytAct.name;
            const channelClean = rawState.replace(/^by\s+/i, '').trim();
            const isLabelChannel = /^(netd|pollen|vevo|wmg|sony|universal|warnermusic|muzik|müzik|records|entertainment|production|yapım)/i.test(channelClean.replace(/\s+/g, ''));
            const cleanArt = cleanSongTitle(artist) || (!isLabelChannel && !channelClean.includes('views') ? cleanSongTitle(channelClean) : '');
            const largeImg = resolveAssetUrl(ytAct.application_id, ytAct.assets?.large_image);

            // PreMiD Duraklatma (Paused) Tespiti
            const isPaused = Boolean(
                (ytAct.assets?.small_text && /pause|durdur/i.test(ytAct.assets.small_text)) ||
                (ytAct.assets?.small_image && /pause/i.test(ytAct.assets.small_image)) ||
                (ytAct.state && /paused/i.test(ytAct.state)) ||
                (ytAct.details && /paused/i.test(ytAct.details))
            );

            // timestamps.start key'e EKLENMEZ; böylece pause/unpause'da şarkı ID'si değişmez ve sözler sıfırlanmaz!
            const uniqueKey = `yt_${cleanSong}_${cleanArt}`.toLowerCase().replace(/[^a-z0-9_]/g, '_');

            return {
                type: 'youtube',
                track_id: uniqueKey,
                isPaused: isPaused,
                raw_title: rawDetails,
                song: cleanSong,
                artist: cleanArt,
                album: ytAct.name || 'YouTube',
                album_art_url: largeImg || 'https://www.youtube.com/s/desktop/f1725b81/img/favicon_144x144.png',
                timestamps: ytAct.timestamps || { start: serverNow() },
                badgeIcon: isPaused ? '⏸' : '▶',
                badgeText: isPaused ? 'Durduruldu' : ytAct.name || 'YouTube',
                badgeClass: isPaused ? 'rk-dw-badge-paused' : 'rk-dw-badge-youtube'
            };
        }

        return null;
    }

    function makeDefaultTempo(lang) {
        return {
            lang: lang || 'other',
            sylPerSec: 4.2,
            secPerSyl: 1 / 4.2,
            wordsPerSec: 2.4,
            secPerWord: 1 / 2.4,
            isSlow: false,
            isFast: false
        };
    }

    function resolveTempo(cachedTempo, lines) {
        return cachedTempo && cachedTempo.sylPerSec && cachedTempo.lang ? cachedTempo : computeTrackTempo(lines);
    }

    // Şarkının gerçek "hece/saniye" hızını, kesintisiz (kısa aralıklı) satırlardan ölçer.
    // Satır aralığı nefes/duraklama da içerdiği için en yavaş oranlar değil, %70'lik dilim alınır.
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
