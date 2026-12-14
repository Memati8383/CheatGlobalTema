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
    function computeTrackTempo(lines) {
        if (!Array.isArray(lines) || lines.length < 2) return makeDefaultTempo();
        const isSung = (l) => Boolean(l && l.text && !l.isInstrumental && !isInstrumentalLine(l.text));
        const lang = detectLyricsLang(lines.filter(isSung).map((l) => l.text));

        const rates = [];
        for (let i = 0; i < lines.length - 1; i++) {
            const cur = lines[i];
            const next = lines[i + 1];
            if (!isSung(cur) || !next || next.isInstrumental) continue;
            const gap = next.time - cur.time;
            if (gap < 0.5 || gap > 7.5) continue;
            const syl = cur.text
                .split(/\s+/)
                .filter(Boolean)
                .reduce((a, w) => a + countSyllables(w, lang), 0);
            if (syl < 2) continue;
            rates.push(syl / gap);
        }
        if (rates.length < 4) return makeDefaultTempo(lang);

        rates.sort((a, b) => a - b);
        const sylPerSec = Math.max(1.6, Math.min(9.5, rates[Math.floor((rates.length - 1) * 0.7)]));
        const wordsPerSec = sylPerSec / (lang === 'tr' ? 2.2 : 1.4);
        return {
            lang,
            sylPerSec,
            secPerSyl: 1 / sylPerSec,
            wordsPerSec,
            secPerWord: 1 / wordsPerSec,
            isSlow: sylPerSec < 3.0,
            isFast: sylPerSec > 6.0
        };
    }

    if (window.__CG_DISCORD_WIDGET_LOADED__) return;
    window.__CG_DISCORD_WIDGET_LOADED__ = true;

    // ============================================================
    // Depolama anahtarları, tercihler ve sabitler
    // ============================================================
    const STORAGE_KEY_ID = 'rk_discord_user_id';
    const STORAGE_KEY_PARTNER = 'rk_discord_partner_id';
    const STORAGE_KEY_CACHED_PARTNER = 'rk_dw_cached_partner';
    const STORAGE_KEY_COLLAPSED = 'rk_dw_collapsed';
    const STORAGE_KEY_WIDTH = 'rk_dw_custom_width';
    const STORAGE_KEY_HEIGHT = 'rk_dw_custom_height';
    const STORAGE_KEY_FLOATING_LYRICS = 'rk_dw_floating_lyrics';
    const STORAGE_KEY_OFFSET = 'rk_dw_lyric_offset';
    const STORAGE_KEY_TRACK_OFFSETS = 'rk_dw_track_offsets';
    const STORAGE_KEY_VIEW_MODE = 'rk_dw_view_mode'; // 'cover' | 'lyrics' (default: 'cover')
    const STORAGE_KEY_LYRIC_STYLE = 'rk_dw_lyric_style'; // 'aurora' | 'neon' | 'cinema' | 'classic' (default: 'aurora')
    const STORAGE_KEY_SPOTIFY_LYRICS = 'rk_dw_spotify_lyrics'; // boolean (default: true)
    const STORAGE_KEY_YT_LYRICS = 'rk_dw_yt_lyrics'; // boolean (default: false)
    const STORAGE_KEY_STRICT_MATCH = 'rk_dw_strict_match'; // boolean (default: true)
    const STORAGE_KEY_WORD_STRETCH = 'rk_dw_word_stretch'; // boolean (default: true)
    const STORAGE_KEY_AUTO_SYNC = 'rk_dw_auto_sync'; // boolean (default: true)
    const STORAGE_KEY_LRC_CACHE = 'rk_dw_lrc_cache_v2'; // chrome.storage.local: { cacheKey: {lines, tempo, ...} }

    const NOT_FOUND_TTL_MS = 5 * 60 * 1000; // "söz bulunamadı" sonucu 5 dk hatırlanır
    // Kaynak listesi değişince eski negatif kayıt geçersiz olur (yeni kaynak eklenince hemen denenir)
    const LYRICS_SOURCE_VERSION = 'lrclib+lrcmux+lrcred+lyricsdb-v1';
    const MAX_PERSISTED_LYRICS = 120; // kalıcı söz önbelleği üst sınırı (şarkı sayısı)
    const MAX_TRACK_OFFSETS = 400; // şarkı başına kayıtlı ofset üst sınırı

    const DEFAULT_WIDGET_WIDTH = 326;
    let customWidth = DEFAULT_WIDGET_WIDTH;
    let customHeight = null;
    let isFloatingLyricsEnabled = true;
    let viewModePreference = 'cover';
    let lyricStylePreference = 'aurora';
    let isSpotifyLyricsEnabled = true;
    let isYouTubeLyricsEnabled = false;
    let isStrictMatchEnabled = true;
    // Katı eşleşme tercihini lirik modülüne canlı getter olarak bağla (bellekte sabit kalmasın).
    try {
        window.__rkLyrics && window.__rkLyrics.bind({ getStrict: () => isStrictMatchEnabled });
    } catch (_) {
        /* yut */
    }
    let isWordStretchEnabled = true;
    let isAutoSyncEnabled = true;

    const LYRIC_STYLES = {
        aurora: { label: 'Aurora', icon: '✦', desc: 'İpek Şampanya & Krom Işıltı' },
        neon: { label: 'Neon', icon: '⚡', desc: 'Cyberpunk Apple Music Glow' },
        cinema: { label: 'Sinema', icon: '🎬', desc: 'Tipografik Altyazı & Odak' },
        classic: { label: 'Klasik', icon: '♫', desc: 'Sade Minimalist Dize' }
    };

    function cycleLyricStyle() {
        const keys = Object.keys(LYRIC_STYLES);
        const curIdx = keys.indexOf(lyricStylePreference);
        const next = keys[(curIdx + 1) % keys.length];
        saveLyricStyle(next);
    }

    function saveLyricStyle(style) {
        if (!LYRIC_STYLES[style]) style = 'aurora';
        lyricStylePreference = style;
        chrome.storage.local.set({ [STORAGE_KEY_LYRIC_STYLE]: style });
        applyLyricStyle(style);
        showSyncToast(`✦ Söz Stili: ${LYRIC_STYLES[style].label} (${LYRIC_STYLES[style].desc})`, 1300);
        if (currentPresence && !isEditing) {
            renderPresence(currentPresence);
        }
    }

    function applyLyricStyle(style) {
        const wEl = document.getElementById('rk-discord-widget');
        if (wEl) wEl.setAttribute('data-lyric-style', style);
        const streamEl = rkGet('rk-dw-stream-container');
        if (streamEl) streamEl.setAttribute('data-lyric-style', style);
    }

    // ============================================================
    // Çalışma zamanı durumu (varlık, soket, sahne, ölçüler)
    // ============================================================
    let currentUserId = null;
    let currentPartnerId = null;
    let cachedPartner = null;
    let ws = null;
    let heartbeatTimer = null;
    let fallbackPollTimer = null;
    let liveTickerTimer = null;
    let isCollapsed = false;
    let isObsMode = false;
    let isEditing = false;
    let currentPresence = null;
    let partnerPresence = null;
    let widgetEl = null;
    let floatingStreamEl = null;
    let currentConstellationLineIdx = -1;
    let currentConstellationWordIdx = -1;
    let isZoomed = false;
    let zoomedWordIdx = -1;
    let lastTrackPlaybackKey = '';
    let lastTrackId = '';
    let lastValidElapsedMs = 0;
    let lastValidTrackStart = 0;
    let lastKnownTrackDurationMs = 0;
    let currentLyricsFetchSeq = 0;
    let reconnectTimer = null;
    let reconnectAttempts = 0;
    let persistLyricsTimer = null;
    let currentTrackTempo = makeDefaultTempo();
    let currentTrackAutoOffsetMs = 0;
    let perTrackOffsets = {};

    // --- Söz senkronu: sunucu saati, otomatik offset, kaynak sırası ---
    const memoryLyricsCache = {};
    let currentLyricsTrackId = null;
    let currentLyricsLines = []; // [{ time: number, text: string }]
    let isLyricsLoading = false;
    let showWidget5Line = false;
    let lastActiveLyricIdx = -1;
    let lastScatterLineIdx = -1;
    let lastScatterWordIdx = -1;
    let lyricOffsetMs = 0;
    // Sistem saati ile sunucu (Discord/Lanyard) saati arasındaki fark. Yerel saat kaymışsa
    // (ör. +25 sn) şarkı sözü senkronu sistemli olarak kayar; bu farkı düzeltiyoruz.
    let serverClockOffsetMs = 0;
    let clockSyncInFlight = false;

    function serverNow() {
        return Date.now() + serverClockOffsetMs;
    }

    // Lanyard REST cevabındaki HTTP Date başlığından saat kaymasını hesapla. Date başlığı
    // saniyeye yuvarlanmıştır (±500ms); RTT'nin ortasına göre farkı alırız.
    async function syncServerClock() {
        if (clockSyncInFlight || !currentUserId) return;
        clockSyncInFlight = true;
        const t0 = Date.now();
        try {
            const r = await fetchJson(`https://api.lanyard.rest/v1/users/${encodeURIComponent(currentUserId)}`);
            const t1 = Date.now();
            if (r && r.date) {
                const parsed = Date.parse(r.date);
                if (!isNaN(parsed)) {
                    const mid = (t0 + t1) / 2;
                    const offset = Math.round(parsed + 500 - mid);
                    if (Math.abs(offset) < 120000) serverClockOffsetMs = offset;
                }
            }
        } catch (_) {
            console.warn('[Roketatar] fetch/parse hatası:', _);
        }
        clockSyncInFlight = false;
    }

    function showSyncToast(message, durationMs = 2800) {
        let toastEl = rkGet('rk-dw-sync-toast');
        if (!toastEl) {
            toastEl = document.createElement('div');
            toastEl.id = 'rk-dw-sync-toast';
            toastEl.className = 'rk-dw-sync-toast';
            document.body.appendChild(toastEl);
        }
        // Mesaj şarkı sözü içerebilir; innerHTML yerine yalnızca textContent kullan (XSS koruması)
        toastEl.textContent = '';
        const inner = document.createElement('div');
        inner.className = 'rk-dw-sync-toast-inner';
        const icon = document.createElement('span');
        icon.className = 'rk-dw-sync-toast-icon';
        icon.textContent = '🎯';
        const text = document.createElement('span');
        text.className = 'rk-dw-sync-toast-text';
        text.textContent = String(message == null ? '' : message);
        inner.appendChild(icon);
        inner.appendChild(text);
        toastEl.appendChild(inner);
        toastEl.classList.remove('is-leaving');
        toastEl.classList.add('is-visible');

        clearTimeout(toastEl.__rk_timer);
        toastEl.__rk_timer = setTimeout(() => {
            toastEl.classList.add('is-leaving');
            setTimeout(() => {
                toastEl.classList.remove('is-visible', 'is-leaving');
            }, 350);
        }, durationMs);
    }

    function hasChromeStorage() {
        return typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
    }

    function getLyricsCacheKey(song, artist) {
        return `rk_dw_lrc_${cleanSongTitle(song)}_${cleanSongTitle(artist)}`.toLowerCase();
    }

    // Bulunan sözler forumun localStorage'ı yerine eklentinin kendi deposuna (chrome.storage.local) yazılır.
    // En fazla MAX_PERSISTED_LYRICS şarkı tutulur (en yeniler kalır).
    const MAX_MEMORY_LYRICS = 150;
    function trimMemoryCache() {
        const keys = Object.keys(memoryLyricsCache);
        if (keys.length <= MAX_MEMORY_LYRICS) return;
        keys.sort((a, b) => (memoryLyricsCache[a].cachedAt || 0) - (memoryLyricsCache[b].cachedAt || 0));
        for (const k of keys.slice(0, keys.length - MAX_MEMORY_LYRICS)) delete memoryLyricsCache[k];
    }

    function persistLyricsCache() {
        trimMemoryCache();
        if (!hasChromeStorage()) return;
        clearTimeout(persistLyricsTimer);
        persistLyricsTimer = setTimeout(() => {
            try {
                const entries = Object.entries(memoryLyricsCache)
                    .filter(([, v]) => v && !v.notFound && Array.isArray(v.lines) && v.lines.length > 0)
                    .sort((a, b) => (b[1].cachedAt || 0) - (a[1].cachedAt || 0))
                    .slice(0, MAX_PERSISTED_LYRICS);
                const out = {};
                for (const [k, v] of entries) {
                    out[k] = {
                        // _prep gibi geçici alanlar kaydedilmez
                        lines: v.lines.map((l) => (l.isInstrumental ? { time: l.time, text: l.text, isInstrumental: true } : { time: l.time, text: l.text })),
                        tempo: v.tempo,
                        autoOffsetMs: v.autoOffsetMs || 0,
                        hasSynced: Boolean(v.hasSynced),
                        cachedAt: v.cachedAt || Date.now()
                    };
                }
                chrome.storage.local.set({ [STORAGE_KEY_LRC_CACHE]: out });
            } catch (_) {
                console.warn('[Roketatar] storage hatası:', _);
            }
        }, 1500);
    }

    // Ayarlar değişince (ör. Katı Doğrulama) "bulunamadı" kayıtları yeniden denensin
    function clearNotFoundCache() {
        for (const k of Object.keys(memoryLyricsCache)) {
            if (memoryLyricsCache[k] && memoryLyricsCache[k].notFound) delete memoryLyricsCache[k];
        }
        try {
            for (let i = sessionStorage.length - 1; i >= 0; i--) {
                const k = sessionStorage.key(i);
                if (k && k.startsWith('rk_dw_lrc_')) sessionStorage.removeItem(k);
            }
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
    }

    function tryLoadLyricsSync(trackId, song, artist, durationSec = 0) {
        if (!trackId || !song) return false;
        const cacheKey = getLyricsCacheKey(song, artist);

        const isCachedComplete = (cached) => {
            if (!cached || !Array.isArray(cached.lines) || cached.lines.length === 0) return true;
            if (durationSec > 45) {
                const lastLine = cached.lines[cached.lines.length - 1];
                const lastTime = lastLine && typeof lastLine.time === 'number' ? lastLine.time : 0;
                if (lastTime < durationSec * 0.65) return false;
            }
            return true;
        };

        let cached = memoryLyricsCache[cacheKey];
        if (!cached) {
            // Sadece "bulunamadı" kayıtları sessionStorage'da tutulur
            try {
                const raw = sessionStorage.getItem(cacheKey);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && parsed.notFound) {
                        cached = parsed;
                        memoryLyricsCache[cacheKey] = parsed;
                    }
                }
            } catch (_) {
                console.warn('[Roketatar] fetch/parse hatası:', _);
            }
        }
        if (!cached) return false;

        if (cached.notFound) {
            // Sözü olmayan şarkıda her denemede 4-6 istek atmamak için 5 dk boyunca tekrar sorma
            const fresh = cached.cachedAt && Date.now() - cached.cachedAt < NOT_FOUND_TTL_MS;
            const sameSources = cached.sources === LYRICS_SOURCE_VERSION;
            if (fresh && sameSources) {
                currentLyricsTrackId = trackId;
                currentLyricsLines = [];
                currentTrackAutoOffsetMs = 0;
                return true;
            }
            delete memoryLyricsCache[cacheKey];
            try {
                sessionStorage.removeItem(cacheKey);
            } catch (_) {
                console.warn('[Roketatar] storage hatası:', _);
            }
            return false;
        }

        if (!isCachedComplete(cached)) {
            delete memoryLyricsCache[cacheKey];
            persistLyricsCache();
            return false;
        }

        currentLyricsTrackId = trackId;
        currentLyricsLines = cached.lines || [];
        currentTrackTempo = resolveTempo(cached.tempo, currentLyricsLines);
        cached.tempo = currentTrackTempo;
        currentTrackAutoOffsetMs = cached.autoOffsetMs || 0;
        return true;
    }

    // ------------------------------------------------------------
    // Ağ katmanı: istekler arka plan servis çalışanı (background.js) üzerinden yapılır.
    // Böylece sayfanın CSP/CORS kurallarından bağımsız çalışır. Servis çalışanına ulaşılamazsa
    // doğrudan fetch'e düşülür.
    // ------------------------------------------------------------
    function bgFetchJson(url) {
        return new Promise((resolve) => {
            try {
                if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) return resolve(null);
                chrome.runtime.sendMessage({ action: 'CG_FETCH_JSON', url }, (resp) => {
                    if (chrome.runtime.lastError || !resp) return resolve(null);
                    resolve(resp);
                });
            } catch (_) {
                resolve(null);
            }
        });
    }

    const FETCH_ALLOWLIST = [
        /^https:\/\/lrclib\.net\/api\/(get|search|v2\/search)(\/|\?|$)/,
        /^https:\/\/api\.lrcmux\.dev\//,
        /^https:\/\/lrc\.red\//,
        /^https:\/\/lyricsdb\.kollod\.dev\/api\/lyrics(\?|$)/,
        /^https:\/\/api\.deezer\.com\/(search|track\/\d+)(\?|$)/,
        /^https:\/\/api\.lanyard\.rest\/v1\/users\//
    ];
    // Tarayıcı User-Agent yazamaz; LRCLIB kendi başlığını kabul ediyor (kimlikli istemci ~90 istek/dk).
    const LYRICS_CLIENT_ID = 'rk-discord-widget-extension/1.0 (https://cheatglobal.com)';
    // FILL: lrclib.net portalından alınan genel Lrclib-App-Id (gizli değil). Boşsa gönderilmez.
    const LYRICS_APP_ID = '';

    async function fetchJson(url) {
        if (!FETCH_ALLOWLIST.some((re) => re.test(String(url || '')))) {
            return { ok: false, status: 0, json: null, text: null };
        }
        const viaBg = await bgFetchJson(url);
        if (viaBg && typeof viaBg.status === 'number' && viaBg.status > 0) return viaBg;
        try {
            // Arka plan yolu yoksa doğrudan istek: başlık yine de kimlik bildirir
            const headers = { Accept: 'application/json', 'Lrclib-Client': LYRICS_CLIENT_ID };
            if (LYRICS_APP_ID) headers['Lrclib-App-Id'] = LYRICS_APP_ID;
            const res = await fetch(url, { headers });
            const raw = await res.text().catch(() => null);
            let json = null;
            let text = null;
            try {
                json = raw ? JSON.parse(raw) : null;
            } catch (_) {
                text = raw;
            }
            const retryAfter = parseInt(res.headers.get('Retry-After') || '0', 10) || 0;
            return { ok: res.ok, status: res.status, json, text, retryAfter };
        } catch (_) {
            return { ok: false, status: 0, json: null, text: null };
        }
    }

    async function lrclibJson(url) {
        for (let attempt = 0; attempt < 2; attempt++) {
            const r = await fetchJson(url);
            if (r && r.ok) return r.json;
            // LRCLIB kısa pencerede 429 dönebiliyor; Retry-After ne diyorsa o kadar bekle
            // (yoksa 1.5 sn) ve bir kez tekrar dene. 503 (bakım/yoğunluk) için de aynı.
            const retryable = r && (r.status === 429 || r.status === 503);
            if (retryable && attempt === 0) {
                const waitMs = r.status === 429 ? Math.min(10000, Math.max(1500, (r.retryAfter || 0) * 1000)) : 1200;
                await new Promise((resolve) => setTimeout(resolve, waitMs));
                continue;
            }
            return null;
        }
        return null;
    }

    // LyricsDB yedek kaynağı: LRC metni döner (text/plain). Çeviri/okunuş olmadan istenir.
    async function lyricsDbFuzzy(cleanTitle, cleanArt, durationSec) {
        if (!cleanTitle) return null;
        const enc = encodeURIComponent;
        // "Sanatçı - Şarkı" biçiminde gelen başlıklarda (PreMiD/YouTube) sanatçıyı başlıktan düşür
        let title = cleanTitle;
        if (cleanArt) {
            const escArt = cleanArt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            title = title.replace(new RegExp(`^\\s*${escArt}\\s*[-–—|]\\s*`, 'i'), '').trim() || title;
        }
        let url = `https://lyricsdb.kollod.dev/api/lyrics/fuzzy?title=${enc(title)}` + `&artist=${enc(cleanArt || '')}&format=lrc&translation=none&pronunciation=none`;
        if (durationSec > 0) url += `&duration=${Math.round(durationSec)}`;
        const r = await fetchJson(url);
        if (!r || !r.ok) return null;
        const raw = typeof r.text === 'string' ? r.text : r.json && typeof r.json.lrc === 'string' ? r.json.lrc : '';
        if (!raw || !/\[\d{2}:\d{2}/.test(raw)) return null;
        return raw;
    }

    // lrcmux: Deezer + KuGou + YouTube Music birleşik kaynağı (satır/kelime senkron JSON).
    async function lrcMuxLyrics(cleanTitle, cleanArt, durationSec) {
        if (!cleanTitle) return null;
        const enc = encodeURIComponent;
        let url = `https://api.lrcmux.dev/get?title=${enc(cleanTitle)}&artist=${enc(cleanArt || '')}`;
        if (durationSec > 0) url += `&duration=${Math.round(durationSec)}`;
        const r = await fetchJson(url);
        if (!r || !r.ok || !r.json || !Array.isArray(r.json.lines)) return null;
        // KuGou kaynaklı sonuçlar Türkçe karakterleri düşürebiliyor ("Kırdı" → "Krld"):
        // başlık/sanatçı Türkçe harf içeriyor ama sözlerde hiç yoksa bu kaydı reddet.
        const srcId = (r.json.meta && r.json.meta.source && r.json.meta.source.id) || '';
        const trCharRe = /[çğıöşüÇĞİÖŞÜ]/;
        const textAll = r.json.lines.map((l) => (l && l.text) || '').join(' ');
        if (srcId === 'kugou' && trCharRe.test(`${cleanTitle} ${cleanArt || ''}`) && !trCharRe.test(textAll)) return null;
        const lrc = linesToLrc(r.json.lines);
        if (!lrc || (lrc.match(/^\[\d{2}:\d{2}/gm) || []).length < 2) return null;
        return { lrc, source: srcId || 'lrcmux' };
    }

    // Deezer açık API'sinden ISRC: lrc.red kataloğu ISRC anahtarlı olduğu için birebir kaydı bulur.
    // (Anahtar gerekmez; sadece başlık/sanatçı araması boş dönerse çağrılır.)
    async function deezerIsrc(cleanTitle, cleanArt) {
        if (!cleanTitle) return '';
        const enc = encodeURIComponent;
        const q = `${cleanTitle} ${cleanArt || ''}`.trim();
        const s = await fetchJson(`https://api.deezer.com/search?q=${enc(q)}&limit=5`);
        const rows = s && s.ok && s.json && Array.isArray(s.json.data) ? s.json.data : [];
        const nt = norm(cleanTitle);
        const na = norm(cleanArt || '');
        // Deezer basit aramada başka şarkıyı da döndürebiliyor: başlık+sanatçı doğrulanır
        const hit = rows.find((r) => {
            const rt = norm(r && r.title);
            const ra = norm(r && r.artist && r.artist.name);
            const titleOk = rt && (rt.includes(nt) || nt.includes(rt));
            const artistOk = !na || (ra && (ra.includes(na) || na.includes(ra)));
            return titleOk && artistOk;
        });
        if (!hit || !hit.id) return '';
        const t = await fetchJson(`https://api.deezer.com/track/${hit.id}`);
        return t && t.ok && t.json && typeof t.json.isrc === 'string' ? t.json.isrc : '';
    }

    // lrc.red: ISRC anahtarlı açık katalog. Önce metin araması, boşsa Deezer ISRC'si → /s/<isrc>.lrc
    async function lrcRedLyrics(cleanTitle, cleanArt, durationSec) {
        if (!cleanTitle) return null;
        const enc = encodeURIComponent;
        const q = `${cleanTitle} ${cleanArt || ''}`.trim();
        const s = await fetchJson(`https://lrc.red/search.json?q=${enc(q)}`);
        const hits = s && s.ok && s.json && Array.isArray(s.json.hits) ? s.json.hits : [];
        const nt = norm(cleanTitle);
        const na = norm(cleanArt || '');
        let isrc = '';
        if (hits.length) {
            // başlık ve (biliniyorsa) sanatçı eşleşmesi; sonra süre yakınlığı
            const cands = hits.filter((h) => {
                const ht = norm(h.title);
                const ha = norm(h.artist);
                if (!ht) return false;
                const titleOk = ht.includes(nt) || nt.includes(ht) || nt.split(' ').some((w) => w.length > 3 && ht.includes(w));
                if (!titleOk) return false;
                if (na && na.length > 2) {
                    const first = na.split(' ')[0];
                    if (ha && !ha.includes(first) && !first.includes(ha.split(' ')[0] || '')) return false;
                }
                return true;
            });
            const pool = (cands.length ? cands : hits).slice();
            pool.sort((a, b) => {
                const da = durationSec > 0 ? Math.abs((a.duration || 0) - durationSec) : 0;
                const db = durationSec > 0 ? Math.abs((b.duration || 0) - durationSec) : 0;
                return da - db;
            });
            const pick = pool[0];
            if (pick && pick.isrc && durationSec > 0 && pick.duration && Math.abs(pick.duration - durationSec) > 12) {
                isrc = ''; // sürüm tutmuyor
            } else if (pick && pick.isrc) {
                isrc = pick.isrc;
            }
        }
        if (!isrc) isrc = await deezerIsrc(cleanTitle, cleanArt);
        if (!isrc) return null;
        const l = await fetchJson(`https://lrc.red/s/${enc(isrc)}.lrc`);
        const raw = l && l.ok && typeof l.text === 'string' ? l.text : '';
        if (!raw) return null;
        return { lrc: stripWordTags(raw), wordSource: raw, source: 'lrcred' };
    }

    async function fetchLyrics(trackId, song, artist, album, durationSec, sessionType = 'spotify') {
        if (!trackId || !song) return;

        // Platform izin kontrolü: YouTube varsayılan olarak kapalıdır veya ayardan kapatılabilir
        if (sessionType === 'youtube' && !isYouTubeLyricsEnabled) {
            currentLyricsLines = [];
            isLyricsLoading = false;
            return;
        }
        if (sessionType === 'spotify' && !isSpotifyLyricsEnabled) {
            currentLyricsLines = [];
            isLyricsLoading = false;
            return;
        }

        // Zaten bu şarkı ID'si işleniyorsa veya tamamlandıysa mükerrer istek atma!
        if (currentLyricsTrackId === trackId) return;

        const cleanTitle = cleanSongTitle(song);
        const cleanArt = cleanSongTitle(artist);
        const cacheKey = getLyricsCacheKey(song, artist);

        // 1. Hızlı önbellek kontrolü (Tamlık doğrulaması ile)
        if (tryLoadLyricsSync(trackId, song, artist, durationSec)) {
            isLyricsLoading = false;
            updateFloatingStreamVisibility();
            updateLiveTick();
            return;
        }

        const fetchSeq = ++currentLyricsFetchSeq;
        currentLyricsTrackId = trackId;
        isLyricsLoading = true;

        try {
            const hasRealArtist = Boolean(cleanArt && !/^(youtube|premid|music|vevo|watch together)$/i.test(cleanArt));
            const enc = encodeURIComponent;
            const stale = () => fetchSeq !== currentLyricsFetchSeq || currentLyricsTrackId !== trackId;
            let data = null;

            // Arama adımı: v2 özet aramasıyla adaylar süzülür, tam kayıt yalnız en iyi 3 aday için çekilir.
            // (v1 /api/search her çağrıda ~300 KB söz gövdesi indiriyordu.)
            const searchStep = async (query, title, art) => {
                if (isLrcComplete(data, durationSec)) return;
                const summaries = await lrclibJson(`https://lrclib.net/api/v2/search?${query}`);
                if (stale()) return;
                const ranked = rankLrcCandidates(summaries, title, art, durationSec);
                for (const cand of ranked.slice(0, 3)) {
                    const full = await lrclibJson(`https://lrclib.net/api/get/${cand.id}`);
                    if (stale()) return;
                    if (!full) continue;
                    const best = findBestLrcMatch([full], title, art, durationSec);
                    if (!best) continue;
                    data = chooseBetterLyrics(data, best, durationSec);
                    if (isLrcComplete(data, durationSec)) return;
                }
            };

            // 1-2. Tam eşleşme: /api/get (önce süre ile, sonra süresiz)
            if (hasRealArtist) {
                const base = `track_name=${enc(cleanTitle)}&artist_name=${enc(cleanArt)}`;
                if (durationSec > 0) {
                    data = await lrclibJson(`https://lrclib.net/api/get?${base}&duration=${Math.round(durationSec)}`);
                }
                if (!data || (!data.syncedLyrics && !data.plainLyrics)) {
                    data = await lrclibJson(`https://lrclib.net/api/get?${base}`);
                }
                // Doğrudan get kayıtları eşleştirme süzgecinden geçmez: süre/kapsama kontrolü burada
                if (data && typeof isAcceptableLyrics === 'function' && !isAcceptableLyrics(data, durationSec)) {
                    data = null;
                }
                if (stale()) return;

                // 3. Parametreli arama
                await searchStep(base, cleanTitle, cleanArt);
            }

            // 4. Genel arama
            await searchStep(`q=${enc(hasRealArtist ? `${cleanTitle} ${cleanArt}` : cleanTitle)}`, cleanTitle, hasRealArtist ? cleanArt : '');

            // 5. Birincil sanatçı (ör. "Şanışer ft. Sezen Aksu" yerine "Şanışer")
            if (hasRealArtist && !isLrcComplete(data, durationSec)) {
                const primaryArt = cleanArt.split(/\s+(?:feat\.|ft\.|with|x|&)\s+/i)[0].trim();
                if (primaryArt && primaryArt !== cleanArt) {
                    await searchStep(`q=${enc(`${cleanTitle} ${primaryArt}`)}`, cleanTitle, primaryArt);
                }
            }

            // 6. Başlıkta eğik çizgi / alt başlık (ör. "Ayy / Ben Hala Rüyada" -> "Ayy")
            if (!isLrcComplete(data, durationSec) && (cleanTitle.includes('/') || cleanTitle.includes(' - '))) {
                const altTitle = cleanTitle.split(/[\/\-]/)[0].trim();
                if (altTitle && altTitle.length >= 2) {
                    await searchStep(`q=${enc(hasRealArtist ? `${altTitle} ${cleanArt}` : altTitle)}`, altTitle, hasRealArtist ? cleanArt : '');
                }
            }

            // 7. Parantezsiz başlık (ör. "Song (with X)" -> "Song")
            if (!isLrcComplete(data, durationSec)) {
                const bareTitle = cleanTitle
                    .replace(/\s*[\[\(][^\]\)]*[\]\)]\s*/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim();
                if (bareTitle && bareTitle !== cleanTitle && bareTitle.length >= 2) {
                    await searchStep(`q=${enc(hasRealArtist ? `${bareTitle} ${cleanArt}` : bareTitle)}`, bareTitle, hasRealArtist ? cleanArt : '');
                }
            }

            // 8-9. lrc.red (ISRC) + lrcmux (Deezer/KuGou/YTMusic) paralel denenir.
            // İkisi de bağımsız kaynak: sırayla beklemek yerine birlikte koşar, lrc.red önce tercih edilir.
            if (!isLrcComplete(data, durationSec) && (!data || !data.syncedLyrics)) {
                const [m, rr] = await Promise.all([lrcMuxLyrics(cleanTitle, cleanArt, durationSec).catch(() => null), lrcRedLyrics(cleanTitle, cleanArt, durationSec).catch(() => null)]);
                if (stale()) return;
                const pick = rr && rr.lrc ? { lrc: rr.lrc, wordSource: rr.wordSource, source: rr.source } : m && m.lrc ? { lrc: m.lrc, source: 'lrcmux:' + m.source } : null;
                if (pick) {
                    data = {
                        syncedLyrics: pick.lrc,
                        wordSource: pick.wordSource || null,
                        plainLyrics: null,
                        duration: durationSec,
                        trackName: cleanTitle,
                        artistName: cleanArt,
                        source: pick.source
                    };
                }
            }

            // 10. Yedek kaynak: LyricsDB — hâlâ boşsa tek deneme.
            // Taze çekim 6/dk ile sınırlı olduğu için sadece data boşken çağrılır.
            if (!data || (!data.syncedLyrics && !data.plainLyrics)) {
                const lrcText = await lyricsDbFuzzy(cleanTitle, cleanArt, durationSec);
                if (stale()) return;
                if (lrcText) {
                    const parsed = parseLRC(lrcText, durationSec);
                    if (parsed.lines.length > 0) {
                        data = {
                            syncedLyrics: lrcText,
                            plainLyrics: null,
                            duration: durationSec,
                            trackName: cleanTitle,
                            artistName: cleanArt,
                            source: 'lyricsdb'
                        };
                    }
                }
            }

            // Yarış Durumu Koruması (Race condition shield)
            if (stale()) return;

            if (data && (data.syncedLyrics || data.plainLyrics)) {
                let parsedLines = [];
                let autoMs = 0;

                if (data.syncedLyrics) {
                    // lrc.red kaydı kelime damgalarını taşıyorsa kelime zamanları da çıkarılır
                    const parsed = data.wordSource ? parseLrcRed(data.wordSource, durationSec || data.duration || 0) : parseLRC(data.syncedLyrics, durationSec || data.duration || 0);
                    parsedLines = parsed.lines;
                    // Yalnızca LRC dosyasının kendi [offset:] etiketi uygulanır (tahmine dayalı ofset yok)
                    autoMs = Math.max(-2000, Math.min(2000, -parsed.headerOffsetMs));
                } else if (data.plainLyrics) {
                    parsedLines = convertPlainLyricsToTimedLines(data.plainLyrics, durationSec || data.duration || 0);
                    autoMs = 0;
                }

                if (parsedLines.length > 0) {
                    currentLyricsLines = parsedLines;
                    currentTrackTempo = computeTrackTempo(parsedLines);
                    currentTrackAutoOffsetMs = isAutoSyncEnabled ? autoMs : 0;

                    const cachePayload = {
                        lines: parsedLines,
                        tempo: currentTrackTempo,
                        autoOffsetMs: currentTrackAutoOffsetMs,
                        hasSynced: Boolean(data.syncedLyrics),
                        cachedAt: Date.now()
                    };
                    memoryLyricsCache[cacheKey] = cachePayload;
                    persistLyricsCache();
                } else {
                    currentLyricsLines = [];
                    currentTrackAutoOffsetMs = 0;
                }
            } else if (data && data.instrumental) {
                // Enstrümantal parça: söz yok, "bulunamadı" demek yanlış — tek nota satırı göster
                const instLines = [{ time: 0, text: '♪', isInstrumental: true }];
                currentLyricsLines = instLines;
                currentTrackTempo = makeDefaultTempo();
                currentTrackAutoOffsetMs = 0;
                memoryLyricsCache[cacheKey] = {
                    lines: instLines,
                    tempo: currentTrackTempo,
                    autoOffsetMs: 0,
                    hasSynced: false,
                    instrumental: true,
                    cachedAt: Date.now()
                };
                persistLyricsCache();
            } else {
                currentLyricsLines = [];
                currentTrackAutoOffsetMs = 0;
                currentTrackTempo = makeDefaultTempo();

                // Negatif önbellekleme: yalnızca bellek + oturum (kalıcı diske yazılmaz), 10 dk geçerli
                const notFoundPayload = { notFound: true, lines: [], cachedAt: Date.now(), sources: LYRICS_SOURCE_VERSION };
                memoryLyricsCache[cacheKey] = notFoundPayload;
                try {
                    sessionStorage.setItem(cacheKey, JSON.stringify(notFoundPayload));
                } catch (_) {
                    console.warn('[Roketatar] storage hatası:', _);
                }
            }
        } catch (_) {
            if (fetchSeq === currentLyricsFetchSeq) {
                currentLyricsLines = [];
                currentTrackAutoOffsetMs = 0;
            }
        } finally {
            if (fetchSeq === currentLyricsFetchSeq) {
                isLyricsLoading = false;
                lastRenderedPresenceSignature = ''; // İmzayı temizle, widget arayüzünün kesinlikle güncellenmesini sağla
                lastActiveLyricIdx = -1;
                updateFloatingStreamVisibility();
                if (currentPresence && !isEditing) {
                    renderPresence(currentPresence);
                }
                updateLiveTick();
            }
        }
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

    function update5LineStage(stageEl, lines, activeIdx) {
        if (!stageEl) return;
        const slots = get5LineWindow(lines, activeIdx);
        const slotEls = stageEl.querySelectorAll('.rk-dw-5line-slot');
        if (slotEls.length === 5) {
            slots.forEach((s, i) => {
                const el = slotEls[i];
                // Söz satırları dış kaynaktan gelir (herkes yükleyebilir) -> mutlaka kaçışla
                const activeLine = activeIdx >= 0 && lines[activeIdx] ? lines[activeIdx] : null;
                const hasWords = s.offset === 0 && activeLine && Array.isArray(activeLine.words) && activeLine.words.length > 0;
                const wordsHtml = hasWords
                    ? activeLine.words
                          .map((w) => {
                              const delay = Math.max(0, Math.round((w.time - activeLine.time) * 1000));
                              return `<span class="rk-dw-word" style="animation-delay:${delay}ms">${esc(w.text)}</span>`;
                          })
                          .join('')
                    : null;
                const content = s.text === '♪' ? '<span class="rk-dw-slot-note">♪</span>' : wordsHtml || esc(s.text) || '&nbsp;';
                el.setAttribute('data-idx', s.idx);
                el.classList.toggle('is-inst', s.text === '♪');
                if (el.__rk_html !== content) {
                    el.__rk_html = content;
                    el.innerHTML = content;
                    if (s.offset === 0) {
                        el.classList.remove('rk-dw-slot-bump');
                        void el.offsetWidth;
                        el.classList.add('rk-dw-slot-bump');
                    }
                }
            });
        }
        const msInput = stageEl.parentElement ? stageEl.parentElement.querySelector('#rk-dw-sync-ms-input') : null;
        if (msInput && document.activeElement !== msInput) {
            const musicSession = getActiveMusicSession(currentPresence);
            if (musicSession) {
                const cleanKey = `${cleanSongTitle(musicSession.song)}_${cleanSongTitle(musicSession.artist)}`.toLowerCase();
                const curOff = perTrackOffsets[cleanKey] !== undefined ? perTrackOffsets[cleanKey] : currentTrackAutoOffsetMs + lyricOffsetMs;
                msInput.value = Math.round(curOff);
            }
        }
    }

    // ============================================================
    // PREFERENCES & STORAGE
    // ============================================================
    function loadSavedPrefs(callback) {
        const parsePartner = (raw) => {
            if (!raw) return null;
            if (typeof raw === 'object') return raw;
            try {
                return JSON.parse(raw);
            } catch (_) {
                return null;
            }
        };

        const keys = [
            STORAGE_KEY_ID,
            STORAGE_KEY_PARTNER,
            STORAGE_KEY_CACHED_PARTNER,
            STORAGE_KEY_COLLAPSED,
            STORAGE_KEY_WIDTH,
            STORAGE_KEY_HEIGHT,
            STORAGE_KEY_FLOATING_LYRICS,
            STORAGE_KEY_OFFSET,
            STORAGE_KEY_VIEW_MODE,
            STORAGE_KEY_LYRIC_STYLE,
            STORAGE_KEY_SPOTIFY_LYRICS,
            STORAGE_KEY_YT_LYRICS,
            STORAGE_KEY_STRICT_MATCH,
            STORAGE_KEY_WORD_STRETCH,
            STORAGE_KEY_AUTO_SYNC,
            STORAGE_KEY_TRACK_OFFSETS,
            STORAGE_KEY_LRC_CACHE
        ];

        const applyPrefs = (res) => {
            currentUserId = res[STORAGE_KEY_ID] || localStorage.getItem(STORAGE_KEY_ID) || null;
            currentPartnerId = res[STORAGE_KEY_PARTNER] || localStorage.getItem(STORAGE_KEY_PARTNER) || null;
            cachedPartner = parsePartner(res[STORAGE_KEY_CACHED_PARTNER]) || parsePartner(localStorage.getItem(STORAGE_KEY_CACHED_PARTNER)) || null;
            isCollapsed = res[STORAGE_KEY_COLLAPSED] === true || localStorage.getItem(STORAGE_KEY_COLLAPSED) === 'true';
            isObsMode = localStorage.getItem('rk_dw_obs_mode') === '1';
            customWidth = parseInt(res[STORAGE_KEY_WIDTH] || localStorage.getItem(STORAGE_KEY_WIDTH) || DEFAULT_WIDGET_WIDTH, 10);

            const rawH = res[STORAGE_KEY_HEIGHT] || localStorage.getItem(STORAGE_KEY_HEIGHT);
            customHeight = rawH ? parseInt(rawH, 10) : null;

            const rawFL = res[STORAGE_KEY_FLOATING_LYRICS] ?? localStorage.getItem(STORAGE_KEY_FLOATING_LYRICS);
            isFloatingLyricsEnabled = rawFL === null || rawFL === undefined ? true : rawFL === true || rawFL === 'true';

            const rawVM = res[STORAGE_KEY_VIEW_MODE] ?? localStorage.getItem(STORAGE_KEY_VIEW_MODE);
            viewModePreference = rawVM === 'cover' ? 'cover' : 'lyrics';
            showWidget5Line = viewModePreference === 'lyrics';

            const rawLS = res[STORAGE_KEY_LYRIC_STYLE] ?? localStorage.getItem(STORAGE_KEY_LYRIC_STYLE);
            if (rawLS && LYRIC_STYLES[rawLS]) {
                lyricStylePreference = rawLS;
            }
            applyLyricStyle(lyricStylePreference);

            // Eski sürümler söz önbelleğini forumun localStorage'ına yazıyordu (forum scriptleri okuyabilir,
            // sınırsız büyür). Hepsini temizle; artık yalnızca eklentinin kendi deposu kullanılıyor.
            try {
                for (let i = localStorage.length - 1; i >= 0; i--) {
                    const k = localStorage.key(i);
                    if (k && k.startsWith('rk_dw_lrc_')) localStorage.removeItem(k);
                }
            } catch (_) {
                console.warn('[Roketatar] storage hatası:', _);
            }

            // Kalıcı söz önbelleğini belleğe yükle
            const storedLrc = res[STORAGE_KEY_LRC_CACHE];
            if (storedLrc && typeof storedLrc === 'object') {
                for (const [k, v] of Object.entries(storedLrc)) {
                    if (v && Array.isArray(v.lines) && v.lines.length > 0 && !memoryLyricsCache[k]) {
                        memoryLyricsCache[k] = v;
                    }
                }
            }

            const rawSp = res[STORAGE_KEY_SPOTIFY_LYRICS] ?? localStorage.getItem(STORAGE_KEY_SPOTIFY_LYRICS);
            isSpotifyLyricsEnabled = rawSp === null || rawSp === undefined ? true : rawSp === true || rawSp === 'true';

            const rawYt = res[STORAGE_KEY_YT_LYRICS] ?? localStorage.getItem(STORAGE_KEY_YT_LYRICS);
            isYouTubeLyricsEnabled = rawYt === true || rawYt === 'true';

            const rawStrict = res[STORAGE_KEY_STRICT_MATCH] ?? localStorage.getItem(STORAGE_KEY_STRICT_MATCH);
            isStrictMatchEnabled = rawStrict === null || rawStrict === undefined ? true : rawStrict === true || rawStrict === 'true';

            const rawStretch = res[STORAGE_KEY_WORD_STRETCH] ?? localStorage.getItem(STORAGE_KEY_WORD_STRETCH);
            isWordStretchEnabled = rawStretch === null || rawStretch === undefined ? true : rawStretch === true || rawStretch === 'true';

            const rawAutoSync = res[STORAGE_KEY_AUTO_SYNC] ?? localStorage.getItem(STORAGE_KEY_AUTO_SYNC);
            isAutoSyncEnabled = rawAutoSync === null || rawAutoSync === undefined ? true : rawAutoSync === true || rawAutoSync === 'true';
            if (!isAutoSyncEnabled) {
                currentTrackAutoOffsetMs = 0;
            }

            // Şarkı başına ofsetler: localStorage + chrome.storage birleştirilir (chrome.storage kazanır)
            try {
                const merged = {};
                const rawTracks = localStorage.getItem(STORAGE_KEY_TRACK_OFFSETS);
                if (rawTracks) Object.assign(merged, JSON.parse(rawTracks) || {});
                const csTracks = res[STORAGE_KEY_TRACK_OFFSETS];
                if (csTracks) Object.assign(merged, typeof csTracks === 'string' ? JSON.parse(csTracks) || {} : csTracks);
                perTrackOffsets = merged;
            } catch (_) {
                console.warn('[Roketatar] fetch/parse hatası:', _);
            }
            const rawOffset = res[STORAGE_KEY_OFFSET] ?? localStorage.getItem(STORAGE_KEY_OFFSET);
            let parsedOffset = 0; // Varsayılan: 0ms tam senkron (önden gitme engellendi)
            if (rawOffset !== null && rawOffset !== undefined && rawOffset !== '1400' && rawOffset !== '350' && rawOffset !== '0') {
                const val = parseInt(rawOffset, 10);
                if (!isNaN(val) && val !== 1400 && val !== 350) parsedOffset = val;
            }
            lyricOffsetMs = parsedOffset;
            if (rawOffset === '1400' || rawOffset === '0') {
                saveLyricOffset(parsedOffset);
            }
            callback();
        };

        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            // Rebrand öncesi cg_* anahtarlarını rk_*'a taşı (ayarlar kaybolmasın)
            chrome.storage.local.get(null, (all) => {
                const fixes = {};
                for (const k of Object.keys(all || {})) {
                    if (k.startsWith('cg_')) {
                        const nk = 'rk_' + k.slice(3);
                        if (all[nk] === undefined) fixes[nk] = all[k];
                    }
                }
                if (Object.keys(fixes).length) {
                    chrome.storage.local.set(fixes, () => chrome.storage.local.get(keys, applyPrefs));
                } else {
                    chrome.storage.local.get(keys, applyPrefs);
                }
            });
        } else {
            applyPrefs({});
        }
    }

    function saveUserId(id, partnerId) {
        id = String(id || '').trim();
        partnerId = String(partnerId || '').trim();
        if (!/^\d{17,21}$/.test(id)) return;
        if (partnerId && !/^\d{17,21}$/.test(partnerId)) partnerId = '';
        const prevPartner = currentPartnerId;
        if ((partnerId || null) !== prevPartner) {
            // Partner kaldırıldıysa veya değiştiyse eski cache'i temizle
            // (otomatik yakalanan aynı partner ise cachedPartner korunur)
            if (!partnerId || (cachedPartner && cachedPartner.id !== partnerId)) {
                cachedPartner = null;
                try {
                    localStorage.removeItem(STORAGE_KEY_CACHED_PARTNER);
                } catch (_) {
                    console.warn('[Roketatar] storage hatası:', _);
                }
                if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
                    chrome.storage.local.remove(STORAGE_KEY_CACHED_PARTNER);
                }
            }
        }
        currentUserId = id;
        currentPartnerId = partnerId || null;
        try {
            localStorage.setItem(STORAGE_KEY_ID, id);
            if (partnerId) localStorage.setItem(STORAGE_KEY_PARTNER, partnerId);
            else localStorage.removeItem(STORAGE_KEY_PARTNER);
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({ [STORAGE_KEY_ID]: id, [STORAGE_KEY_PARTNER]: partnerId });
        }
    }

    function saveCachedPartner(partner) {
        if (!partner || !partner.id) return;
        cachedPartner = partner;
        try {
            localStorage.setItem(STORAGE_KEY_CACHED_PARTNER, JSON.stringify(partner));
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({ [STORAGE_KEY_CACHED_PARTNER]: partner });
        }
    }

    function saveCollapsed(collapsed) {
        isCollapsed = collapsed;
        try {
            localStorage.setItem(STORAGE_KEY_COLLAPSED, String(collapsed));
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({ [STORAGE_KEY_COLLAPSED]: collapsed });
        }
    }

    function saveDimensions(w, h) {
        customWidth = w;
        customHeight = h;
        try {
            localStorage.setItem(STORAGE_KEY_WIDTH, String(w));
            if (h) localStorage.setItem(STORAGE_KEY_HEIGHT, String(h));
            else localStorage.removeItem(STORAGE_KEY_HEIGHT);
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({ [STORAGE_KEY_WIDTH]: w, [STORAGE_KEY_HEIGHT]: h });
        }
    }

    function resetDimensions() {
        customWidth = DEFAULT_WIDGET_WIDTH;
        customHeight = null;
        if (widgetEl && !isCollapsed) {
            widgetEl.style.width = DEFAULT_WIDGET_WIDTH + 'px';
            widgetEl.style.height = '';
        }
        try {
            localStorage.removeItem(STORAGE_KEY_WIDTH);
            localStorage.removeItem(STORAGE_KEY_HEIGHT);
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            chrome.storage.local.remove([STORAGE_KEY_WIDTH, STORAGE_KEY_HEIGHT]);
        }
    }

    function saveFloatingLyrics(enabled) {
        isFloatingLyricsEnabled = enabled;
        try {
            localStorage.setItem(STORAGE_KEY_FLOATING_LYRICS, String(enabled));
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({ [STORAGE_KEY_FLOATING_LYRICS]: enabled });
        }
    }

    function saveViewMode(mode) {
        viewModePreference = mode;
        showWidget5Line = mode === 'lyrics';
        try {
            localStorage.setItem(STORAGE_KEY_VIEW_MODE, mode);
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({ [STORAGE_KEY_VIEW_MODE]: mode });
        }
    }

    function saveLyricsConfig(spOn, ytOn, strictOn, viewPref, stretchOn = isWordStretchEnabled, autoSyncOn = isAutoSyncEnabled) {
        isSpotifyLyricsEnabled = spOn;
        isYouTubeLyricsEnabled = ytOn;
        isStrictMatchEnabled = strictOn;
        isWordStretchEnabled = stretchOn !== undefined ? Boolean(stretchOn) : true;
        isAutoSyncEnabled = autoSyncOn !== undefined ? Boolean(autoSyncOn) : true;
        if (!isAutoSyncEnabled) {
            currentTrackAutoOffsetMs = 0;
        }
        if (viewPref) {
            viewModePreference = viewPref;
            showWidget5Line = viewPref === 'lyrics';
        }
        try {
            localStorage.setItem(STORAGE_KEY_SPOTIFY_LYRICS, String(spOn));
            localStorage.setItem(STORAGE_KEY_YT_LYRICS, String(ytOn));
            localStorage.setItem(STORAGE_KEY_STRICT_MATCH, String(strictOn));
            localStorage.setItem(STORAGE_KEY_WORD_STRETCH, String(isWordStretchEnabled));
            localStorage.setItem(STORAGE_KEY_AUTO_SYNC, String(isAutoSyncEnabled));
            if (viewPref) localStorage.setItem(STORAGE_KEY_VIEW_MODE, viewPref);
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            const saveObj = {
                [STORAGE_KEY_SPOTIFY_LYRICS]: spOn,
                [STORAGE_KEY_YT_LYRICS]: ytOn,
                [STORAGE_KEY_STRICT_MATCH]: strictOn,
                [STORAGE_KEY_WORD_STRETCH]: isWordStretchEnabled,
                [STORAGE_KEY_AUTO_SYNC]: isAutoSyncEnabled
            };
            if (viewPref) saveObj[STORAGE_KEY_VIEW_MODE] = viewPref;
            chrome.storage.local.set(saveObj);
        }
    }

    function persistTrackOffsets() {
        // En eski kayıtlar atılır (anahtar sırası = ekleme sırası)
        const keys = Object.keys(perTrackOffsets);
        if (keys.length > MAX_TRACK_OFFSETS) {
            for (const k of keys.slice(0, keys.length - MAX_TRACK_OFFSETS)) delete perTrackOffsets[k];
        }
        const json = JSON.stringify(perTrackOffsets);
        try {
            localStorage.setItem(STORAGE_KEY_TRACK_OFFSETS, json);
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        if (hasChromeStorage()) {
            try {
                chrome.storage.local.set({ [STORAGE_KEY_TRACK_OFFSETS]: json });
            } catch (_) {
                console.warn('[Roketatar] storage hatası:', _);
            }
        }
    }

    function savePerTrackOffset(trackKey, offset) {
        if (!trackKey) return;
        delete perTrackOffsets[trackKey]; // sona taşı (en son kullanılan)
        perTrackOffsets[trackKey] = offset;
        persistTrackOffsets();
    }

    function clearPerTrackOffset(trackKey) {
        if (!trackKey) return;
        delete perTrackOffsets[trackKey];
        persistTrackOffsets();
    }

    function saveLyricOffset(offset) {
        lyricOffsetMs = offset;
        try {
            localStorage.setItem(STORAGE_KEY_OFFSET, String(offset));
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({ [STORAGE_KEY_OFFSET]: offset });
        }
    }

    function getMonitoredIds() {
        const ids = [];
        if (currentUserId) ids.push(currentUserId);
        const pId = currentPartnerId;
        if (pId && !ids.includes(pId)) ids.push(pId);
        return ids;
    }

    // ============================================================
    // Yeniden boyutlandırma tutamaçları (sol → genişlik, üst → yükseklik, köşe → ikisi)
    // ============================================================
    function initResizers() {
        if (!widgetEl) return;

        let resizerLeft = rkShadowRoot.querySelector('#rk-dw-resizer-left');
        if (!resizerLeft) {
            resizerLeft = document.createElement('div');
            resizerLeft.id = 'rk-dw-resizer-left';
            resizerLeft.className = 'rk-dw-resizer-left';
            resizerLeft.setAttribute('title', 'Genişliği Ayarla (Sola Çek) • Çift Tık: Sıfırla');
            (rkShadowEl || widgetEl).appendChild(resizerLeft);
        }

        let resizerTop = rkShadowRoot.querySelector('#rk-dw-resizer-top');
        if (!resizerTop) {
            resizerTop = document.createElement('div');
            resizerTop.id = 'rk-dw-resizer-top';
            resizerTop.className = 'rk-dw-resizer-top';
            resizerTop.setAttribute('title', 'Yüksekliği Ayarla (Yukarı Çek) • Çift Tık: Sıfırla');
            (rkShadowEl || widgetEl).appendChild(resizerTop);
        }

        let resizerCorner = rkShadowRoot.querySelector('#rk-dw-resizer-corner');
        if (!resizerCorner) {
            resizerCorner = document.createElement('div');
            resizerCorner.id = 'rk-dw-resizer-corner';
            resizerCorner.className = 'rk-dw-resizer-corner';
            resizerCorner.setAttribute('title', 'Boyutu Ayarla (Çapraz Sürükle) • Çift Tık: Sıfırla');
            (rkShadowEl || widgetEl).appendChild(resizerCorner);
        }

        // 1. Sol Tutamaç: Genişlik (Sağa yaslı olduğu için sola çekince büyür)
        resizerLeft.onmousedown = (e) => {
            if (isCollapsed) return;
            e.preventDefault();
            const startX = e.clientX;
            const startWidth = widgetEl.offsetWidth;
            widgetEl.classList.add('is-resizing');
            document.body.style.cursor = 'ew-resize';
            document.body.style.userSelect = 'none';

            const onMouseMove = (moveEvent) => {
                const diff = startX - moveEvent.clientX;
                const newWidth = Math.max(260, Math.min(560, startWidth + diff));
                widgetEl.style.width = newWidth + 'px';
                customWidth = newWidth;
            };

            const onMouseUp = () => {
                widgetEl.classList.remove('is-resizing');
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
                window.removeEventListener('mousemove', onMouseMove);
                window.removeEventListener('mouseup', onMouseUp);
                saveDimensions(customWidth, customHeight);
            };

            window.addEventListener('mousemove', onMouseMove);
            window.addEventListener('mouseup', onMouseUp);
        };

        // 2. Üst Tutamaç: Yükseklik (Aşağıya yaslı olduğu için yukarı çekince büyür)
        resizerTop.onmousedown = (e) => {
            if (isCollapsed) return;
            e.preventDefault();
            const startY = e.clientY;
            const startHeight = widgetEl.offsetHeight;
            widgetEl.classList.add('is-resizing');
            document.body.style.cursor = 'ns-resize';
            document.body.style.userSelect = 'none';

            const onMouseMove = (moveEvent) => {
                const diff = startY - moveEvent.clientY;
                const maxHeight = Math.max(260, window.innerHeight - 48);
                const newHeight = Math.max(200, Math.min(maxHeight, startHeight + diff));
                widgetEl.style.height = newHeight + 'px';
                customHeight = newHeight;
            };

            const onMouseUp = () => {
                widgetEl.classList.remove('is-resizing');
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
                window.removeEventListener('mousemove', onMouseMove);
                window.removeEventListener('mouseup', onMouseUp);
                saveDimensions(customWidth, customHeight);
            };

            window.addEventListener('mousemove', onMouseMove);
            window.addEventListener('mouseup', onMouseUp);
        };

        // 3. Sol-Üst Köşe Tutamacı: Hem genişlik hem yükseklik
        resizerCorner.onmousedown = (e) => {
            if (isCollapsed) return;
            e.preventDefault();
            const startX = e.clientX;
            const startY = e.clientY;
            const startWidth = widgetEl.offsetWidth;
            const startHeight = widgetEl.offsetHeight;
            widgetEl.classList.add('is-resizing');
            document.body.style.cursor = 'nwse-resize';
            document.body.style.userSelect = 'none';

            const onMouseMove = (moveEvent) => {
                const diffX = startX - moveEvent.clientX;
                const newWidth = Math.max(260, Math.min(560, startWidth + diffX));
                widgetEl.style.width = newWidth + 'px';
                customWidth = newWidth;

                const diffY = startY - moveEvent.clientY;
                const maxHeight = Math.max(260, window.innerHeight - 48);
                const newHeight = Math.max(200, Math.min(maxHeight, startHeight + diffY));
                widgetEl.style.height = newHeight + 'px';
                customHeight = newHeight;
            };

            const onMouseUp = () => {
                widgetEl.classList.remove('is-resizing');
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
                window.removeEventListener('mousemove', onMouseMove);
                window.removeEventListener('mouseup', onMouseUp);
                saveDimensions(customWidth, customHeight);
            };

            window.addEventListener('mousemove', onMouseMove);
            window.addEventListener('mouseup', onMouseUp);
        };

        const onDbl = (e) => {
            e.stopPropagation();
            resetDimensions();
        };
        resizerLeft.ondblclick = onDbl;
        resizerTop.ondblclick = onDbl;
        resizerCorner.ondblclick = onDbl;
    }

    // ============================================================
    // DOM / render katmanı (shadow kökü, sürükleme, renk, durum çizimi)
    // ============================================================
    // ---- Sürüklenebilir widget: konum hatırlanır ----
    function readWidgetPos() {
        try {
            const p = JSON.parse(localStorage.getItem('rk_dw_widget_pos_v1') || 'null');
            return p && typeof p.x === 'number' && typeof p.y === 'number' ? p : null;
        } catch (_) {
            return null;
        }
    }
    function applyWidgetPos(el, x, y) {
        const w = el.offsetWidth || 326;
        const h = el.offsetHeight || 120;
        x = Math.max(4, Math.min(Math.max(4, window.innerWidth - w - 4), x));
        y = Math.max(4, Math.min(Math.max(4, window.innerHeight - h - 4), y));
        el.style.setProperty('left', x + 'px', 'important');
        el.style.setProperty('top', y + 'px', 'important');
        el.style.setProperty('right', 'auto', 'important');
        el.style.setProperty('bottom', 'auto', 'important');
        return { x, y };
    }
    function reclampWidgetPos(el) {
        if (!el) return;
        let hasPos = false;
        try {
            hasPos = Boolean(localStorage.getItem('rk_dw_widget_pos_v1'));
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        // Sürüklenmiş bir konum varsa ya da inline konum ayarlıysa ekran içine geri sıkıştır
        if (!hasPos && !el.style.getPropertyValue('left')) return;
        const r = el.getBoundingClientRect();
        if (r.left < 4 || r.top < 4 || r.right > window.innerWidth - 4 || r.bottom > window.innerHeight - 4) {
            applyWidgetPos(el, r.left, r.top);
        }
    }

    // ---- Albüm kapağından baskın renk: --accent / --glow'u şarkıya göre canlandır ----
    const rkAlbumAccentCache = new Map();
    function rkRgbToHsl(r, g, b) {
        r /= 255;
        g /= 255;
        b /= 255;
        const max = Math.max(r, g, b),
            min = Math.min(r, g, b);
        let h = 0,
            s = 0;
        const l = (max + min) / 2;
        if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            switch (max) {
                case r:
                    h = (g - b) / d + (g < b ? 6 : 0);
                    break;
                case g:
                    h = (b - r) / d + 2;
                    break;
                default:
                    h = (r - g) / d + 4;
            }
            h /= 6;
        }
        return [h, s, l];
    }
    function rkHslToHex(h, s, l) {
        const hue2rgb = (p, q, t) => {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1 / 6) return p + (q - p) * 6 * t;
            if (t < 1 / 2) return q;
            if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
            return p;
        };
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        const to = (v) =>
            Math.round(v * 255)
                .toString(16)
                .padStart(2, '0');
        return '#' + to(hue2rgb(p, q, h + 1 / 3)) + to(hue2rgb(p, q, h)) + to(hue2rgb(p, q, h - 1 / 3));
    }
    function applyAlbumAccent(el, url) {
        if (!el) return;
        if (!url) {
            el.style.removeProperty('--accent');
            el.style.removeProperty('--glow');
            return;
        }
        if (rkAlbumAccentCache.has(url)) {
            const c = rkAlbumAccentCache.get(url);
            if (c) {
                el.style.setProperty('--accent', c);
                el.style.setProperty('--glow', c);
            }
            return;
        }
        try {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
                let color = null;
                try {
                    const cv = document.createElement('canvas');
                    cv.width = cv.height = 24;
                    const ctx = cv.getContext('2d', { willReadFrequently: true });
                    ctx.drawImage(img, 0, 0, 24, 24);
                    const d = ctx.getImageData(0, 0, 24, 24).data;
                    let r = 0,
                        g = 0,
                        b = 0,
                        n = 0;
                    for (let i = 0; i < d.length; i += 4) {
                        if (d[i + 3] < 128) continue;
                        const R = d[i],
                            G = d[i + 1],
                            B = d[i + 2];
                        const mx = Math.max(R, G, B),
                            mn = Math.min(R, G, B);
                        if (mx < 40 || mx > 245) continue; // siyah/beyaz atla
                        if (mx && (mx - mn) / mx < 0.15) continue; // gri atla
                        r += R;
                        g += G;
                        b += B;
                        n++;
                    }
                    if (n) {
                        const [h, s, l] = rkRgbToHsl(r / n, g / n, b / n);
                        color = rkHslToHex(h, Math.min(0.78, Math.max(0.55, s)), Math.min(0.62, Math.max(0.46, l)));
                    }
                } catch (_) {
                    color = null;
                }
                if (rkAlbumAccentCache.size > 60) rkAlbumAccentCache.clear();
                rkAlbumAccentCache.set(url, color);
                if (color) {
                    el.style.setProperty('--accent', color);
                    el.style.setProperty('--glow', color);
                }
            };
            img.onerror = () => {};
            img.src = url;
        } catch (_) {
            /* yut */
        }
    }

    // Hap/açık geçişinde merkezi koru: küçülünce yukarı kaçmasın, olduğu yerde kalsın
    function preserveWidgetCenter(el, mutate) {
        const r0 = el.getBoundingClientRect();
        const cx = r0.left + r0.width / 2;
        const cy = r0.top + r0.height / 2;
        mutate();
        requestAnimationFrame(() => {
            try {
                const r1 = el.getBoundingClientRect();
                if (!r1.width || !r1.height) return;
                applyWidgetPos(el, cx - r1.width / 2, cy - r1.height / 2);
                const r2 = el.getBoundingClientRect();
                localStorage.setItem('rk_dw_widget_pos_v1', JSON.stringify({ x: Math.round(r2.left), y: Math.round(r2.top) }));
            } catch (_) {
                console.warn('[Roketatar] storage hatası:', _);
            }
        });
    }

    function bindWidgetDrag(el, handle) {
        let startX = 0,
            startY = 0,
            ox = 0,
            oy = 0,
            dragging = false,
            moved = false,
            pid = null;

        const onMove = (e) => {
            if (!dragging || e.pointerId !== pid) return;
            const dx = e.clientX - startX,
                dy = e.clientY - startY;
            if (!moved && Math.abs(dx) + Math.abs(dy) <= 8) return;
            moved = true;
            el.classList.add('rk-dw-dragging');
            applyWidgetPos(el, ox + dx, oy + dy);
            e.preventDefault();
        };
        const end = (e) => {
            if (!dragging) return;
            if (e && e.pointerId !== undefined && e.pointerId !== pid) return;
            dragging = false;
            el.classList.remove('rk-dw-dragging');
            if (moved) {
                const r = el.getBoundingClientRect();
                try {
                    localStorage.setItem('rk_dw_widget_pos_v1', JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top) }));
                } catch (_) {
                    console.warn('[Roketatar] storage hatası:', _);
                }
            }
            window.removeEventListener('pointermove', onMove, true);
            window.removeEventListener('pointerup', end, true);
            window.removeEventListener('pointercancel', end, true);
            window.removeEventListener('blur', end, true);
            pid = null;
        };

        handle.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            moved = false;
            if (e.target.closest && e.target.closest('button, a, input, select, textarea')) return;
            const r = el.getBoundingClientRect();
            ox = r.left;
            oy = r.top;
            startX = e.clientX;
            startY = e.clientY;
            dragging = true;
            pid = e.pointerId;
            window.addEventListener('pointermove', onMove, true);
            window.addEventListener('pointerup', end, true);
            window.addEventListener('pointercancel', end, true);
            window.addEventListener('blur', end, true);
        });

        // Sürükleme bitince tıklamayı yut (collapse/aç tetiklenmesin)
        el.addEventListener(
            'click',
            (e) => {
                if (moved) {
                    e.preventDefault();
                    e.stopPropagation();
                    moved = false;
                }
            },
            true
        );
    }

    let rkShadowRoot = null;
    let rkShadowEl = null;

    let rkSheetPromise = null;

    function rkLoadSheet() {
        if (rkSheetPromise) return rkSheetPromise;
        rkSheetPromise = fetch(chrome.runtime.getURL('widget.css'))
            .then((r) => r.text())
            .then((txt) => {
                const sh = new CSSStyleSheet();
                sh.replaceSync(txt);
                return sh;
            })
            .catch(() => null);
        return rkSheetPromise;
    }

    function rkEnsureShadow(host) {
        if (rkShadowRoot) return;
        rkShadowRoot = host.attachShadow({ mode: 'open' });
        rkShadowEl = document.createElement('div');
        rkShadowEl.className = 'rk-dw-shadow-root';
        // Stilsiz ilk kare olmasın: sheet hazır olana kadar gizli.
        rkShadowEl.style.visibility = 'hidden';
        rkShadowRoot.appendChild(rkShadowEl);
        rkLoadSheet()
            .then((sheet) => {
                if (sheet) rkShadowRoot.adoptedStyleSheets = [sheet];
                rkShadowEl.style.visibility = '';
            })
            .catch(() => {
                rkShadowEl.style.visibility = '';
            });
    }

    function rkGet(id) {
        if (rkShadowRoot) {
            const inShadow = rkShadowRoot.getElementById ? rkShadowRoot.getElementById(id) : null;
            if (inShadow) return inShadow;
            const q = rkShadowRoot.querySelector('#' + id);
            if (q) return q;
        }
        return document.getElementById(id);
    }

    function getOrCreateWidget() {
        if (!widgetEl || !widgetEl.parentElement) {
            widgetEl = document.getElementById('rk-discord-widget');
            if (!widgetEl) {
                widgetEl = document.createElement('div');
                widgetEl.id = 'rk-discord-widget';
                widgetEl.setAttribute('role', 'region');
                widgetEl.setAttribute('aria-label', 'Discord Aktivite Widget');
                widgetEl.setAttribute('aria-live', 'polite');
                document.body.appendChild(widgetEl);
            }
        }
        if (!isCollapsed) {
            if (customWidth) widgetEl.style.width = customWidth + 'px';
            if (customHeight) widgetEl.style.height = customHeight + 'px';
        } else {
            widgetEl.style.width = '';
            widgetEl.style.height = '';
        }
        const activeTheme = document.documentElement.getAttribute('data-soft-theme');
        if (activeTheme) widgetEl.setAttribute('data-soft-theme', activeTheme);
        // Kaydedilmiş konum varsa uygula
        const savedPos = readWidgetPos();
        if (savedPos) applyWidgetPos(widgetEl, savedPos.x, savedPos.y);
        rkEnsureShadow(widgetEl);
        initResizers();
        return rkShadowEl || widgetEl;
    }

    // ============================================================
    // Sol taraftaki kayan (constellation) söz sahnesi
    // Kelimeler güvenli alana dağılır, satır satır vurgulanır. Ayrı bir popup değildir.
    // ============================================================
    function getForumLeftBoundary() {
        const selectors = ['.p-body-inner', '.p-pageWrapper', '.p-body', '.p-header-inner', '.p-nav-inner'];
        for (const sel of selectors) {
            const el = document.querySelector(sel);
            if (el) {
                const rect = el.getBoundingClientRect();
                if (rect.left > 80) return rect.left;
            }
        }
        const winW = window.innerWidth || document.documentElement.clientWidth || 1920;
        return Math.max(160, (winW - 1240) / 2);
    }

    function getOrCreateFloatingStream() {
        if (!floatingStreamEl || !floatingStreamEl.parentElement) {
            floatingStreamEl = document.getElementById('rk-dw-floating-lyrics-stream');
            if (!floatingStreamEl) {
                floatingStreamEl = document.createElement('div');
                floatingStreamEl.id = 'rk-dw-floating-lyrics-stream';
                floatingStreamEl.setAttribute('aria-hidden', 'false');
                document.body.appendChild(floatingStreamEl);
            }
        }
        const activeTheme = document.documentElement.getAttribute('data-soft-theme');
        if (activeTheme) floatingStreamEl.setAttribute('data-soft-theme', activeTheme);
        return floatingStreamEl;
    }

    function updateFloatingStreamVisibility() {
        const el = getOrCreateFloatingStream();
        const hasMusic = Boolean(getActiveMusicSession(currentPresence));
        if (!isFloatingLyricsEnabled || !hasMusic || currentLyricsLines.length === 0) {
            el.classList.add('is-hidden');
            el.innerHTML = '';
            lastActiveLyricIdx = -1;
            currentConstellationLineIdx = -1;
            currentConstellationWordIdx = -1;
            return;
        }
        el.classList.remove('is-hidden');
    }

    // 2D Organik Konumlandırma: Her kelime farklı koordinata, aşağıya doğru akış
    function getScatterPositions(words, safeWidth, safeHeight) {
        const n = words.length;
        return words.map((w, i) => {
            // Dikey dağılım: %12'den %82'ye kadar aşağıya doğru
            const yRatio = n === 1 ? 0.44 : 0.12 + (i / (n - 1)) * 0.7;
            const y = Math.round(yRatio * (safeHeight - 70));

            // Yatay dağılım: Ekranın sol kenarına asla yapışmasın (min 34px güvenli alan)
            const hash = ((w.charCodeAt(0) || 65) * 19 + (w.charCodeAt(w.length - 1) || 90) * 11 + i * 43) % 100;
            const side = i % 2 === 0 ? 0 : 1;
            const xRatio = side === 0 ? 0.08 + (hash % 28) / 100 : 0.42 + (hash % 34) / 100;
            const x = Math.max(34, Math.min(safeWidth - 140, Math.round(xRatio * safeWidth)));

            // Hafif organik açı: -6deg ile +6deg arası
            const rot = -6 + (hash % 13);
            return { word: w, x, y, rot };
        });
    }

    function toggleZoom(targetWordIdx) {
        const streamEl = getOrCreateFloatingStream();
        if (!streamEl) return;
        const constEl = streamEl.querySelector('#rk-dw-constellation');
        if (!constEl) return;

        isZoomed = !isZoomed;
        streamEl.classList.toggle('is-zoomed', isZoomed);
        constEl.classList.toggle('is-zoomed', isZoomed);
        constEl.style.transform = 'none';

        if (isZoomed) {
            zoomedWordIdx = targetWordIdx !== undefined ? targetWordIdx : currentConstellationWordIdx;
            applyZoomFocus(streamEl, constEl, zoomedWordIdx);
        } else {
            zoomedWordIdx = -1;
            constEl.querySelectorAll('.rk-dw-scatter-word').forEach((el) => {
                el.classList.remove('is-zoom-focused');
            });
        }
    }

    function applyZoomFocus(streamEl, constEl, wIdx) {
        if (!isZoomed || !constEl) return;
        const words = constEl.querySelectorAll('.rk-dw-scatter-word');
        words.forEach((el) => el.classList.remove('is-zoom-focused'));

        let targetEl = null;
        if (wIdx !== undefined && wIdx >= 0) {
            targetEl = constEl.querySelector(`#rk-dw-word-${wIdx}`);
        }
        if (!targetEl) {
            targetEl = constEl.querySelector('.rk-dw-scatter-word.is-current') || constEl.querySelector('.rk-dw-scatter-word:not(.is-future)');
        }
        if (targetEl) {
            targetEl.classList.add('is-zoom-focused');
        }
    }

    let cachedSafeWidth = 320;
    let cachedSafeHeight = 480;
    let lastAppliedStreamWidth = 0;
    let lastAppliedStreamHeight = 0;

    function updateStreamDimensions() {
        const forumLeft = getForumLeftBoundary();
        cachedSafeWidth = Math.max(220, Math.min(380, forumLeft - 36));
        cachedSafeHeight = Math.max(380, Math.min(620, Math.round(window.innerHeight * 0.65)));
        if (floatingStreamEl && (lastAppliedStreamWidth !== cachedSafeWidth || lastAppliedStreamHeight !== cachedSafeHeight)) {
            floatingStreamEl.style.width = `${cachedSafeWidth}px`;
            floatingStreamEl.style.maxWidth = `${cachedSafeWidth}px`;
            floatingStreamEl.style.height = `${cachedSafeHeight}px`;
            lastAppliedStreamWidth = cachedSafeWidth;
            lastAppliedStreamHeight = cachedSafeHeight;
        }
    }
    window.addEventListener('resize', updateStreamDimensions, { passive: true });

    // Global Kısayol: Alt + S ile anında ritme kalibre etme
    window.addEventListener('keydown', (e) => {
        if (e.altKey && (e.code === 'KeyS' || e.key === 's' || e.key === 'S')) {
            // Forumdaki yazı alanlarında / düzenleyicilerde kısayolu devre dışı bırak
            const t = e.target;
            if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;

            const musicSession = getActiveMusicSession(currentPresence);
            if (!musicSession || currentLyricsLines.length === 0) return;
            e.preventDefault();

            const cleanKey = `${cleanSongTitle(musicSession.song)}_${cleanSongTitle(musicSession.artist)}`.toLowerCase();
            const currentOffset = perTrackOffsets[cleanKey] !== undefined ? perTrackOffsets[cleanKey] : currentTrackAutoOffsetMs + lyricOffsetMs;
            const currentAudioSec = (lastValidElapsedMs + currentOffset) / 1000;

            let bestLine = null;
            let minDiff = 999;
            for (const line of currentLyricsLines) {
                const diff = Math.abs(line.time - currentAudioSec);
                if (diff < minDiff) {
                    minDiff = diff;
                    bestLine = line;
                }
            }

            if (bestLine && minDiff < 6.0) {
                const newOffsetMs = Math.round(bestLine.time * 1000 - lastValidElapsedMs);
                savePerTrackOffset(cleanKey, newOffsetMs);
                showSyncToast(`Ritime kalibre edildi: "${bestLine.text.slice(0, 22)}..." (${newOffsetMs > 0 ? '+' : ''}${newOffsetMs}ms kaydedildi)`);
                updateLiveTick();
            }
        }
    });

    // Kelimeler tahmin edilen zamandan biraz ÖNCE yanar (erken görünmek, geç görünmekten az rahatsız eder)
    const WORD_LEAD_SEC = 0.1;
    // Satırın son kelimesinden sonra tüm kelimeler "geçmiş" sayılmadan önceki kısa pay
    const LINE_TAIL_SEC = 0.35;

    // Satır içi kelime zamanlaması:
    //  - Şarkının ÖLÇÜLEN hece/saniye hızı kullanılır (sabit varsayım yok)
    //  - Satır, sonraki satıra kadar boşluğu doldurmaz; şarkıcı sustuktan sonra son kelime "tutulmaz"
    //  - Süre kelimelere hece ağırlığına göre orantılı dağıtılır; virgül/nokta sonrası nefes payı bırakılır
    // Dönüş: { starts: [sn], durs: [sn], total: sn } (hepsi satır başlangıcına göre)
    function computeLineWordTiming(words, gap, tempo) {
        const N = words.length;
        if (N === 0) return { starts: [], durs: [], total: 0 };

        const lang = (tempo && tempo.lang) || 'other';
        const secPerSyl = (tempo && tempo.secPerSyl) || 1 / 4.2;
        const infos = words.map((w) => wordTimingInfo(w, lang));
        const totalWeight = infos.reduce((a, i) => a + i.weight, 0) || N;
        const pauseRaw = infos.slice(0, N - 1).reduce((a, i) => a + i.pauseAfter, 0);

        const est = Math.max(0.45, totalWeight * secPerSyl + pauseRaw);
        let lineDur;
        if (gap > 0) {
            // Tahmin boşluğa yakınsa satır boşluğu dolduruyordur; çok kısaysa kalan sessizliktir
            lineDur = est * 1.3 >= gap ? gap * 0.95 : est;
            lineDur = Math.min(lineDur, gap * 0.97);
        } else {
            lineDur = est; // son satır
        }
        lineDur = Math.max(0.3, lineDur);

        const pauseScale = Math.min(1, (lineDur * 0.4) / Math.max(0.001, pauseRaw));
        const pauses = infos.map((inf, idx) => (idx < N - 1 ? inf.pauseAfter * pauseScale : 0));
        const pauseSum = pauses.reduce((a, b) => a + b, 0);
        const wordsTotal = Math.max(0.2, lineDur - pauseSum);

        const starts = [];
        const durs = [];
        let t = 0;
        for (let i = 0; i < N; i++) {
            const d = Math.max(0.07, (wordsTotal * infos[i].weight) / totalWeight);
            starts.push(t);
            durs.push(d);
            t += d + pauses[i];
        }
        return { starts, durs, total: starts[N - 1] + durs[N - 1] };
    }

    // Canlı Harf Uzatma Efekti: Temiz kelimeden başlar, kademeli olarak +1, +2, en fazla +3 harf uzatır
    function stretchWord(word, elapsedInWord, curWordDur) {
        if (!word || !isWordStretchEnabled || curWordDur < 0.6) return word;
        const progress = Math.min(1.0, Math.max(0, elapsedInWord / Math.max(0.1, curWordDur)));

        // İlk %20'lik dilimde kelime tamamen orijinal ve temiz: "dursa"
        if (progress < 0.2) return word;

        // %20'den sonra harf harf pürüzsüz artış (+1, +2, maks +3 harf)
        const norm = (progress - 0.2) / 0.8;
        const extra = Math.min(3, Math.floor(norm * 3.3) + 1);

        const cleanWord = word.replace(/[.,!?;:"'-]+$/, '');
        const punct = word.slice(cleanWord.length);
        const vowels = 'aeıioöuüAEIİOÖUÜ';
        let targetIdx = -1;
        for (let i = cleanWord.length - 1; i >= 0; i--) {
            if (vowels.includes(cleanWord[i])) {
                targetIdx = i;
                break;
            }
        }
        if (targetIdx === -1) targetIdx = cleanWord.length - 1;
        const char = cleanWord[targetIdx].toLowerCase();
        const prefix = cleanWord.slice(0, targetIdx + 1);
        const suffix = cleanWord.slice(targetIdx + 1);
        return prefix + char.repeat(extra) + suffix + punct;
    }

    // Kinetic Beat Scatter Engine: Anlık çıkış, tek tek vuruş ve 2D dağılım
    function updateFloatingStreamStage(lines, activeIdx, currentAudioSec) {
        const streamEl = getOrCreateFloatingStream();
        if (!streamEl || !isFloatingLyricsEnabled) return;

        if (lastAppliedStreamWidth !== cachedSafeWidth || lastAppliedStreamHeight !== cachedSafeHeight) {
            updateStreamDimensions();
        }
        const safeWidth = cachedSafeWidth;
        const safeHeight = cachedSafeHeight;

        if (!lines || lines.length === 0 || activeIdx < 0 || activeIdx >= lines.length) {
            if (streamEl.innerHTML !== '') {
                streamEl.innerHTML = '';
                currentConstellationLineIdx = -1;
                currentConstellationWordIdx = -1;
            }
            return;
        }

        const curLine = lines[activeIdx];
        if (!curLine) return;

        const isInst = !curLine.text || !curLine.text.trim() || isInstrumentalLine(curLine.text);

        // --- ENSTRÜMANTAL VEYA BOŞ SATIR BÖLÜMÜ ---
        if (isInst) {
            if (currentConstellationLineIdx !== activeIdx) {
                currentConstellationLineIdx = activeIdx;
                currentConstellationWordIdx = -1;
                streamEl.innerHTML = `
                    <div class="rk-dw-inst-break-stage">
                        <div class="rk-dw-inst-meter-wrap">
                            <div class="rk-dw-inst-meter-glow"></div>
                            <div class="rk-dw-inst-sound-bars">
                                <span class="rk-dw-bar" style="--h: 22px; --d: 0.0s;"></span>
                                <span class="rk-dw-bar" style="--h: 38px; --d: 0.14s;"></span>
                                <span class="rk-dw-bar" style="--h: 52px; --d: 0.28s;"></span>
                                <span class="rk-dw-bar" style="--h: 68px; --d: 0.08s;"></span>
                                <span class="rk-dw-bar" style="--h: 80px; --d: 0.22s;"></span>
                                <span class="rk-dw-bar" style="--h: 64px; --d: 0.36s;"></span>
                                <span class="rk-dw-bar" style="--h: 48px; --d: 0.18s;"></span>
                                <span class="rk-dw-bar" style="--h: 34px; --d: 0.32s;"></span>
                                <span class="rk-dw-bar" style="--h: 20px; --d: 0.12s;"></span>
                            </div>
                        </div>
                        <div class="rk-dw-inst-label">M&#220;Z&#304;K</div>
                    </div>
                `;
            }
            return;
        }

        const lineStart = curLine.time;
        const nextLine = activeIdx + 1 < lines.length ? lines[activeIdx + 1] : null;

        // Vakit henüz bu satıra gelmediyse bekle
        if (currentAudioSec < lineStart) {
            return;
        }

        // Satır kelimelerini ve zamanlamasını 1 KEZ hazırla (Sıfır GC baskısı, sıfır donma)
        if (!curLine._prep) {
            const rawWords = curLine.text.trim().split(/\s+/).filter(Boolean);
            const gap = nextLine ? Math.max(0.6, nextLine.time - lineStart) : 0;
            const timing = computeLineWordTiming(rawWords, gap, currentTrackTempo);
            curLine._prep = {
                words: rawWords,
                rawGap: gap || 3.8,
                durations: timing.durs,
                cumOffsets: timing.starts,
                phraseDur: timing.total
            };
        }

        const prep = curLine._prep;
        const words = prep.words;
        if (words.length === 0) return;
        const scaledDurations = prep.durations;
        const rawGap = prep.rawGap;
        const phraseDuration = prep.phraseDur;
        const cumOffsets = prep.cumOffsets;

        const elapsedInLine = Math.max(0, currentAudioSec - lineStart);

        // --- ENSTRÜMANTAL ARA: SADECE iki satır arasında 7.0 saniyeden uzun devasa boşluk varsa ---
        if (rawGap >= 7.0 && elapsedInLine >= phraseDuration + 1.5) {
            if (!streamEl.querySelector('.rk-dw-inst-break-stage')) {
                streamEl.innerHTML = `
                    <div class="rk-dw-inst-break-stage">
                        <div class="rk-dw-inst-meter-wrap">
                            <div class="rk-dw-inst-meter-glow"></div>
                            <div class="rk-dw-inst-sound-bars">
                                <span class="rk-dw-bar" style="--h: 22px; --d: 0.0s;"></span>
                                <span class="rk-dw-bar" style="--h: 38px; --d: 0.14s;"></span>
                                <span class="rk-dw-bar" style="--h: 52px; --d: 0.28s;"></span>
                                <span class="rk-dw-bar" style="--h: 68px; --d: 0.08s;"></span>
                                <span class="rk-dw-bar" style="--h: 80px; --d: 0.22s;"></span>
                                <span class="rk-dw-bar" style="--h: 64px; --d: 0.36s;"></span>
                                <span class="rk-dw-bar" style="--h: 48px; --d: 0.18s;"></span>
                                <span class="rk-dw-bar" style="--h: 34px; --d: 0.32s;"></span>
                                <span class="rk-dw-bar" style="--h: 20px; --d: 0.12s;"></span>
                            </div>
                        </div>
                        <div class="rk-dw-inst-label">M&#220;Z&#304;KAL ARA</div>
                    </div>
                `;
            }
            currentConstellationLineIdx = activeIdx;
            currentConstellationWordIdx = -1;
            return;
        }

        // Eğer enstrümantal mola varsa ve şarkı sözüne dönüldüyse temizle
        if (streamEl.querySelector('.rk-dw-inst-break-stage')) {
            streamEl.innerHTML = '';
            currentConstellationLineIdx = -1;
        }

        // 2. Anlık Kelime Tespiti (Önceden hesaplanmış ofsetlerle, erken yakma payıyla)
        const tWord = elapsedInLine + WORD_LEAD_SEC;
        let activeWordIdx = 0;
        for (let i = words.length - 1; i >= 0; i--) {
            if (tWord >= cumOffsets[i]) {
                activeWordIdx = i;
                break;
            }
        }
        // Şarkıcı satırı bitirdiyse hiçbir kelime "aktif" kalmaz (son kelime boşluk boyunca tutulmaz)
        if (tWord >= phraseDuration + LINE_TAIL_SEC) {
            activeWordIdx = words.length;
        }

        // 3. Yeni Satır: Yeni 2D Constellation oluştur (BUTONSUZ, SERBEST ORGANİK AKIŞ)
        if (currentConstellationLineIdx !== activeIdx) {
            currentConstellationLineIdx = activeIdx;
            currentConstellationWordIdx = -1;

            const positions = getScatterPositions(words, safeWidth, safeHeight);

            streamEl.innerHTML = `
                <div class="rk-dw-constellation ${isZoomed ? 'is-zoomed' : ''}" id="rk-dw-constellation">
                    ${positions
                        .map(
                            (p, wIdx) => `
                        <div class="rk-dw-scatter-word is-future"
                             id="rk-dw-word-${wIdx}"
                             data-widx="${wIdx}"
                             title="Tıkla: Odaklan | Sağ Tık veya Alt+Tık: Şarkıyı bu kelimeye kalibre et"
                             style="left:${p.x}px; top:${p.y}px; --rot:${p.rot}deg; transform: rotate(${p.rot}deg);">
                            <span class="rk-dw-w-text">${esc(p.word)}</span>
                            <span class="rk-dw-w-sparkle">&#10022;</span>
                        </div>
                    `
                        )
                        .join('')}
                </div>
            `;

            // Kelimeye Tıklama ile Odaklanma & Sağ Tık / Alt+Tık ile Anında Otomatik Senkron Kalibrasyonu
            const constEl = streamEl.querySelector('#rk-dw-constellation');
            if (constEl) {
                constEl.querySelectorAll('.rk-dw-scatter-word').forEach((wEl) => {
                    const handleWordCalibration = (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const wIdx = parseInt(wEl.getAttribute('data-widx'), 10);
                        const musicSession = getActiveMusicSession(currentPresence);
                        if (!musicSession || isNaN(wIdx)) return;

                        const curPrep = curLine._prep;
                        if (!curPrep) return;

                        const targetWordSec = curLine.time + (curPrep.cumOffsets[wIdx] || 0);
                        const cleanKey = `${cleanSongTitle(musicSession.song)}_${cleanSongTitle(musicSession.artist)}`.toLowerCase();

                        const currentOffset = perTrackOffsets[cleanKey] !== undefined ? perTrackOffsets[cleanKey] : currentTrackAutoOffsetMs + lyricOffsetMs;

                        const currentAudioSec = (lastValidElapsedMs + currentOffset) / 1000;
                        const deltaMs = Math.round((targetWordSec - currentAudioSec) * 1000);
                        const newOffsetMs = currentOffset + deltaMs;

                        savePerTrackOffset(cleanKey, newOffsetMs);

                        showSyncToast(`"${curPrep.words[wIdx]}" kelimesine kilitlendi! (${newOffsetMs > 0 ? '+' : ''}${newOffsetMs}ms kalıcı kaydedildi)`);
                        updateLiveTick();
                    };

                    wEl.addEventListener('contextmenu', handleWordCalibration);

                    wEl.addEventListener('click', (e) => {
                        if (e.altKey || e.shiftKey || e.ctrlKey) {
                            handleWordCalibration(e);
                            return;
                        }
                        e.stopPropagation();
                        const idx = parseInt(wEl.getAttribute('data-widx'), 10);
                        if (isZoomed && zoomedWordIdx === idx) {
                            toggleZoom();
                        } else {
                            if (!isZoomed) {
                                toggleZoom(idx);
                            } else {
                                zoomedWordIdx = idx;
                                applyZoomFocus(streamEl, constEl, idx);
                            }
                        }
                    });
                });
            }

            if (!streamEl.__rk_click_bound) {
                streamEl.__rk_click_bound = true;
                streamEl.addEventListener('click', (e) => {
                    if (e.target.closest('.rk-dw-scatter-word')) return;
                    if (isZoomed) {
                        toggleZoom();
                    }
                });
            }
        }

        // 4. Kelime Kelime Anlık Vuruş (Real-time Beat Emergence)
        const constEl = streamEl.querySelector('#rk-dw-constellation');
        if (!constEl) return;

        if (!constEl.__rk_word_els) {
            constEl.__rk_word_els = Array.from(constEl.querySelectorAll('.rk-dw-scatter-word'));
        }
        const wordEls = constEl.__rk_word_els;

        // Performans Koruması: Sadece kelime indeksi değiştiğinde DOM sınıflarını güncelle
        if (activeWordIdx !== currentConstellationWordIdx) {
            for (let wIdx = 0; wIdx < words.length; wIdx++) {
                const wEl = wordEls[wIdx];
                if (!wEl) continue;

                // Eski kelimenin harf uzatmasını orijinaline döndür
                const tSpan = wEl.querySelector('.rk-dw-w-text');
                if (tSpan && tSpan.textContent !== words[wIdx]) {
                    tSpan.textContent = words[wIdx];
                }
                wEl.classList.remove('is-sustain');
                wEl.__rk_sustained = false;

                if (wIdx > activeWordIdx) {
                    if (!wEl.classList.contains('is-future')) {
                        wEl.className = 'rk-dw-scatter-word is-future';
                    }
                } else if (wIdx === activeWordIdx) {
                    // Karaoke dolgusu: animasyon süresi = kelimenin tahmini süresi,
                    // geç yakalanırsa negatif gecikmeyle doğru noktadan başlar
                    if (tSpan) {
                        const dur = Math.max(0.08, scaledDurations[wIdx]);
                        const already = Math.max(0, Math.min(dur, tWord - cumOffsets[wIdx]));
                        tSpan.style.setProperty('--rk-wdur', dur.toFixed(3) + 's');
                        tSpan.style.setProperty('--rk-wdelay', (-already).toFixed(3) + 's');
                    }
                    wEl.className = 'rk-dw-scatter-word is-current rk-dw-slam-hit';
                    if (isZoomed && (zoomedWordIdx === -1 || zoomedWordIdx === currentConstellationWordIdx)) {
                        applyZoomFocus(streamEl, constEl, activeWordIdx);
                    }
                } else {
                    if (!wEl.classList.contains('is-past')) {
                        wEl.className = 'rk-dw-scatter-word is-past';
                    }
                }
            }
        }

        // 5. Uzayan Vokal (Holding Sustain): yalnızca gerçekten uzun tahmin edilen kelimelerde
        const activeWEl = activeWordIdx < words.length ? wordEls[activeWordIdx] : null;
        if (activeWEl) {
            const curWordDur = scaledDurations[activeWordIdx] || 0.4;
            const elapsedInWord = Math.max(0, tWord - (cumOffsets[activeWordIdx] || 0));

            const shouldSustain = curWordDur >= 0.7 && elapsedInWord >= 0.2 && elapsedInWord < curWordDur + 0.3;
            if (shouldSustain !== activeWEl.__rk_sustained) {
                activeWEl.__rk_sustained = shouldSustain;
                activeWEl.classList.toggle('is-sustain', shouldSustain);
            }

            // Canlı Harf Uzatma Efekti (Dynamic Letter Stretch): Temiz kelimeden başlayıp en fazla 3 harf
            const textSpan = activeWEl.querySelector('.rk-dw-w-text');
            if (textSpan) {
                if (isWordStretchEnabled && curWordDur >= 0.6) {
                    const stretched = stretchWord(words[activeWordIdx], elapsedInWord, curWordDur);
                    if (textSpan.textContent !== stretched) {
                        textSpan.textContent = stretched;
                    }
                } else if (textSpan.textContent !== words[activeWordIdx]) {
                    textSpan.textContent = words[activeWordIdx];
                }
            }
        }
        currentConstellationWordIdx = activeWordIdx;
    }

    function resetWidth() {
        resetDimensions();
    }

    function renderSetupView(errorMsg) {
        errorMsg = errorMsg || '';
        const el = getOrCreateWidget();
        el.className = '';
        el.removeAttribute('data-status');
        const prefillPartner = currentPartnerId || cachedPartner?.id || '';
        el.innerHTML = `
            <div class="rk-dw-top">
                <span class="rk-dw-brand">
                    <svg viewBox="0 0 24 24"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.929 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028z"/></svg>
                    <span class="rk-dw-brand-title">DISCORD</span>
                    <span class="rk-dw-brand-ver" title="Roketatar Discord sürümü">v${esc(rkWidgetVersion())}</span>
                </span>
                ${currentUserId ? `<div class="rk-dw-actions"><button type="button" class="rk-dw-btn" id="rk-dw-close-edit">✕</button></div>` : ''}
            </div>
            <div class="rk-dw-setup">
                <div class="rk-dw-setup-title">${currentUserId ? 'Widget & Şarkı Sözü Ayarları' : 'Discord Aktivitenizi Bağlayın'}</div>
                <div class="rk-dw-setup-desc">
                    ${currentUserId ? 'Aşağıdan görünüm ve söz ayarlarınızı özelleştirebilir veya ID değiştirebilirsiniz.' : "Discord ID'nizi ve dilerseniz birlikte dinlediğiniz arkadaşınızın ID'sini girin."}
                </div>
                <input type="text" class="rk-dw-setup-input" id="rk-dw-id-inp" placeholder="Discord User ID (Sen)" value="${esc(currentUserId || '')}" spellcheck="false" autocomplete="off" />
                <input type="text" class="rk-dw-setup-input" id="rk-dw-partner-inp" placeholder="Partner / Arkadaş ID (2 Dinleyici İçin)" value="${esc(prefillPartner)}" spellcheck="false" autocomplete="off" />
                
                <div class="rk-dw-setup-sec-title">Şarkı Sözü & Görünüm Ayarları</div>
                <div class="rk-dw-setup-options">
                    <label class="rk-dw-opt-row">
                        <input type="checkbox" id="rk-dw-opt-spotify" ${isSpotifyLyricsEnabled ? 'checked' : ''} />
                        <span>Spotify Şarkı Sözleri (Karaoke)</span>
                    </label>
                    <label class="rk-dw-opt-row">
                        <input type="checkbox" id="rk-dw-opt-yt" ${isYouTubeLyricsEnabled ? 'checked' : ''} />
                        <span>YouTube Şarkı Sözleri <small style="opacity:0.65;">(Klip introları sebebiyle önerilmez)</small></span>
                    </label>
                    <label class="rk-dw-opt-row">
                        <input type="checkbox" id="rk-dw-opt-strict" ${isStrictMatchEnabled ? 'checked' : ''} />
                        <span>Katı Doğrulama <small style="opacity:0.65;">(Söz yoksa rastgele şarkı sözü çıkarma)</small></span>
                    </label>
                    <label class="rk-dw-opt-row">
                        <input type="checkbox" id="rk-dw-opt-stretch" ${isWordStretchEnabled ? 'checked' : ''} />
                        <span>Canlı Harf Uzatma <small style="opacity:0.65;">(iyisin tabiiiii)</small></span>
                    </label>
                    <label class="rk-dw-opt-row">
                        <input type="checkbox" id="rk-dw-opt-autosync" ${isAutoSyncEnabled ? 'checked' : ''} />
                        <span>Otomatik Şarkı Kalibrasyonu <small style="opacity:0.65;">(LRC ofset etiketi)</small></span>
                    </label>
                    <div class="rk-dw-opt-view-box">
                        <span class="rk-dw-opt-sublabel">Varsayılan Görünüm:</span>
                        <div class="rk-dw-pills-row">
                            <button type="button" class="rk-dw-pill-btn ${viewModePreference === 'cover' ? 'is-active' : ''}" id="rk-dw-pill-cover">Albüm Kapağı</button>
                            <button type="button" class="rk-dw-pill-btn ${viewModePreference === 'lyrics' ? 'is-active' : ''}" id="rk-dw-pill-lyrics">Canlı Şarkı Sözleri</button>
                        </div>
                    </div>
                    <div class="rk-dw-opt-view-box" style="margin-top: 8px;">
                        <span class="rk-dw-opt-sublabel">Şarkı Sözü Tarzı:</span>
                        <div class="rk-dw-pills-row" style="flex-wrap: wrap;">
                            ${Object.entries(LYRIC_STYLES)
                                .map(
                                    ([stKey, stVal]) => `
                                <button type="button" class="rk-dw-pill-btn rk-dw-style-pill ${lyricStylePreference === stKey ? 'is-active' : ''}" data-style="${stKey}">
                                    ${stVal.icon} ${stVal.label}
                                </button>
                            `
                                )
                                .join('')}
                        </div>
                    </div>
                </div>

                <div style="font-size:10.5px;color:var(--text-2, #ece7f2);margin-top:6px;margin-bottom:8px;line-height:1.4;opacity:0.85;">
                    💡 Sol kenardan sürükleyerek boyutu değiştirebilirsiniz.
                </div>
                ${
                    currentUserId
                        ? `
                    <button type="button" class="rk-dw-setup-btn" id="rk-dw-save-settings-btn">💾 Ayarları Kaydet & Uygula</button>
                    <button type="button" class="rk-dw-setup-btn-outline" id="rk-dw-connect-btn" style="margin-top:4px;">Yeniden Bağlan / ID Değiştir</button>
                `
                        : `
                    <button type="button" class="rk-dw-setup-btn" id="rk-dw-connect-btn">Bağlan & Canlı Göster</button>
                `
                }
                <button type="button" class="rk-dw-setup-btn-outline" id="rk-dw-reset-size-btn">Boyutu Varsayılana Sıfırla (326px)</button>
                <div class="rk-dw-setup-err" id="rk-dw-err-box" style="${errorMsg ? 'display:block;' : ''}">${esc(errorMsg)}</div>
            </div>
        `;

        // Ayarlar görünümü açık widget'tan daha uzun olabilir: sürüklenmiş konumu ekran içine geri sıkıştır.
        requestAnimationFrame(() => {
            try {
                reclampWidgetPos(widgetEl);
            } catch (_) {
                /* yut */
            }
        });

        const inp = el.querySelector('#rk-dw-id-inp');
        const pInp = el.querySelector('#rk-dw-partner-inp');
        const btn = el.querySelector('#rk-dw-connect-btn');
        const saveBtn = el.querySelector('#rk-dw-save-settings-btn');
        const resetBtn = el.querySelector('#rk-dw-reset-size-btn');
        const closeBtn = el.querySelector('#rk-dw-close-edit');

        let selectedViewMode = viewModePreference;

        const syncSettingsNow = (feedback = true) => {
            const optSpotify = el.querySelector('#rk-dw-opt-spotify')?.checked ?? true;
            const optYt = el.querySelector('#rk-dw-opt-yt')?.checked ?? false;
            const optStrict = el.querySelector('#rk-dw-opt-strict')?.checked ?? true;
            const optStretch = el.querySelector('#rk-dw-opt-stretch')?.checked ?? true;
            const optAutoSync = el.querySelector('#rk-dw-opt-autosync')?.checked ?? true;
            saveLyricsConfig(optSpotify, optYt, optStrict, selectedViewMode, optStretch, optAutoSync);
            if (feedback) showSyncToast('💾 Ayar anında kaydedildi', 1100);
        };

        // Her kutucuk değiştiğinde anında otomatik uygula
        el.querySelectorAll('.rk-dw-setup-options input[type="checkbox"]').forEach((chk) => {
            chk.addEventListener('change', () => syncSettingsNow(true));
        });

        const pillCover = el.querySelector('#rk-dw-pill-cover');
        const pillLyrics = el.querySelector('#rk-dw-pill-lyrics');
        if (pillCover && pillLyrics) {
            pillCover.addEventListener('click', () => {
                selectedViewMode = 'cover';
                pillCover.classList.add('is-active');
                pillLyrics.classList.remove('is-active');
                syncSettingsNow(false);
                showSyncToast('Görünüm: Albüm Kapağı yapıldı', 1200);
            });
            pillLyrics.addEventListener('click', () => {
                selectedViewMode = 'lyrics';
                pillLyrics.classList.add('is-active');
                pillCover.classList.remove('is-active');
                syncSettingsNow(false);
                showSyncToast('Görünüm: Canlı Sözler yapıldı', 1200);
            });
        }

        el.querySelectorAll('.rk-dw-style-pill').forEach((pill) => {
            pill.addEventListener('click', () => {
                const st = pill.getAttribute('data-style');
                if (st && LYRIC_STYLES[st]) {
                    saveLyricStyle(st);
                    el.querySelectorAll('.rk-dw-style-pill').forEach((p) => p.classList.toggle('is-active', p.getAttribute('data-style') === st));
                }
            });
        });

        if (saveBtn) {
            saveBtn.addEventListener('click', () => {
                const val = inp.value.trim();
                const pVal = pInp.value.trim();

                syncSettingsNow(false);

                if (!val && currentUserId) {
                    disconnectWidget();
                    return;
                }

                if (val && val !== currentUserId) {
                    if (!/^\d{17,21}$/.test(val)) {
                        renderSetupView('Geçerli bir ana Discord ID girin (17-21 haneli sayı).');
                        return;
                    }
                    saveUserId(val, pVal);
                    if (pVal && (!cachedPartner || cachedPartner.id !== pVal)) {
                        cachedPartner = { id: pVal, name: 'Arkadaşın', avatar: 'https://cdn.discordapp.com/embed/avatars/0.png' };
                        saveCachedPartner(cachedPartner);
                    }
                    isEditing = false;
                    connectLanyard();
                    return;
                }

                if (pVal !== (currentPartnerId || '')) {
                    saveUserId(currentUserId, pVal);
                    if (pVal && (!cachedPartner || cachedPartner.id !== pVal)) {
                        cachedPartner = { id: pVal, name: 'Arkadaşın', avatar: 'https://cdn.discordapp.com/embed/avatars/0.png' };
                        saveCachedPartner(cachedPartner);
                    }
                }

                isEditing = false;
                currentLyricsTrackId = null; // Şarkı sözü görünüm ayarı değiştiyse yeniden hesapla
                showSyncToast('💾 Ayarlar kaydedildi ve uygulandı!', 1800);
                if (currentPresence) {
                    renderPresence(currentPresence);
                }
            });
        }

        if (btn) {
            btn.addEventListener('click', () => {
                const val = inp.value.trim();
                const pVal = pInp.value.trim();

                if (!val) {
                    disconnectWidget();
                    return;
                }
                if (!/^\d{17,21}$/.test(val)) {
                    renderSetupView('Geçerli bir ana Discord ID girin (17-21 haneli sayı).');
                    return;
                }
                if (pVal && !/^\d{17,21}$/.test(pVal)) {
                    renderSetupView('Partner ID geçerli bir sayı olmalıdır (17-21 hane).');
                    return;
                }

                syncSettingsNow(false);

                btn.textContent = 'Bağlanılıyor...';
                btn.style.opacity = '0.7';
                saveUserId(val, pVal);
                if (pVal && (!cachedPartner || cachedPartner.id !== pVal)) {
                    cachedPartner = { id: pVal, name: 'Arkadaşın', avatar: 'https://cdn.discordapp.com/embed/avatars/0.png' };
                    saveCachedPartner(cachedPartner);
                }
                isEditing = false;
                connectLanyard();
            });
        }

        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                resetWidth();
                resetBtn.textContent = 'Varsayılan Yapıldı (326px)';
                setTimeout(() => {
                    if (resetBtn) resetBtn.textContent = 'Boyutu Varsayılana Sıfırla (326px)';
                }, 1500);
            });
        }

        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                isEditing = false;
                // Ayarlar görünümünden çıkış: imza aynı olduğu için renderPresence erken dönebilir,
                // imzayı sıfırlayıp normal widget'ın yeniden çizilmesini garanti et.
                lastRenderedPresenceSignature = '';
                if (currentPresence) renderPresence(currentPresence);
                else renderSetupView();
            });
        }
    }

    function disconnectWidget() {
        // ID kutusu boş bırakılıp Kaydet/Bağlan'a basıldığında buraya düşülür:
        // önceki haliyle boş ID doğrulamadan geçemediği için kod sessizce hiçbir şey
        // yapmıyor, eski bağlantı/partner/presence sonsuza kadar bellekte kalıyordu.
        cleanConnections();
        currentUserId = null;
        currentPartnerId = null;
        cachedPartner = null;
        currentPresence = null;
        partnerPresence = null;
        try {
            localStorage.removeItem(STORAGE_KEY_ID);
            localStorage.removeItem(STORAGE_KEY_PARTNER);
            localStorage.removeItem(STORAGE_KEY_CACHED_PARTNER);
            sessionStorage.removeItem('rk_dw_last_presence');
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            chrome.storage.local.remove([STORAGE_KEY_ID, STORAGE_KEY_PARTNER, STORAGE_KEY_CACHED_PARTNER]);
        }
        isEditing = false;
        renderSetupView();
    }

    let lastRenderedPresenceSignature = '';
    let pendingRenderData = null;
    function getPresenceSignature(p) {
        if (!p) return '';
        const m = getActiveMusicSession(p);
        const mSig = m ? `${m.type}_${m.track_id || m.song}_${m.song}_${m.artist}_${m.isPaused}` : 'none';
        const actSig = (p.activities || [])
            .filter((a) => a.type !== 2 && !(a.type === 0 && (a.name === 'PreMiD' || a.name === 'YouTube')))
            .map((a) => `${a.type}_${a.name}_${a.details}_${a.state}`)
            .join('|');
        const hasLyrics = currentLyricsLines.length > 0;
        return `${p.discord_status}_${mSig}_${actSig}_${showWidget5Line}_${isFloatingLyricsEnabled}_${lyricStylePreference}_${isCollapsed}_ld:${isLyricsLoading}_lx:${hasLyrics}`;
    }

    // Varlığı ekrana çizer: profil, aktivite kartı, söz sahnesi. İmza aynıysa DOM'a dokunmaz.
    function renderPresence(data) {
        if (!data || !data.discord_user) return;
        currentPresence = data;
        try {
            sessionStorage.setItem('rk_dw_last_presence', JSON.stringify(data));
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }

        // Eğer kullanıcı şu anda ms girişine odaklanmışsa veya yazıyorsa widget DOM'unu bozma;
        // blur olduğunda ertelenmiş render uygulanır
        if (document.activeElement && document.activeElement.id === 'rk-dw-sync-ms-input') {
            pendingRenderData = data;
            return;
        }
        pendingRenderData = null;

        const el = getOrCreateWidget();

        // Discord kapalıysa / çevrimdışıysa widget'ı tamamen gizle (boşuna görünmesin)
        const statusPre = data.discord_status || 'offline';
        if (statusPre === 'offline') {
            el.classList.add('rk-dw-offline-hidden');
            // shadow içindeki sarmalayıcıyı gizlemek host'un cam kabuğunu gizlemez;
            // host da (widgetEl) aynı sınıfla gizlenmeli.
            if (widgetEl) widgetEl.classList.add('rk-dw-offline-hidden');
            el.setAttribute('data-status', 'offline');
            lastRenderedPresenceSignature = null;
            return;
        }
        el.classList.remove('rk-dw-offline-hidden');
        if (widgetEl) widgetEl.classList.remove('rk-dw-offline-hidden');

        const currentSig = getPresenceSignature(data);
        if (el.innerHTML !== '' && lastRenderedPresenceSignature === currentSig) {
            // Yapısal hiçbir değişiklik yoksa gereksiz DOM tahribatını ve event listener şişmesini engelle
            const musicSession = getActiveMusicSession(data);
            const isSpotify = Boolean(musicSession && musicSession.type === 'spotify');
            const isYouTube = Boolean(musicSession && musicSession.type === 'youtube');
            const status = data.discord_status || 'offline';
            el.setAttribute('data-status', isSpotify ? 'spotify' : isYouTube ? 'youtube' : status);
            el.setAttribute('data-lyric-style', lyricStylePreference);
            return;
        }
        lastRenderedPresenceSignature = currentSig;

        const u = data.discord_user;
        const status = data.discord_status || 'offline';
        const musicSession = getActiveMusicSession(data);
        const isSpotify = Boolean(musicSession && musicSession.type === 'spotify');
        const isYouTube = Boolean(musicSession && musicSession.type === 'youtube');
        const isMusicActive = Boolean(musicSession);

        el.className = isCollapsed ? 'is-collapsed' : '';
        // Kapsül modu host'un da küçülmesini gerektirir; :host boyutu doc CSS'ten baskındır.
        if (widgetEl) widgetEl.classList.toggle('is-collapsed', isCollapsed);
        el.setAttribute('data-status', isSpotify ? 'spotify' : isYouTube ? 'youtube' : status);
        el.setAttribute('data-lyric-style', lyricStylePreference);

        const avatarUrl = u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128` : 'https://cdn.discordapp.com/embed/avatars/0.png';
        const displayName = u.global_name || u.display_name || u.username;
        const handle = `@${u.username}`;

        const customAct = (data.activities || []).find((a) => a.type === 4);
        let customStatusHtml = '';
        if (customAct) {
            let emojiHtml = '';
            if (customAct.emoji) {
                if (customAct.emoji.id) {
                    emojiHtml = `<img class="emoji" src="https://cdn.discordapp.com/emojis/${encodeURIComponent(customAct.emoji.id)}.png" alt="emoji" />`;
                } else if (customAct.emoji.name) {
                    emojiHtml = `<span>${esc(customAct.emoji.name)}</span>`;
                }
            }
            const stateText = customAct.state ? String(customAct.state) : '';
            if (emojiHtml || stateText) {
                customStatusHtml = `<div class="rk-dw-custom-status">${emojiHtml}<span>${esc(stateText)}</span></div>`;
            }
        }

        // --- Birlikte dinleme: misafir katılımı, host parti, partner eşleşmesi ---
        let isParty = false;
        let partyCount = 2;
        let partyUsers = [];

        const spAct = (data.activities || []).find((a) => a.type === 2 || a.name === 'Spotify' || a.id === 'spotify:1');
        const partyObj = spAct?.party || {};
        const partyId = partyObj.id || '';
        const partySize = Array.isArray(partyObj.size) ? partyObj.size[0] : 0;

        // KONTROL 1: Kullanıcı misafir olarak arkadaşına katılmışsa
        if (isSpotify && partyId.startsWith('spotify:')) {
            const hostId = partyId.replace('spotify:', '');
            if (hostId && hostId !== u.id) {
                isParty = true;
                if (!cachedPartner || cachedPartner.id !== hostId) {
                    fetchJson(`https://api.lanyard.rest/v1/users/${encodeURIComponent(hostId)}`)
                        .then((r) => r.json)
                        .then((res) => {
                            if (res && res.success && res.data && res.data.discord_user) {
                                const du = res.data.discord_user;
                                const pAvatar = du.avatar ? `https://cdn.discordapp.com/avatars/${du.id}/${du.avatar}.png?size=128` : 'https://cdn.discordapp.com/embed/avatars/0.png';
                                const pName = du.global_name || du.display_name || du.username || 'Birlikte Dinlenen Kişi';
                                cachedPartner = { id: hostId, name: pName, avatar: pAvatar };
                                saveCachedPartner(cachedPartner);
                                if (!currentPartnerId) {
                                    saveUserId(currentUserId, hostId);
                                    if (ws && ws.readyState === WebSocket.OPEN) {
                                        ws.send(JSON.stringify({ op: 2, d: { subscribe_to_ids: [currentUserId, hostId] } }));
                                    }
                                }
                                renderPresence(currentPresence);
                            }
                        })
                        .catch(() => {});
                }
                const pAvatar = cachedPartner && cachedPartner.id === hostId ? cachedPartner.avatar : 'https://cdn.discordapp.com/embed/avatars/0.png';
                const pName = cachedPartner && cachedPartner.id === hostId ? cachedPartner.name : 'Birlikte Dinlenen Kişi';
                partyUsers = [
                    { avatar: avatarUrl, name: displayName },
                    { avatar: pAvatar, name: pName }
                ];
            }
        }

        // KONTROL 2: Kullanıcı HOST ve party.size >= 2
        if (!isParty && isSpotify && partySize >= 2) {
            isParty = true;
            partyCount = partySize;
            let pAvatar = cachedPartner?.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png';
            let pName = cachedPartner?.name || 'Dinleyici Arkadaş';
            if (partnerPresence && partnerPresence.discord_user) {
                const pu = partnerPresence.discord_user;
                pAvatar = pu.avatar ? `https://cdn.discordapp.com/avatars/${pu.id}/${pu.avatar}.png?size=128` : 'https://cdn.discordapp.com/embed/avatars/0.png';
                pName = pu.global_name || pu.display_name || pu.username || 'Arkadaşın';
            }
            partyUsers = [
                { avatar: avatarUrl, name: displayName },
                { avatar: pAvatar, name: pName }
            ];
        }

        // KONTROL 3: Partner takip ediliyor ve aynı şarkıyı dinliyorlar
        if (!isParty && isSpotify && partnerPresence) {
            const pSpotify = partnerPresence.listening_to_spotify && partnerPresence.spotify;
            const pAct = (partnerPresence.activities || []).find((a) => a.type === 2 || a.name === 'Spotify' || a.id === 'spotify:1');
            const pPartyId = pAct?.party?.id || '';
            const s1 = data.spotify;
            const s2 = pSpotify ? partnerPresence.spotify : null;
            const isPartnerJoinedToMe = pPartyId === `spotify:${u.id}`;
            const isSameSong = Boolean(s2 && (s1.track_id === s2.track_id || (s1.song && s2.song && s1.song.toLowerCase() === s2.song.toLowerCase())));

            if (isPartnerJoinedToMe || isSameSong) {
                isParty = true;
                const pu = partnerPresence.discord_user || {};
                const pAvatar = pu.avatar ? `https://cdn.discordapp.com/avatars/${pu.id}/${pu.avatar}.png?size=128` : 'https://cdn.discordapp.com/embed/avatars/0.png';
                const pName = pu.global_name || pu.display_name || pu.username || 'Arkadaşın';
                if (!cachedPartner || cachedPartner.id !== pu.id) {
                    cachedPartner = { id: pu.id || currentPartnerId, name: pName, avatar: pAvatar };
                    saveCachedPartner(cachedPartner);
                }
                partyUsers = [
                    { avatar: avatarUrl, name: displayName },
                    { avatar: pAvatar, name: pName }
                ];
            }
        }

        // ============================================================
        // Aktiflik sırası: müzik (Spotify/Rustify/YouTube) üstte, oyun altta
        // ============================================================
        let topActivityHtml = '';
        let bottomActivityHtml = '';

        // 1) Üst kart: müzik oturumu
        if (isMusicActive) {
            const sp = musicSession;
            const start = sp.timestamps?.start || 0;
            const end = sp.timestamps?.end || 0;
            const durationSec = end > start ? (end - start) / 1000 : 0;

            // F5 veya sayfa geçişinde sözleri yükle (Aynı şarkı için mükerrer network isteklerini engeller)
            const curTrackKey = `${sp.track_id || sp.song}`.toLowerCase();
            if (lastTrackId !== curTrackKey || currentLyricsLines.length === 0) {
                tryLoadLyricsSync(sp.track_id || sp.song, sp.song, sp.artist, durationSec);
                fetchLyrics(sp.track_id || sp.song, sp.song, sp.artist, sp.album, durationSec, sp.type);
            }

            const partyHtml =
                isParty && partyUsers.length >= 2
                    ? `
                <div class="rk-dw-listen-along-pill" title="${esc(partyUsers[0].name)} ve ${esc(partyUsers[1].name)} birlikte dinliyor">
                    <span class="rk-dw-party-label">${esc(partyCount)} Dinleyici</span>
                    <div class="rk-dw-party-avatars">
                        ${partyUsers
                            .slice(0, 2)
                            .map((p) => `<img class="rk-dw-party-ava rk-dw-party-avatar" src="${esc(p.avatar)}" alt="${esc(p.name)}" />`)
                            .join('')}
                    </div>
                </div>
            `
                    : `
                <span class="rk-dw-act-badge ${esc(sp.badgeClass || '')}">
                    <span>${esc(sp.badgeIcon || '🎵')}</span>
                    <span>${esc(sp.badgeText || 'Müzik')}</span>
                </span>
            `;

            const lyricsToggleBtn =
                currentLyricsLines.length > 0
                    ? `
                <button type="button" class="rk-dw-lyric-btn ${showWidget5Line ? 'is-active' : ''}" id="rk-dw-toggle-lyrics" title="${showWidget5Line ? 'Kapak Görünümü' : '5-Dize Canlı Karaoke'}">
                    <span>🎤</span>
                    <span>${showWidget5Line ? 'Kapak' : 'Sözler'}</span>
                </button>
            `
                    : '';

            const styleToggleBtn =
                currentLyricsLines.length > 0
                    ? `
                <button type="button" class="rk-dw-lyric-btn rk-dw-style-btn" id="rk-dw-toggle-style" title="Söz Stili: ${LYRIC_STYLES[lyricStylePreference]?.desc || 'Tarz Değiştir'}">
                    <span>${LYRIC_STYLES[lyricStylePreference]?.icon || '✦'}</span>
                    <span>${LYRIC_STYLES[lyricStylePreference]?.label || 'Stil'}</span>
                </button>
            `
                    : '';

            const streamToggleBtn =
                currentLyricsLines.length > 0
                    ? `
                <button type="button" class="rk-dw-lyric-btn ${isFloatingLyricsEnabled ? 'is-active' : ''}" id="rk-dw-toggle-stream" title="${isFloatingLyricsEnabled ? 'Sol Kayan Sözleri Kapat' : 'Sol Kayan Sözleri Aç'}">
                    <span>🌊</span>
                    <span>${isFloatingLyricsEnabled ? 'Sol Açık' : 'Sol Kapalı'}</span>
                </button>
            `
                    : '';

            const bodyContentHtml =
                showWidget5Line && currentLyricsLines.length > 0
                    ? `
                <div class="rk-dw-widget-5line-wrap" data-lyric-style="${esc(lyricStylePreference)}">
                    ${render5LineHtml('rk-dw-widget-5line', currentLyricsLines, lastActiveLyricIdx)}
                </div>
            `
                    : `
                <div class="rk-dw-act-body">
                    <div class="rk-dw-act-art-wrap">
                        <img class="rk-dw-act-art" src="${esc(sp.album_art_url)}" alt="${esc(sp.album || 'Album Art')}" />
                    </div>
                    <div class="rk-dw-act-details">
                        <div class="rk-dw-act-title" title="${esc(sp.song)}">${esc(sp.song)}</div>
                        <div class="rk-dw-act-sub" title="${esc(sp.artist)}">${esc(sp.artist)}</div>
                        <div class="rk-dw-act-sub" title="${esc(sp.album)}">${esc(sp.album)}</div>
                    </div>
                </div>
            `;

            const lyricsStripHtml =
                currentLyricsLines.length > 0
                    ? `
                <div class="rk-dw-lyrics-strip" id="rk-dw-lyrics-strip" title="Tıkla: 5-Dizeli Karaoke Modu">
                    <span class="rk-dw-lyrics-icon">🎤</span>
                    <span class="rk-dw-lyrics-text" id="rk-dw-current-lyric">♫</span>
                </div>
            `
                    : isLyricsLoading
                      ? `
                <div class="rk-dw-lyrics-strip is-loading">
                    <span class="rk-dw-lyrics-icon" style="opacity:0.6;">⏳</span>
                    <span class="rk-dw-lyrics-text">Sözler yükleniyor...</span>
                </div>
            `
                      : `
                <div class="rk-dw-lyrics-strip is-not-found" title="Bu parça için söz bulunamadı">
                    <span class="rk-dw-lyrics-icon" style="opacity:0.4;">♪</span>
                    <span class="rk-dw-lyrics-text" style="opacity:0.6;font-style:italic;">Söz bulunamadı</span>
                </div>
            `;

            topActivityHtml = `
                <div class="rk-dw-activity" data-lyric-style="${esc(lyricStylePreference)}">
                    <div class="rk-dw-act-header">
                        ${partyHtml}
                        <div class="rk-dw-act-tools">
                            ${lyricsToggleBtn}
                            ${styleToggleBtn}
                            ${streamToggleBtn}
                            <button type="button" class="rk-dw-lyric-btn" id="rk-dw-obs-btn" title="Yayın / OBS Modu (sadece şarkı)"><span>🎥</span></button>
                            <div class="rk-dw-equalizer"><span></span><span></span><span></span><span></span><span></span></div>
                        </div>
                    </div>
                    ${bodyContentHtml}
                    <div class="rk-dw-progress-wrap">
                        <span id="rk-dw-sp-elapsed">0:00</span>
                        <div class="rk-dw-progress-bar">
                            <div class="rk-dw-progress-fill" id="rk-dw-sp-fill"></div>
                        </div>
                        <span id="rk-dw-sp-total">0:00</span>
                    </div>
                    ${lyricsStripHtml}
                </div>
            `;
        } else {
            // Müzik yoksa: yayın/izleme (PreMiD gibi) kartı denir
            const streamOrWatchAct = (data.activities || []).find((a) => a.type === 1 || a.type === 3);
            if (streamOrWatchAct) {
                const isStream = streamOrWatchAct.type === 1;
                const largeImg = resolveAssetUrl(streamOrWatchAct.application_id, streamOrWatchAct.assets?.large_image);
                topActivityHtml = `
                    <div class="rk-dw-activity">
                        <div class="rk-dw-act-header">
                            <span class="rk-dw-act-badge">
                                <span>${isStream ? '📡' : '📺'}</span>
                                <span>${isStream ? 'Yayında' : 'İzliyor'}</span>
                            </span>
                        </div>
                        <div class="rk-dw-act-body">
                            ${largeImg ? `<div class="rk-dw-act-art-wrap"><img class="rk-dw-act-art" src="${esc(largeImg)}" alt="${esc(streamOrWatchAct.name)}" /></div>` : ''}
                            <div class="rk-dw-act-details">
                                <div class="rk-dw-act-title" title="${esc(streamOrWatchAct.name)}">${esc(streamOrWatchAct.name)}</div>
                                ${streamOrWatchAct.details ? `<div class="rk-dw-act-sub" title="${esc(streamOrWatchAct.details)}">${esc(streamOrWatchAct.details)}</div>` : ''}
                                ${streamOrWatchAct.state ? `<div class="rk-dw-act-sub" title="${esc(streamOrWatchAct.state)}">${esc(streamOrWatchAct.state)}</div>` : ''}
                            </div>
                        </div>
                    </div>
                `;
            }
        }

        // 2) Alt kart: oyun aktivitesi (type 0)
        const gameAct = (data.activities || []).find((a) => a.type === 0);
        if (gameAct) {
            const largeImg = resolveAssetUrl(gameAct.application_id, gameAct.assets?.large_image);
            const smallImg = resolveAssetUrl(gameAct.application_id, gameAct.assets?.small_image);

            bottomActivityHtml = `
                <div class="rk-dw-activity rk-dw-activity-game">
                    <div class="rk-dw-act-header">
                        <span class="rk-dw-act-badge">
                            <span>🎮</span>
                            <span>Oynuyor</span>
                        </span>
                    </div>
                    <div class="rk-dw-act-body">
                        ${
                            largeImg
                                ? `
                            <div class="rk-dw-act-art-wrap">
                                <img class="rk-dw-act-art" src="${esc(largeImg)}" alt="${esc(gameAct.name)}" />
                                ${smallImg ? `<img class="rk-dw-act-small-art" src="${esc(smallImg)}" alt="badge" />` : ''}
                            </div>
                        `
                                : ''
                        }
                        <div class="rk-dw-act-details">
                            <div class="rk-dw-act-title" title="${esc(gameAct.name)}">${esc(gameAct.name)}</div>
                            ${gameAct.details ? `<div class="rk-dw-act-sub" title="${esc(gameAct.details)}">${esc(gameAct.details)}</div>` : ''}
                            ${gameAct.state ? `<div class="rk-dw-act-sub" title="${esc(gameAct.state)}">${esc(gameAct.state)}</div>` : ''}
                            ${gameAct.timestamps?.start ? `<div class="rk-dw-act-time" id="rk-dw-elapsed-timer">00:00 süredir</div>` : ''}
                        </div>
                    </div>
                </div>
            `;
        }

        const hasAnyActivity = Boolean(topActivityHtml || bottomActivityHtml);
        let combinedActivitiesHtml = '';
        if (topActivityHtml && bottomActivityHtml) {
            combinedActivitiesHtml = topActivityHtml + bottomActivityHtml;
        } else if (topActivityHtml) {
            combinedActivitiesHtml = topActivityHtml;
        } else if (bottomActivityHtml) {
            combinedActivitiesHtml = bottomActivityHtml;
        } else {
            combinedActivitiesHtml = `
                <div class="rk-dw-activity">
                    <div class="rk-dw-idle">
                        <span>✦</span> Şu an bir oyun veya müzik oynamıyor
                    </div>
                </div>
            `;
        }

        el.innerHTML = `
            <div class="rk-dw-resizer-left" id="rk-dw-resizer-left" title="Genişliği Ayarla (Sola Çek) • Çift Tık: Sıfırla"></div>
            <div class="rk-dw-resizer-top" id="rk-dw-resizer-top" title="Yüksekliği Ayarla (Yukarı Çek) • Çift Tık: Sıfırla"></div>
            <div class="rk-dw-resizer-corner" id="rk-dw-resizer-corner" title="Boyutu Ayarla (Çapraz Sürükle) • Çift Tık: Sıfırla"></div>
            <div class="rk-dw-top">
                <span class="rk-dw-brand">
                    <svg viewBox="0 0 24 24"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.929 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028z"/></svg>
                    <span class="rk-dw-brand-title">DISCORD</span>
                    <span class="rk-dw-brand-ver" title="Roketatar Discord sürümü">v${esc(rkWidgetVersion())}</span>
                    <span class="rk-dw-pulse-dot"></span>
                </span>
                <div class="rk-dw-actions">
                    <button type="button" class="rk-dw-btn" id="rk-dw-edit-btn" title="ID Değiştir / Ayarlar">⚙</button>
                    <button type="button" class="rk-dw-btn" id="rk-dw-collapse-btn" title="Küçült">─</button>
                </div>
            </div>

            <div class="rk-dw-profile" id="rk-dw-profile-head">
                <div class="rk-dw-avatar-wrap">
                    <img class="rk-dw-avatar" src="${esc(avatarUrl)}" alt="${esc(displayName)}" />
                    <span class="rk-dw-status-badge ${esc(status)}"></span>
                </div>
                <div class="rk-dw-user-info">
                    <div class="rk-dw-display-name">${esc(displayName)}</div>
                    <div class="rk-dw-handle">${esc(handle)}</div>
                    ${customStatusHtml}
                </div>
                ${
                    isCollapsed && isSpotify
                        ? `
                    <div class="rk-dw-equalizer" style="height:11px;margin-left:4px;">
                        <span></span><span></span><span></span>
                    </div>
                `
                        : ''
                }
            </div>

            ${combinedActivitiesHtml}
        `;

        // Aktivite yoksa (müzik/oyun oynamıyor) alt ölü boşluk kalmasın: sabit yüksekliği kaldır.
        if (widgetEl && !isCollapsed) {
            if (!hasAnyActivity) widgetEl.style.height = '';
            else if (customHeight) widgetEl.style.height = customHeight + 'px';
        }

        initResizers();

        // Üst çubuktan sürükleme — konum HOST'a (widgetEl) yazılmalı; el shadow içi sarmalayıcı
        const topBarEl = el.querySelector('.rk-dw-top');
        if (topBarEl) bindWidgetDrag(widgetEl, topBarEl);
        // Küçültülmüş (hap) görünümde tüm yüzeyden sürükle
        if (isCollapsed) bindWidgetDrag(widgetEl, el);

        // İçerik boyutu değişince (hap→açık geçişi, satır ekleme vb.) alt kenar ekran dışına taşmasın
        requestAnimationFrame(() => {
            try {
                reclampWidgetPos(widgetEl);
            } catch (_) {
                /* yut */
            }
        });

        // OBS / yayın modu: sadece şarkı görünümü
        el.classList.toggle('is-obs', isObsMode && !isCollapsed);
        const obsBtn = el.querySelector('#rk-dw-obs-btn');
        if (obsBtn) {
            obsBtn.classList.toggle('is-active', isObsMode);
            obsBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                isObsMode = !isObsMode;
                try {
                    localStorage.setItem('rk_dw_obs_mode', isObsMode ? '1' : '0');
                } catch (_) {
                    console.warn('[Roketatar] storage hatası:', _);
                }
                el.classList.toggle('is-obs', isObsMode && !isCollapsed);
                obsBtn.classList.toggle('is-active', isObsMode);
            });
        }

        // İlerleme çubuğu tıklanabilir → parçayı Spotify'da aç
        const progressBarEl = el.querySelector('.rk-dw-progress-bar');
        if (progressBarEl) {
            progressBarEl.title = "Şarkıyı Spotify'da aç";
            progressBarEl.addEventListener('click', (e) => {
                e.stopPropagation();
                const spNow = getActiveMusicSession(currentPresence);
                const tid = spNow && spNow.type === 'spotify' ? String(spNow.track_id || '') : '';
                if (/^[A-Za-z0-9]{22}$/.test(tid)) {
                    window.open('https://open.spotify.com/track/' + tid, '_blank', 'noopener');
                }
            });
        }

        // Albüm kapağı rengini accent'e uygula
        try {
            const spForColor = getActiveMusicSession(currentPresence);
            applyAlbumAccent(el, spForColor && spForColor.album_art_url ? spForColor.album_art_url : '');
        } catch (_) {
            /* yut */
        }

        const collapseBtn = el.querySelector('#rk-dw-collapse-btn');
        if (collapseBtn) {
            collapseBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                preserveWidgetCenter(widgetEl, () => {
                    saveCollapsed(true);
                    renderPresence(currentPresence);
                });
            });
        }

        const editBtn = el.querySelector('#rk-dw-edit-btn');
        if (editBtn) {
            editBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                isEditing = true;
                renderSetupView();
            });
        }

        const toggleLyricsBtn = el.querySelector('#rk-dw-toggle-lyrics');
        if (toggleLyricsBtn) {
            toggleLyricsBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                showWidget5Line = !showWidget5Line;
                saveViewMode(showWidget5Line ? 'lyrics' : 'cover');
                renderPresence(currentPresence);
            });
        }

        const toggleStyleBtn = el.querySelector('#rk-dw-toggle-style');
        if (toggleStyleBtn) {
            toggleStyleBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                cycleLyricStyle();
            });
        }

        const toggleStreamBtn = el.querySelector('#rk-dw-toggle-stream');
        if (toggleStreamBtn) {
            toggleStreamBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                isFloatingLyricsEnabled = !isFloatingLyricsEnabled;
                saveFloatingLyrics(isFloatingLyricsEnabled);
                updateFloatingStreamVisibility();
                renderPresence(currentPresence);
            });
        }

        const lyricsStrip = el.querySelector('#rk-dw-lyrics-strip');
        if (lyricsStrip) {
            lyricsStrip.addEventListener('click', (e) => {
                e.stopPropagation();
                showWidget5Line = true;
                saveViewMode('lyrics');
                renderPresence(currentPresence);
            });
        }

        if (isCollapsed) {
            el.onclick = () =>
                preserveWidgetCenter(widgetEl, () => {
                    saveCollapsed(false);
                    renderPresence(currentPresence);
                });
        } else {
            el.onclick = null;
        }

        // 5 satırlık sahnede bir satıra tıklayınca o satıra senkronla
        el.querySelectorAll('.rk-dw-5line-slot').forEach((slotEl) => {
            slotEl.addEventListener('click', (e) => {
                e.stopPropagation();
                const idx = parseInt(slotEl.getAttribute('data-idx'), 10);
                if (!isNaN(idx) && idx >= 0 && idx < currentLyricsLines.length) {
                    const targetLine = currentLyricsLines[idx];
                    const musicSession = getActiveMusicSession(currentPresence);
                    if (musicSession && targetLine) {
                        const cleanKey = `${cleanSongTitle(musicSession.song)}_${cleanSongTitle(musicSession.artist)}`.toLowerCase();
                        const newOffsetMs = Math.round(targetLine.time * 1000 - lastValidElapsedMs);
                        savePerTrackOffset(cleanKey, newOffsetMs);
                        showSyncToast(`🎯 "${targetLine.text.slice(0, 24)}..." satırına senkronlandı (${newOffsetMs > 0 ? '+' : ''}${newOffsetMs}ms)`);
                        updateLiveTick();
                    }
                }
            });
        });

        // Doğrudan Milisaniye (ms) Girişi & Stepper Butonları
        const msInput = el.querySelector('#rk-dw-sync-ms-input');
        const applyMsOffset = (newMs) => {
            const musicSession = getActiveMusicSession(currentPresence);
            if (!musicSession) return;
            const cleanKey = `${cleanSongTitle(musicSession.song)}_${cleanSongTitle(musicSession.artist)}`.toLowerCase();
            savePerTrackOffset(cleanKey, Math.round(newMs));
            if (msInput && document.activeElement !== msInput) msInput.value = Math.round(newMs);
            showSyncToast(`🎯 Senkron ayarlandı: ${newMs > 0 ? '+' : ''}${Math.round(newMs)}ms`, 1800);
            updateLiveTick();
        };

        if (msInput) {
            const clampMs = (v) => Math.max(-60000, Math.min(60000, Math.round(v)));
            const readMs = () => {
                const raw = parseInt(msInput.value, 10);
                return isNaN(raw) ? null : clampMs(raw);
            };
            let msDebounce = null;
            msInput.addEventListener('click', (e) => e.stopPropagation());
            msInput.addEventListener('change', () => {
                const val = readMs();
                if (val !== null) applyMsOffset(val);
            });
            // Yazarken canlı uygula (blur/Enter beklemeden) — 1ms hassasiyet
            msInput.addEventListener('input', () => {
                clearTimeout(msDebounce);
                msDebounce = setTimeout(() => {
                    if (document.activeElement !== msInput) return;
                    const val = readMs();
                    if (val !== null) applyMsOffset(val);
                }, 120);
            });
            msInput.addEventListener('keydown', (e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                    const val = readMs();
                    if (val !== null) applyMsOffset(val);
                    msInput.blur();
                } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                    // Ok tuşları: 1ms ince ayar (Shift ile 10ms)
                    e.preventDefault();
                    const stepSize = e.shiftKey ? 10 : 1;
                    const cur = readMs();
                    if (cur === null) return;
                    const next = clampMs(cur + (e.key === 'ArrowUp' ? stepSize : -stepSize));
                    msInput.value = String(next);
                    applyMsOffset(next);
                }
            });
        }

        const stepMinus = el.querySelector('#rk-dw-sync-step-minus');
        if (stepMinus) {
            stepMinus.addEventListener('click', (e) => {
                e.stopPropagation();
                const musicSession = getActiveMusicSession(currentPresence);
                if (!musicSession) return;
                const cleanKey = `${cleanSongTitle(musicSession.song)}_${cleanSongTitle(musicSession.artist)}`.toLowerCase();
                let currentOffset = perTrackOffsets[cleanKey] !== undefined ? perTrackOffsets[cleanKey] : currentTrackAutoOffsetMs + lyricOffsetMs;
                applyMsOffset(currentOffset - 50);
            });
        }

        const stepPlus = el.querySelector('#rk-dw-sync-step-plus');
        if (stepPlus) {
            stepPlus.addEventListener('click', (e) => {
                e.stopPropagation();
                const musicSession = getActiveMusicSession(currentPresence);
                if (!musicSession) return;
                const cleanKey = `${cleanSongTitle(musicSession.song)}_${cleanSongTitle(musicSession.artist)}`.toLowerCase();
                let currentOffset = perTrackOffsets[cleanKey] !== undefined ? perTrackOffsets[cleanKey] : currentTrackAutoOffsetMs + lyricOffsetMs;
                applyMsOffset(currentOffset + 50);
            });
        }

        // Hızlı nudge düğmeleri: -500 / -100 / sıfırla / +100 / +500 ms
        el.querySelectorAll('.rk-dw-sync-btn').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const nudge = parseInt(btn.getAttribute('data-nudge'), 10);
                const musicSession = getActiveMusicSession(currentPresence);
                if (!musicSession) return;
                const cleanKey = `${cleanSongTitle(musicSession.song)}_${cleanSongTitle(musicSession.artist)}`.toLowerCase();
                let currentOffset = perTrackOffsets[cleanKey] !== undefined ? perTrackOffsets[cleanKey] : currentTrackAutoOffsetMs + lyricOffsetMs;
                if (nudge === 0) {
                    clearPerTrackOffset(cleanKey);
                    const defVal = currentTrackAutoOffsetMs + lyricOffsetMs;
                    if (msInput) msInput.value = Math.round(defVal);
                    updateLiveTick();
                } else {
                    applyMsOffset(currentOffset + nudge);
                }
            });
        });

        updateFloatingStreamVisibility();
        updateLiveTick();
    }

    // ============================================================
    // Canlı zamanlayıcı — söz/ilerleme her karede duvar saatinden hesaplanır
    // ============================================================
    // Canlı saat: ilerlemeyi ve söz penceresini duvar saatinden yeniden hesaplar.
    function updateLiveTick() {
        // Sekme arka plandayken boşuna DOM işi yapma (zaman duvar saatinden hesaplandığı için geri dönünce doğru devam eder)
        if (document.hidden) return;

        const musicSession = getActiveMusicSession(currentPresence);
        if (!musicSession) {
            if (floatingStreamEl && floatingStreamEl.innerHTML !== '') {
                floatingStreamEl.innerHTML = '';
                currentConstellationLineIdx = -1;
                currentConstellationWordIdx = -1;
            }
            return;
        }

        const sp = musicSession;
        const curTrackKey = `${sp.track_id || sp.song}`.toLowerCase();
        const rawStart = sp.timestamps?.start || 0;
        const rawEnd = sp.timestamps?.end || 0;

        if (rawEnd > rawStart) {
            lastKnownTrackDurationMs = rawEnd - rawStart;
        }
        const total = lastKnownTrackDurationMs || Math.max(0, rawEnd - rawStart);

        // Şarkı Değişimi Tespiti: Anında temizlik ve sıfır gecikmeli geçiş
        if (lastTrackId !== curTrackKey) {
            lastTrackId = curTrackKey;
            lastKnownTrackDurationMs = rawEnd > rawStart ? rawEnd - rawStart : 0;
            lastValidElapsedMs = 0;
            lastValidTrackStart = rawStart;
            lastActiveLyricIdx = -1;
            currentConstellationLineIdx = -1;
            currentConstellationWordIdx = -1;
            if (floatingStreamEl) floatingStreamEl.innerHTML = '';

            // Eski şarkının sözlerini hemen sıfırla, yeni şarkının sözlerini anında yükle
            currentLyricsLines = [];
            currentLyricsTrackId = null;
            isLyricsLoading = true;
            lastRenderedPresenceSignature = '';
            if (currentPresence && !isEditing) renderPresence(currentPresence);

            const lyricLineEl = rkGet('rk-dw-current-lyric');
            if (lyricLineEl) lyricLineEl.textContent = '...';
            const widgetStage = rkGet('rk-dw-widget-5line');
            if (widgetStage) widgetStage.innerHTML = '';

            const durationSec = rawEnd > rawStart ? (rawEnd - rawStart) / 1000 : 0;
            tryLoadLyricsSync(sp.track_id || sp.song, sp.song, sp.artist, durationSec);
            fetchLyrics(sp.track_id || sp.song, sp.song, sp.artist, sp.album, durationSec, sp.type);
        }

        // İlerleme Hesabı: Yumuşak & Monoton İlerleme (Jitter ve Donma Önleyici Filtre)
        let elapsed = lastValidElapsedMs;
        const now = serverNow();

        if (sp.isPaused) {
            // Şarkı / video DURAKLATILDI (PreMiD veya Spotify Pause):
            // Saniye sayacı ve sözler dondurulur, süre asla ileri gitmez!
            elapsed = lastValidElapsedMs;
        } else if (rawStart > 0) {
            const rawElapsed = Math.max(0, now - rawStart);
            const clampedElapsed = total > 0 ? Math.min(total + 10000, rawElapsed) : rawElapsed;

            // Seek / Parça değişimi tespiti:
            if (lastValidTrackStart !== rawStart || Math.abs(clampedElapsed - lastValidElapsedMs) > 3000) {
                elapsed = clampedElapsed;
                lastActiveLyricIdx = -999;
                currentConstellationLineIdx = -1;
                currentConstellationWordIdx = -1;
            } else {
                // Doğal, kesintisiz, akıcı zaman akışı:
                // Duvar saati (now - rawStart) doğrudan ve pürüzsüz akar, yapay gecikme veya donma yaşanmaz!
                elapsed = clampedElapsed;
            }
            lastValidElapsedMs = elapsed;
            lastValidTrackStart = rawStart;
        }

        // İlerleme çubuğu (Sadece değer değiştiğinde DOM güncellemesi yapar)
        const elapsedEl = rkGet('rk-dw-sp-elapsed');
        const totalEl = rkGet('rk-dw-sp-total');
        const fillEl = rkGet('rk-dw-sp-fill');

        if (elapsedEl) {
            const formatted = formatDuration(elapsed);
            if (elapsedEl.__rk_text !== formatted) {
                elapsedEl.textContent = formatted;
                elapsedEl.__rk_text = formatted;
            }
        }
        if (totalEl) {
            const formattedTot = formatDuration(total);
            if (totalEl.__rk_text !== formattedTot) {
                totalEl.textContent = formattedTot;
                totalEl.__rk_text = formattedTot;
            }
        }
        if (fillEl) {
            if (total > 0) {
                const pct = Math.min(100, Math.max(0, (elapsed / total) * 100)).toFixed(1);
                if (fillEl.__rk_pct !== pct) {
                    fillEl.style.width = `${pct}%`;
                    fillEl.__rk_pct = pct;
                }
            } else {
                if (fillEl.__rk_pct !== '100') {
                    fillEl.style.width = '100%';
                    fillEl.__rk_pct = '100';
                }
            }
        }

        // Şarkı Sözleri: Akıllı Otomatik Senkron & Vurucu Dağılım
        if (currentLyricsLines.length > 0) {
            const cleanKey = `${cleanSongTitle(sp.song)}_${cleanSongTitle(sp.artist)}`.toLowerCase();
            const trackCustomOffset = perTrackOffsets[cleanKey];

            const effectiveOffsetMs = trackCustomOffset !== undefined ? trackCustomOffset : currentTrackAutoOffsetMs + lyricOffsetMs;

            const currentAudioSec = (elapsed + effectiveOffsetMs) / 1000;

            let activeIdx = -1;
            for (let i = currentLyricsLines.length - 1; i >= 0; i--) {
                if (currentAudioSec >= currentLyricsLines[i].time) {
                    activeIdx = i;
                    break;
                }
            }

            if (activeIdx !== lastActiveLyricIdx) {
                lastActiveLyricIdx = activeIdx;
                let activeText = '♫';
                if (activeIdx >= 0) {
                    const lineRaw = currentLyricsLines[activeIdx].text;
                    activeText = isInstrumentalLine(lineRaw) ? '♪ (Enstrümantal) ♪' : lineRaw;
                }

                // 1. Kompakt strip güncelleme
                const lyricLineEl = rkGet('rk-dw-current-lyric');
                if (lyricLineEl) {
                    lyricLineEl.textContent = activeText;
                }

                // 2. Widget içi 5-Dizeli aşama güncelleme
                const widgetStage = rkGet('rk-dw-widget-5line');
                if (widgetStage) {
                    update5LineStage(widgetStage, currentLyricsLines, activeIdx);
                }

                try {
                    window.dispatchEvent(
                        new CustomEvent('rk_spotify_lyric_update', {
                            detail: { lyric: activeText, song: sp.song, artist: sp.artist }
                        })
                    );
                } catch (_) {
                    /* yut */
                }
            }

            // 3. Forum solundaki serbest 2D beat-slam akışı
            if (isFloatingLyricsEnabled) {
                updateFloatingStreamStage(currentLyricsLines, activeIdx, currentAudioSec);
            }
        } else {
            if (floatingStreamEl && floatingStreamEl.innerHTML !== '') {
                floatingStreamEl.innerHTML = '';
                currentConstellationLineIdx = -1;
            }
        }

        const gameAct = (currentPresence.activities || []).find((a) => a.type === 0 && a.timestamps?.start);
        if (gameAct) {
            const timerEl = rkGet('rk-dw-elapsed-timer');
            if (timerEl) timerEl.textContent = `${formatDuration(serverNow() - gameAct.timestamps.start)} süredir`;
        }
    }

    function startLiveTicker() {
        if (liveTickerTimer) clearInterval(liveTickerTimer);
        liveTickerTimer = null;
        if (document.hidden) return;
        // Söz (karaoke) varsa 80ms, yoksa 300ms — boşuna 12.5 Hz dönmeyiz; gizli sekmede durur
        const fast = currentLyricsLines && currentLyricsLines.length > 0;
        liveTickerTimer = setInterval(updateLiveTick, fast ? 80 : 300);
    }

    function stopLiveTicker() {
        if (liveTickerTimer) {
            clearInterval(liveTickerTimer);
            liveTickerTimer = null;
        }
    }

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) stopLiveTicker();
        else {
            startLiveTicker();
            updateLiveTick();
        }
    });

    document.addEventListener('focusout', (e) => {
        if (e.target && e.target.id === 'rk-dw-sync-ms-input' && pendingRenderData) {
            const data = pendingRenderData;
            pendingRenderData = null;
            setTimeout(() => {
                if (data && !isEditing) renderPresence(data);
            }, 0);
        }
    });

    // Tema değişikliğini anında yakala (Roketatar Tema -> CustomEvent)
    document.addEventListener('roketatar:theme-change', (e) => {
        const pal = e && e.detail && e.detail.palette;
        if (!pal) return;
        const wEl = document.getElementById('rk-discord-widget');
        if (wEl) wEl.setAttribute('data-soft-theme', pal);
        if (rkShadowEl) rkShadowEl.setAttribute('data-soft-theme', pal);
        const fEl = document.getElementById('rk-dw-floating-lyrics-stream');
        if (fEl) fEl.setAttribute('data-soft-theme', pal);
    });

    // ============================================================
    // Lanyard WebSocket + REST yedeği, yeniden bağlanma
    // ============================================================
    function cleanConnections() {
        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
        if (ws) {
            // Eski soketin handler'larını sök: kapanırken yeni soketi ezmesin / ikinci bağlantı açtırmasın
            const old = ws;
            ws = null;
            old.onopen = old.onmessage = old.onerror = old.onclose = null;
            try {
                old.close();
            } catch (_) {
                /* yut */
            }
        }
        if (heartbeatTimer) {
            clearInterval(heartbeatTimer);
            heartbeatTimer = null;
        }
        if (fallbackPollTimer) {
            clearInterval(fallbackPollTimer);
            fallbackPollTimer = null;
        }
    }

    function scheduleReconnect() {
        if (reconnectTimer) return;
        reconnectAttempts++;
        // 4s, 8s, 16s, 30s, 30s ... (üstel geri çekilme)
        const delay = Math.min(30000, 4000 * Math.pow(2, Math.min(reconnectAttempts - 1, 3)));
        reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            if (currentUserId && !ws) connectLanyard();
        }, delay);
    }

    // Lanyard WebSocket bağlantısını açar; kapanınca üstel geri çekilme ile yeniden dener.
    function connectLanyard() {
        cleanConnections();
        if (!currentUserId) {
            renderSetupView();
            return;
        }

        syncServerClock();
        fetchRestFallback();

        try {
            const sock = new WebSocket('wss://api.lanyard.rest/socket');
            ws = sock;

            sock.onopen = () => {
                if (ws !== sock) return;
                if (fallbackPollTimer) {
                    clearInterval(fallbackPollTimer);
                    fallbackPollTimer = null;
                }
            };

            sock.onmessage = (event) => {
                if (ws !== sock) return;
                try {
                    const msg = JSON.parse(event.data);
                    const { op, t, d } = msg;

                    if (op === 1) {
                        const interval = d.heartbeat_interval || 30000;
                        if (heartbeatTimer) clearInterval(heartbeatTimer);
                        heartbeatTimer = setInterval(() => {
                            if (ws === sock && sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ op: 3 }));
                        }, interval);

                        const monIds = getMonitoredIds();
                        if (monIds.length > 1) {
                            sock.send(JSON.stringify({ op: 2, d: { subscribe_to_ids: monIds } }));
                        } else {
                            sock.send(JSON.stringify({ op: 2, d: { subscribe_to_id: currentUserId } }));
                        }
                    }

                    if (op === 0) {
                        reconnectAttempts = 0;
                        const effectivePartner = currentPartnerId;
                        if (t === 'INIT_STATE') {
                            if (typeof d === 'object' && d !== null && !d.discord_user && d[currentUserId]) {
                                currentPresence = d[currentUserId];
                                if (effectivePartner && d[effectivePartner]) partnerPresence = d[effectivePartner];
                            } else {
                                currentPresence = d;
                            }
                            if (!isEditing) renderPresence(currentPresence);
                        } else if (t === 'PRESENCE_UPDATE') {
                            const updatedId = d.user_id || d.discord_user?.id;
                            if (updatedId === currentUserId) {
                                currentPresence = d;
                            } else if (updatedId && updatedId === effectivePartner) {
                                partnerPresence = d;
                            }
                            if (!isEditing && currentPresence) renderPresence(currentPresence);
                        }
                    }
                } catch (e) {
                    console.error('[Roketatar Discord Widget] WS Parse Error:', e);
                }
            };

            sock.onerror = () => {
                if (ws !== sock) return;
                startRestFallbackPolling();
            };

            sock.onclose = () => {
                // Yalnızca GÜNCEL soket kapandıysa işlem yap; eski soketin olayı yenisini ezmesin
                if (ws !== sock) return;
                ws = null;
                if (heartbeatTimer) {
                    clearInterval(heartbeatTimer);
                    heartbeatTimer = null;
                }
                startRestFallbackPolling();
                scheduleReconnect();
            };
        } catch (e) {
            startRestFallbackPolling();
            scheduleReconnect();
        }
    }

    async function fetchRestFallback() {
        if (!currentUserId) return;
        if (ws && ws.readyState === WebSocket.OPEN) {
            if (fallbackPollTimer) {
                clearInterval(fallbackPollTimer);
                fallbackPollTimer = null;
            }
            return;
        }
        try {
            const effectivePartner = currentPartnerId;
            const promises = [fetchJson(`https://api.lanyard.rest/v1/users/${encodeURIComponent(currentUserId)}`).then((r) => r.json)];
            if (effectivePartner) {
                promises.push(fetchJson(`https://api.lanyard.rest/v1/users/${encodeURIComponent(effectivePartner)}`).then((r) => r.json));
            }

            const [userRes, partnerRes] = await Promise.all(promises);

            if (userRes && userRes.success && userRes.data) {
                currentPresence = userRes.data;
            } else if (!currentPresence) {
                renderSetupView('Kullanıcı Lanyard sunucusunda bulunamadı (discord.gg/lanyard).');
                return;
            }

            if (partnerRes && partnerRes.success && partnerRes.data) partnerPresence = partnerRes.data;

            if (!isEditing && currentPresence) renderPresence(currentPresence);
        } catch (_) {
            console.warn('[Roketatar] fetch/parse hatası:', _);
        }
    }

    function startRestFallbackPolling() {
        if (ws && ws.readyState === WebSocket.OPEN) return;
        if (fallbackPollTimer) return;
        fetchRestFallback();
        fallbackPollTimer = setInterval(fetchRestFallback, 30000);
    }

    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
        chrome.runtime.onMessage.addListener((req) => {
            if (req && req.type === 'RK_PAGE_RELOAD') {
                // Yeni sürüm yüklendi: sayfayı yenile ki güncel içerik betiği çalışsın
                try {
                    location.reload();
                } catch (_) {
                    /* yut */
                }
                return;
            }
            if (req && req.action === 'UPDATE_DISCORD_ID' && req.id) {
                saveUserId(req.id, req.partnerId || '');
                isEditing = false;
                connectLanyard();
            } else if (req && req.action === 'UPDATE_SETTINGS') {
                // ID ya da partner ID gerçekten değişti mi? (Kaydet her tıklandığında değil,
                // sadece değer farklıysa yeniden bağlanıp eski/partner verisini temizleyelim)
                const newId = req.id || currentUserId;
                const newPartnerId = req.partnerId !== undefined ? req.partnerId || null : currentPartnerId;
                const idChanged = !!req.id && req.id !== currentUserId;
                const partnerChanged = req.partnerId !== undefined && newPartnerId !== currentPartnerId;

                if (req.id) saveUserId(req.id, req.partnerId || '');

                if (idChanged || partnerChanged) {
                    // Eski WS aboneliği ve bellekteki eski presence/partner verisi temizlenmezse,
                    // ID/partner değiştirilse bile widget eski kişiyle "birlikte dinliyormuş" gibi
                    // görünmeye devam eder. Önce state'i sıfırla, sonra sokete yeniden bağlan.
                    currentPresence = null;
                    partnerPresence = null;
                    if (!newPartnerId || (cachedPartner && cachedPartner.id !== newPartnerId)) {
                        cachedPartner = null;
                        try {
                            localStorage.removeItem(STORAGE_KEY_CACHED_PARTNER);
                        } catch (_) {
                            console.warn('[Roketatar] storage hatası:', _);
                        }
                        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
                            chrome.storage.local.remove(STORAGE_KEY_CACHED_PARTNER);
                        }
                    }
                }

                if (req.lyricStyle) saveLyricStyle(req.lyricStyle);
                saveLyricsConfig(
                    req.spotifyLyrics !== undefined ? req.spotifyLyrics : isSpotifyLyricsEnabled,
                    req.ytLyrics !== undefined ? req.ytLyrics : isYouTubeLyricsEnabled,
                    req.strictMatch !== undefined ? req.strictMatch : isStrictMatchEnabled,
                    req.viewMode || viewModePreference,
                    req.wordStretch !== undefined ? req.wordStretch : isWordStretchEnabled,
                    req.autoSync !== undefined ? req.autoSync : isAutoSyncEnabled
                );
                currentLyricsTrackId = null;
                clearNotFoundCache(); // ayar değişti (ör. Katı Doğrulama): "bulunamadı" kayıtları yeniden denensin

                if (idChanged || partnerChanged) {
                    isEditing = false;
                    connectLanyard(); // yeni ID/partner ile soketi baştan kur
                } else if (currentPresence && !isEditing) {
                    renderPresence(currentPresence);
                }
            }
        });
    }

    // Popup kapalıyken/yeniyken storage değişimi de widget'a yansısın.
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area !== 'local' || !changes) return;
            const keys = Object.keys(changes);
            const relevant = keys.some((k) => k.startsWith('rk_') && k !== STORAGE_KEY_LRC_CACHE && k !== STORAGE_KEY_TRACK_OFFSETS && k !== STORAGE_KEY_CACHED_PARTNER);
            if (!relevant) return;
            loadSavedPrefs(() => {
                if (currentPresence && !isEditing) {
                    try {
                        renderPresence(currentPresence);
                    } catch (_) {
                        /* yut */
                    }
                }
            });
        });
    }

    // Güncelleme bildirimi: eklenti sürümü değiştiyse kullanıcıya bir kez toast göster.
    function announceVersionUpdate() {
        try {
            if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
            if (!chrome.runtime || typeof chrome.runtime.getManifest !== 'function') return;
            const cur = String(chrome.runtime.getManifest().version || '');
            if (!cur) return;
            const k = 'rk_dw_seen_version';
            chrome.storage.local.get(k, (g) => {
                const seen = g && g[k];
                if (seen && String(seen) !== cur) {
                    try {
                        showSyncToast(`✨ Roketatar Discord güncellendi: ${seen} → ${cur}`, 4200);
                    } catch (_) {
                        /* yut */
                    }
                }
                if (String(seen || '') !== cur) {
                    try {
                        chrome.storage.local.set({ [k]: cur });
                    } catch (_) {
                        /* yut */
                    }
                }
            });
        } catch (_) {
            /* yut */
        }
    }

    // ============================================================
    // Başlatma — tercihleri yükle, önceki oturumun varlığını boncuk gibi göster
    // ============================================================
    function init() {
        announceVersionUpdate();
        loadSavedPrefs(() => {
            // Her sayfa açılışında eski "bulunamadı" negatif önbelleklerini temizle
            try {
                clearNotFoundCache();
            } catch (_) {
                /* yut */
            }

            // Sayfa açılır açılmaz önceki oturumun şarkısını ve sözlerini ANINDA yükle (0.00ms)
            try {
                const rawPres = sessionStorage.getItem('rk_dw_last_presence');
                if (rawPres) {
                    const parsedPres = JSON.parse(rawPres);
                    if (parsedPres && parsedPres.discord_user) {
                        currentPresence = parsedPres;
                        renderPresence(parsedPres);
                    }
                }
            } catch (_) {
                console.warn('[Roketatar] fetch/parse hatası:', _);
            }

            startLiveTicker();
            if (!currentUserId) renderSetupView();
            else connectLanyard();
        });
    }

    if (document.body) init();
    else document.addEventListener('DOMContentLoaded', init, { once: true });

    // Pencere boyutu değişince sürüklenmiş widget ekran dışına taşmasın
    window.addEventListener(
        'resize',
        () => {
            try {
                if (widgetEl) reclampWidgetPos(widgetEl);
            } catch (_) {
                /* yut */
            }
        },
        { passive: true }
    );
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
