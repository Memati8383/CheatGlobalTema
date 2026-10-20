/**
 * Roketatar Tema — ana tema motoru (CheatGlobal / XenForo).
 *
 * Sorumluluklar:
 *   - İki görsel motor: Soft Classic (soft) ve Aura Luxury (aura) — palet, arka plan, FX.
 *   - Arayüz: tema stüdyosu flyout'u, sürüklenebilir dock, Zen modu, Spotlight (Ctrl+K).
 *   - Veri: kenar çubuğu katlama/sıralama, sağ veri paneli, rank görünümü.
 *   - Bildirim: tema uyarıları (lib/theme-notify.js) ile tek yönlü köprü.
 *
 * Tüm dosyalar document_start'ta yüklenir; ilk boyamadan önce tema hazır olsun diye
 * kurulum senkron başlar, ağ işleri (fetch/shader) tembel ve boşta tetiklenir.
 */

(function () {
    'use strict';

    // notify alt sistemi (lib/theme-notify.js) — tek yön: IIFE modüle bağlanır.
    const __rkNotifyLib = window.__rkNotify || { bind() {} };
    const {
        VX_ADMIN_SCOPE_KEY,
        VX_ADMIN_OFFLINE_KEY,
        VX_ADMIN_SOUND_KEY,
        VX_NEWTHREAD_ENABLED_KEY,
        VX_NEWTHREAD_LAST_KEY,
        VX_NEWMESSAGE_ENABLED_KEY,
        VX_NEWMESSAGE_LAST_KEY,
        vxNotifyPopBound,
        vxAdminSettings,
        vxIsAdminNotifyEnabled,
        vxHasExtNotify,
        vxNotifyPermState,
        vxUpdateNotifyToolbar,
        vxUpdateNotifyPopoverUI,
        vxCloseNotifyPopover,
        vxRequestBrowserNotifyPermission,
        vxEnsureNotifyPopover,
        vxOpenNotifyPopover,
        vxArmAudioUnlock,
        vxEnsureAudio,
        vxPlayAdminPing,
        vxPlayOfflinePing,
        vxPushToast,
        vxPageNotify,
        vxSendSystemNotify,
        vxPlayThreadPing,
        vxPlayMessagePing,
        vxNotifyNewMessage,
        vxNotifyNewThread,
        vxNotifyAdminChange,
        vxNameFromAdminKey,
        vxCheckAdminOnline,
        vxAdminLastCheckAt,
        vxAdminStableCount,
        vxRunAdminCheck,
        vxScheduleAdminCheck,
        VX_NOTIFIED_RECENT_KEY,
        vxCurrentUsername,
        vxWasRecentlyNotified,
        vxMarkNotified,
        vxThreadTimer,
        vxThreadChecking,
        vxThreadLastCheckAt,
        vxThreadStableCount,
        vxCheckNewThreads,
        vxRunNewThreadCheck,
        vxScheduleNewThreadCheck,
        vxMsgTimer,
        vxMsgChecking,
        vxMsgLastCheckAt,
        vxMsgStableCount,
        vxCheckNewMessages,
        vxRunNewMessageCheck,
        vxScheduleNewMessageCheck,
        initNewMessageWatcher,
        initNewThreadWatcher,
        initAdminOnlineWatcher
    } = __rkNotifyLib;
    __rkNotifyLib.bind({ load: loadPref, save: savePref, fetchHtml: vxFetchHtml, parseStructItems: vxParseStructItems, parseOnlineStaff: vxParseOnlineStaff, updateStaffOnline: vxUpdateStaffOnline });

    // Saf yardımcılar: lib/ dosyasından (tek global window.__rkPure).
    const { sanitizeMenuHtml } = window.__rkPure || {};

    // -------------------------------------------------------------
    // 1. Depolama anahtarları ve veri modelleri (motor, palet, arka plan, FX)
    // -------------------------------------------------------------
    const KEY_ENGINE = 'rk_theme_engine'; // 'soft' | 'aura'
    const KEY_PALETTE_SOFT = 'rk_softv2_palette'; // 'pink' | 'pistachio' | 'lilac' | 'peach' | 'sky' | 'crimson' | 'amber' | 'gold' | 'emerald' | 'cobalt'
    const KEY_PALETTE_AURA = 'rk_aura_palette'; // 'velvet' | 'champagne' | 'moonlite' | 'astra' | 'obsidian' | 'amethyst' | 'sapphire' | 'verdant' | 'rosegold' | 'ember'
    const KEY_BG_MODE = 'rk_theme_bg_mode'; // 'aurora' | 'rays' | 'bokeh' | 'eclipse' | 'nebula' | 'waves' | 'grid' | 'stars' | 'classic' | 'mist' | 'silks' | 'sparks'
    const KEY_ENABLED = 'rk_softv2_enabled'; // 'true' | 'false'
    const KEY_FX = 'rk_softv2_fx'; // 'true' | 'false'

    const PALETTES_SOFT = {
        lilac: { label: 'lilac', tr: 'Lila', sw: '#BFA8F0' },
        pink: { label: 'pink', tr: 'Gül Pembe', sw: '#FF91A4' },
        peach: { label: 'peach', tr: 'Şeftali', sw: '#FFB38A' },
        pistachio: { label: 'pistachio', tr: 'Fıstık Yeşili', sw: '#BCD9A0' },
        sky: { label: 'sky', tr: 'Gökyüzü', sw: '#8EC9F2' },
        crimson: { label: 'crimson', tr: 'Kızıl Ateş', sw: '#FF5C77' },
        amber: { label: 'amber', tr: 'Kehribar', sw: '#FF964F' },
        gold: { label: 'gold', tr: 'Altın Tozu', sw: '#F7D774' },
        emerald: { label: 'emerald', tr: 'Zümrüt', sw: '#52E5A0' },
        cobalt: { label: 'cobalt', tr: 'Kobalt', sw: '#7C93FF' }
    };

    const SOFT_PALETTE_VALUES = {
        lilac: { accent: '#BFA8F0', tint: 0.6, bg0: '#0a0711', bg1: '#1d172a', bg2: '#5c5076' },
        pink: { accent: '#FF91A4', tint: 0.35, bg0: '#0f0708', bg1: '#261518', bg2: '#6f4d52' },
        peach: { accent: '#FFB38A', tint: 0.45, bg0: '#0f0704', bg1: '#25170f', bg2: '#6e5041' },
        pistachio: { accent: '#BCD9A0', tint: 0.7, bg0: '#070b04', bg1: '#151e0c', bg2: '#4d5f3c' },
        sky: { accent: '#8EC9F2', tint: 0.8, bg0: '#020a12', bg1: '#061d2b', bg2: '#325d7a' },
        crimson: { accent: '#FF5C77', tint: 0.42, bg0: '#14090c', bg1: '#231016', bg2: '#401925' },
        amber: { accent: '#FF964F', tint: 0.48, bg0: '#140d08', bg1: '#24170e', bg2: '#422815' },
        gold: { accent: '#F7D774', tint: 0.52, bg0: '#120f09', bg1: '#1e190f', bg2: '#362c17' },
        emerald: { accent: '#52E5A0', tint: 0.62, bg0: '#09130e', bg1: '#102119', bg2: '#1b3b2c' },
        cobalt: { accent: '#7C93FF', tint: 0.65, bg0: '#0b0d18', bg1: '#13172b', bg2: '#232a4f' }
    };

    const AURA_PALETTE_VALUES = {
        velvet: { accent: '#ff3358', secondary: '#ebc8b8', bg0: '#0d0205', bg1: '#1b050b', bg2: '#330915' },
        champagne: { accent: '#e6b394', secondary: '#f7dfce', bg0: '#0d0806', bg1: '#1d120d', bg2: '#362118' },
        moonlite: { accent: '#ff3e68', secondary: '#f7d7e2', bg0: '#0d0408', bg1: '#1c0812', bg2: '#330e20' },
        astra: { accent: '#ff1e4d', secondary: '#fcd3de', bg0: '#0e0105', bg1: '#1e030c', bg2: '#380616' },
        obsidian: { accent: '#dce4f2', secondary: '#8a9ab5', bg0: '#07090e', bg1: '#0e121c', bg2: '#1a2233' },
        amethyst: { accent: '#a78bfa', secondary: '#e9d5ff', bg0: '#0a0614', bg1: '#150e26', bg2: '#2a1a45' },
        sapphire: { accent: '#5b8cff', secondary: '#bcd0ff', bg0: '#050a17', bg1: '#0b1428', bg2: '#182a4d' },
        verdant: { accent: '#3ddc97', secondary: '#c2f5e0', bg0: '#03110b', bg1: '#062016', bg2: '#0d3a2a' },
        rosegold: { accent: '#f4a3a0', secondary: '#ffd9c9', bg0: '#120907', bg1: '#23120f', bg2: '#452720' },
        ember: { accent: '#ffb04d', secondary: '#ffe0b2', bg0: '#140c04', bg1: '#26160a', bg2: '#4a2a12' }
    };

    const PALETTES_AURA = {
        velvet: { label: 'velvet', tr: 'Kadife Bordo', sw: '#ff3358' },
        champagne: { label: 'champagne', tr: 'Sıcak Bronz', sw: '#e6b394' },
        moonlite: { label: 'moonlite', tr: 'Dumanlı Gül', sw: '#ff3e68' },
        astra: { label: 'astra', tr: 'Yakut İpek', sw: '#ff1e4d' },
        obsidian: { label: 'obsidian', tr: 'Saf Oniks & Titanyum', sw: '#dce4f2' },
        amethyst: { label: 'amethyst', tr: 'Ametist Işıltı', sw: '#a78bfa' },
        sapphire: { label: 'sapphire', tr: 'Safir Gece', sw: '#5b8cff' },
        verdant: { label: 'verdant', tr: 'Zümrüt Bahçe', sw: '#3ddc97' },
        rosegold: { label: 'rosegold', tr: 'Gül Altını', sw: '#f4a3a0' },
        ember: { label: 'ember', tr: 'Kor Kehribar', sw: '#ffb04d' }
    };

    const BG_MODES = {
        aurora: { label: 'İpek Aurora', icon: '✦', desc: 'GLSL İpek Dalgaları' },
        rays: { label: 'Işık Hüzmesi', icon: '☼', desc: 'God-Rays & Izgara' },
        bokeh: { label: 'Bokeh Küreleri', icon: '◉', desc: 'Yumuşak Işık Küreleri' },
        eclipse: { label: 'Tutulma Matris', icon: '☽', desc: 'Kemer & Nokta Matrisi' },
        nebula: { label: 'Nebula Bulutu', icon: '☁', desc: 'Derin Uzay Bulutları' },
        waves: { label: 'Kristal Dalga', icon: '≋', desc: 'Girişim Çizgileri' },
        grid: { label: 'Neon Izgara', icon: '▦', desc: 'Ufuk Perspektif Izgarası' },
        stars: { label: 'Yıldız Tozu', icon: '✧', desc: 'Kayan Yıldız Alanı' },
        classic: { label: 'Klasik Sis', icon: '☁', desc: 'Soft v2 Sis & Parçacık' },
        mist: { label: 'Aurora Sis', icon: '◌', desc: 'Geniş Yavaş Sis Blobları' },
        silks: { label: 'İpek Şeritler', icon: '∿', desc: 'Klasik Akışkan Eğriler' },
        sparks: { label: 'Yıldız Kıvılcım', icon: '✧', desc: 'Kıvılcım & Kozmik Toz' }
    };

    const SHADER_VECTORS = {
        pink: { c1: [0.05, 0.02, 0.03], c2: [0.18, 0.05, 0.09], c3: [0.92, 0.45, 0.6], c4: [1.0, 0.82, 0.88] },
        peach: { c1: [0.05, 0.03, 0.02], c2: [0.18, 0.09, 0.05], c3: [0.95, 0.65, 0.48], c4: [1.0, 0.88, 0.8] },
        pistachio: { c1: [0.02, 0.04, 0.03], c2: [0.07, 0.14, 0.08], c3: [0.65, 0.85, 0.55], c4: [0.9, 0.98, 0.85] },
        sky: { c1: [0.01, 0.04, 0.07], c2: [0.04, 0.12, 0.18], c3: [0.55, 0.78, 0.95], c4: [0.88, 0.95, 1.0] },
        lilac: { c1: [0.03, 0.02, 0.05], c2: [0.12, 0.08, 0.2], c3: [0.7, 0.58, 0.92], c4: [0.93, 0.88, 1.0] },
        white: { c1: [0.03, 0.03, 0.04], c2: [0.09, 0.09, 0.11], c3: [0.75, 0.77, 0.82], c4: [0.98, 0.98, 1.0] },
        grey: { c1: [0.03, 0.03, 0.03], c2: [0.09, 0.1, 0.12], c3: [0.6, 0.64, 0.7], c4: [0.88, 0.9, 0.94] },
        velvet: { c1: [0.08, 0.01, 0.03], c2: [0.48, 0.05, 0.16], c3: [1.0, 0.2, 0.36], c4: [0.92, 0.78, 0.72] },
        champagne: { c1: [0.08, 0.06, 0.05], c2: [0.36, 0.23, 0.17], c3: [0.85, 0.56, 0.4], c4: [0.98, 0.9, 0.84] },
        moonlite: { c1: [0.07, 0.06, 0.09], c2: [0.28, 0.21, 0.29], c3: [1.0, 0.24, 0.42], c4: [0.9, 0.94, 0.98] },
        astra: { c1: [0.07, 0.0, 0.03], c2: [0.55, 0.02, 0.18], c3: [1.0, 0.12, 0.32], c4: [1.0, 0.78, 0.86] },
        obsidian: { c1: [0.03, 0.04, 0.06], c2: [0.14, 0.18, 0.26], c3: [0.52, 0.6, 0.74], c4: [0.92, 0.95, 1.0] },
        amethyst: { c1: [0.04, 0.02, 0.08], c2: [0.22, 0.14, 0.38], c3: [0.62, 0.52, 0.98], c4: [0.93, 0.88, 1.0] },
        sapphire: { c1: [0.02, 0.04, 0.09], c2: [0.08, 0.16, 0.36], c3: [0.36, 0.55, 1.0], c4: [0.8, 0.88, 1.0] },
        verdant: { c1: [0.01, 0.05, 0.03], c2: [0.05, 0.24, 0.16], c3: [0.24, 0.86, 0.59], c4: [0.8, 1.0, 0.92] },
        rosegold: { c1: [0.07, 0.03, 0.03], c2: [0.34, 0.16, 0.14], c3: [0.96, 0.64, 0.63], c4: [1.0, 0.88, 0.82] },
        ember: { c1: [0.07, 0.04, 0.02], c2: [0.32, 0.18, 0.08], c3: [1.0, 0.69, 0.3], c4: [1.0, 0.92, 0.8] }
    };

    function legacyKeyFor(key) {
        // Rebrand öncesi anahtarları geriye dönük oku
        if (key.startsWith('rk_')) return 'cg_' + key.slice(3);
        if (key.startsWith('roketatar')) return 've' + 'nox' + key.slice('roketatar'.length);
        return null;
    }

    // Ayar oku: önce güncel anahtar, yoksa eski (rebrand/legacy) anahtara düş ve taşı.
    function loadPref(key, fallback) {
        try {
            const ls = localStorage.getItem(key);
            if (ls !== null && ls !== undefined) return ls;
            const legacy = legacyKeyFor(key);
            if (legacy) {
                const old = localStorage.getItem(legacy);
                if (old !== null && old !== undefined) {
                    try {
                        localStorage.setItem(key, old);
                    } catch (_) {
                        console.warn('[Roketatar] storage hatası:', _);
                    }
                    return old;
                }
            }
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        return fallback;
    }

    // Ayar yaz: localStorage'a string olarak yazar; depolama engelliyse sessizce düşer.
    function savePref(key, val) {
        try {
            localStorage.setItem(key, String(val));
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
    }

    let currentEngine = loadPref(KEY_ENGINE, 'aura');
    if (currentEngine !== 'soft' && currentEngine !== 'aura') currentEngine = 'aura';

    let activePaletteSoft = loadPref(KEY_PALETTE_SOFT, 'lilac');
    if (!PALETTES_SOFT[activePaletteSoft]) activePaletteSoft = 'lilac';

    let activePaletteAura = loadPref(KEY_PALETTE_AURA, 'obsidian');
    if (!PALETTES_AURA[activePaletteAura]) activePaletteAura = 'obsidian';

    let currentBgMode = loadPref(KEY_BG_MODE, 'aurora');
    if (!BG_MODES[currentBgMode]) currentBgMode = 'aurora';

    let isEnabled = loadPref(KEY_ENABLED, 'true') !== 'false';
    const prefersReducedMotion = (() => {
        try {
            return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        } catch (_) {
            return false;
        }
    })();
    let fxEnabled = loadPref(KEY_FX, prefersReducedMotion ? 'false' : 'true') !== 'false';

    function getActivePalette() {
        return currentEngine === 'aura' ? activePaletteAura : activePaletteSoft;
    }

    function getPaletteMap() {
        return currentEngine === 'aura' ? PALETTES_AURA : PALETTES_SOFT;
    }

    // -------------------------------------------------------------
    // 2. Kök öğe öznitelikleri (data-engine / data-palette) ve canlı CSS değişkenleri
    // -------------------------------------------------------------
    // Motor/palet/arka plan durumunu html köküne yazar; değişen paleti CustomEvent ile yayar.
    function syncRootAttrs() {
        const root = document.documentElement;
        if (!root) return;

        if (root.getAttribute('data-soft-ext') !== '1') {
            root.setAttribute('data-soft-ext', '1');
        }

        if (root.getAttribute('data-theme-engine') !== currentEngine) {
            root.setAttribute('data-theme-engine', currentEngine);
        }

        const pal = getActivePalette();
        if (root.getAttribute('data-soft-theme') !== pal) {
            root.setAttribute('data-soft-theme', pal);
            try {
                document.dispatchEvent(new CustomEvent('roketatar:theme-change', { detail: { palette: pal, engine: currentEngine, bg: currentBgMode } }));
            } catch (_) {
                /* yut */
            }
        }
        if (root.getAttribute('data-theme') !== pal) {
            root.setAttribute('data-theme', pal);
        }

        if (root.getAttribute('data-bg') !== currentBgMode) {
            root.setAttribute('data-bg', currentBgMode);
        }

        if (isEnabled) {
            root.removeAttribute('data-soft-off');
        } else if (root.getAttribute('data-soft-off') !== '1') {
            root.setAttribute('data-soft-off', '1');
        }
        const deadPill = document.getElementById('soft-off-restore-pill');
        if (deadPill) deadPill.remove();

        const fxVal = fxEnabled ? '1' : '0';
        if (root.getAttribute('data-soft-fx') !== fxVal) {
            root.setAttribute('data-soft-fx', fxVal);
        }
        const cv = document.getElementById('bg-canvas');
        if (cv) {
            if (currentEngine === 'soft' || !fxEnabled || !isEnabled) {
                cv.style.setProperty('display', 'none', 'important');
            } else {
                cv.style.removeProperty('display');
            }
        }
        const dustCv = document.getElementById('soft-dust');
        if (dustCv) {
            if (currentEngine === 'aura' || !fxEnabled || !isEnabled) {
                dustCv.style.setProperty('display', 'none', 'important');
            } else {
                dustCv.style.removeProperty('display');
            }
        }
        applyLiveThemeVariables();
        if (isEnabled && fxEnabled && currentEngine === 'aura') {
            drawSingleShaderFrame();
        }
    }

    // Paleti canlı CSS değişkenlerine çevir — sayfa yenilenmeden renk değişimi.
    function applyLiveThemeVariables() {
        const root = document.documentElement;
        if (!root) return;
        const pal = getActivePalette();

        if (currentEngine === 'soft') {
            const val = SOFT_PALETTE_VALUES[pal] || SOFT_PALETTE_VALUES.lilac;
            root.style.setProperty('--accent', val.accent);
            root.style.setProperty('--tint', String(val.tint));
            root.style.setProperty('--bg-0', val.bg0);
            root.style.setProperty('--bg-1', val.bg1);
            root.style.setProperty('--bg-2', val.bg2);
            root.style.setProperty('--glow', val.accent);
            root.style.setProperty('--glow-2', `color-mix(in srgb, ${val.accent} 30%, #ffffff)`);
            root.style.setProperty('--deep', `color-mix(in srgb, ${val.accent} 15%, ${val.bg1})`);
        } else {
            const val = AURA_PALETTE_VALUES[pal] || AURA_PALETTE_VALUES.obsidian;
            root.style.setProperty('--accent', val.accent);
            root.style.setProperty('--secondary', val.secondary);
            root.style.setProperty('--bg-0', val.bg0);
            root.style.setProperty('--bg-1', val.bg1);
            root.style.setProperty('--bg-2', val.bg2);
            root.style.setProperty('--glow', val.accent);
            root.style.setProperty('--glow-2', val.secondary);
            root.style.setProperty('--deep', `color-mix(in srgb, ${val.accent} 15%, ${val.bg1})`);
        }

        // soft-theme.css dosyasındaki cam ve kart transparanlığının devreye girmesi için inline stilleri temizle
        root.style.removeProperty('--glass');
        root.style.removeProperty('--glass-strong');
        root.style.removeProperty('--surface-card');
        root.style.removeProperty('--surface-head');
        root.style.removeProperty('--surface-pop');
        root.style.removeProperty('--surface-sub');
        root.style.removeProperty('--line');
        root.style.removeProperty('--line-soft');
        root.style.removeProperty('--line-strong');
    }

    // -------------------------------------------------------------
    // 3. SVG filtre/gradyan tanımları (bir kez eklenir)
    // -------------------------------------------------------------
    function ensureSvgDefs() {
        const root = document.documentElement;
        if (!root) return;
        let defsSvg = document.getElementById('soft-svg-defs');
        if (!defsSvg) {
            defsSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            defsSvg.id = 'soft-svg-defs';
            defsSvg.setAttribute('aria-hidden', 'true');
            defsSvg.setAttribute('width', '0');
            defsSvg.setAttribute('height', '0');
            defsSvg.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;opacity:0;';
            defsSvg.innerHTML = `
                <defs>
                    <symbol id="soft-star-sym" viewBox="0 0 24 24">
                        <path d="M12 0C13 8 16 11 24 12 16 13 13 16 12 24 11 16 8 13 0 12 8 11 11 8 12 0Z"/>
                    </symbol>
                </defs>
            `;
            (document.body || root).appendChild(defsSvg);
        } else if (document.body && defsSvg.parentNode === root) {
            document.body.prepend(defsSvg);
        }
        if (root.getAttribute('data-soft-svg') !== '1') {
            root.setAttribute('data-soft-svg', '1');
        }
    }

    // -------------------------------------------------------------
    // 4. Google Fonts — asenkron, yalnız gerekli aileler (ağ engellenirse sessiz düşer)
    // -------------------------------------------------------------
    function ensureFonts() {
        if (!document.head || document.getElementById('rk-soft-v4-fonts')) return;
        const pre = document.createElement('link');
        pre.rel = 'preconnect';
        pre.href = 'https://fonts.gstatic.com';
        pre.crossOrigin = 'anonymous';
        document.head.appendChild(pre);

        const link = document.createElement('link');
        link.id = 'rk-soft-v4-fonts';
        link.rel = 'stylesheet';
        link.media = 'print';
        link.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;700&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap';
        link.onload = function () {
            this.media = 'all';
        };
        document.head.appendChild(link);
    }

    // -------------------------------------------------------------
    // 5. WebGL aurora shader (Aura atmosferi) — tek kare + 20 fps döngü
    // -------------------------------------------------------------
    let gl = null;
    let glProgram = null;
    let glUniforms = null;
    let glRunning = false;
    let fxPaused = false;
    let shaderTime = 1.8;
    let lastShaderStamp = 0;
    let mouseX = 0.5,
        mouseY = 0.5;
    let targetMouseX = 0.5,
        targetMouseY = 0.5;

    const vsSource = `
        attribute vec2 a_pos;
        void main() {
            gl_Position = vec4(a_pos, 0.0, 1.0);
        }
    `;

    const fsSource = `
        precision highp float;
        uniform vec2 u_res;
        uniform float u_time;
        uniform vec2 u_mouse;
        uniform int u_mode;
        uniform vec3 u_c1;
        uniform vec3 u_c2;
        uniform vec3 u_c3;
        uniform vec3 u_c4;

        float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
                mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
                mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
                u.y
            );
        }

        float fbm(vec2 p) {
            float v = 0.0;
            float a = 0.5;
            mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
            for (int i = 0; i < 3; i++) {
                v += a * noise(p);
                p = rot * p * 2.02 + vec2(0.12 * u_time, -0.08 * u_time);
                a *= 0.5;
            }
            return v;
        }

        void main() {
            vec2 uv = gl_FragCoord.xy / u_res.xy;
            vec2 p = (gl_FragCoord.xy - 0.5 * u_res.xy) / min(u_res.x, u_res.y);
            vec2 m = (u_mouse - 0.5) * vec2(u_res.x / min(u_res.x, u_res.y), 1.0);

            float mDist = length(p - m);
            vec2 warp = p + (p - m) * exp(-mDist * 3.2) * 0.22;

            if (u_mode == 0 || u_mode == 1) {
                vec2 q = vec2(
                    fbm(warp * 1.4 + vec2(0.0, u_time * 0.12)),
                    fbm(warp * 1.4 + vec2(5.2, 1.3 - u_time * 0.1))
                );
                vec2 r = vec2(
                    fbm(warp * 1.8 + 2.8 * q + vec2(1.7, 9.2) + 0.15 * u_time),
                    fbm(warp * 1.8 + 2.8 * q + vec2(8.3, 2.8) - 0.12 * u_time)
                );
                float f = fbm(warp * 1.5 + 2.2 * r);

                float silk = pow(smoothstep(0.15, 0.88, f), 1.35);
                float ribbon = pow(max(0.0, sin((warp.y + q.x * 0.65) * 4.5 + u_time * 0.45)), 6.0);

                vec3 col = mix(u_c1, u_c2, clamp(f * 1.35, 0.0, 1.0));
                col = mix(col, u_c3, clamp(length(q) * 0.85 * silk, 0.0, 1.0));
                col = mix(col, u_c4, clamp(ribbon * 0.48 + pow(r.y, 3.0) * 0.45, 0.0, 1.0));

                col += u_c3 * exp(-mDist * 4.2) * 0.22;

                float vig = 1.0 - smoothstep(0.45, 1.35, length(p));
                col *= mix(0.55, 1.05, vig);

                gl_FragColor = vec4(col, 1.0);
            } else if (u_mode == 2) {
                vec3 col = mix(u_c1, u_c2 * 0.65, 1.0 - uv.y * 0.7);
                for (int i = 0; i < 8; i++) {
                    float fi = float(i);
                    vec2 center = vec2(
                        sin(fi * 1.7 + u_time * (0.18 + fi * 0.03)) * 0.65,
                        cos(fi * 2.3 - u_time * (0.14 + fi * 0.02)) * 0.42
                    );
                    center += (m * 0.18) * ((mod(fi, 2.0) == 0.0) ? 1.0 : -1.0);
                    float rad = 0.18 + 0.06 * sin(fi + u_time * 0.4);
                    float d = length(p - center);
                    float orb = smoothstep(rad, rad * 0.15, d);
                    float ring = smoothstep(rad * 1.05, rad * 0.85, d) * smoothstep(rad * 0.5, rad * 0.9, d);
                    vec3 orbCol = (mod(fi, 2.0) < 1.0) ? u_c3 : u_c4;
                    col += orbCol * (orb * 0.24 + ring * 0.18);
                }
                gl_FragColor = vec4(col, 1.0);
            } else if (u_mode == 4) {
                vec2 q = vec2(
                    fbm(p * 1.1 + vec2(0.0, u_time * 0.05)),
                    fbm(p * 1.1 + vec2(4.1, 2.7) - vec2(0.0, u_time * 0.04))
                );
                vec2 r = vec2(
                    fbm(p * 1.4 + 2.0 * q + vec2(1.7, 9.2)),
                    fbm(p * 1.4 + 2.0 * q + vec2(8.3, 2.8))
                );
                float f = fbm(p * 1.2 + 2.4 * r);
                vec3 col = mix(u_c1, u_c2, clamp(f * 1.6, 0.0, 1.0));
                col = mix(col, u_c3, clamp(pow(f, 2.0) * 1.35, 0.0, 1.0));
                col += u_c4 * pow(max(0.0, 1.0 - length(p) * 0.9), 3.0) * 0.35;
                float vig = 1.0 - smoothstep(0.5, 1.35, length(p));
                col *= mix(0.55, 1.05, vig);
                gl_FragColor = vec4(col, 1.0);
            } else if (u_mode == 5) {
                vec3 col = mix(u_c1, u_c2 * 0.6, 1.0 - uv.y * 0.75);
                float a = sin(p.y * 7.0 + sin(p.x * 4.0 + u_time * 0.5) * 1.6 + u_time * 0.7);
                float b = sin(length(p - m) * 10.0 - u_time * 1.2);
                float lines = pow(max(a, 0.0), 8.0) + pow(max(b, 0.0), 8.0);
                col += mix(u_c3, u_c4, clamp(length(p) * 0.5, 0.0, 1.0)) * lines * 0.6;
                col += u_c3 * exp(-mDist * 4.0) * 0.16;
                gl_FragColor = vec4(col, 1.0);
            } else if (u_mode == 6) {
                vec3 col = mix(u_c1, u_c2 * 0.45, clamp(uv.y, 0.0, 1.0));
                float horizon = 0.42;
                if (p.y < horizon) {
                    float depth = horizon - p.y + 0.02;
                    vec2 gp = vec2(p.x / depth * 0.9, 1.0 / depth * 0.9 - u_time * 0.5);
                    vec2 g = abs(fract(gp) - 0.5);
                    float line = smoothstep(0.06, 0.0, min(g.x, g.y));
                    float fade = smoothstep(horizon, horizon - 0.35, p.y);
                    col += u_c3 * line * fade * 0.55;
                }
                col += u_c4 * exp(-abs(p.y - horizon) * 22.0) * 0.35;
                gl_FragColor = vec4(col, 1.0);
            } else if (u_mode == 7) {
                vec3 col = mix(u_c1, u_c2 * 0.4, 1.0 - length(p) * 0.6);
                vec2 sp = p * 10.0 + vec2(0.0, -u_time * 0.15);
                vec2 id = floor(sp);
                vec2 f = fract(sp) - 0.5;
                float h = hash(id);
                float star = smoothstep(0.06, 0.0, length(f - (vec2(hash(id + 1.3), hash(id + 7.7)) - 0.5) * 0.6));
                float twinkle = 0.5 + 0.5 * sin(u_time * 2.0 + h * 40.0);
                col += mix(u_c3, u_c4, h) * star * twinkle * smoothstep(0.55, 1.0, h) * 1.2;
                col += u_c3 * exp(-mDist * 4.0) * 0.14;
                gl_FragColor = vec4(col, 1.0);
            } else {
                vec3 col = mix(u_c1, u_c2 * 0.55, 1.0 - length(p) * 0.75);
                vec2 grid = fract(p * 26.0) - 0.5;
                vec2 cellId = floor(p * 26.0) / 26.0;
                float distToMouse = length(cellId - m);
                float dotSize = mix(0.06, 0.22, exp(-distToMouse * 5.0));
                float dotMask = smoothstep(dotSize, dotSize * 0.4, length(grid));
                vec3 dotCol = mix(u_c2, u_c4, exp(-distToMouse * 4.5));
                col += dotCol * dotMask * 0.55;
                col += u_c3 * exp(-mDist * 3.6) * 0.20;
                gl_FragColor = vec4(col, 1.0);
            }
        }
    `;

    function drawSingleShaderFrame() {
        if (!gl || !glProgram || !isEnabled || !fxEnabled || currentEngine !== 'aura') return;
        const canvas = gl.canvas;
        const modeMap = { aurora: 0, rays: 1, bokeh: 2, eclipse: 3, nebula: 4, waves: 5, grid: 6, stars: 7, classic: 0 };
        const modeVal = modeMap[currentBgMode] !== undefined ? modeMap[currentBgMode] : 0;
        const pal = getActivePalette();
        const vec = SHADER_VECTORS[pal] || SHADER_VECTORS.obsidian;

        gl.uniform2f(glUniforms.res, canvas.width, canvas.height);
        gl.uniform1f(glUniforms.time, shaderTime);
        gl.uniform2f(glUniforms.mouse, mouseX, 1.0 - mouseY);
        gl.uniform1i(glUniforms.mode, modeVal);
        gl.uniform3fv(glUniforms.c1, vec.c1);
        gl.uniform3fv(glUniforms.c2, vec.c2);
        gl.uniform3fv(glUniforms.c3, vec.c3);
        gl.uniform3fv(glUniforms.c4, vec.c4);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    function vxIdle(fn, timeout) {
        if (typeof requestIdleCallback === 'function') return requestIdleCallback(fn, { timeout: timeout || 1200 });
        return setTimeout(fn, Math.min(timeout || 400, 400));
    }

    function wakeShaderLoop() {
        if (prefersReducedMotion) return;
        if (!glRunning && !fxPaused && gl && isEnabled && fxEnabled && currentEngine === 'aura' && !document.hidden) {
            glRunning = true;
            lastShaderStamp = performance.now();
            requestAnimationFrame(renderShaderLoop);
        }
    }

    function initAuroraShader(canvas) {
        if (!canvas) return;
        if (currentEngine !== 'aura' || !fxEnabled || !isEnabled) {
            canvas.style.setProperty('display', 'none', 'important');
            return;
        } else {
            canvas.style.removeProperty('display');
        }
        if (gl) {
            drawSingleShaderFrame();
            wakeShaderLoop();
            return;
        }
        try {
            gl = canvas.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
            if (!gl) return;

            function compile(type, src) {
                const s = gl.createShader(type);
                gl.shaderSource(s, src);
                gl.compileShader(s);
                if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
                    const log = gl.getShaderInfoLog(s);
                    console.warn('[Roketatar] Shader compile error:', log);
                    gl.deleteShader(s);
                    return null;
                }
                return s;
            }

            const vs = compile(gl.VERTEX_SHADER, vsSource);
            const fs = compile(gl.FRAGMENT_SHADER, fsSource);
            if (!vs || !fs) {
                gl = null;
                glProgram = null;
                canvas.style.setProperty('display', 'none', 'important');
                return;
            }
            glProgram = gl.createProgram();
            gl.attachShader(glProgram, vs);
            gl.attachShader(glProgram, fs);
            gl.linkProgram(glProgram);
            if (!gl.getProgramParameter(glProgram, gl.LINK_STATUS)) {
                console.warn('[Roketatar] Program link error:', gl.getProgramInfoLog(glProgram));
                gl = null;
                glProgram = null;
                canvas.style.setProperty('display', 'none', 'important');
                return;
            }
            gl.useProgram(glProgram);

            const buf = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

            const posLoc = gl.getAttribLocation(glProgram, 'a_pos');
            gl.enableVertexAttribArray(posLoc);
            gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

            glUniforms = {
                res: gl.getUniformLocation(glProgram, 'u_res'),
                time: gl.getUniformLocation(glProgram, 'u_time'),
                mouse: gl.getUniformLocation(glProgram, 'u_mouse'),
                mode: gl.getUniformLocation(glProgram, 'u_mode'),
                c1: gl.getUniformLocation(glProgram, 'u_c1'),
                c2: gl.getUniformLocation(glProgram, 'u_c2'),
                c3: gl.getUniformLocation(glProgram, 'u_c3'),
                c4: gl.getUniformLocation(glProgram, 'u_c4')
            };

            const resize = () => {
                const targetW = Math.min(768, Math.max(384, Math.floor(window.innerWidth * 0.4)));
                const targetH = Math.min(432, Math.max(216, Math.floor(window.innerHeight * 0.4)));
                canvas.width = targetW;
                canvas.height = targetH;
                if (gl) {
                    gl.viewport(0, 0, targetW, targetH);
                    drawSingleShaderFrame();
                }
            };

            window.addEventListener('resize', resize, { passive: true });
            resize();
            wakeShaderLoop();
        } catch (e) {
            console.warn('[Roketatar] WebGL shader fallback:', e);
        }
    }

    function vxFxPause() {
        fxPaused = true;
        if (glRunning) glRunning = false;
        if (dustRaf) {
            cancelAnimationFrame(dustRaf);
            dustRaf = null;
        }
    }

    function vxFxResume() {
        const themeOpen = document.getElementById('soft-dock-theme-flyout')?.classList.contains('is-visible');
        const dataOpen = document.getElementById('roketatar-data-flyout')?.classList.contains('is-visible');
        if (themeOpen || dataOpen) return;
        fxPaused = false;
        if (currentEngine === 'aura' && fxEnabled && isEnabled) wakeShaderLoop();
        else if (currentEngine === 'soft' && fxEnabled && isEnabled) startDustAnimation();
    }

    function renderShaderLoop(now) {
        if (!isEnabled || !fxEnabled || fxPaused || currentEngine !== 'aura' || document.hidden) {
            glRunning = false;
            return;
        }

        // 20 FPS sınır (50ms): arka plan akışı için yeterli, GPU yükünü düşük tutar
        if (lastShaderStamp && now - lastShaderStamp < 50) {
            requestAnimationFrame(renderShaderLoop);
            return;
        }

        const dt = lastShaderStamp ? Math.min(0.05, (now - lastShaderStamp) * 0.001) : 0.033;
        lastShaderStamp = now;
        shaderTime += dt * 1.0;

        mouseX += (targetMouseX - mouseX) * 0.06;
        mouseY += (targetMouseY - mouseY) * 0.06;

        drawSingleShaderFrame();
        requestAnimationFrame(renderShaderLoop);
    }

    // -------------------------------------------------------------
    // 6. Soft Classic toz parçacıkları (2D canvas, fare itmeli)
    // -------------------------------------------------------------
    let currentDustColor = '#ffffff';
    let dustRaf = null;
    let dustParts = [];
    let dustW = 0,
        dustH = 0;
    let lastDustStamp = 0;
    let dustResizeBound = false;

    function updateDustColor() {
        const root = document.documentElement;
        if (!root) return;
        currentDustColor = getComputedStyle(root).getPropertyValue('--glow-2').trim() || '#ffffff';
        if (currentEngine === 'soft' && isEnabled && fxEnabled) {
            startDustAnimation();
        }
    }

    function initDustCanvas() {
        const cv = document.getElementById('soft-dust');
        if (!cv) return;
        if (currentEngine !== 'soft' || !fxEnabled || !isEnabled) {
            cv.style.setProperty('display', 'none', 'important');
            return;
        } else {
            cv.style.removeProperty('display');
        }

        dustW = cv.width = Math.max(1, Math.ceil(window.innerWidth * 0.5));
        dustH = cv.height = Math.max(1, Math.ceil(window.innerHeight * 0.5));

        const count = Math.min(24, Math.max(14, Math.round(window.innerWidth / 65)));
        dustParts = Array.from({ length: count }, () => ({
            x: Math.random() * dustW,
            y: dustH * (0.45 + (Math.random() + Math.random() - 1) * 0.22),
            r: Math.random() * 0.7 + 0.2,
            v: Math.random() * 0.18 + 0.04,
            p: Math.random() * 6.28
        }));

        if (!dustResizeBound) {
            dustResizeBound = true;
            window.addEventListener(
                'resize',
                () => {
                    const cv2 = document.getElementById('soft-dust');
                    if (!cv2) return;
                    dustW = cv2.width = Math.max(1, Math.ceil(window.innerWidth * 0.5));
                    dustH = cv2.height = Math.max(1, Math.ceil(window.innerHeight * 0.5));
                    // Parçacıkları yeniden üretme; yalnız sınır dışına taşanları geri sar
                    for (const p of dustParts) {
                        if (p.x > dustW) p.x = Math.random() * dustW;
                        if (p.y > dustH) p.y = Math.random() * dustH;
                    }
                },
                { passive: true }
            );
        }

        if (currentEngine === 'soft' && isEnabled && fxEnabled) {
            startDustAnimation();
        }
    }

    function startDustAnimation() {
        if (dustRaf) cancelAnimationFrame(dustRaf);
        dustRaf = null;
        if (prefersReducedMotion || !isEnabled || !fxEnabled || fxPaused || currentEngine !== 'soft' || document.hidden) return;

        const cv = document.getElementById('soft-dust');
        if (!cv) return;
        const ctx = cv.getContext('2d', { alpha: true });
        if (!ctx) return;

        function loop(t) {
            if (!isEnabled || !fxEnabled || fxPaused || currentEngine !== 'soft' || document.hidden) {
                dustRaf = null;
                return;
            }

            if (t - lastDustStamp < 40) {
                dustRaf = requestAnimationFrame(loop);
                return;
            }
            lastDustStamp = t;

            ctx.clearRect(0, 0, dustW, dustH);
            ctx.fillStyle = currentDustColor || '#ffffff';

            ctx.beginPath();
            for (let i = 0; i < dustParts.length; i++) {
                const p = dustParts[i];
                p.x += p.v;
                if (p.x > dustW) p.x = 0;

                const py = p.y + Math.sin(p.x / 70 + p.p) * 7;
                ctx.moveTo(p.x + p.r, py);
                ctx.arc(p.x, py, p.r, 0, 6.28);
            }
            ctx.globalAlpha = 0.65;
            ctx.fill();

            dustRaf = requestAnimationFrame(loop);
        }

        dustRaf = requestAnimationFrame(loop);
    }

    // -------------------------------------------------------------
    // Fare imleci takibi — requestAnimationFrame ile, yalnız ekran yenilenirken
    // -------------------------------------------------------------
    let pointerTicking = false;
    let lastClientX = 0,
        lastClientY = 0;

    function onPointerMove(e) {
        if (!fxEnabled || !isEnabled) return;
        lastClientX = e.clientX;
        lastClientY = e.clientY;
        targetMouseX = e.clientX / window.innerWidth;
        targetMouseY = e.clientY / window.innerHeight;

        if (!pointerTicking) {
            pointerTicking = true;
            requestAnimationFrame(() => {
                pointerTicking = false;
                if (fxEnabled && isEnabled) {
                    const glow = document.getElementById('soft-cursor-glow');
                    if (glow) {
                        glow.style.opacity = '1';
                        glow.style.transform = `translate3d(${lastClientX}px, ${lastClientY}px, 0)`;
                    }
                    if (currentEngine === 'aura' && !glRunning && !document.hidden) {
                        wakeShaderLoop();
                    }
                }
            });
        }
    }

    function onPointerLeave() {
        const glow = document.getElementById('soft-cursor-glow');
        if (glow) glow.style.opacity = '0';
    }

    // -------------------------------------------------------------
    // 7. ATMOSFER GÖVDE KATMANLARI (#soft-atmo)
    // -------------------------------------------------------------
    // Gövde katmanlarını kurar: arka plan canvas'ları, atmosfer katmanları ve fare glow'u.
    function mountBodyLayers() {
        if (!document.body) return;
        ensureSvgDefs();

        if (!document.getElementById('soft-atmo')) {
            const atmo = document.createElement('div');
            atmo.id = 'soft-atmo';
            atmo.setAttribute('aria-hidden', 'true');
            atmo.innerHTML = `
                <div class="soft-bg-gradient" aria-hidden="true"></div>
                <canvas id="bg-canvas" aria-hidden="true"></canvas>
                <div class="bg-rays-layer" aria-hidden="true">
                    <div class="god-rays"></div>
                    <div class="perspective-grid"></div>
                </div>
                <div class="bg-eclipse-arch" aria-hidden="true"></div>
                <div class="soft-smoke" aria-hidden="true">
                    <div class="soft-blob b1"></div>
                    <div class="soft-blob b2"></div>
                    <div class="soft-blob b3"></div>
                </div>
                <svg class="soft-streaks silk-streaks" viewBox="0 0 1440 900" preserveAspectRatio="none" aria-hidden="true">
                    <defs>
                        <linearGradient id="soft-sg" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0%" class="s-stop-b" stop-opacity="0"/>
                            <stop offset="50%" class="s-stop-a" stop-opacity="0.9"/>
                            <stop offset="100%" class="s-stop-b" stop-opacity="0"/>
                        </linearGradient>
                    </defs>
                    <g class="soft-classic-curves">
                        <path class="glow" d="M-60 520C300 380 600 700 900 480S1300 300 1500 420"/>
                        <path class="base" d="M-60 520C300 380 600 700 900 480S1300 300 1500 420"/>
                        <path class="run" d="M-60 520C300 380 600 700 900 480S1300 300 1500 420"/>
                        <path class="base" d="M-60 610C260 470 640 770 960 550S1320 390 1500 510"/>
                        <path class="run" d="M-60 610C260 470 640 770 960 550S1320 390 1500 510"/>
                        <path class="glow" d="M-60 290C400 420 700 150 1000 320S1350 520 1500 370"/>
                        <path class="base" d="M-60 290C400 420 700 150 1000 320S1350 520 1500 370"/>
                        <path class="run" d="M-60 290C400 420 700 150 1000 320S1350 520 1500 370"/>
                        <path class="base" d="M-60 720C350 650 700 830 1050 650S1380 570 1500 630"/>
                    </g>
                    <g class="aura-silk-curves">
                        <path class="silk-glow" d="M-80 560 C 320 360, 660 740, 1020 460 S 1360 280, 1540 420" />
                        <path class="silk-base" d="M-80 560 C 320 360, 660 740, 1020 460 S 1360 280, 1540 420" />
                        <path class="silk-pulse" d="M-80 560 C 320 360, 660 740, 1020 460 S 1360 280, 1540 420" />

                        <path class="silk-glow" d="M-80 260 C 380 440, 740 120, 1080 340 S 1380 540, 1540 360" />
                        <path class="silk-base" d="M-80 260 C 380 440, 740 120, 1080 340 S 1380 540, 1540 360" />
                        <path class="silk-pulse alt" d="M-80 260 C 380 440, 740 120, 1080 340 S 1380 540, 1540 360" />
                    </g>
                </svg>
                <canvas id="soft-dust" aria-hidden="true"></canvas>
                <div class="cursor-glow" id="soft-cursor-glow" aria-hidden="true"></div>
                <svg class="soft-spark" style="top:14%;left:6%;width:18px;height:18px" viewBox="0 0 24 24"><use href="#soft-star-sym"/></svg>
                <svg class="soft-spark" style="top:46%;left:3.5%;width:12px;height:12px" viewBox="0 0 24 24"><use href="#soft-star-sym"/></svg>
                <svg class="soft-spark" style="top:18%;right:7%;width:20px;height:20px" viewBox="0 0 24 24"><use href="#soft-star-sym"/></svg>
                <svg class="soft-spark" style="bottom:24%;right:4.5%;width:15px;height:15px" viewBox="0 0 24 24"><use href="#soft-star-sym"/></svg>
            `;
            document.body.prepend(atmo);

            const canvas = document.getElementById('bg-canvas');
            if (canvas) {
                if (currentEngine !== 'aura') {
                    canvas.style.setProperty('display', 'none', 'important');
                } else {
                    canvas.style.removeProperty('display');
                    // Shader derlemesi ~400 ms'lik bir görev: ilk etkileşime (veya 5 sn boşa)
                    // kadar ertele, açılış anını bekletmesin.
                    let auroraStarted = false;
                    const startAurora = () => {
                        if (auroraStarted) return;
                        auroraStarted = true;
                        ['pointerdown', 'keydown', 'scroll', 'wheel', 'touchstart'].forEach((ev) => window.removeEventListener(ev, startAurora, { passive: true }));
                        initAuroraShader(canvas);
                    };
                    ['pointerdown', 'keydown', 'scroll', 'wheel', 'touchstart'].forEach((ev) => window.addEventListener(ev, startAurora, { passive: true }));
                }
            }
            initDustCanvas();
        }

        if (!document.getElementById('soft-hud')) {
            const hud = document.createElement('div');
            hud.id = 'soft-hud';
            hud.setAttribute('aria-hidden', 'true');
            hud.innerHTML = '<i></i><i></i><i></i><i></i><span class="side l"></span><span class="side r"></span>';
            document.body.appendChild(hud);
        }

        if (!document.getElementById('soft-progress')) {
            const prog = document.createElement('div');
            prog.id = 'soft-progress';
            prog.setAttribute('aria-hidden', 'true');
            document.body.appendChild(prog);
        }
    }

    // -------------------------------------------------------------
    // Forum kategorileri (Spotlight için sabit veri + bulanık eşleme)
    // -------------------------------------------------------------
    let liveForumCategories = null;
    let categoryFlyoutRenderFn = null;

    function getCategoryIcon(title) {
        const t = (title || '').toLowerCase();
        if (t.includes('genel') || t.includes('duyuru') || t.includes('haber')) return '✦';
        if (t.includes('satış') || t.includes('pazar') || t.includes('ticaret') || t.includes('ücretsiz')) return '🛒';
        if (t.includes('reverse') || t.includes('unpack') || t.includes('crack')) return '💻';
        if (t.includes('oyun') || t.includes('hile') || t.includes('hack') || t.includes('valorant') || t.includes('cs') || t.includes('rust')) return '⚡';
        if (t.includes('yazılım') || t.includes('programlama') || t.includes('bypass') || t.includes('anti-cheat')) return '🛡️';
        if (t.includes('hesap') || t.includes('config') || t.includes('proxy')) return '🎁';
        if (t.includes('grafik') || t.includes('web') || t.includes('html')) return '🎨';
        if (t.includes('şikayet') || t.includes('inceleme')) return '⚖️';
        if (t.includes('destek') || t.includes('yardım') || t.includes('sorun') || t.includes('soru')) return '🔧';
        if (t.includes('sohbet') || t.includes('muhabbet') || t.includes('off topic')) return '💬';
        return '📁';
    }

    const FORUM_CATEGORIES = [
        {
            title: 'CheatGlobal Genel',
            url: '/kategoriler/cheatglobal-genel.22/',
            icon: '✦',
            forums: [
                { title: 'Duyurular ve Haberler', url: '/kategori/duyuru-ve-haberler/', keywords: ['duyurular', 'haberler'] },
                { title: 'Görüşleriniz ve Önerileriniz', url: '/kategori/gorus-ve-oneriler/', keywords: ['görüşleriniz', 'önerileriniz'] },
                { title: 'Yönetici Başvuruları', url: '/kategori/yonetici-basvurulari/', keywords: ['yönetici', 'başvuruları'] },
                { title: 'CheatGlobal Çöplüğü', url: '/kategori/cheatglobal-mezarligi/', keywords: ['cheatglobal', 'çöplüğü'] }
            ]
        },
        {
            title: 'Satış & Pazar Alanı',
            url: '/kategoriler/satis-pazar-alani.90/',
            icon: '🛒',
            forums: [
                { title: 'Oyun Hileleri Satış Alanı', url: '/kategori/oyun-hile-satis/', keywords: ['oyun', 'hileleri', 'satış'] },
                { title: 'Genel Satış Alanı', url: '/kategori/genel-oyun-satis-pazarlama/', keywords: ['genel', 'satış'] }
            ]
        },
        {
            title: 'Oyun Hile & Hack',
            url: '/kategoriler/oyun-hile-hack.6/',
            icon: '⚡',
            forums: [
                { title: 'Valorant Hile & Hack', url: '/kategori/valorant-hile-hack/', keywords: ['valorant', 'hile', 'hack'] },
                { title: 'League Of Legends Hile & Hack', url: '/kategori/league-of-legends-hilesi-hack/', keywords: ['league', 'legends', 'lol'] },
                { title: 'Counter Strike 2 Hile & Hack', url: '/kategori/counter-strike-2-hile-hack/', keywords: ['cs2', 'counter', 'strike'] },
                { title: 'Metin2 Hile & Hack', url: '/kategori/metin2-hile-hack/', keywords: ['metin2', 'hile'] },
                { title: 'PUBG Mobile Hile & Hack', url: '/kategori/pubg-mobile-hile-hack/', keywords: ['pubg', 'mobile'] },
                { title: 'Minecraft Hile & Hack', url: '/kategori/minecraft-hile-hack/', keywords: ['minecraft', 'hile'] },
                { title: 'Rust Hile & Hack', url: '/kategori/rust-hile-hack/', keywords: ['rust', 'hile'] },
                { title: 'Apex Legends Hile & Hack', url: '/kategori/apex-legends-hile-hack/', keywords: ['apex', 'legends'] }
            ]
        }
    ];

    function fuzzyMatchCategory(query, item) {
        if (!query) return true;
        const q = query.toLowerCase().trim();
        const title = item.title.toLowerCase();
        if (title.includes(q)) return true;
        if (item.keywords && item.keywords.some((k) => k.toLowerCase().includes(q))) return true;
        return false;
    }

    function hideCategoryFlyout() {
        const flyout = document.getElementById('soft-dock-forums-flyout');
        if (flyout) flyout.classList.remove('is-visible');
    }

    // -------------------------------------------------------------
    // SPOTLIGHT COMMAND SEARCH MODAL (Ctrl+K)
    // -------------------------------------------------------------
    const RK_SPOTLIGHT_SHADOW_CSS = ':host{font-family:inherit;font-size:inherit;line-height:inherit;color:inherit;}';
    let rkSpotlightSheetLoaded = false;

    function mountSpotlightModal() {
        if (document.getElementById('soft-spotlight-modal')) return;

        const modal = document.createElement('div');
        modal.id = 'soft-spotlight-modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        document.body.appendChild(modal);
        const shadow = modal.attachShadow({ mode: 'open' });

        const tpl = document.createElement('template');
        tpl.innerHTML = `
            <div class="spotlight-backdrop" id="spotlight-backdrop"></div>
            <div class="spotlight-card glass-card">
                <div class="spotlight-input-row">
                    <svg viewBox="0 0 24 24" class="spotlight-icon"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
                    <input type="text" id="spotlight-input" class="spotlight-input" placeholder="Kullanıcı, konu veya kategori ara... (örn: roketatar)" autocomplete="off" />
                    <button type="button" class="spotlight-close" id="spotlight-close">ESC</button>
                </div>
                <div class="spotlight-filter-tabs">
                    <button type="button" class="spotlight-tab is-active" data-scope="all">✦ Tümü</button>
                    <button type="button" class="spotlight-tab" data-scope="users">👤 Kullanıcılar</button>
                    <button type="button" class="spotlight-tab" data-scope="threads">💬 Konular</button>
                    <button type="button" class="spotlight-tab" data-scope="categories">📁 Kategoriler</button>
                </div>
                <div class="spotlight-results" id="spotlight-results"></div>
                <div class="spotlight-footer">
                    <span><kbd>↑</kbd><kbd>↓</kbd> Gezin</span>
                    <span><kbd>↵</kbd> Seç / Git</span>
                    <span><kbd>ESC</kbd> Kapat</span>
                </div>
            </div>
        `;
        shadow.appendChild(tpl.content);

        if (!rkSpotlightSheetLoaded) {
            rkSpotlightSheetLoaded = true;
            try {
                const st = document.createElement('style');
                st.textContent = RK_SPOTLIGHT_SHADOW_CSS;
                shadow.insertBefore(st, shadow.firstChild);
                fetch(chrome.runtime.getURL('css/theme-10-spotlight.css'))
                    .then((r) => r.text())
                    .then((css) => {
                        const s2 = document.createElement('style');
                        s2.textContent = css;
                        shadow.insertBefore(s2, shadow.firstChild);
                    })
                    .catch((e) => {
                        console.warn('[Roketatar] spotlight CSS yüklenemedi:', e);
                        rkSpotlightSheetLoaded = false;
                    });
            } catch (e) {
                console.warn('[Roketatar] spotlight CSS enjekte edilemedi:', e);
                rkSpotlightSheetLoaded = false;
            }
        }

        const inp = shadow.querySelector('#spotlight-input');
        const resultsBox = shadow.querySelector('#spotlight-results');
        const backdrop = shadow.querySelector('#spotlight-backdrop');
        const closeBtn = shadow.querySelector('#spotlight-close');
        let currentScope = 'all';

        function renderResults(q = '') {
            const query = q.trim().toLowerCase();
            let html = '';

            if (!query) {
                html = `
                    <div class="spotlight-section-title">Önerilen Bağlantılar</div>
                    <a href="/whats-new/" class="spotlight-item spotlight-item--nav">
                        <span class="spotlight-item-icon">★</span>
                        <div class="spotlight-item-text">
                            <span class="spotlight-item-title">Neler Yeni & Son Mesajlar</span>
                            <span class="spotlight-item-sub">En güncel forum konuları ve mesaj akışı</span>
                        </div>
                    </a>
                    <a href="/forums/" class="spotlight-item spotlight-item--nav">
                        <span class="spotlight-item-icon">📁</span>
                        <div class="spotlight-item-text">
                            <span class="spotlight-item-title">Tüm Forum Kategorileri</span>
                            <span class="spotlight-item-sub">CheatGlobal forum dizini</span>
                        </div>
                    </a>
                `;
                resultsBox.innerHTML = html;
                return;
            }

            // Kullanıcı girdisi: metin bağlamında vxEsc, öznitelikte encodeURIComponent + vxEsc.
            if (currentScope === 'all' || currentScope === 'users') {
                html += `
                    <div class="spotlight-section-title">👤 Kullanıcı Profili</div>
                    <a href="/members/?username=${vxEsc(encodeURIComponent(query))}" class="spotlight-item spotlight-item--user is-selected" data-action="user">
                        <div class="spotlight-user-avatar">👤</div>
                        <div class="spotlight-item-text">
                            <span class="spotlight-item-title"><span data-spotlight-q></span> <span class="spotlight-badge">Profili Aç</span></span>
                            <span class="spotlight-item-sub">CheatGlobal üye profiline doğrudan git ↵</span>
                        </div>
                        <span class="spotlight-arrow">→</span>
                    </a>
                `;
            }

            if (currentScope === 'all' || currentScope === 'categories') {
                const matchedCats = [];
                FORUM_CATEGORIES.forEach((cat) => {
                    cat.forums.forEach((f) => {
                        if (fuzzyMatchCategory(query, f)) {
                            matchedCats.push({ ...f, catTitle: cat.title });
                        }
                    });
                });

                if (matchedCats.length > 0) {
                    html += `<div class="spotlight-section-title">📁 Kategoriler & Bölümler</div>`;
                    matchedCats.slice(0, 5).forEach((f) => {
                        html += `
                            <a href="${vxEsc(f.url)}" class="spotlight-item spotlight-item--cat">
                                <span class="spotlight-item-icon">✦</span>
                                <div class="spotlight-item-text">
                                    <span class="spotlight-item-title">${vxEsc(f.title)}</span>
                                    <span class="spotlight-item-sub">${vxEsc(f.catTitle)}</span>
                                </div>
                            </a>
                        `;
                    });
                }
            }

            if (currentScope === 'all' || currentScope === 'threads') {
                html += `
                    <div class="spotlight-section-title">💬 Konularda Ara</div>
                    <a href="/search/search?keywords=${vxEsc(encodeURIComponent(query))}" class="spotlight-item spotlight-item--search">
                        <span class="spotlight-item-icon">🔍</span>
                        <div class="spotlight-item-text">
                            <span class="spotlight-item-title">"<span data-spotlight-q></span>" için forumda arama yap</span>
                            <span class="spotlight-item-sub">Başlık ve mesaj içeriklerinde tam arama sonuçları</span>
                        </div>
                        <span class="spotlight-arrow">↵</span>
                    </a>
                `;
            }

            resultsBox.innerHTML = html;
            // Metin düğümü yeterli: sorgu textContent ile yazılır (HTML yorumu yok).
            resultsBox.querySelectorAll('[data-spotlight-q]').forEach((el) => {
                el.textContent = query;
            });
        }

        inp.addEventListener('input', (e) => renderResults(e.target.value));
        shadow.querySelectorAll('.spotlight-tab').forEach((tab) => {
            tab.addEventListener('click', () => {
                shadow.querySelectorAll('.spotlight-tab').forEach((t) => t.classList.remove('is-active'));
                tab.classList.add('is-active');
                currentScope = tab.getAttribute('data-scope');
                renderResults(inp.value);
            });
        });

        backdrop.addEventListener('click', closeSpotlightModal);
        closeBtn.addEventListener('click', closeSpotlightModal);
        renderResults('');
    }

    function openSpotlightModal() {
        mountSpotlightModal();
        const modal = document.getElementById('soft-spotlight-modal');
        if (!modal) return;
        modal.classList.add('is-open');
        const inp = modal.shadowRoot && modal.shadowRoot.querySelector('#spotlight-input');
        if (inp) {
            inp.value = '';
            setTimeout(() => inp.focus(), 60);
        }
    }

    function closeSpotlightModal() {
        const modal = document.getElementById('soft-spotlight-modal');
        if (modal) modal.classList.remove('is-open');
    }

    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            const modal = document.getElementById('soft-spotlight-modal');
            if (modal && modal.classList.contains('is-open')) {
                closeSpotlightModal();
            } else {
                openSpotlightModal();
            }
        } else if (e.key === 'Escape') {
            closeSpotlightModal();
            hideCategoryFlyout();
        }
    });

    // -------------------------------------------------------------
    // Sürüklenebilir dock (ana sayfa, veri paneli, tema paneli, rank görünümü, Zen)
    // -------------------------------------------------------------
    function mountSpatialDock() {
        if (!document.body || document.getElementById('soft-spatial-dock')) return;

        const dock = document.createElement('aside');
        dock.id = 'soft-spatial-dock';
        dock.className = 'right-spatial-dock left-spatial-dock glass-pill';
        dock.setAttribute('aria-label', 'Hızlı Araçlar');
        dock.setAttribute('role', 'navigation');
        dock.innerHTML = `
            <div class="dock-grip" title="Sürükle" aria-hidden="true">⠿</div>
            <a href="/" class="dock-item active" data-tip="01. Ana Sahne" aria-label="Ana Sayfa">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10l9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
            </a>
            <div class="dock-sep"></div>
            <button type="button" class="dock-item" id="dock-data-btn" data-tip="Roketatar Veri Paneli — Sekmeli" aria-label="Roketatar Veri Paneli">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h9"/><circle cx="19" cy="18" r="2"/></svg>
            </button>
            <button type="button" class="dock-item" id="dock-drawer-btn" data-tip="Aura & Soft Tema Paneli" aria-label="Tema Paneli">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg>
            </button>
            <button type="button" class="dock-item" id="dock-rank-btn" data-tip="Rank Görünümü" aria-label="Rank Görünümü">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 4.4-3 8.3-7 9.5C8 19.3 5 15.4 5 11V6z"/><path d="M9.5 11.5l2 2 3.5-4"/></svg>
            </button>
            <button type="button" class="dock-item" id="dock-zen-btn" data-tip="Sadece Arka Plan (Zen Modu)" aria-label="Zen Modu">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>
            </button>
        `;
        document.body.appendChild(dock);

        // ---- Sürüklenebilir dock: konumu hatırla, ekran içinde tut ----
        (function vxMakeDockDraggable() {
            const POS_KEY = 'rk_dock_pos_v1';
            const applyPos = (x, y) => {
                const w = dock.offsetWidth || 56;
                const h = dock.offsetHeight || 200;
                x = Math.max(4, Math.min(Math.max(4, window.innerWidth - w - 4), x));
                y = Math.max(4, Math.min(Math.max(4, window.innerHeight - h - 4), y));
                dock.style.setProperty('left', x + 'px', 'important');
                dock.style.setProperty('top', y + 'px', 'important');
                dock.style.setProperty('right', 'auto', 'important');
                dock.style.setProperty('bottom', 'auto', 'important');
                dock.style.setProperty('transform', 'none', 'important');
                return { x, y };
            };
            const saved = (() => {
                try {
                    const p = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
                    return p && typeof p.x === 'number' && typeof p.y === 'number' ? p : null;
                } catch (_) {
                    return null;
                }
            })();
            if (saved) applyPos(saved.x, saved.y);

            let startX = 0,
                startY = 0,
                origX = 0,
                origY = 0;
            let dragging = false,
                moved = false,
                pid = null;
            const onMove = (e) => {
                if (!dragging || e.pointerId !== pid) return;
                const dx = e.clientX - startX,
                    dy = e.clientY - startY;
                if (!moved && Math.abs(dx) + Math.abs(dy) <= 8) return;
                moved = true;
                dock.classList.add('is-dragging');
                applyPos(origX + dx, origY + dy);
                e.preventDefault();
            };
            const endDrag = (e) => {
                if (!dragging) return;
                if (e && e.pointerId !== undefined && e.pointerId !== pid) return;
                dragging = false;
                dock.classList.remove('is-dragging');
                if (moved) {
                    const r = dock.getBoundingClientRect();
                    try {
                        localStorage.setItem(POS_KEY, JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top) }));
                    } catch (_) {
                        console.warn('[Roketatar] storage hatası:', _);
                    }
                }
                window.removeEventListener('pointermove', onMove, true);
                window.removeEventListener('pointerup', endDrag, true);
                window.removeEventListener('pointercancel', endDrag, true);
                window.removeEventListener('blur', endDrag, true);
                pid = null;
            };
            dock.addEventListener('pointerdown', (e) => {
                if (e.button !== 0) return;
                moved = false;
                // İkonlar her zaman tıklanabilir kalsın: sadece tutamak/boşluktan sürükle
                if (e.target && e.target.closest && e.target.closest('a, button, .dock-item')) return;
                const r = dock.getBoundingClientRect();
                origX = r.left;
                origY = r.top;
                startX = e.clientX;
                startY = e.clientY;
                dragging = true;
                pid = e.pointerId;
                window.addEventListener('pointermove', onMove, true);
                window.addEventListener('pointerup', endDrag, true);
                window.addEventListener('pointercancel', endDrag, true);
                window.addEventListener('blur', endDrag, true);
            });
            // Sürükleme yapıldıysa tıklamayı iptal et (ikonun aksiyonu tetiklenmesin)
            dock.addEventListener(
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
            window.addEventListener(
                'resize',
                () => {
                    const r = dock.getBoundingClientRect();
                    if (localStorage.getItem(POS_KEY)) applyPos(r.left, r.top);
                },
                { passive: true }
            );
        })();

        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.id = 'zen-restore-btn';
        restoreBtn.className = 'zen-restore-btn';
        restoreBtn.textContent = '✦ Foruma Geri Dön';
        document.body.appendChild(restoreBtn);

        document.getElementById('dock-drawer-btn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleThemeFlyout();
        });

        document.getElementById('dock-data-btn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleRoketatarDataPanel();
        });

        document.getElementById('dock-rank-btn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleRankViewPanel();
        });

        const zenBtn = document.getElementById('dock-zen-btn');
        if (zenBtn) {
            zenBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const on = document.body.classList.toggle('zen-mode');
                zenBtn.classList.toggle('is-active', on);
                zenBtn.setAttribute('aria-pressed', String(on));
            });
        }

        restoreBtn.addEventListener('click', () => {
            document.body.classList.remove('zen-mode');
            document.getElementById('dock-zen-btn')?.classList.remove('is-active');
        });

        const deadPill = document.getElementById('soft-off-restore-pill');
        if (deadPill) deadPill.remove();
    }

    // -------------------------------------------------------------
    // XenForo AJAX menü köprüsü — profil/mesaj/bildirim menülerini tema stiline uyarlar
    // -------------------------------------------------------------
    // Birim testleri için dışa açık (davranış değişmez).
    try {
        window.__rkTestExports = Object.assign(window.__rkTestExports || {}, { sanitizeMenuHtml, vxAdminSettings, vxNotifyPermState, vxCloseNotifyPopover, vxIsAdminNotifyEnabled });
    } catch (_) {
        /* yut */
    }

    function getXenForoCsrfToken() {
        const htmlCsrf = document.documentElement.getAttribute('data-csrf');
        if (htmlCsrf) return htmlCsrf;
        const inputCsrf = document.querySelector('input[name="_xfToken"]');
        if (inputCsrf && inputCsrf.value) return inputCsrf.value;
        return '';
    }

    function buildXenForoAjaxUrl(rawUrl) {
        const token = getXenForoCsrfToken();
        const reqUri = window.location.pathname + window.location.search;
        const sep = rawUrl.includes('?') ? '&' : '?';
        return `${rawUrl}${sep}_xfRequestUri=${encodeURIComponent(reqUri)}&_xfWithData=1&_xfToken=${encodeURIComponent(token)}&_xfResponseType=json`;
    }

    function attachMenuBridge(capsule) {
        if (!capsule || capsule._menuBridgeAttached) return;
        capsule._menuBridgeAttached = true;

        function bindMenuTabs(menuEl) {
            if (!menuEl || menuEl._tabsBound) return;
            menuEl._tabsBound = true;

            menuEl.addEventListener('click', (e) => {
                const tab = e.target.closest('.tabs-tab, .menu-tabHeader a');
                if (!tab) return;
                const href = tab.getAttribute('href') || '';
                const role = tab.getAttribute('role') || '';
                if (!role && href && !href.startsWith('#') && !tab.hasAttribute('data-target')) return;

                e.preventDefault();
                e.stopPropagation();

                const tabs = Array.from(menuEl.querySelectorAll('.menu-tabHeader .tabs-tab, .tabs--standalone .tabs-tab'));
                const idx = tabs.indexOf(tab);
                tabs.forEach((t) => t.classList.remove('is-active'));
                tab.classList.add('is-active');

                const panes = Array.from(menuEl.querySelectorAll('.tabPanes > li, .tabs-pane'));
                if (panes.length > 0 && idx >= 0 && panes[idx]) {
                    panes.forEach((pane, i) => {
                        if (i === idx) {
                            pane.classList.add('is-active');
                            pane.style.setProperty('display', 'block', 'important');
                        } else {
                            pane.classList.remove('is-active');
                            pane.style.setProperty('display', 'none', 'important');
                        }
                    });
                }
            });
        }

        capsule.addEventListener('click', (e) => {
            const link = e.target.closest('a, button');
            if (!link) return;

            const href = (link.getAttribute('href') || '').toLowerCase();
            const cls = link.className || '';

            // 1. ÖNCE Bildirimler (Alerts) ve Konuşmalar (Conversations) kontrol edilir (çünkü Alerts URL'si /account/alerts içerir!)
            const isAlert = cls.includes('p-navgroup-link--alerts') || href.includes('alerts') || href.includes('bildirim');
            const isConv = !isAlert && (cls.includes('p-navgroup-link--conversations') || href.includes('conversations') || href.includes('konusma'));
            const isUser = !isAlert && !isConv && (cls.includes('p-navgroup-link--user') || href === '/account/' || href === '/account' || href.endsWith('/account/') || href.includes('visitor-menu'));

            // Görünüm / Tema değiştirici butonlara (C / Ay ikonu) basıldıysa ve data-xf-click="menu" yoksa müdahale etme
            if (!isAlert && !isConv && !isUser) {
                return;
            }

            e.preventDefault();
            e.stopPropagation();

            let menu = null;
            let defaultUrl = '';

            // İlk olarak doğrudan kardeş .menu elementine bak
            if (link.nextElementSibling && link.nextElementSibling.classList.contains('menu')) {
                menu = link.nextElementSibling;
            }

            if (isAlert) {
                defaultUrl = '/account/alerts-popup';
                if (!menu) {
                    menu = capsule.querySelector('.menu[data-href*="alerts"], .menu--alerts') || document.querySelector('.menu[data-href*="alerts"], .menu.menu--structural.menu--alerts');
                }
            } else if (isConv) {
                defaultUrl = '/conversations/popup';
                if (!menu) {
                    menu =
                        capsule.querySelector('.menu[data-href*="conversations"], .menu[data-href*="konusma"], .menu--conversations') ||
                        document.querySelector('.menu[data-href*="conversations"], .menu.menu--structural.menu--conversations');
                }
            } else if (isUser) {
                defaultUrl = '/account/visitor-menu';
                if (!menu) {
                    menu =
                        capsule.querySelector('.menu--account, .menu[data-href*="visitor-menu"]') || document.querySelector('.menu.menu--structural.menu--account, .menu[data-href*="visitor-menu"]');
                }
            }

            const fetchUrl = menu && menu.getAttribute('data-href') ? menu.getAttribute('data-href') : defaultUrl;

            if (!menu) {
                menu = document.createElement('div');
                menu.className = 'menu menu--structural menu--wide ' + (isUser ? 'menu--account' : isConv ? 'menu--conversations' : 'menu--alerts');
                menu.setAttribute('data-menu', 'menu');
                menu.setAttribute('aria-hidden', 'true');
                if (fetchUrl) menu.setAttribute('data-href', fetchUrl);
                const bodyCls = isUser ? 'js-visitorMenuBody' : isConv ? 'js-convMenuBody' : 'js-alertsMenuBody';
                menu.innerHTML = `<div class="menu-content ${bodyCls}"><div class="menu-row" style="padding:20px;text-align:center;color:#8a9ab5;font-size:13px;">Yükleniyor...</div></div>`;
                document.body.appendChild(menu);
            } else if (menu.parentElement !== document.body) {
                // XenForo menüyü body'de konumlandırır, overflow kesilmesini önlemek için body'ye taşı
                document.body.appendChild(menu);
            }

            const isOpen = menu.classList.contains('is-active');

            // Diğer tüm açık menüleri kapat (sadece eklentinin yönettiği yapısal menüler)
            document.querySelectorAll('.menu.menu--structural.is-active, .menu.menu--structural[aria-hidden="false"]').forEach((m) => {
                if (m !== menu && m._activeTrigger) {
                    m.classList.remove('is-active');
                    m.setAttribute('aria-hidden', 'true');
                    m.style.setProperty('display', 'none', 'important');
                }
            });

            if (isOpen) {
                menu.classList.remove('is-active');
                menu.setAttribute('aria-hidden', 'true');
                menu.style.setProperty('display', 'none', 'important');
                return;
            }

            // Menüyü aç ve konumlandır
            menu.classList.add('is-active');
            menu.setAttribute('aria-hidden', 'false');
            menu.style.setProperty('display', 'block', 'important');
            menu.style.setProperty('visibility', 'visible', 'important');
            menu.style.setProperty('opacity', '1', 'important');
            menu.style.setProperty('position', 'fixed', 'important');
            menu.style.setProperty('z-index', '100000', 'important');
            menu.style.setProperty('pointer-events', 'auto', 'important');

            const rect = link.getBoundingClientRect();
            const menuTop = Math.round(rect.bottom + 8);
            const rightOffset = Math.max(12, Math.round(window.innerWidth - rect.right));
            menu.style.setProperty('top', menuTop + 'px', 'important');
            menu.style.setProperty('right', rightOffset + 'px', 'important');
            menu.style.setProperty('left', 'auto', 'important');
            menu._activeTrigger = link;

            const loadSelector = menu.getAttribute('data-load-target') || '.js-visitorMenuBody, .js-convMenuBody, .js-alertsMenuBody, .menu-content';
            const targetContainer = menu.querySelector(loadSelector) || menu.querySelector('.menu-content') || menu;
            const currentText = (targetContainer.textContent || '').trim();
            const needsLoad = !menu._softLoaded || currentText === '' || currentText.includes('Yükleniyor') || currentText.includes('Loading');

            if (needsLoad && fetchUrl) {
                const ajaxUrl = buildXenForoAjaxUrl(fetchUrl);
                fetch(ajaxUrl, {
                    method: 'GET',
                    headers: {
                        'X-Requested-With': 'XMLHttpRequest',
                        Accept: 'application/json, text/javascript, */*; q=0.01'
                    },
                    credentials: 'same-origin'
                })
                    .then((res) => res.text())
                    .then((rawText) => {
                        let htmlContent = '';
                        try {
                            const data = JSON.parse(rawText);
                            if (data && data.html) {
                                htmlContent = typeof data.html.content === 'string' ? data.html.content : typeof data.html === 'string' ? data.html : '';
                            }
                        } catch (_) {
                            // JSON değilse doğrudan HTML yanıtından .menu-content veya .p-body-pageContent ayıkla
                            const doc = new DOMParser().parseFromString(rawText, 'text/html');
                            const extracted = doc.querySelector('.menu-content, .p-body-pageContent, .block-container');
                            if (extracted) {
                                htmlContent = extracted.innerHTML;
                            }
                        }

                        if (htmlContent) {
                            const cleanHtml = sanitizeMenuHtml(htmlContent);
                            if (cleanHtml) {
                                menu._softLoaded = true;
                                targetContainer.innerHTML = cleanHtml;
                                bindMenuTabs(menu);
                            }
                        }
                    })
                    .catch(() => {});
            } else {
                bindMenuTabs(menu);
            }
        });

        // Dışarı tıklayınca yapısal menüleri kapat
        document.addEventListener(
            'click',
            (e) => {
                if (!capsule.contains(e.target) && !e.target.closest('.menu')) {
                    // Sadece eklentinin kendi açtığı yapısal menüleri kapat (önek/prefix vb. XenForo menülerine dokunma)
                    document.querySelectorAll('.menu.menu--structural.is-active, .menu.menu--structural[aria-hidden="false"]').forEach((m) => {
                        if (!m._activeTrigger) return;
                        m.classList.remove('is-active');
                        m.setAttribute('aria-hidden', 'true');
                        m.style.setProperty('display', 'none', 'important');
                    });
                }
            },
            { passive: true }
        );
    }

    // -------------------------------------------------------------
    // Arama formunu kompakt hap + açılır listeye çevirme (menü köprüsüyle)
    // -------------------------------------------------------------
    function upgradeSingleSearchForm(searchForm) {
        if (!searchForm) return;
        const kwInput = searchForm.querySelector('input[name="keywords"], input[type="search"], input[type="text"]');
        if (!kwInput) return;

        let pillBox = searchForm.querySelector('.soft-search-pill-box');
        let dropdown = searchForm.querySelector('.soft-search-dropdown');

        if (!pillBox) {
            pillBox = document.createElement('div');
            pillBox.className = 'soft-search-pill-box';
            pillBox.innerHTML = `
                <span class="soft-search-pill-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="11" cy="11" r="7"></circle>
                        <line x1="20" y1="20" x2="16.5" y2="16.5"></line>
                    </svg>
                </span>
            `;
            searchForm.insertBefore(pillBox, searchForm.firstChild);
        }

        if (!dropdown) {
            dropdown = document.createElement('div');
            dropdown.className = 'soft-search-dropdown';
            searchForm.appendChild(dropdown);
        }

        if (!pillBox.contains(kwInput)) {
            kwInput.placeholder = 'Ara...';
            kwInput.autocomplete = 'off';
            pillBox.appendChild(kwInput);
        }

        Array.from(searchForm.children).forEach((child) => {
            if (child === pillBox || child === dropdown) return;
            if (child.tagName === 'INPUT' && child.type === 'hidden') return;
            dropdown.appendChild(child);
        });

        dropdown.querySelectorAll('.menu-header, .xgtSv13-arama-motoru--baslik, .focus-search-prefix, .focus-search-flex').forEach((el) => {
            el.style.setProperty('display', 'none', 'important');
        });

        dropdown.querySelectorAll('.menu-row').forEach((row) => {
            const hasControl = row.querySelector('select, input, button, a, label');
            if (!hasControl) {
                row.style.setProperty('display', 'none', 'important');
            }
        });

        if (!searchForm._softDropdownBound) {
            searchForm._softDropdownBound = true;

            const openDropdown = () => {
                dropdown.classList.add('is-open');
                searchForm.classList.add('is-focused');
            };

            const closeDropdown = () => {
                dropdown.classList.remove('is-open');
                searchForm.classList.remove('is-focused');
            };

            kwInput.addEventListener('focus', openDropdown);
            pillBox.addEventListener('click', (e) => {
                e.stopPropagation();
                kwInput.focus();
                openDropdown();
            });

            dropdown.addEventListener('click', (e) => {
                e.stopPropagation();
            });

            document.addEventListener(
                'click',
                (e) => {
                    if (!searchForm.contains(e.target) && !e.target.closest('.autoCompleteList, .autoComplete-menu')) {
                        closeDropdown();
                    }
                },
                { passive: true }
            );

            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    closeDropdown();
                    kwInput.blur();
                }
            });
        }
    }

    // -------------------------------------------------------------
    // Üst menü normalizasyonu — tek arama formu, kullanıcı kapsülü, tema düğmesi
    // -------------------------------------------------------------
    function reparentUserAccount() {
        const pNav = document.querySelector('.p-nav');
        if (!pNav) return;

        let navInner = pNav.querySelector('.p-nav-inner');
        if (!navInner) navInner = pNav;

        const navScroller = pNav.querySelector('.p-nav-scroller');
        if (navScroller) {
            navScroller.style.setProperty('display', 'flex', 'important');
            navScroller.style.setProperty('flex', '1 1 auto', 'important');
            navScroller.style.setProperty('min-width', '0', 'important');
            // Yatay kaydırma: visible bırakınca dar ekranda nav içeriği sayfayı yatay taşırıyordu.
            navScroller.style.setProperty('overflow-x', 'auto', 'important');
            navScroller.style.setProperty('overflow-y', 'hidden', 'important');
        }

        const navList = pNav.querySelector('.p-nav-list');
        if (navList) {
            navList.style.setProperty('display', 'flex', 'important');
            navList.style.setProperty('visibility', 'visible', 'important');
            navList.style.setProperty('opacity', '1', 'important');
        }

        let rightGroup = document.getElementById('soft-nav-right');
        if (!rightGroup) {
            rightGroup = document.createElement('div');
            rightGroup.id = 'soft-nav-right';
            rightGroup.className = 'soft-nav-right';
            navInner.appendChild(rightGroup);
        } else if (!navInner.contains(rightGroup)) {
            navInner.appendChild(rightGroup);
        }

        // 1. YALNIZCA TEK BİR ARAMA FORMU SEÇ (#soft-single-search-form)
        let searchForm = document.getElementById('soft-single-search-form');
        if (!searchForm) {
            const candidates = Array.from(document.querySelectorAll('form[action*="/search"]')).filter((f) => {
                if (f.closest('.p-body-pageContent') || f.classList.contains('block')) return false;
                return Boolean(f.querySelector('input[name="keywords"], input[type="search"], input[type="text"]'));
            });
            if (candidates.length > 0) {
                searchForm = candidates[0];
                searchForm.id = 'soft-single-search-form';
            }
        }

        document.querySelectorAll('form[action*="/search"]').forEach((f) => {
            if (f !== searchForm && !f.closest('.p-body-pageContent') && !f.classList.contains('block')) {
                f.style.setProperty('display', 'none', 'important');
                f.style.setProperty('visibility', 'hidden', 'important');
                f.style.setProperty('pointer-events', 'none', 'important');
                try {
                    f.remove();
                } catch (_) {
                    /* yut */
                }
            }
        });

        document
            .querySelectorAll(
                '.xgtSv13-arama-motoru, .xgtSv13-arama-motoru--ana, .xgtSv13-arama-motoru--secenekler, ' +
                    '.xgtSv13-arama-motoru--baslik, .xgtSv13-header form, .p-header-search, ' +
                    '.p-nav-search.menu, div[data-menu="search"], .menu--quickSearch, ' +
                    '.soft-nav-search-large, .soft-nav-search-btn, #soft-nav-search-btn, ' +
                    '.p-navgroup--quicksearch, .soft-nav-search-bar, #soft-nav-search-bar, ' +
                    '.p-navgroup-link--search, .p-nav-search > a, a[data-xf-click="menu"][href*="/search/"]'
            )
            .forEach((el) => {
                if (searchForm && (el === searchForm || searchForm.contains(el) || el.contains(searchForm))) return;
                el.style.setProperty('display', 'none', 'important');
                el.style.setProperty('visibility', 'hidden', 'important');
                el.style.setProperty('pointer-events', 'none', 'important');
            });

        // 2. KULLANICI PROFİL KAPSÜLÜ
        let capsule = document.getElementById('soft-user-capsule');
        if (!capsule) {
            const candidate = document.querySelector(
                '.p-nav .p-navgroup--member, .p-nav-opposite .p-navgroup--member, .p-navgroup--member, ' +
                    '.p-header .p-navgroup--member, .p-account, .p-navgroup--guest, ' +
                    '.xgtSv13-header .xgt-header__hesap, .xgt-header__hesap, .xgt-header__sag'
            );
            if (candidate) {
                capsule = candidate;
                capsule.id = 'soft-user-capsule';
                capsule.classList.add('soft-user-capsule');
            }
        }

        // 3. TEKİL ARAMA FORMUNU YERLEŞTİR
        if (searchForm) {
            searchForm.classList.add('soft-nav-search-pill');
            upgradeSingleSearchForm(searchForm);

            if (!rightGroup.contains(searchForm)) {
                if (capsule && rightGroup.contains(capsule)) {
                    rightGroup.insertBefore(searchForm, capsule);
                } else {
                    rightGroup.appendChild(searchForm);
                }
            }
        }

        if (capsule) {
            if (!rightGroup.contains(capsule)) {
                rightGroup.appendChild(capsule);
            }
            capsule.style.setProperty('display', 'inline-flex', 'important');
            capsule.style.setProperty('visibility', 'visible', 'important');
            capsule.style.setProperty('opacity', '1', 'important');
            capsule.style.setProperty('position', 'relative', 'important');
            capsule.style.setProperty('overflow', 'visible', 'important');
            capsule.style.setProperty('border-radius', '999px', 'important');

            capsule.querySelectorAll('.p-navgroup-link--search, [href*="/search/"], form[action*="/search"]').forEach((s) => {
                if (s === searchForm) return;
                s.style.setProperty('display', 'none', 'important');
                s.style.setProperty('visibility', 'hidden', 'important');
                s.style.setProperty('pointer-events', 'none', 'important');
                if (s.tagName === 'FORM') {
                    try {
                        s.remove();
                    } catch (_) {
                        /* yut */
                    }
                }
            });

            attachMenuBridge(capsule);
        }

        // 4. ÃœST MENÃœ TEMA STÃœDYOSU BUTONU (DoÄŸal XenForo Nav Butonu & Alt+T)
        let themeNavBtn = document.getElementById('soft-topnav-theme-btn');
        if (!themeNavBtn) {
            themeNavBtn = document.createElement('a');
            themeNavBtn.id = 'soft-topnav-theme-btn';
            themeNavBtn.className = 'p-navgroup-link p-navgroup-link--iconic soft-theme-nav-btn';
            themeNavBtn.href = 'javascript:void(0);';
            themeNavBtn.setAttribute('title', 'Roketatar Tema Stüdyosu (Alt + T)');
            themeNavBtn.setAttribute('aria-label', 'Tema Stüdyosu');
            themeNavBtn.innerHTML = `
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" style="vertical-align:middle;display:inline-block;">
                    <path d="M12 0L14.59 9.41L24 12L14.59 14.59L12 24L9.41 14.59L0 12L9.41 9.41L12 0Z"/>
                </svg>
            `;
            themeNavBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleThemeFlyout();
            });
        }
        if (themeNavBtn) {
            if (capsule && !capsule.contains(themeNavBtn)) {
                capsule.appendChild(themeNavBtn);
            } else if (!capsule && rightGroup && !rightGroup.contains(themeNavBtn)) {
                rightGroup.appendChild(themeNavBtn);
            }
        }
    }

    function removeHackCenter() {
        document.querySelectorAll('.p-nav .p-navEl, .p-nav li').forEach((el) => {
            const text = (el.textContent || '').trim().toLowerCase();
            const id = (el.getAttribute('data-nav-id') || '').toLowerCase();
            const a = el.querySelector('a');
            const href = (a ? a.getAttribute('href') || '' : '').toLowerCase();
            if (text === 'hack center' || text === 'hackcenter' || id === 'hackcenter' || id === 'hack-center' || href === '/hack-center/' || href === '/hackcenter/') {
                el.style.setProperty('display', 'none', 'important');
                try {
                    el.remove();
                } catch (e) {
                    /* yut */
                }
            }
        });
    }

    function mountTopNavControls() {
        const pNav = document.querySelector('.p-nav');
        if (!pNav) return;

        // Mobilde site navigasyonunu kırmamak için yalnız masaüstünde temizlik yap
        const isSmallScreen = window.matchMedia('(max-width: 900px)').matches;
        document
            .querySelectorAll(
                '.focus-mobile-navigation, .focus-mobile-logo, .p-nav-menuTrigger, ' +
                    '.p-nav-smallLogo, .p-header-logo--small, .hScroller-action, ' +
                    '.hScroller-action--start, .hScroller-action--end, .dimension-header-image-wrap, ' +
                    '.dimension-header-image'
            )
            .forEach((el) => {
                if (isSmallScreen && el.matches('.p-nav-menuTrigger, .focus-mobile-navigation, .focus-mobile-logo, .p-nav-smallLogo, .hScroller-action')) return;
                el.style.setProperty('display', 'none', 'important');
                try {
                    el.remove();
                } catch (e) {
                    /* yut */
                }
            });

        removeHackCenter();
        reparentUserAccount();
    }

    // -------------------------------------------------------------
    // Tema Stüdyosu flyout'u (Shadow DOM, palet/atmosfer/FX/Tema anahtarları)
    // -------------------------------------------------------------
    let themeFlyout = null;

    function openThemeFlyout() {
        mountThemeFlyout();
        const flyout = document.getElementById('soft-dock-theme-flyout');
        if (!flyout) return;
        hideCategoryFlyout();
        hideRoketatarDataPanel();
        flyout.classList.add('is-visible');
        if (themeFlyout) themeFlyout.classList.add('is-visible');
        vxFxPause();
        renderThemeFlyoutContent();
    }

    function hideThemeFlyout() {
        const flyout = document.getElementById('soft-dock-theme-flyout');
        if (flyout) flyout.classList.remove('is-visible');
        if (themeFlyout) themeFlyout.classList.remove('is-visible');
        vxFxResume();
    }

    function toggleThemeFlyout() {
        const flyout = document.getElementById('soft-dock-theme-flyout');
        if (flyout && flyout.classList.contains('is-visible')) {
            hideThemeFlyout();
        } else {
            openThemeFlyout();
        }
    }

    window.softOpenThemeModal = openThemeFlyout;
    window.softCloseThemeModal = hideThemeFlyout;
    window.softToggleThemeModal = toggleThemeFlyout;
    window.softToggleDrawer = toggleThemeFlyout;

    function renderThemeFlyoutContent() {
        if (!themeFlyout) return;

        const pal = getActivePalette();
        const map = getPaletteMap();
        const info = map[pal] || { sw: '#ffffff', label: pal, tr: pal };
        const bgInfo = BG_MODES[currentBgMode] || BG_MODES.aurora;

        const beadsHtml = Object.entries(map)
            .map(
                ([key, item]) => `
            <button type="button" class="theme-swatch-btn" data-set="${key}" style="--sw:${item.sw}" title="${item.tr}" aria-pressed="${key === pal}">
            </button>
        `
            )
            .join('');

        const activeModes =
            currentEngine === 'aura'
                ? {
                      aurora: { label: 'İpek Aurora', icon: '✦', desc: 'GLSL İpek Dalgaları' },
                      rays: { label: 'Işık Hüzmesi', icon: '☼', desc: 'God-Rays & Izgara' },
                      bokeh: { label: 'Bokeh Küreleri', icon: '◉', desc: 'Yumuşak Işık Küreleri' },
                      eclipse: { label: 'Tutulma Matris', icon: '☽', desc: 'Kemer & Nokta Matrisi' },
                      nebula: { label: 'Nebula Bulutu', icon: '☁', desc: 'Derin Uzay Bulutları' },
                      waves: { label: 'Kristal Dalga', icon: '≋', desc: 'Girişim Çizgileri' },
                      grid: { label: 'Neon Izgara', icon: '▦', desc: 'Ufuk Perspektif Izgarası' },
                      stars: { label: 'Yıldız Tozu', icon: '✧', desc: 'Kayan Yıldız Alanı' }
                  }
                : {
                      classic: { label: 'Klasik Sis & Toz', icon: '☁', desc: 'Soft v2 Sis Blobları & Kozmik Toz' },
                      mist: { label: 'Aurora Sis', icon: '◌', desc: 'Geniş Yavaş Sis Blobları' },
                      silks: { label: 'İpek Şeritler', icon: '∿', desc: 'Klasik Akışkan Eğriler' },
                      sparks: { label: 'Yıldız Kıvılcım', icon: '✧', desc: 'Kıvılcım & Kozmik Toz' }
                  };

        const bgCardsHtml = Object.entries(activeModes)
            .map(
                ([key, item]) => `
            <button type="button" class="theme-bg-card ${key === currentBgMode ? 'is-active' : ''}" data-bg="${key}" title="${item.desc}">
                <span class="bg-icon">${item.icon}</span>
                <span class="bg-label">${item.label}</span>
            </button>
        `
            )
            .join('');

        themeFlyout.innerHTML = `
            <div class="flyout-header theme-flyout-header">
                <div class="theme-modal-title-group">
                    <span class="theme-modal-gem"></span>
                    <h3 class="theme-modal-title">Tema & Atmosfer Stüdyosu</h3>
                </div>
                <button type="button" class="theme-flyout-close" id="theme-flyout-close" aria-label="Kapat">✕</button>
            </div>

            <div class="flyout-body theme-flyout-body">
                <div class="theme-modal-tabs">
                    <button type="button" class="theme-engine-btn ${currentEngine === 'soft' ? 'is-active' : ''}" data-engine="soft">
                        <span class="engine-icon">☁</span>
                        <span class="engine-text">Soft Classic</span>
                    </button>
                    <button type="button" class="theme-engine-btn ${currentEngine === 'aura' ? 'is-active' : ''}" data-engine="aura">
                        <span class="engine-icon">✦</span>
                        <span class="engine-text">Aura Luxury</span>
                    </button>
                </div>

                <div class="theme-modal-section">
                    <div class="theme-section-head">
                        <span class="section-title">Renk Paleti (5 Renk)</span>
                        <span class="section-active-name" id="theme-flyout-pal-name">${info.tr || info.label}</span>
                    </div>
                    <div class="theme-swatch-grid" id="theme-flyout-swatches">
                        ${beadsHtml}
                    </div>
                </div>

                <div class="theme-modal-section">
                    <div class="theme-section-head">
                        <span class="section-title">Atmosfer Arka Planı</span>
                        <span class="section-active-name" id="theme-flyout-bg-name">${bgInfo.label}</span>
                    </div>
                    <div class="theme-bg-grid" id="theme-flyout-bg-modes">
                        ${bgCardsHtml}
                    </div>
                </div>

                <div class="theme-modal-footer">
                    <button type="button" class="theme-toggle-btn ${fxEnabled ? 'is-on' : ''}" id="theme-flyout-fx">
                        ✦ FX: ${fxEnabled ? 'AÇIK' : 'KAPALI'}
                    </button>
                    <button type="button" class="theme-toggle-btn ${isEnabled ? 'is-on' : ''}" id="theme-flyout-enable">
                        TEMA: ${isEnabled ? 'AÇIK' : 'KAPALI'}
                    </button>
                </div>
                <div class="theme-flyout-ver" title="Roketatar Tema sürümü">v${vxEsc(vxExtVersion())}</div>
            </div>
        `;

        attachThemeFlyoutEvents();
    }

    function attachThemeFlyoutEvents() {
        if (!themeFlyout) return;

        themeFlyout.querySelectorAll('.theme-flyout-close').forEach((btn) => {
            btn.addEventListener('click', hideThemeFlyout);
        });

        themeFlyout.querySelectorAll('.theme-engine-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const eng = btn.getAttribute('data-engine');
                if (eng === currentEngine) return;
                currentEngine = eng;
                savePref(KEY_ENGINE, currentEngine);
                if (currentEngine === 'soft') {
                    if (!['classic', 'mist', 'silks', 'sparks'].includes(currentBgMode)) currentBgMode = 'classic';
                } else {
                    if (!['aurora', 'rays', 'bokeh', 'eclipse', 'nebula', 'waves', 'grid', 'stars'].includes(currentBgMode)) currentBgMode = 'aurora';
                }
                savePref(KEY_BG_MODE, currentBgMode);
                syncRootAttrs();
                updateDustColor();

                const cv = document.getElementById('bg-canvas');
                const dustCv = document.getElementById('soft-dust');
                if (currentEngine === 'aura') {
                    if (dustRaf) {
                        cancelAnimationFrame(dustRaf);
                        dustRaf = null;
                    }
                    if (dustCv) dustCv.style.setProperty('display', 'none', 'important');
                    if (cv && fxEnabled && isEnabled) {
                        cv.style.removeProperty('display');
                        initAuroraShader(cv);
                        wakeShaderLoop();
                    }
                } else {
                    glRunning = false;
                    if (cv) cv.style.setProperty('display', 'none', 'important');
                    if (dustCv && fxEnabled && isEnabled) {
                        dustCv.style.removeProperty('display');
                        initDustCanvas();
                    }
                }
                renderThemeFlyoutContent();
            });
        });

        themeFlyout.querySelectorAll('.theme-swatch-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const sel = btn.getAttribute('data-set');
                if (currentEngine === 'aura') {
                    activePaletteAura = sel;
                    savePref(KEY_PALETTE_AURA, sel);
                } else {
                    activePaletteSoft = sel;
                    savePref(KEY_PALETTE_SOFT, sel);
                }
                if (!isEnabled) {
                    isEnabled = true;
                    savePref(KEY_ENABLED, 'true');
                }
                syncRootAttrs();
                updateDustColor();
                if (currentEngine === 'aura') {
                    wakeShaderLoop();
                } else {
                    startDustAnimation();
                }

                themeFlyout.querySelectorAll('.theme-swatch-btn').forEach((b) => {
                    b.setAttribute('aria-pressed', String(b.getAttribute('data-set') === sel));
                });
                const lbl = themeFlyout && themeFlyout.querySelector('#theme-flyout-pal-name');
                const map = getPaletteMap();
                if (lbl && map[sel]) lbl.textContent = map[sel].tr || map[sel].label;
            });
        });

        themeFlyout.querySelectorAll('.theme-bg-card').forEach((card) => {
            card.addEventListener('click', () => {
                const bg = card.getAttribute('data-bg');
                if (!BG_MODES[bg]) return;
                currentBgMode = bg;
                savePref(KEY_BG_MODE, bg);
                syncRootAttrs();

                themeFlyout.querySelectorAll('.theme-bg-card').forEach((c) => {
                    c.classList.toggle('is-active', c.getAttribute('data-bg') === bg);
                });
                const bgLbl = themeFlyout && themeFlyout.querySelector('#theme-flyout-bg-name');
                if (bgLbl) bgLbl.textContent = BG_MODES[bg].label;

                if (currentEngine === 'aura' && fxEnabled) {
                    const cv = document.getElementById('bg-canvas');
                    if (cv) initAuroraShader(cv);
                    wakeShaderLoop();
                }
            });
        });

        const fxBtn = themeFlyout.querySelector('#theme-flyout-fx');
        if (fxBtn) {
            fxBtn.addEventListener('click', () => {
                fxEnabled = !fxEnabled;
                savePref(KEY_FX, fxEnabled);
                fxBtn.classList.toggle('is-on', fxEnabled);
                fxBtn.textContent = `✦ FX: ${fxEnabled ? 'AÇIK' : 'KAPALI'}`;
                syncRootAttrs();
                if (fxEnabled) {
                    if (currentEngine === 'aura') {
                        const cv = document.getElementById('bg-canvas');
                        if (cv) {
                            cv.style.removeProperty('display');
                            initAuroraShader(cv);
                            wakeShaderLoop();
                        }
                    } else {
                        const dustCv = document.getElementById('soft-dust');
                        if (dustCv) dustCv.style.removeProperty('display');
                        initDustCanvas();
                    }
                } else {
                    if (dustRaf) cancelAnimationFrame(dustRaf);
                    dustRaf = null;
                    glRunning = false;
                    const cv = document.getElementById('bg-canvas');
                    if (cv) cv.style.setProperty('display', 'none', 'important');
                    const dustCv = document.getElementById('soft-dust');
                    if (dustCv) dustCv.style.setProperty('display', 'none', 'important');
                    const glow = document.getElementById('soft-cursor-glow');
                    if (glow) glow.style.opacity = '0';
                }
            });
        }

        const onBtn = themeFlyout.querySelector('#theme-flyout-enable');
        if (onBtn) {
            onBtn.addEventListener('click', () => {
                isEnabled = !isEnabled;
                savePref(KEY_ENABLED, isEnabled);
                onBtn.classList.toggle('is-on', isEnabled);
                onBtn.textContent = `TEMA: ${isEnabled ? 'AÇIK' : 'KAPALI'}`;
                syncRootAttrs();
                syncHeaderInlineBg();
                if (!isEnabled) {
                    if (dustRaf) cancelAnimationFrame(dustRaf);
                    dustRaf = null;
                    glRunning = false;
                    const cv = document.getElementById('bg-canvas');
                    if (cv) cv.style.setProperty('display', 'none', 'important');
                    const dustCv = document.getElementById('soft-dust');
                    if (dustCv) dustCv.style.setProperty('display', 'none', 'important');
                    const glow = document.getElementById('soft-cursor-glow');
                    if (glow) glow.style.opacity = '0';
                } else if (fxEnabled) {
                    if (currentEngine === 'aura') {
                        const cv = document.getElementById('bg-canvas');
                        if (cv) {
                            cv.style.removeProperty('display');
                            initAuroraShader(cv);
                            wakeShaderLoop();
                        }
                    } else {
                        const dustCv = document.getElementById('soft-dust');
                        if (dustCv) dustCv.style.removeProperty('display');
                        startDustAnimation();
                    }
                }
            });
        }
    }

    // Tema flyout'u shadow root içinde yaşar: host belgede konumlanır, bileşen ile CSS
    // shadow'dadır ve CSS değişkenlerini :root'tan host üzerinden devralır.
    const RK_FLYOUT_SHADOW_CSS = ':host{position:fixed;top:50%;right:78px;left:auto;' + 'transform:translateY(-50%);z-index:10000;pointer-events:none;}';
    let rkFlyoutSheetLoaded = false;

    function mountThemeFlyout() {
        if (!document.body) return;
        let host = document.getElementById('soft-dock-theme-flyout');
        if (!host) {
            host = document.createElement('div');
            host.id = 'soft-dock-theme-flyout';
            document.body.appendChild(host);
        }
        let shadow = host.shadowRoot;
        if (!shadow) shadow = host.attachShadow({ mode: 'open' });
        themeFlyout = shadow.querySelector('.soft-dock-theme-flyout');
        if (!themeFlyout) {
            themeFlyout = document.createElement('div');
            themeFlyout.className = 'soft-dock-theme-flyout';
            themeFlyout.setAttribute('role', 'dialog');
            themeFlyout.setAttribute('aria-label', 'Roketatar Tema Kumanda Merkezi');
            shadow.appendChild(themeFlyout);
        }
        if (!rkFlyoutSheetLoaded) {
            rkFlyoutSheetLoaded = true;
            try {
                const st = document.createElement('style');
                st.textContent = RK_FLYOUT_SHADOW_CSS;
                shadow.insertBefore(st, shadow.firstChild);
                fetch(chrome.runtime.getURL('css/theme-05-flyout.css'))
                    .then((r) => r.text())
                    .then((css) => {
                        const s2 = document.createElement('style');
                        s2.textContent = css;
                        shadow.insertBefore(s2, shadow.firstChild);
                    })
                    .catch((e) => {
                        console.warn('[Roketatar] flyout CSS yüklenemedi:', e);
                        rkFlyoutSheetLoaded = false;
                    });
            } catch (e) {
                console.warn('[Roketatar] flyout CSS enjekte edilemedi:', e);
                rkFlyoutSheetLoaded = false;
            }
        }
        renderThemeFlyoutContent();
    }

    function tagLayoutHooks() {
        reparentUserAccount();
        document.querySelectorAll('.dimension-header-image, .dimension-header-image-wrap, .focus-mobile-navigation, .focus-mobile-logo').forEach((el) => {
            el.style.setProperty('display', 'none', 'important');
        });
    }

    // -------------------------------------------------------------
    // 10. Kaydırma dinleyicisi (rAF ile kısıtlanmış, üst menü arka planı senkronu)
    // -------------------------------------------------------------
    let scrollTicking = false;
    function onScroll() {
        if (scrollTicking || !isEnabled) return;
        scrollTicking = true;
        requestAnimationFrame(() => {
            scrollTicking = false;
            const prog = document.getElementById('soft-progress');
            if (!prog) return;
            const max = document.documentElement.scrollHeight - window.innerHeight;
            const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
            prog.style.transform = `scaleX(${ratio})`;
        });
    }

    // -------------------------------------------------------------
    // 11. Önyükleme — tüm bileşenleri bağlar, gecikmeli init'leri planlar
    // -------------------------------------------------------------
    function syncHeaderInlineBg() {
        const header = document.querySelector('#header, .p-header');
        if (!header) return;
        const targets = [header];
        if (header.parentElement && header.parentElement !== document.body && header.parentElement !== document.documentElement) {
            targets.push(header.parentElement);
        }
        header.querySelectorAll('.p-header-inner, .p-header-content, .xgtSv13-header__hizala').forEach((el) => targets.push(el));
        targets.forEach((el) => {
            if (isEnabled) {
                const raw = el.getAttribute('style') || '';
                if (raw && /background|url\(/i.test(raw) && !el.hasAttribute('data-soft-orig-style')) {
                    el.setAttribute('data-soft-orig-style', raw);
                }
                if (el.hasAttribute('data-soft-orig-style')) {
                    el.style.setProperty('background-image', 'none', 'important');
                    el.style.setProperty('background', 'transparent', 'important');
                }
            } else if (el.hasAttribute('data-soft-orig-style')) {
                el.setAttribute('style', el.getAttribute('data-soft-orig-style'));
                el.removeAttribute('data-soft-orig-style');
            }
        });
    }

    // -------------------------------------------------------------
    // Kenar çubuğu — blokların katlanması, kalıcı durum ve araç çubuğu
    // -------------------------------------------------------------
    const VX_SIDEBAR_KEY = 'roketatar-sidebar-collapsed-v1';
    let vxSidebarObserver = null;
    let vxSidebarScheduled = false;
    let vxSidebarStorageBound = false;

    function vxSidebarState() {
        try {
            const raw = JSON.parse(loadPref(VX_SIDEBAR_KEY, '{}'));
            return raw && typeof raw === 'object' ? raw : {};
        } catch (_) {
            return {};
        }
    }

    function vxSaveSidebarState(state) {
        savePref(VX_SIDEBAR_KEY, JSON.stringify(state));
    }

    function vxSidebarSlug(text) {
        return String(text || '')
            .toLowerCase()
            .replace(/[çğıöşü]/g, (ch) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[ch] || ch)
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 48);
    }

    function vxSidebarBlocks() {
        return [...document.querySelectorAll('.p-body-sidebar .block[data-vx-collapsible="1"]')];
    }

    function vxSidebarBodyEls(block) {
        const container = block.querySelector(':scope > .block-container') || block;
        return [...container.children].filter((el) => el.matches('.block-body, .block-content, .block-footer'));
    }

    function vxUpdateSidebarToolbar() {
        const btn = document.querySelector('.p-body-sidebar .vx-sidebar-tools [data-vx-tool="toggle-all"]');
        if (!btn) return;
        const blocks = vxSidebarBlocks();
        const allCollapsed = blocks.length > 0 && blocks.every((b) => b.classList.contains('vx-collapsed'));
        const label = btn.querySelector('.vx-tool-label');
        const nextText = allCollapsed ? 'Tümünü Genişlet' : 'Tümünü Daralt';
        if (label && label.textContent !== nextText) label.textContent = nextText;
        btn.title = allCollapsed ? 'Tüm kenar çubuğu bölümlerini aç' : 'Tüm kenar çubuğu bölümlerini daralt';
        btn.setAttribute('aria-pressed', String(allCollapsed));
        const ico = btn.querySelector('.vx-tool-ico');
        if (ico) ico.style.transform = allCollapsed ? 'rotate(180deg)' : '';
    }

    function vxApplyCollapsed(block, collapsed, { animate = false, persist = false } = {}) {
        const key = block.getAttribute('data-vx-collapse-key') || '';
        const btn = block.querySelector('.vx-collapse-btn');
        const bodies = vxSidebarBodyEls(block);
        const shouldAnimate = animate && !prefersReducedMotion;

        block.classList.toggle('vx-collapsed', collapsed);
        if (btn) btn.setAttribute('aria-expanded', String(!collapsed));

        for (const body of bodies) {
            if (body._vxAnimTimer) {
                clearTimeout(body._vxAnimTimer);
                body._vxAnimTimer = null;
            }
            if (!shouldAnimate) {
                body.style.transition = '';
                body.style.height = '';
                body.style.opacity = '';
                body.style.overflow = '';
                body.style.display = collapsed ? 'none' : '';
                continue;
            }
            if (collapsed) {
                body.style.display = '';
                body.style.overflow = 'hidden';
                body.style.height = body.scrollHeight + 'px';
                body.style.opacity = '1';
                void body.offsetHeight;
                body.style.transition = 'height 180ms ease, opacity 150ms ease';
                body.style.height = '0px';
                body.style.opacity = '0';
                body._vxAnimTimer = setTimeout(() => {
                    body._vxAnimTimer = null;
                    if (block.classList.contains('vx-collapsed')) {
                        body.style.display = 'none';
                        body.style.transition = '';
                        body.style.height = '';
                        body.style.opacity = '';
                        body.style.overflow = '';
                    }
                }, 210);
            } else {
                body.style.display = '';
                body.style.overflow = 'hidden';
                body.style.height = '0px';
                body.style.opacity = '0';
                void body.offsetHeight;
                body.style.transition = 'height 180ms ease, opacity 150ms ease';
                body.style.height = body.scrollHeight + 'px';
                body.style.opacity = '1';
                body._vxAnimTimer = setTimeout(() => {
                    body._vxAnimTimer = null;
                    body.style.transition = '';
                    body.style.height = '';
                    body.style.opacity = '';
                    body.style.overflow = '';
                }, 210);
            }
        }

        if (persist && key) {
            const state = vxSidebarState();
            state[key] = collapsed;
            vxSaveSidebarState(state);
        }
        vxUpdateSidebarToolbar();
    }

    function vxEnsureSidebarTools(sidebar) {
        if (sidebar.querySelector(':scope > .vx-sidebar-tools')) return;
        const tools = document.createElement('div');
        tools.className = 'vx-sidebar-tools';
        const notifyBtn = document.createElement('button');
        notifyBtn.type = 'button';
        notifyBtn.className = 'vx-sidebar-icon-btn';
        notifyBtn.dataset.vxTool = 'notify';
        notifyBtn.setAttribute('aria-label', 'Yönetici çevrimiçi bildirimleri');
        notifyBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>';
        const refreshBtn = document.createElement('button');
        refreshBtn.type = 'button';
        refreshBtn.className = 'vx-sidebar-icon-btn';
        refreshBtn.dataset.vxTool = 'refresh';
        refreshBtn.setAttribute('aria-label', 'Kenar çubuğu verilerini yenile');
        refreshBtn.title = 'Verileri yenile';
        refreshBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'vx-sidebar-tool-btn';
        btn.dataset.vxTool = 'toggle-all';
        btn.innerHTML = '<svg class="vx-tool-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg><span class="vx-tool-label">Tümünü Daralt</span>';
        tools.appendChild(notifyBtn);
        tools.appendChild(refreshBtn);
        tools.appendChild(btn);
        notifyBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            vxOpenNotifyPopover();
        });
        refreshBtn.addEventListener('click', () => vxRefreshAllDetails(refreshBtn));

        const firstBlock = sidebar.querySelector(':scope > .block') || sidebar.querySelector('.block');
        if (firstBlock) sidebar.insertBefore(tools, firstBlock);
        else sidebar.insertBefore(tools, sidebar.firstChild);

        btn.addEventListener('click', () => {
            const blocks = vxSidebarBlocks();
            if (!blocks.length) return;
            const anyOpen = blocks.some((b) => !b.classList.contains('vx-collapsed'));
            const next = anyOpen;
            const state = vxSidebarState();
            for (const block of blocks) {
                const key = block.getAttribute('data-vx-collapse-key');
                if (block.classList.contains('vx-collapsed') === next) continue;
                vxApplyCollapsed(block, next, { animate: true, persist: false });
                if (key) state[key] = next;
            }
            vxSaveSidebarState(state);
            vxUpdateSidebarToolbar();
        });

        vxUpdateSidebarToolbar();
    }

    function initCollapsibleSidebar() {
        const sidebar = document.querySelector('.p-body-sidebar');
        if (!sidebar) return;
        const blocks = [...sidebar.querySelectorAll('.block')];
        if (!blocks.length) return;

        vxEnsureSidebarTools(sidebar);

        const state = vxSidebarState();
        const usedKeys = new Set([...sidebar.querySelectorAll('[data-vx-collapse-key]')].map((b) => b.getAttribute('data-vx-collapse-key')));

        for (const block of blocks) {
            if (block.dataset.vxCollapsible === '1') continue;
            const container = block.querySelector(':scope > .block-container') || block;
            const header = container.querySelector(':scope > .block-minorHeader, :scope > .block-header');
            const bodies = vxSidebarBodyEls(block);
            if (!header || !bodies.length) continue;

            const headerText = (header.textContent || '').replace(/\s+/g, ' ').trim();
            const widgetKey = block.getAttribute('data-widget-key') || '';
            const baseKey = vxSidebarSlug(headerText) || vxSidebarSlug(widgetKey) || 'block';
            let uniqueKey = baseKey;
            let suffix = 1;
            while (usedKeys.has(uniqueKey)) {
                suffix++;
                uniqueKey = baseKey + '-' + suffix;
            }
            usedKeys.add(uniqueKey);

            block.dataset.vxCollapsible = '1';
            block.setAttribute('data-vx-collapse-key', uniqueKey);
            header.classList.add('vx-collapsible-header');

            const bodyId = 'vx-sec-body-' + uniqueKey;
            bodies[0].id = bodyId;

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'vx-collapse-btn';
            btn.setAttribute('aria-label', 'Bölümü daralt veya genişlet');
            btn.setAttribute('aria-controls', bodyId);
            btn.title = 'Daralt / Genişlet';
            btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
            header.appendChild(btn);

            const isCollapsed = Boolean(state[uniqueKey]);
            vxApplyCollapsed(block, isCollapsed, { animate: false, persist: false });

            const toggle = () => {
                const next = !block.classList.contains('vx-collapsed');
                vxApplyCollapsed(block, next, { animate: true, persist: true });
            };

            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                toggle();
            });
            header.addEventListener('click', (e) => {
                if (e.target.closest('a, button, input, select, textarea, .vx-collapse-btn, .vx-sidebar-drag')) return;
                toggle();
            });
        }

        vxInitSidebarOrder(sidebar);
        vxUpdateSidebarToolbar();
    }

    function scheduleSidebarInit() {
        if (vxSidebarScheduled) return;
        vxSidebarScheduled = true;
        requestAnimationFrame(() => {
            vxSidebarScheduled = false;
            initCollapsibleSidebar();
        });
    }

    function vxBindSidebarStorageSync() {
        if (vxSidebarStorageBound) return;
        vxSidebarStorageBound = true;
        window.addEventListener('storage', (e) => {
            if (e.key === VX_SIDEBAR_ORDER_KEY) {
                const sidebar = document.querySelector('.p-body-sidebar');
                if (sidebar) vxApplySidebarOrder(sidebar);
                return;
            }
            if (e.key !== VX_SIDEBAR_KEY) return;
            const state = vxSidebarState();
            for (const block of vxSidebarBlocks()) {
                const key = block.getAttribute('data-vx-collapse-key');
                if (!key) continue;
                vxApplyCollapsed(block, Boolean(state[key]), { animate: false, persist: false });
            }
            vxUpdateSidebarToolbar();
        });
    }

    // -------------------------------------------------------------
    // Kenar çubuğu sırası — sürükle-bırak, kalıcı sıralama listesi
    // -------------------------------------------------------------
    const VX_SIDEBAR_ORDER_KEY = 'roketatar-sidebar-order-v1';
    const VX_SIDEBAR_PRIORITY = [/online yöneticiler/i, /çevrimiçi üye|online üye|çevrimiçi ziyaretçi|online istatistik/i];

    function vxSidebarOrder() {
        try {
            const raw = JSON.parse(loadPref(VX_SIDEBAR_ORDER_KEY, '[]'));
            return Array.isArray(raw) ? raw.filter((k) => typeof k === 'string') : [];
        } catch (_) {
            return [];
        }
    }

    function vxSidebarSaveOrder(list) {
        savePref(VX_SIDEBAR_ORDER_KEY, JSON.stringify(list));
    }

    function vxSidebarFlatBlocks(sidebar) {
        return [...sidebar.querySelectorAll('.block')].filter((b) => !(b.parentElement && b.parentElement.closest('.block')));
    }

    function vxSidebarRank(block) {
        const header = block.querySelector(':scope > .block-container > .block-header, :scope > .block-container > .block-minorHeader, :scope > .block-header, :scope > .block-minorHeader');
        const text = vxClean(header ? header.textContent : '');
        for (let i = 0; i < VX_SIDEBAR_PRIORITY.length; i++) {
            if (VX_SIDEBAR_PRIORITY[i].test(text)) return i;
        }
        return VX_SIDEBAR_PRIORITY.length;
    }

    function vxSidebarPlaceBlocks(sidebar, ordered) {
        if (!ordered.length) return;
        const parent = ordered[0].parentElement;
        if (!parent) return;
        const marker = document.createComment('vx-sidebar-order');
        parent.insertBefore(marker, ordered[0]);
        for (const block of ordered) {
            if (block.parentElement !== parent) continue;
            parent.insertBefore(block, marker);
        }
        marker.remove();
    }

    function vxApplySidebarOrder(sidebar) {
        if (sidebar.querySelector('.block.vx-dragging')) return;
        const blocks = vxSidebarFlatBlocks(sidebar);
        if (blocks.length < 2) return;
        const saved = vxSidebarOrder();
        let ordered;
        if (saved.length) {
            const byKey = new Map(blocks.map((b) => [b.getAttribute('data-vx-collapse-key'), b]));
            ordered = [];
            const seen = new Set();
            for (const key of saved) {
                const block = byKey.get(key);
                if (!block || seen.has(key)) continue;
                seen.add(key);
                ordered.push(block);
            }
            for (const block of blocks) {
                if (!seen.has(block.getAttribute('data-vx-collapse-key'))) ordered.push(block);
            }
        } else {
            ordered = blocks
                .map((block, index) => ({ block, index, rank: vxSidebarRank(block) }))
                .sort((a, b) => a.rank - b.rank || a.index - b.index)
                .map((x) => x.block);
        }
        if (ordered.every((block, index) => block === blocks[index])) return;
        vxSidebarPlaceBlocks(sidebar, ordered);
    }

    function vxSidebarSaveCurrentOrder(sidebar) {
        const keys = vxSidebarFlatBlocks(sidebar)
            .map((b) => b.getAttribute('data-vx-collapse-key'))
            .filter(Boolean);
        if (keys.length) vxSidebarSaveOrder(keys);
    }

    function vxSidebarFindDropTarget(sidebar, dragging, node) {
        let el = node && node.closest ? node.closest('.block') : null;
        while (el) {
            if (el !== dragging && el.parentElement === dragging.parentElement && !el.contains(dragging) && !dragging.contains(el)) return el;
            el = el.parentElement && el.parentElement.closest ? el.parentElement.closest('.block') : null;
        }
        return null;
    }

    function vxEnsureSidebarDrag(sidebar) {
        if (sidebar.dataset.vxDragReady !== '1') {
            sidebar.dataset.vxDragReady = '1';
            sidebar.addEventListener('dragover', (e) => {
                const dragging = sidebar.querySelector('.block.vx-dragging');
                if (!dragging) return;
                e.preventDefault();
                if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                const target = vxSidebarFindDropTarget(sidebar, dragging, e.target);
                if (!target) return;
                const rect = target.getBoundingClientRect();
                if (e.clientY < rect.top + rect.height / 2) target.parentElement.insertBefore(dragging, target);
                else target.parentElement.insertBefore(dragging, target.nextSibling);
            });
            sidebar.addEventListener('drop', (e) => {
                if (!sidebar.querySelector('.block.vx-dragging')) return;
                e.preventDefault();
                vxSidebarSaveCurrentOrder(sidebar);
            });
        }

        for (const block of vxSidebarFlatBlocks(sidebar)) {
            if (block.dataset.vxDragBound === '1') continue;
            const header = block.querySelector(':scope > .block-container > .block-header, :scope > .block-container > .block-minorHeader, :scope > .block-header, :scope > .block-minorHeader');
            if (!header) continue;
            block.dataset.vxDragBound = '1';

            const handle = document.createElement('span');
            handle.className = 'vx-sidebar-drag';
            handle.title = 'Sürükleyerek sırala';
            handle.setAttribute('aria-hidden', 'true');
            handle.innerHTML =
                '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg>';
            header.insertBefore(handle, header.firstChild);

            handle.addEventListener('pointerdown', (e) => {
                if (e.button !== undefined && e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                block.classList.add('vx-dragging');
                const onMove = (ev) => {
                    const parent = block.parentElement;
                    if (!parent) return;
                    const siblings = [...parent.children].filter((el) => el !== block && el.classList && el.classList.contains('block'));
                    if (!siblings.length) return;
                    for (const sib of siblings) {
                        const rect = sib.getBoundingClientRect();
                        if (ev.clientY < rect.top) {
                            parent.insertBefore(block, sib);
                            return;
                        }
                        if (ev.clientY <= rect.bottom) {
                            if (ev.clientY < rect.top + rect.height / 2) parent.insertBefore(block, sib);
                            else parent.insertBefore(block, sib.nextSibling);
                            return;
                        }
                    }
                    const last = siblings[siblings.length - 1];
                    parent.insertBefore(block, last.nextSibling);
                };
                const onEnd = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onEnd);
                    window.removeEventListener('pointercancel', onEnd);
                    block.classList.remove('vx-dragging');
                    vxSidebarSaveCurrentOrder(sidebar);
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onEnd);
                window.addEventListener('pointercancel', onEnd);
            });
        }
    }

    function vxInitSidebarOrder(sidebar) {
        vxApplySidebarOrder(sidebar);
        vxEnsureSidebarDrag(sidebar);
    }

    function watchSidebarMutations() {
        if (!document.body) return;
        vxBindSidebarStorageSync();
        if (vxSidebarObserver) return;
        vxSidebarObserver = new MutationObserver((recs) => {
            for (const r of recs) {
                for (const n of r.addedNodes) {
                    if (n.nodeType !== 1) continue;
                    if (n.matches && n.matches('.p-body-sidebar, .block')) {
                        scheduleSidebarInit();
                        return;
                    }
                    if (n.querySelector && n.querySelector('.p-body-sidebar, .block')) {
                        scheduleSidebarInit();
                        return;
                    }
                }
            }
        });
        vxSidebarObserver.observe(document.body, { childList: true, subtree: true });
    }

    // -------------------------------------------------------------
    // Ana içerik kategori blokları — katlama ve sıralama
    // -------------------------------------------------------------
    const VX_CAT_KEY = 'roketatar-cat-collapsed-v1';
    const VX_CAT_ANIM_MS = 180;
    let vxCatObserver = null;
    let vxCatScheduled = false;
    let vxCatStorageBound = false;
    let vxCatClickBound = false;

    function vxCatState() {
        try {
            const raw = JSON.parse(loadPref(VX_CAT_KEY, '{}'));
            return raw && typeof raw === 'object' ? raw : {};
        } catch (_) {
            return {};
        }
    }

    function vxCatSaveState(state) {
        savePref(VX_CAT_KEY, JSON.stringify(state));
    }

    const VX_CAT_ORDER_KEY = 'roketatar-cat-order-v1';

    function vxCatOrder() {
        try {
            const raw = JSON.parse(loadPref(VX_CAT_ORDER_KEY, '[]'));
            return Array.isArray(raw) ? raw.filter((k) => typeof k === 'string') : [];
        } catch (_) {
            return [];
        }
    }

    function vxCatSaveOrder(list) {
        savePref(VX_CAT_ORDER_KEY, JSON.stringify(list));
    }

    function vxCatApplyOrder() {
        if (document.querySelector('.block--category.vx-cat-dragging')) return;
        const blocks = [...document.querySelectorAll('.block--category')].filter((b) => !b.closest('.p-body-sidebar'));
        if (blocks.length < 2) return;
        const saved = vxCatOrder();
        if (!saved.length) return;
        const byKey = new Map(blocks.map((b) => [b.getAttribute('data-vx-cat-key'), b]));
        const ordered = [];
        const seen = new Set();
        for (const key of saved) {
            const block = byKey.get(key);
            if (!block || seen.has(key)) continue;
            seen.add(key);
            ordered.push(block);
        }
        for (const block of blocks) {
            if (!seen.has(block.getAttribute('data-vx-cat-key'))) ordered.push(block);
        }
        if (ordered.every((b, i) => b === blocks[i])) return;
        const parent = ordered[0].parentElement;
        if (!parent) return;
        const marker = document.createComment('vx-cat-order');
        parent.insertBefore(marker, ordered[0]);
        for (const block of ordered) {
            if (block.parentElement !== parent) continue;
            parent.insertBefore(block, marker);
        }
        marker.remove();
    }

    function vxCatSaveCurrentOrder() {
        const keys = [...document.querySelectorAll('.block--category')]
            .filter((b) => !b.closest('.p-body-sidebar'))
            .map((b) => b.getAttribute('data-vx-cat-key'))
            .filter(Boolean);
        if (keys.length) vxCatSaveOrder(keys);
    }

    function vxEnsureCatDrag() {
        for (const block of document.querySelectorAll('.block--category')) {
            if (block.closest('.p-body-sidebar')) continue;
            const container = block.querySelector(':scope > .block-container') || block;
            const header = container.querySelector(':scope > .block-header, :scope > .block-minorHeader');
            if (!header || header.querySelector('.vx-cat-drag')) continue;

            const handle = document.createElement('span');
            handle.className = 'vx-cat-drag';
            handle.title = 'Sürükleyerek sırala';
            handle.setAttribute('aria-hidden', 'true');
            handle.innerHTML =
                '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg>';
            header.insertBefore(handle, header.firstChild);

            handle.addEventListener('pointerdown', (e) => {
                if (e.button !== undefined && e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                block.classList.add('vx-cat-dragging');
                const onMove = (ev) => {
                    const parent = block.parentElement;
                    if (!parent) return;
                    const siblings = [...parent.children].filter((el) => el !== block && el.classList && el.classList.contains('block--category'));
                    if (!siblings.length) return;
                    for (const sib of siblings) {
                        const rect = sib.getBoundingClientRect();
                        if (ev.clientY < rect.top) {
                            parent.insertBefore(block, sib);
                            return;
                        }
                        if (ev.clientY <= rect.bottom) {
                            if (ev.clientY < rect.top + rect.height / 2) parent.insertBefore(block, sib);
                            else parent.insertBefore(block, sib.nextSibling);
                            return;
                        }
                    }
                    const last = siblings[siblings.length - 1];
                    parent.insertBefore(block, last.nextSibling);
                };
                const onEnd = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onEnd);
                    window.removeEventListener('pointercancel', onEnd);
                    block.classList.remove('vx-cat-dragging');
                    vxCatSaveCurrentOrder();
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onEnd);
                window.addEventListener('pointercancel', onEnd);
            });
        }
    }

    function vxCatBlocks() {
        return [...document.querySelectorAll('.block--category[data-vx-cat-collapsible="1"]')].filter((b) => !b.closest('.p-body-sidebar'));
    }

    function vxCatBodyEls(block) {
        const container = block.querySelector(':scope > .block-container') || block;
        return [...container.children].filter((el) => el.matches('.block-body, .block-content, .block-footer'));
    }

    function vxCatStopAnim(body) {
        const anim = body._vxCatAnim;
        if (!anim) return;
        body._vxCatAnim = null;
        try {
            anim.cancel();
        } catch (_) {
            /* yut */
        }
    }

    function vxCatSetBody(body, collapsed) {
        vxCatStopAnim(body);
        body.style.overflow = '';
        body.style.display = collapsed ? 'none' : '';
    }

    function vxCatAnimBody(block, body, collapsed) {
        if (typeof body.animate !== 'function') {
            vxCatSetBody(body, collapsed);
            return;
        }
        vxCatStopAnim(body);
        body.style.display = '';
        body.style.overflow = 'hidden';
        const full = collapsed ? body.getBoundingClientRect().height : body.scrollHeight;
        const from = collapsed ? { height: full + 'px', opacity: 1 } : { height: '0px', opacity: 0 };
        const to = collapsed ? { height: '0px', opacity: 0 } : { height: full + 'px', opacity: 1 };
        const anim = body.animate([from, to], { duration: VX_CAT_ANIM_MS, easing: 'ease' });
        body._vxCatAnim = anim;
        anim.addEventListener('finish', () => {
            if (body._vxCatAnim !== anim) return;
            body._vxCatAnim = null;
            try {
                anim.cancel();
            } catch (_) {
                /* yut */
            }
            body.style.overflow = '';
            body.style.display = block.classList.contains('vx-cat-collapsed') ? 'none' : '';
        });
        anim.addEventListener('cancel', () => {
            if (body._vxCatAnim === anim) body._vxCatAnim = null;
        });
    }

    function vxApplyCatCollapsed(block, collapsed, { animate = false, persist = false } = {}) {
        const key = block.getAttribute('data-vx-cat-key') || '';
        const btn = block.querySelector('.vx-cat-collapse-btn');
        const bodies = vxCatBodyEls(block);
        const shouldAnimate = animate && !prefersReducedMotion;

        block.classList.toggle('vx-cat-collapsed', collapsed);
        if (btn) btn.setAttribute('aria-expanded', String(!collapsed));

        for (const body of bodies) {
            if (shouldAnimate) vxCatAnimBody(block, body, collapsed);
            else vxCatSetBody(body, collapsed);
        }

        if (persist && key) {
            const state = vxCatState();
            if (state[key] !== collapsed) {
                state[key] = collapsed;
                vxCatSaveState(state);
            }
        }
    }

    function vxCatOnClick(e) {
        const target = e.target;
        if (!target || typeof target.closest !== 'function') return;
        if (target.closest('a, input, select, textarea, .vx-cat-drag')) return;
        const header = target.closest('.vx-collapsible-header');
        const block = header && header.closest('.block--category[data-vx-cat-collapsible="1"]');
        if (!block || block.closest('.p-body-sidebar')) return;
        e.preventDefault();
        vxApplyCatCollapsed(block, !block.classList.contains('vx-cat-collapsed'), { animate: true, persist: true });
    }

    function initCollapsibleCategories() {
        const blocks = [...document.querySelectorAll('.block--category')].filter((b) => !b.closest('.p-body-sidebar'));
        if (!blocks.length) return;

        const state = vxCatState();
        const usedKeys = new Set([...document.querySelectorAll('[data-vx-cat-key]')].map((b) => b.getAttribute('data-vx-cat-key')));

        for (const block of blocks) {
            if (block.dataset.vxCatCollapsible === '1') continue;
            const container = block.querySelector(':scope > .block-container') || block;
            const header = container.querySelector(':scope > .block-header, :scope > .block-minorHeader');
            const bodies = vxCatBodyEls(block);
            if (!header || !bodies.length) continue;

            const headerText = (header.textContent || '').replace(/\s+/g, ' ').trim();
            const baseKey = vxSidebarSlug(headerText) || 'kategori';
            let uniqueKey = baseKey;
            let suffix = 1;
            while (usedKeys.has(uniqueKey)) {
                suffix++;
                uniqueKey = baseKey + '-' + suffix;
            }
            usedKeys.add(uniqueKey);

            block.dataset.vxCatCollapsible = '1';
            block.setAttribute('data-vx-cat-key', uniqueKey);
            header.classList.add('vx-collapsible-header');

            const bodyId = 'vx-cat-body-' + uniqueKey;
            bodies[0].id = bodyId;

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'vx-collapse-btn vx-cat-collapse-btn';
            btn.setAttribute('aria-label', 'Bölümü daralt veya genişlet');
            btn.setAttribute('aria-controls', bodyId);
            btn.title = 'Daralt / Genişlet';
            btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
            header.appendChild(btn);

            vxApplyCatCollapsed(block, Boolean(state[uniqueKey]), { animate: false, persist: false });
        }

        vxEnsureCatDrag();
        vxCatApplyOrder();

        if (!vxCatClickBound) {
            vxCatClickBound = true;
            document.addEventListener('click', vxCatOnClick);
        }
    }

    function scheduleCatInit() {
        if (vxCatScheduled) return;
        vxCatScheduled = true;
        requestAnimationFrame(() => {
            vxCatScheduled = false;
            initCollapsibleCategories();
        });
    }

    function vxBindCatStorageSync() {
        if (vxCatStorageBound) return;
        vxCatStorageBound = true;
        window.addEventListener('storage', (e) => {
            if (e.key === VX_CAT_ORDER_KEY) {
                vxCatApplyOrder();
                return;
            }
            if (e.key !== VX_CAT_KEY) return;
            const state = vxCatState();
            for (const block of vxCatBlocks()) {
                const key = block.getAttribute('data-vx-cat-key');
                if (!key) continue;
                vxApplyCatCollapsed(block, Boolean(state[key]), { animate: false, persist: false });
            }
        });
    }

    function watchCategoryMutations() {
        if (!document.body) return;
        vxBindCatStorageSync();
        if (vxCatObserver) return;
        vxCatObserver = new MutationObserver((recs) => {
            for (const r of recs) {
                for (const n of r.addedNodes) {
                    if (n.nodeType !== 1) continue;
                    if (n.matches && n.matches('.node, .block, .categoryNode, .nodeList')) {
                        scheduleCatInit();
                        return;
                    }
                    if (n.querySelector && n.querySelector('.node, .block, .categoryNode, .nodeList')) {
                        scheduleCatInit();
                        return;
                    }
                }
            }
        });
        vxCatObserver.observe(document.body, { childList: true, subtree: true });
    }
    // -------------------------------------------------------------
    // Kenar çubuğu detay bölümleri (profiller, yetkililer, yasaklılar, ticaretler, liderler)
    // -------------------------------------------------------------
    const VX_DETAIL_CACHE_MS = 180000;
    const vxDetailCache = new Map();
    let vxStaffData = null;
    let vxTradesVisible = 5;

    const vxClean = (s) =>
        String(s || '')
            .replace(/\s+/g, ' ')
            .trim();
    const vxSleep = (ms) => new Promise((res) => setTimeout(res, ms));
    const vxEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const vxAbs = (url) => {
        try {
            return new URL(url, location.origin).href;
        } catch (_) {
            return url || '';
        }
    };

    function vxUsernameText(ua) {
        if (!ua) return '';
        const clone = ua.cloneNode(true);
        clone.querySelectorAll('i, svg, .fa--xf').forEach((n) => n.remove());
        return vxClean(clone.textContent);
    }

    function vxUsernameRole(ua) {
        if (!ua) return null;
        const span = ua.querySelector('span') || ua;
        const cls = (span.className || '') + ' ' + (ua.className || '');
        if (/username--admin/.test(cls)) return { label: 'Admin', cls: 'vx-role-admin' };
        if (/username--moderator/.test(cls)) return { label: 'Yetkili', cls: 'vx-role-staff' };
        if (/username--staff/.test(cls)) return { label: 'Personel', cls: 'vx-role-staff' };
        return null;
    }

    // Yetkili rütbeleri — username--styleNN sınıfından rütbe kimliği + görünüm sınıfı.
    const VX_STAFF_RANK_BY_STYLE = {
        style3: ['kurucu', 'Kurucu'],
        style38: ['admin', 'Administrator'],
        style42: ['coadmin', 'Co-Admin'],
        style19: ['supermod', 'Süper Mod'],
        style20: ['yonetici', 'Yönetici'],
        style4: ['moderator', 'Moderatör'],
        style18: ['comod', 'CO-Moderatör'],
        style23: ['denememod', 'Deneme Mod']
    };

    function vxStaffRank(ua) {
        const span = (ua && (ua.querySelector('span') || ua)) || ua;
        const cls = String((span && span.className) || '') + ' ' + String((ua && ua.className) || '');
        const m = cls.match(/username--(style\d+)/);
        if (m && VX_STAFF_RANK_BY_STYLE[m[1]]) {
            const [id, label] = VX_STAFF_RANK_BY_STYLE[m[1]];
            return { id, label, cls: 'rk-rank rk-rank-' + id };
        }
        if (/username--admin/.test(cls)) return { id: 'kurucu', label: 'Kurucu', cls: 'rk-rank rk-rank-kurucu' };
        return { id: 'staff', label: 'Yetkili', cls: 'rk-rank rk-rank-staff' };
    }

    function vxActivityBadge(it) {
        const text = (it.activityLabel || '') + ' ' + (it.activityText || '');
        const href = it.activityHref || '';
        if (/profil/i.test(text) || /\/uyeler\/|\/members\//.test(href)) return { type: 'profil', label: 'PROFİL' };
        if (/forum|ana sayfa|kategori|listesi/i.test(text) || /\/forum/.test(href)) return { type: 'forum', label: 'FORUM' };
        if (/konu|thread/i.test(text) || /\/konu\//.test(href)) return { type: 'konu', label: 'KONU' };
        return { type: 'icerik', label: 'İÇERİK' };
    }

    // Yetkili aktivite akışı satırı — rütbeye göre renk (rk-rank-*) ve tür etiketi.
    function vxStaffFeedRow(it) {
        const rank = it.rank || { id: 'staff', label: (it.role && it.role.label) || 'Yetkili', cls: 'rk-rank rk-rank-staff' };
        const badge = vxActivityBadge(it);
        const label = it.activityLabel || (it.activityHref ? 'Görüntülenen konu' : '');
        const line = it.activityHref
            ? `<span class="vx-act-prefix">${vxEsc(label)}</span> <a href="${vxEsc(it.activityHref)}">${vxEsc(it.activityText)}</a>`
            : `<span class="vx-act-prefix">${vxEsc(it.activityText || it.activityLabel || 'Son görülme')}</span>`;
        const time = it.lastSeen || 'Az önce';
        return `<div class="vx-act-item ${rank.cls}">
            <a class="vx-act-avatar" href="${vxEsc(it.href)}">${it.avatarHtml || ''}</a>
            <div class="vx-act-main">
                <div class="vx-act-top">
                    <a class="vx-act-name" href="${vxEsc(it.href)}">${vxEsc(it.name)}</a>
                    <span class="vx-act-rank">${vxEsc(rank.label)}</span>
                    <span class="vx-act-time"${it.lastSeenTitle ? ` title="${vxEsc(it.lastSeenTitle)}"` : ''}>${vxEsc(time)}</span>
                    <span class="vx-act-type vx-act-type-${badge.type}">${vxEsc(badge.label)}</span>
                </div>
                <div class="vx-act-line">${line}</div>
            </div>
        </div>`;
    }

    function vxAvatarHtml(row, name) {
        const img = row.querySelector('.avatar img');
        if (img) {
            const src = vxEsc(vxAbs(img.getAttribute('src') || ''));
            return src ? `<img class="vx-avatar-img" src="${src}" alt="" loading="lazy">` : vxAvatarFallback(row, name);
        }
        return vxAvatarFallback(row, name);
    }

    function vxAvatarFallback(row, name) {
        const av = row.querySelector('.avatar');
        const style = av?.getAttribute('style') || '';
        const bg = (style.match(/background-color:\s*([^;]+)/) || [])[1] || '';
        const fg = (style.match(/(?:^|;)\s*color:\s*([^;]+)/) || [])[1] || '';
        const letter = (name || '?').trim().charAt(0).toUpperCase();
        return `<span class="vx-avatar-fallback" style="${bg ? 'background:' + vxEsc(bg.trim()) + ';' : ''}${fg ? 'color:' + vxEsc(fg.trim()) + ';' : ''}">${vxEsc(letter)}</span>`;
    }

    const VX_DETAIL_CACHE_MAX = 12;
    const vxFetchInFlight = new Map();

    // Panel/seksiyon fetch'i: DOMParser ile ayrıştırır, 180 sn önbellekler, uçuştaki isteği paylaşır.
    async function vxFetchHtml(url, force = false, opts = {}) {
        const useCache = opts.cache !== false;
        const now = Date.now();
        if (useCache && !force) {
            const hit = vxDetailCache.get(url);
            if (hit && now - hit.t < VX_DETAIL_CACHE_MS) {
                vxDetailCache.delete(url);
                vxDetailCache.set(url, hit);
                return hit.doc;
            }
        }
        const key = url + (force ? '|f' : '') + (useCache ? '' : '|nc');
        if (vxFetchInFlight.has(key)) return vxFetchInFlight.get(key);
        const task = (async () => {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 12000);
            try {
                const res = await fetch(url, { credentials: 'include', signal: ctrl.signal });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const html = await res.text();
                const doc = new DOMParser().parseFromString(html, 'text/html');
                const pageTitle = vxClean(doc.title);
                if (/^please wait/i.test(pageTitle) || /just a moment/i.test(pageTitle)) throw new Error('Challenge');
                if (useCache) {
                    vxDetailCache.delete(url);
                    vxDetailCache.set(url, { t: Date.now(), doc });
                    while (vxDetailCache.size > VX_DETAIL_CACHE_MAX) {
                        const oldest = vxDetailCache.keys().next().value;
                        if (oldest === undefined) break;
                        vxDetailCache.delete(oldest);
                    }
                }
                return doc;
            } finally {
                clearTimeout(timer);
            }
        })();
        vxFetchInFlight.set(key, task);
        try {
            return await task;
        } finally {
            vxFetchInFlight.delete(key);
        }
    }

    function vxParseOnlineStaff(doc) {
        const blocks = [...doc.querySelectorAll('.p-body-sidebar .block, .block')].filter((b) => {
            const h = vxClean(b.querySelector('.block-minorHeader, .block-header')?.textContent);
            return /online yöneticiler/i.test(h);
        });
        if (!blocks.length) return null;
        const seen = new Map();
        for (const block of blocks) {
            for (const row of block.querySelectorAll('.block-row')) {
                const ua = row.querySelector('.username');
                if (!ua) continue;
                const name = vxUsernameText(ua);
                if (!name) continue;
                const role = vxUsernameRole(ua);
                const rank = vxStaffRank(ua);
                const isAdmin = role?.label === 'Admin';
                const href = ua.getAttribute('href') || '';
                const img = row.querySelector('.avatar img');
                const avSrc = img ? vxAbs(img.getAttribute('src') || '') : '';
                const key = (href || name).toLowerCase();
                if (seen.has(key)) continue;
                seen.set(key, {
                    name,
                    href,
                    admin: isAdmin,
                    role: isAdmin ? 'Admin' : role?.label || 'Yetkili',
                    rank,
                    avatar: avSrc,
                    avatarHtml: avSrc
                        ? `<img class="vx-avatar-img" src="${vxEsc(avSrc)}" alt="" loading="lazy">`
                        : `<span class="vx-avatar-fallback" style="background: color-mix(in srgb, var(--rk-rank, #9aa7bd) 24%, transparent); color: var(--rk-rank, #9aa7bd)">${vxEsc((name || '?').trim().charAt(0).toUpperCase())}</span>`
                });
            }
        }
        return [...seen.values()];
    }

    function vxDetailMetric(n, label) {
        return `<span class="vx-metric"><b>${vxEsc(n)}</b><span>${vxEsc(label)}</span></span>`;
    }

    function vxDetailSummary(html) {
        return `<div class="vx-detail-summary">${html}</div>`;
    }

    function vxDetailFooter(count, href, text) {
        return `<div class="vx-detail-footer"><span>${vxEsc(count)}</span><a href="${vxEsc(href)}">${vxEsc(text)} →</a></div>`;
    }

    function vxRenderDetailError(body, msg, retry) {
        body.innerHTML = `<div class="vx-detail-error"><span>${vxEsc(msg)}</span><button type="button" class="vx-retry-btn">Tekrar dene</button></div>`;
        body.querySelector('.vx-retry-btn')?.addEventListener('click', retry);
    }

    async function vxFetchAllPages({ startPage, totalPages, fetchPage, onPage, onProgress, shouldStop, delayMs = 300, chunkSize = 35, chunkPauseMs = 6000, maxRetries = 3 }) {
        let page = startPage;
        let processed = 0;
        let lastError = null;
        while (page <= totalPages) {
            if (shouldStop && shouldStop()) return { stopped: true, lastPage: page - 1 };
            if (onProgress) onProgress({ page, totalPages });
            let ok = false;
            for (let attempt = 0; attempt < maxRetries && !ok; attempt++) {
                if (shouldStop && shouldStop()) return { stopped: true, lastPage: page - 1 };
                try {
                    const data = await fetchPage(page);
                    if (shouldStop && shouldStop()) return { stopped: true, lastPage: page - 1 };
                    if (onPage) onPage(data, page);
                    ok = true;
                } catch (err) {
                    lastError = err;
                    await vxSleep(1800 * (attempt + 1));
                }
            }
            if (!ok) throw lastError || new Error('Sayfa yüklenemedi');
            processed++;
            page++;
            if (page > totalPages) break;
            await vxSleep(delayMs);
            if (processed % chunkSize === 0) {
                if (onProgress) onProgress({ page: page - 1, totalPages, waitingMs: chunkPauseMs });
                await vxSleep(chunkPauseMs);
            }
        }
        return { stopped: false, lastPage: page - 1 };
    }

    const VX_JOB_KEYS = { profiles: 'roketatar-loadall-profiles-v1', banned: 'roketatar-loadall-banned-v1' };

    let vxJobFlushBound = false;

    const vxJobs = {
        profiles: { active: false, done: false, page: 0, totalPages: 1, items: [], stop: false, progress: null, listeners: new Set() },
        banned: { active: false, done: false, page: 0, totalPages: 1, items: [], stop: false, progress: null, listeners: new Set() }
    };

    function vxJobClearStorage(type) {
        try {
            localStorage.removeItem(VX_JOB_KEYS[type]);
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
    }

    function vxJobPersist(type) {
        const j = vxJobs[type];
        if (!j || !j.active) return;
        try {
            const compact = j.items.map((it) => {
                const copy = { ...it };
                delete copy.avatarHtml;
                return copy;
            });
            localStorage.setItem(
                VX_JOB_KEYS[type],
                JSON.stringify({
                    active: true,
                    page: j.page,
                    totalPages: j.totalPages,
                    items: compact,
                    progress: j.progress || null,
                    updatedAt: Date.now()
                })
            );
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
    }

    function vxJobFlushAll() {
        for (const type of ['profiles', 'banned']) {
            const j = vxJobs[type];
            if (j && j.active) vxJobPersist(type);
        }
    }

    function vxJobHydrateItems(items) {
        return (Array.isArray(items) ? items : []).map((it) => {
            if (it && it.avatarHtml) return it;
            const letter = String((it && it.name) || '?')
                .trim()
                .charAt(0)
                .toUpperCase();
            return { ...it, avatarHtml: `<span class="vx-avatar-fallback">${vxEsc(letter || '?')}</span>` };
        });
    }

    function vxJobNotify(type) {
        const j = vxJobs[type];
        if (!j) return;
        for (const cb of [...j.listeners]) {
            try {
                cb(j);
            } catch (_) {
                /* yut */
            }
        }
    }

    function vxJobSubscribe(type, cb) {
        const j = vxJobs[type];
        if (!j) return () => {};
        j.listeners.add(cb);
        return () => j.listeners.delete(cb);
    }

    function vxJobCancel(type) {
        const j = vxJobs[type];
        if (!j || !j.active) return;
        j.stop = true;
    }

    function vxJobReset(type) {
        const j = vxJobs[type];
        if (!j || j.active) return false;
        j.items = [];
        j.page = 0;
        j.totalPages = 1;
        j.done = false;
        j.progress = null;
        j.stop = false;
        vxJobClearStorage(type);
        return true;
    }

    async function vxJobRun(type) {
        const j = vxJobs[type];
        if (!j || j.active) return;
        j.active = true;
        j.done = false;
        j.stop = false;
        j.progress = null;
        vxJobPersist(type);
        vxJobNotify(type);
        const isProfiles = type === 'profiles';
        const fetchPage = (page) => (isProfiles ? vxFetchOnlineMembers(page, false, true) : vxFetchBannedPage(page, false, true));
        let lastPersistAt = Date.now();
        let lastPersistPage = j.page;
        const persistIfDue = (page) => {
            const now = Date.now();
            if (page - lastPersistPage >= 5 || now - lastPersistAt >= 1200) {
                vxJobPersist(type);
                lastPersistPage = page;
                lastPersistAt = now;
            }
        };
        try {
            await vxFetchAllPages({
                startPage: j.page + 1,
                totalPages: j.totalPages,
                fetchPage,
                shouldStop: () => j.stop,
                onProgress: (info) => {
                    j.progress = info;
                    vxJobNotify(type);
                },
                onPage: (data, page) => {
                    if (isProfiles) {
                        const seen = new Set(j.items.map((x) => (x.href || x.name).toLowerCase()));
                        for (const it of data.items) {
                            const key = (it.href || it.name).toLowerCase();
                            if (seen.has(key)) continue;
                            seen.add(key);
                            j.items.push(it);
                        }
                    } else {
                        const seen = new Set(j.items.map((x) => `${x.href}|${x.name}|${x.start}`));
                        for (const it of data.rows) {
                            const key = `${it.href}|${it.name}|${it.start}`;
                            if (seen.has(key)) continue;
                            seen.add(key);
                            j.items.push(it);
                        }
                    }
                    j.page = page;
                    if (data.totalPages) j.totalPages = data.totalPages;
                    j.progress = null;
                    persistIfDue(page);
                    vxJobNotify(type);
                }
            });
        } catch (_) {
            console.warn('[Roketatar] fetch/parse hatası:', _);
        }
        const stopped = j.stop;
        j.active = false;
        j.stop = false;
        j.progress = null;
        j.done = !stopped;
        vxJobClearStorage(type);
        vxJobNotify(type);
    }

    async function vxResumePersistedJobs() {
        for (const type of ['profiles', 'banned']) {
            const j = vxJobs[type];
            if (j.active) continue;
            let saved = null;
            try {
                const raw = localStorage.getItem(VX_JOB_KEYS[type]);
                if (raw) saved = JSON.parse(raw);
            } catch (_) {
                console.warn('[Roketatar] fetch/parse hatası:', _);
            }
            if (!saved || !saved.active || !Array.isArray(saved.items)) {
                vxJobClearStorage(type);
                continue;
            }
            j.page = Number(saved.page) || 0;
            j.totalPages = Math.max(1, Number(saved.totalPages) || 1);
            j.items = vxJobHydrateItems(saved.items);
            j.progress = saved.progress || null;
            j.done = false;
            vxJobRun(type);
        }
    }

    // ---------- Son Profiller (çevrimiçi üyeler, sayfalı, detaylı) ----------
    const vxProfiles = { page: 0, totalPages: 1, items: [], loading: false, loaded: false };

    async function vxFetchOnlineMembers(pageNo, force = false, noCache = false) {
        const url = pageNo <= 1 ? '/online/?type=member' : '/online/?type=member&page=' + pageNo;
        const doc = await vxFetchHtml(url, force, noCache ? { cache: false } : undefined);
        const rows = [...doc.querySelectorAll('.p-body-main .block-row')];
        const items = rows
            .map((row) => {
                const ua = row.querySelector('.username');
                if (!ua) return null;
                const name = vxUsernameText(ua);
                const href = ua.getAttribute('href') || '';
                if (!name) return null;
                const role = vxUsernameRole(ua);
                const titleText = vxClean(row.querySelector('.userTitle')?.textContent || '');
                const minorLis = [...row.querySelectorAll('.contentRow-minor li')];
                let activityText = '';
                let activityHref = '';
                for (const li of minorLis) {
                    if (li.querySelector('time')) continue;
                    const t = vxClean(li.textContent);
                    if (!t) continue;
                    activityText = t;
                    const a = li.querySelector('a');
                    if (a) activityHref = a.getAttribute('href') || '';
                    break;
                }
                const timeEl = row.querySelector('time');
                return {
                    name,
                    href,
                    role,
                    titleText,
                    activityText,
                    activityHref,
                    avatarHtml: vxAvatarHtml(row, name),
                    timeText: timeEl ? vxClean(timeEl.textContent) : '',
                    timeTitle: timeEl?.getAttribute('title') || ''
                };
            })
            .filter(Boolean);

        let totalPages = 1;
        for (const a of doc.querySelectorAll('.pageNav a[href*="page="]')) {
            const m = (a.getAttribute('href') || '').match(/page=(\d+)/);
            if (m) totalPages = Math.max(totalPages, Number(m[1]));
        }
        if (totalPages === 1) {
            const last = doc.querySelector('.pageNav-page--last, .pageNav .pageNav-page:last-child');
            const m = vxClean(last?.textContent).match(/^\d+$/);
            if (m) totalPages = Math.max(totalPages, Number(m[0]));
        }
        return { items, totalPages };
    }

    function vxRenderProfiles(body) {
        if (!body) return;
        const items = vxProfiles.items;
        const rowsHtml = items
            .map(
                (it) => `
            <div class="vx-detail-row vx-profile-row">
                <a class="vx-avatar" href="${vxEsc(it.href)}">${it.avatarHtml}</a>
                <div class="vx-row-main">
                    <div class="vx-row-top">
                        <a class="vx-row-name" href="${vxEsc(it.href)}">${vxEsc(it.name)}</a>
                        ${it.role ? `<span class="vx-role ${it.role.cls}">${vxEsc(it.role.label)}</span>` : ''}
                    </div>
                    ${it.titleText && it.titleText !== it.name ? `<div class="vx-row-title">${vxEsc(it.titleText)}</div>` : ''}
                    ${it.activityText ? `<div class="vx-row-activity">${it.activityHref ? `<a href="${vxEsc(it.activityHref)}">${vxEsc(it.activityText)}</a>` : vxEsc(it.activityText)}</div>` : ''}
                    ${it.timeText ? `<div class="vx-row-meta"${it.timeTitle ? ` title="${vxEsc(it.timeTitle)}"` : ''}>${vxEsc(it.timeText)}</div>` : ''}
                </div>
            </div>`
            )
            .join('');
        const hasMore = vxProfiles.page < vxProfiles.totalPages;
        let controls = '';
        if (vxProfiles.loadingAll) {
            const info = vxProfiles.allProgress || {};
            const wait = info.waitingMs ? ` · ${Math.ceil(info.waitingMs / 1000)} sn bekleniyor…` : '';
            controls =
                `<div class="vx-more-btn vx-all-status" data-vx-all-status>Tümü yükleniyor… (${info.page || vxProfiles.page}/${info.totalPages || vxProfiles.totalPages})${wait}</div>` +
                `<button type="button" class="vx-more-btn" data-vx-cancel="profiles">Durdur</button>`;
        } else if (hasMore) {
            controls =
                `<button type="button" class="vx-more-btn" data-vx-more="profiles"${vxProfiles.loading ? ' disabled' : ''}>${vxProfiles.loading ? 'Yükleniyor…' : `Daha fazla yükle (${vxProfiles.page + 1}/${vxProfiles.totalPages})`}</button>` +
                `<button type="button" class="vx-more-btn vx-more-all" data-vx-all="profiles">Tümünü Yükle (${vxProfiles.totalPages - vxProfiles.page} sayfa)</button>`;
        }
        body.innerHTML =
            (items.length
                ? vxDetailSummary(`<span><b>${items.length}</b> çevrimiçi profil gösteriliyor</span><span>Sayfa ${vxProfiles.page}/${vxProfiles.totalPages}</span>`) +
                  `<div class="vx-detail-list">${rowsHtml}</div>` +
                  controls
                : `<div class="vx-detail-empty">Şu anda çevrimiçi üye görünmüyor.</div>`) + vxDetailFooter(`${items.length} kayıt`, '/online/?type=member', 'Tüm çevrimiçi üyeler');
        body.querySelector('[data-vx-more="profiles"]')?.addEventListener('click', () => vxLoadProfiles(false));
        body.querySelector('[data-vx-all="profiles"]')?.addEventListener('click', () => vxLoadAllProfiles(body));
        body.querySelector('[data-vx-cancel="profiles"]')?.addEventListener('click', () => {
            vxJobCancel('profiles');
            const st = body.querySelector('[data-vx-all-status]');
            if (st) st.textContent = 'Durduruluyor…';
        });
    }

    function vxProfilesEnsureJobSub() {
        if (vxProfiles._jobSub) return;
        vxProfiles._jobSub = vxJobSubscribe('profiles', (j) => {
            const b = document.querySelector('[data-vx-widget="vx-profiles"] .vx-detail-body');
            if (j.active) {
                const wasLoading = vxProfiles.loadingAll;
                vxProfiles.loadingAll = true;
                vxProfiles.allProgress = j.progress || null;
                vxProfiles.items = j.items;
                vxProfiles.page = j.page || vxProfiles.page;
                vxProfiles.totalPages = j.totalPages || vxProfiles.totalPages;
                if (!b) return;
                const st = b.querySelector('[data-vx-all-status]');
                if (!wasLoading || !st) vxRenderProfiles(b);
                else {
                    const info = j.progress || { page: j.page, totalPages: j.totalPages };
                    const wait = info.waitingMs ? ` · ${Math.ceil(info.waitingMs / 1000)} sn bekleniyor…` : '';
                    st.textContent = `Tümü yükleniyor… (${info.page || j.page}/${info.totalPages || j.totalPages})${wait}`;
                }
                return;
            }
            vxProfiles.items = j.items;
            vxProfiles.page = j.page || 0;
            vxProfiles.totalPages = j.totalPages || 1;
            vxProfiles.loadingAll = false;
            vxProfiles.allProgress = null;
            if (b) vxRenderProfiles(b);
        });
    }

    function vxProfilesJobAdopt(body) {
        vxProfilesEnsureJobSub();
        const job = vxJobs.profiles;
        vxProfiles.items = job.items;
        vxProfiles.page = job.page || 0;
        vxProfiles.totalPages = job.totalPages || 1;
        vxProfiles.loadingAll = job.active;
        vxProfiles.allProgress = job.progress || null;
        vxRenderProfiles(body);
    }

    async function vxLoadAllProfiles(body) {
        const job = vxJobs.profiles;
        if (!body || job.active) return;
        if (!job.done && (job.page < vxProfiles.page || job.items.length < vxProfiles.items.length)) {
            job.items = vxProfiles.items.slice();
            job.page = vxProfiles.page;
            job.totalPages = vxProfiles.totalPages;
        }
        vxProfilesJobAdopt(body);
        vxJobRun('profiles');
    }

    async function vxLoadProfiles(force = false, reset = false) {
        const body = document.querySelector('[data-vx-widget="vx-profiles"] .vx-detail-body');
        if (!body) return;
        vxProfilesEnsureJobSub();
        const job = vxJobs.profiles;
        if (reset) {
            if (job.active) {
                vxProfilesJobAdopt(body);
                return;
            }
            vxJobReset('profiles');
        } else if (job.active || job.done) {
            vxProfilesJobAdopt(body);
            return;
        }
        if (vxProfiles.loading || job.active) return;
        vxProfiles.loading = true;
        if (!vxProfiles.items.length) body.innerHTML = `<div class="vx-detail-loading"><span class="vx-spinner"></span>Profiller yükleniyor…</div>`;
        else vxRenderProfiles(body);
        try {
            const page = vxProfiles.page + 1;
            const data = await vxFetchOnlineMembers(page, force);
            vxProfiles.totalPages = data.totalPages;
            vxProfiles.page = page;
            const seen = new Set(vxProfiles.items.map((x) => (x.href || x.name).toLowerCase()));
            for (const it of data.items) {
                const key = (it.href || it.name).toLowerCase();
                if (seen.has(key)) continue;
                seen.add(key);
                vxProfiles.items.push(it);
            }
            vxProfiles.loaded = true;
        } catch (err) {
            vxProfiles.loading = false;
            vxRenderDetailError(body, 'Profiller yüklenemedi.', () => vxLoadProfiles(true, true));
            return;
        }
        vxProfiles.loading = false;
        vxRenderProfiles(body);
    }

    // ---------- Yetkililer (tam kadro + canlı çevrimiçi durumu) ----------
    const vxStaffActivityCache = new Map();

    function vxParseProfileActivity(doc) {
        if (!doc) return null;
        const dts = [...doc.querySelectorAll('dt')].filter((dt) => /son görülme/i.test(vxClean(dt.textContent)));
        for (const dt of dts) {
            const dd = dt.nextElementSibling;
            if (!dd) continue;
            const timeEl = dd.querySelector('time');
            const lastSeen = timeEl ? vxClean(timeEl.textContent) : '';
            const lastSeenTitle = timeEl?.getAttribute('title') || '';
            const topicLink = dd.querySelector('a[href*="/konu/"]');
            if (topicLink) {
                const title = vxClean(topicLink.textContent);
                const href = topicLink.getAttribute('href') || '';
                if (title)
                    return {
                        activityLabel: 'Görüntülenen konu',
                        activityText: title,
                        activityHref: href,
                        lastSeen,
                        lastSeenTitle
                    };
            }
            const clone = dd.cloneNode(true);
            clone.querySelectorAll('time').forEach((n) => n.remove());
            const rest = vxClean(clone.textContent)
                .replace(/^[·\s]+/, '')
                .replace(/\s*·\s*$/, '');
            if (rest || lastSeen)
                return {
                    activityLabel: rest || '',
                    activityText: '',
                    activityHref: '',
                    lastSeen,
                    lastSeenTitle
                };
        }
        return null;
    }

    async function vxGetStaffActivity(href) {
        if (!href) return null;
        const key = String(href).toLowerCase();
        const hit = vxStaffActivityCache.get(key);
        if (hit && Date.now() - hit.t < 60000) return hit.data;
        try {
            const doc = await vxFetchHtml(href, false);
            const data = vxParseProfileActivity(doc);
            vxStaffActivityCache.set(key, { t: Date.now(), data });
            while (vxStaffActivityCache.size > 40) {
                const oldest = vxStaffActivityCache.keys().next().value;
                if (oldest === undefined) break;
                vxStaffActivityCache.delete(oldest);
            }
            return data;
        } catch (_) {
            return null;
        }
    }

    async function vxFetchStaffActivities(online) {
        const map = new Map();
        const list = (online || []).filter((x) => x && x.href);
        const CONC = 3;
        for (let i = 0; i < list.length; i += CONC) {
            const chunk = list.slice(i, i + CONC);
            const acts = await Promise.all(chunk.map((info) => vxGetStaffActivity(info.href)));
            chunk.forEach((info, j) => {
                const act = acts[j];
                if (!act) return;
                map.set(String(info.href || '').toLowerCase(), act);
                map.set(String(info.name || '').toLowerCase(), act);
            });
            if (i + CONC < list.length) await vxSleep(120);
        }
        return map;
    }

    async function vxEnrichStaffActivities(items, online) {
        if (!items || !items.length) return false;
        const acts = await vxFetchStaffActivities(online);
        if (!acts || !acts.size) return false;
        let changed = false;
        for (const it of items) {
            const act = acts.get(String(it.href || '').toLowerCase()) || acts.get(String(it.name || '').toLowerCase());
            if (!act) continue;
            it.activityLabel = act.activityLabel;
            it.activityText = act.activityText;
            it.activityHref = act.activityHref;
            it.lastSeen = act.lastSeen;
            it.lastSeenTitle = act.lastSeenTitle;
            changed = true;
        }
        return changed;
    }

    function vxStaffActivityHtml(it) {
        if (!it || (!it.activityText && !it.activityLabel && !it.lastSeen)) return '';
        if (it.activityHref) {
            return `<div class="vx-staff-activity"><span class="vx-activity-label">${vxEsc(it.activityLabel || 'Görüntülenen konu')}:</span> <a href="${vxEsc(it.activityHref)}">${vxEsc(it.activityText)}</a>${it.lastSeen ? ` <span class="vx-activity-seen" title="${vxEsc(it.lastSeenTitle || it.lastSeen)}">· ${vxEsc(it.lastSeen)}</span>` : ''}</div>`;
        }
        if (it.activityLabel) {
            return `<div class="vx-staff-activity"><span class="vx-activity-label">${vxEsc(it.activityLabel)}</span>${it.lastSeen ? ` <span class="vx-activity-seen" title="${vxEsc(it.lastSeenTitle || it.lastSeen)}">· ${vxEsc(it.lastSeen)}</span>` : ''}</div>`;
        }
        return `<div class="vx-staff-activity"><span class="vx-activity-label">Son görülme:</span> <span class="vx-activity-seen" title="${vxEsc(it.lastSeenTitle || it.lastSeen)}">${vxEsc(it.lastSeen)}</span></div>`;
    }

    function vxParseStaffRows(doc) {
        const rowsEls = [...doc.querySelectorAll('.p-body-main .block .block-row, .p-body-main .block-row')].filter((r) =>
            r.querySelector('.username span.username--staff, .username span.username--moderator, .username span.username--admin, .username span[class*="username--staff"]')
        );
        const seen = new Set();
        const out = [];
        for (const row of rowsEls) {
            const ua = row.querySelector('.username');
            if (!ua) continue;
            const name = vxUsernameText(ua);
            const href = ua.getAttribute('href') || '';
            const key = (href || name).toLowerCase();
            if (!name || seen.has(key)) continue;
            seen.add(key);
            const role = vxUsernameRole(ua) || { label: 'Yetkili', cls: 'vx-role-staff' };
            const rank = vxStaffRank(ua);
            const badgeTitle = vxClean(ua.querySelector('svg title, i title')?.textContent || '');
            const titleText = badgeTitle ? vxClean(badgeTitle.replace(new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*'), '')) : '';
            const minor = vxClean(row.querySelector('.contentRow-minor')?.textContent || '');
            const metric = (label) => {
                const m = minor.match(new RegExp(label + '\\s*([\\d.,]+\\s*[KkMm]?)'));
                return m ? m[1].replace(/\s+/g, '').trim() : '';
            };
            const locMatch = minor.match(/Konum\s+(.+?)(?=\s+(?:Mesajlar|Çözümler|Beğeniler|Puanlar)|$)/i);
            out.push({
                name,
                href,
                role,
                rank,
                titleText,
                messages: metric('Mesajlar'),
                solutions: metric('Çözümler'),
                likes: metric('Beğeniler'),
                points: metric('Puanlar'),
                loc: locMatch ? vxClean(locMatch[1]) : '',
                avatarHtml: vxAvatarHtml(row, name),
                online: false
            });
        }
        return out;
    }

    function vxRenderStaff(body, items) {
        if (!body || !items) return;
        const onlineCount = items.filter((x) => x.online).length;
        const sorted = [...items].sort((a, b) => {
            if (a.online !== b.online) return a.online ? -1 : 1;
            if (a.role.label !== b.role.label) return a.role.label === 'Admin' ? -1 : 1;
            return a.name.localeCompare(b.name, 'tr');
        });
        const rowsHtml = sorted.map((it) => vxStaffFeedRow(it)).join('');
        body.innerHTML =
            vxDetailSummary(`<span><b>${items.length}</b> yetkili</span><span><b>${onlineCount}</b> çevrimiçi</span>`) +
            `<div class="vx-detail-list vx-act-feed">${rowsHtml}</div>` +
            vxDetailFooter(`${items.length} yetkili`, '/members/?key=staff_members', 'Yönetim kadrosu');
    }

    function vxUpdateStaffOnline(onlineList) {
        if (!vxStaffData) return;
        const set = new Set((onlineList || []).map((x) => x.name.toLowerCase()));
        let changed = false;
        for (const it of vxStaffData) {
            const next = set.has(it.name.toLowerCase());
            if (it.online !== next) {
                it.online = next;
                changed = true;
            }
        }
        if (changed) {
            const body = document.querySelector('[data-vx-widget="vx-staff"] .vx-detail-body');
            if (body) vxRenderStaff(body, vxStaffData);
            vxEnrichStaffActivities(vxStaffData, onlineList).then((actChanged) => {
                if (!actChanged) return;
                const b = document.querySelector('[data-vx-widget="vx-staff"] .vx-detail-body');
                if (b) vxRenderStaff(b, vxStaffData);
            });
        }
    }

    async function vxLoadStaff(force = false) {
        const body = document.querySelector('[data-vx-widget="vx-staff"] .vx-detail-body');
        if (!body) return;
        body.innerHTML = `<div class="vx-detail-loading"><span class="vx-spinner"></span>Yetkililer yükleniyor…</div>`;
        try {
            const staffDoc = await vxFetchHtml('/members/?key=staff_members', force);
            await vxSleep(140);
            const homeDoc = await vxFetchHtml('/', force);
            const items = vxParseStaffRows(staffDoc);
            if (!items.length) throw new Error('Kadro bulunamadı');
            const online = vxParseOnlineStaff(homeDoc);
            const onlineSet = new Set(online ? online.map((x) => x.name.toLowerCase()) : []);
            for (const it of items) it.online = onlineSet.has(it.name.toLowerCase());
            vxSetPanelBadge('staff', String(items.length), `${items.length} yetkili`);
            const forumPairs = vxParseForumStatsDoc(homeDoc);
            const bannedStat = forumPairs.find((x) => /yasak/i.test(x.label));
            if (bannedStat) vxSetPanelBadge('banned', bannedStat.value, `${bannedStat.value} yasaklı`);
            vxStaffData = items;
            vxRenderStaff(body, items);
            vxEnrichStaffActivities(items, online).then((changed) => {
                if (!changed) return;
                const b = document.querySelector('[data-vx-widget="vx-staff"] .vx-detail-body');
                if (b) vxRenderStaff(b, items);
            });
        } catch (err) {
            vxRenderDetailError(body, 'Yetkililer yüklenemedi.', () => vxLoadStaff(true));
        }
    }

    // ---------- Yasaklılar (detaylı, sayfalı) ----------
    const vxBanned = { page: 0, totalPages: 1, rows: [], shown: 0, loading: false };

    async function vxFetchBannedPage(pageNo, force = false, noCache = false) {
        const url = pageNo <= 1 ? '/banned-users-list/' : '/banned-users-list/?page=' + pageNo;
        const doc = await vxFetchHtml(url, force, noCache ? { cache: false } : undefined);
        const rows = [...doc.querySelectorAll('.p-body-main tr.dataList-row')]
            .filter((tr) => !tr.classList.contains('dataList-row--header'))
            .map((tr) => {
                const tds = [...tr.querySelectorAll('td')];
                if (tds.length < 5) return null;
                const ua = tds[0].querySelector('.username');
                const name = ua ? vxUsernameText(ua) : vxClean(tds[0].textContent);
                const href = ua?.getAttribute('href') || tds[0].querySelector('a[href*="/members/"]')?.getAttribute('href') || '';
                const bannerEl = tds[3].querySelector('.username') || tds[3].querySelector('a');
                const banner = bannerEl ? vxUsernameText(bannerEl) : vxClean(tds[3].textContent);
                const bannerHref = bannerEl?.getAttribute('href') || '';
                return {
                    name,
                    href,
                    avatarHtml: vxAvatarHtml(tr, name),
                    start: vxClean(tds[1].textContent),
                    end: vxClean(tds[2].textContent),
                    banner,
                    bannerHref,
                    reason: vxClean(tds[4].textContent)
                };
            })
            .filter(Boolean);
        let totalPages = 1;
        for (const a of doc.querySelectorAll('.pageNav a[href*="page="]')) {
            const m = (a.getAttribute('href') || '').match(/page=(\d+)/);
            if (m) totalPages = Math.max(totalPages, Number(m[1]));
        }
        return { rows, totalPages };
    }

    function vxBannedRowHtml(it) {
        const href = vxEsc(it.href || '#');
        const avatar = it.avatarHtml || `<span class="vx-avatar-fallback">${vxEsc((it.name || '?').trim().charAt(0).toUpperCase())}</span>`;
        const permanent = /süresiz|kalıcı|permanent|never/i.test(String(it.end || ''));
        const reason = it.reason ? `<div class="vx-ban-reason">${vxEsc(it.reason)}</div>` : '';
        const actor = it.banner
            ? `<div class="vx-ban-actor"><span class="vx-ban-actor-k">Yasaklayan</span>${
                  it.bannerHref ? `<a href="${vxEsc(it.bannerHref)}">${vxEsc(it.banner)}</a>` : `<b>${vxEsc(it.banner)}</b>`
              }</div>`
            : '';
        return `<article class="vx-ban-card${permanent ? ' is-permanent' : ''}">
            <div class="vx-ban-head">
                <a class="vx-ban-avatar" href="${href}" tabindex="-1" aria-hidden="true">${avatar}</a>
                <div class="vx-ban-id">
                    <a class="vx-ban-name" href="${href}">${vxEsc(it.name)}</a>
                    <span class="vx-ban-flag"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>YASAKLI</span>
                </div>
            </div>
            <div class="vx-ban-track">
                <div class="vx-ban-stop"><i></i><small>Başlangıç</small><b>${vxEsc(it.start || '-')}</b></div>
                <span class="vx-ban-rail"></span>
                <div class="vx-ban-stop vx-ban-stop--end"><i></i><small>Bitiş</small><b>${vxEsc(it.end || '-')}</b></div>
            </div>
            ${reason}
            ${actor}
        </article>`;
    }

    function vxRenderBanned(body) {
        if (!body) return;
        const rows = vxBanned.rows;
        const rowsHtml = rows.map((it) => vxBannedRowHtml(it)).join('');
        const canPage = vxBanned.page < vxBanned.totalPages;
        let controls = '';
        if (vxBanned.loadingAll) {
            const info = vxBanned.allProgress || {};
            const wait = info.waitingMs ? ` · ${Math.ceil(info.waitingMs / 1000)} sn bekleniyor…` : '';
            controls =
                `<div class="vx-more-btn vx-all-status" data-vx-all-status>Tüm sayfalar yükleniyor… (${info.page || vxBanned.page}/${info.totalPages || vxBanned.totalPages})${wait}</div>` +
                `<button type="button" class="vx-more-btn" data-vx-cancel="banned">Durdur</button>`;
        } else if (canPage) {
            controls = `<button type="button" class="vx-more-btn vx-more-all" data-vx-all="banned">Tüm sayfaları yükle (${vxBanned.totalPages - vxBanned.page} sayfa kaldı)</button>`;
        }
        body.innerHTML =
            vxDetailSummary(`<span><b>${rows.length}</b> yasak gösteriliyor</span><span>Sayfa ${vxBanned.page}/${vxBanned.totalPages}</span>`) +
            (rows.length ? `<div class="vx-detail-list vx-ban-list">${rowsHtml}</div>` : `<div class="vx-detail-empty">Yasaklı kayıt bulunamadı.</div>`) +
            controls +
            vxDetailFooter(`${rows.length} kayıt`, '/banned-users-list/', 'Tüm yasaklılar');
        body.querySelector('[data-vx-all="banned"]')?.addEventListener('click', () => vxLoadAllBanned(body));
        body.querySelector('[data-vx-cancel="banned"]')?.addEventListener('click', () => {
            vxJobCancel('banned');
            const st = body.querySelector('[data-vx-all-status]');
            if (st) st.textContent = 'Durduruluyor…';
        });
    }

    function vxBannedEnsureJobSub() {
        if (vxBanned._jobSub) return;
        vxBanned._jobSub = vxJobSubscribe('banned', (j) => {
            const b = document.querySelector('[data-vx-widget="vx-banned"] .vx-detail-body');
            if (j.active) {
                const wasLoading = vxBanned.loadingAll;
                vxBanned.loadingAll = true;
                vxBanned.allProgress = j.progress || null;
                vxBanned.rows = j.items;
                vxBanned.page = j.page || vxBanned.page;
                vxBanned.totalPages = j.totalPages || vxBanned.totalPages;
                if (!b) return;
                const st = b.querySelector('[data-vx-all-status]');
                if (!wasLoading || !st) vxRenderBanned(b);
                else {
                    const info = j.progress || { page: j.page, totalPages: j.totalPages };
                    const wait = info.waitingMs ? ` · ${Math.ceil(info.waitingMs / 1000)} sn bekleniyor…` : '';
                    st.textContent = `Tüm sayfalar yükleniyor… (${info.page || j.page}/${info.totalPages || j.totalPages})${wait}`;
                }
                return;
            }
            vxBanned.rows = j.items;
            vxBanned.page = j.page || 0;
            vxBanned.totalPages = j.totalPages || 1;
            vxBanned.loadingAll = false;
            vxBanned.allProgress = null;
            if (b) vxRenderBanned(b);
        });
    }

    function vxBannedJobAdopt(body) {
        vxBannedEnsureJobSub();
        const job = vxJobs.banned;
        vxBanned.rows = job.items;
        vxBanned.page = job.page || 0;
        vxBanned.totalPages = job.totalPages || 1;
        vxBanned.loadingAll = job.active;
        vxBanned.allProgress = job.progress || null;
        vxRenderBanned(body);
    }

    async function vxLoadBanned(force = false, reset = false) {
        const body = document.querySelector('[data-vx-widget="vx-banned"] .vx-detail-body');
        if (!body) return;
        vxBannedEnsureJobSub();
        const job = vxJobs.banned;
        if (reset) {
            if (job.active) {
                vxBannedJobAdopt(body);
                return;
            }
            vxJobReset('banned');
        } else if (job.active || job.done) {
            vxBannedJobAdopt(body);
            return;
        }
        if (vxBanned.loading || job.active) return;
        vxBanned.loading = true;
        vxBanned.loadingAll = false;
        body.innerHTML = `<div class="vx-detail-loading"><span class="vx-spinner"></span>Yasaklılar yükleniyor…</div>`;
        try {
            const data = await vxFetchBannedPage(1, force);
            vxBanned.page = 1;
            vxBanned.totalPages = data.totalPages;
            vxBanned.rows = data.rows;
        } catch (err) {
            vxBanned.loading = false;
            vxRenderDetailError(body, 'Yasaklılar yüklenemedi.', () => vxLoadBanned(true, true));
            return;
        }
        vxBanned.loading = false;
        vxRenderBanned(body);
    }

    async function vxLoadAllBanned(body) {
        const job = vxJobs.banned;
        if (!body || job.active) return;
        if (!job.done && (job.page < vxBanned.page || job.items.length < vxBanned.rows.length)) {
            job.items = vxBanned.rows.slice();
            job.page = vxBanned.page;
            job.totalPages = vxBanned.totalPages;
        }
        if (job.page >= job.totalPages) return;
        vxBannedJobAdopt(body);
        vxJobRun('banned');
    }

    // ---------- Ticaretler (detaylı geri bildirim akışı) ----------
    async function vxFetchTrades(force = false) {
        const doc = await vxFetchHtml('/feedback/', force);
        const blocks = [...doc.querySelectorAll('.block')];
        const block =
            blocks.find((b) => /En Son Yapılan Ticaretler/i.test(vxClean(b.querySelector('.block-minorHeader, .block-header, .block-tabHeader')?.textContent || ''))) ||
            blocks.find((b) => /Kime:/.test(vxClean(b.textContent)));
        if (!block) throw new Error('Ticaret bloğu bulunamadı');
        const rows = [...block.querySelectorAll('.block-row')]
            .map((row) => {
                const titleA = row.querySelector('.contentRow-title a[href*="/feedback/feedback/"]') || row.querySelector('.contentRow-title a');
                if (!titleA) return null;
                const comment = vxClean(titleA.textContent);
                const feedbackHref = titleA.getAttribute('href') || '';
                const html = titleA.innerHTML || '';
                const positive = !/thumbs-down|fa-thumbs-down/i.test(html);
                const threadA = row.querySelector('.contentRow-title a[target="_blank"]') || [...row.querySelectorAll('.contentRow-title a')].find((a) => a !== titleA);
                const snippet = row.querySelector('.contentRow-snippet');
                const links = snippet ? [...snippet.querySelectorAll('a')].map((a) => ({ text: vxClean(a.textContent), href: a.getAttribute('href') || '' })) : [];
                const snippetText = snippet ? vxClean(snippet.textContent) : '';
                const m = snippetText.match(/Kime:\s*(.*?)\s*-\s*Gönderen:\s*(.*)$/i);
                const buyer = m ? m[1].trim().replace(/\s+/g, ' ') : links[0]?.text || '';
                const seller = m ? m[2].trim().replace(/\s+/g, ' ') : links[1]?.text || '';
                const timeEl = row.querySelector('time');
                return {
                    comment,
                    feedbackHref,
                    positive,
                    buyer,
                    seller,
                    buyerHref: links[0]?.href || '',
                    sellerHref: links[1]?.href || '',
                    threadHref: threadA?.getAttribute('href') || '',
                    timeText: timeEl ? vxClean(timeEl.textContent) : '',
                    timeTitle: timeEl?.getAttribute('title') || ''
                };
            })
            .filter(Boolean);
        return rows;
    }

    function vxRenderTrades(body, rows) {
        if (!body) return;
        const rowsHtml = rows
            .map(
                (it) => `
            <div class="vx-detail-row vx-trade-row">
                <div class="vx-trade-head">
                    <span class="vx-trade-rating ${it.positive ? 'is-pos' : 'is-neg'}">${it.positive ? '👍' : '👎'}</span>
                    <a class="vx-trade-comment" href="${vxEsc(it.feedbackHref)}">${vxEsc(it.comment)}</a>
                </div>
                <div class="vx-trade-people">
                    ${it.buyer ? `<span class="vx-trade-party"><em>Kime:</em> ${it.buyerHref ? `<a href="${vxEsc(it.buyerHref)}">${vxEsc(it.buyer)}</a>` : vxEsc(it.buyer)}</span>` : ''}
                    ${it.seller ? `<span class="vx-trade-party"><em>Gönderen:</em> ${it.sellerHref ? `<a href="${vxEsc(it.sellerHref)}">${vxEsc(it.seller)}</a>` : vxEsc(it.seller)}</span>` : ''}
                </div>
                <div class="vx-trade-meta">
                    ${it.timeText ? `<span class="vx-trade-time"${it.timeTitle ? ` title="${vxEsc(it.timeTitle)}"` : ''}>${vxEsc(it.timeText)}</span>` : ''}
                    ${it.threadHref ? `<a class="vx-trade-thread" href="${vxEsc(it.threadHref)}" target="_blank" rel="noopener">Ticaret konusu →</a>` : ''}
                </div>
            </div>`
            )
            .join('');
        body.innerHTML =
            vxDetailSummary(`<span><b>${rows.length}</b> ticaret</span><span>Tüm kayıtlar</span>`) +
            (rows.length ? `<div class="vx-detail-list">${rowsHtml}</div>` : `<div class="vx-detail-empty">Son ticaret bulunamadı.</div>`) +
            vxDetailFooter(`${rows.length} kayıt`, '/feedback/', 'Ticaret istatistikleri');
    }

    async function vxLoadTrades(force = false) {
        const body = document.querySelector('[data-vx-widget="vx-trades"] .vx-detail-body');
        if (!body) return;
        body.innerHTML = `<div class="vx-detail-loading"><span class="vx-spinner"></span>Ticaretler yükleniyor…</div>`;
        try {
            const rows = await vxFetchTrades(force);
            vxSetPanelBadge('trades', String(rows.length), `${rows.length} ticaret`);
            vxRenderTrades(body, rows);
        } catch (err) {
            vxRenderDetailError(body, 'Ticaretler yüklenemedi.', () => vxLoadTrades(true));
        }
    }

    // ---------- Son Mesajlar / Yeni Konular (structItem detay) ----------
    const vxNewPosts = { items: [], visible: 5 };
    const vxNewThreads = { items: [], visible: 5 };
    const vxTopTraders = { items: [], visible: 5 };
    const vxMostMessages = { items: [], visible: 5 };
    const vxHighReactions = { items: [], visible: 5 };

    function vxParseStructItems(doc) {
        return [...doc.querySelectorAll('.structItem')]
            .map((it) => {
                const titleA = it.querySelector('.structItem-title a[href*="/konu/"], .structItem-title a');
                if (!titleA) return null;
                const title = vxClean(titleA.textContent);
                if (!title) return null;
                const href = titleA.getAttribute('href') || '';
                const label = vxClean(it.querySelector('.structItem-title .label')?.textContent || '');
                const authorA = it.querySelector('.structItem-minor .username');
                const author = vxUsernameText(authorA);
                const authorHref = authorA?.getAttribute('href') || '';
                const authorAvatarImg = it.querySelector('.avatar img');
                const authorAvatar = authorAvatarImg ? vxAbs(authorAvatarImg.getAttribute('src') || '') : '';
                const startTimeEl = it.querySelector('.structItem-startDate time');
                const catA = [...it.querySelectorAll('.structItem-minor .structItem-parts li a')].find((a) => /\/kategori\//.test(a.getAttribute('href') || ''));
                const category = catA ? vxClean(catA.textContent) : '';
                const categoryHref = catA?.getAttribute('href') || '';
                const meta = {};
                it.querySelectorAll('.structItem-cell--meta dl.pairs').forEach((dl) => {
                    const dt = vxClean(dl.querySelector('dt')?.textContent);
                    const dd = vxClean(dl.querySelector('dd')?.textContent);
                    if (dt && dd) meta[dt] = dd;
                });
                const latestCell = it.querySelector('.structItem-cell--latest');
                const latestA = latestCell?.querySelector('.username');
                const latestAuthor = vxUsernameText(latestA);
                const latestHref = latestA?.getAttribute('href') || '';
                const latestTimeEl = latestCell?.querySelector('time');
                const viewers = vxClean(it.querySelector('.sv-user-activity--viewer-count')?.textContent || '').replace(/^\(|\)$/g, '');
                return {
                    title,
                    href,
                    label,
                    category,
                    categoryHref,
                    author,
                    authorHref,
                    authorAvatar,
                    startText: startTimeEl ? vxClean(startTimeEl.textContent) : '',
                    startTitle: startTimeEl?.getAttribute('title') || '',
                    startStamp: startTimeEl?.getAttribute('data-timestamp') || startTimeEl?.getAttribute('datetime') || '',
                    meta,
                    latestAuthor,
                    latestHref,
                    latestText: latestTimeEl ? vxClean(latestTimeEl.textContent) : '',
                    latestTitle: latestTimeEl?.getAttribute('title') || '',
                    latestStamp: latestTimeEl?.getAttribute('data-timestamp') || latestTimeEl?.getAttribute('datetime') || '',
                    viewers,
                    avatarHtml: vxAvatarHtml(it, author || title)
                };
            })
            .filter(Boolean);
    }

    function vxRenderStructList(widget, state, cfg) {
        const body = document.querySelector(`[data-vx-widget="${widget}"] .vx-detail-body`);
        if (!body) return;
        const rowsHtml = state.items
            .map((it) => {
                const metrics = Object.entries(it.meta)
                    .map(([k, v]) => `<span class="vx-metric"><b>${vxEsc(v)}</b><span>${vxEsc(k)}</span></span>`)
                    .join('');
                return `
            <div class="vx-detail-row vx-struct-row">
                <a class="vx-avatar" href="${vxEsc(it.authorHref || '#')}">${it.avatarHtml}</a>
                <div class="vx-row-main">
                    <div class="vx-row-top">
                        <a class="vx-row-name vx-struct-title" href="${vxEsc(it.href)}">${vxEsc(it.title)}</a>
                    </div>
                    <div class="vx-struct-tags">
                        ${it.label ? `<span class="vx-role vx-role-label">${vxEsc(it.label)}</span>` : ''}
                        ${it.category ? `<a class="vx-cat-link" href="${vxEsc(it.categoryHref)}">${vxEsc(it.category)}</a>` : ''}
                        ${it.viewers ? `<span class="vx-viewer-pill">${vxEsc(it.viewers)}</span>` : ''}
                    </div>
                    ${it.author || it.startText ? `<div class="vx-row-meta">${it.author ? `<a href="${vxEsc(it.authorHref || '#')}">${vxEsc(it.author)}</a>` : ''}${it.author && it.startText ? ' · ' : ''}${it.startText ? `<span${it.startTitle ? ` title="${vxEsc(it.startTitle)}"` : ''}>${vxEsc(it.startText)}</span>` : ''}</div>` : ''}
                    ${metrics ? `<div class="vx-metrics">${metrics}</div>` : ''}
                    ${it.latestAuthor || it.latestText ? `<div class="vx-row-meta vx-struct-latest">Son: ${it.latestAuthor ? `<a href="${vxEsc(it.latestHref || '#')}">${vxEsc(it.latestAuthor)}</a>` : ''}${it.latestText ? ` · <span${it.latestTitle ? ` title="${vxEsc(it.latestTitle)}"` : ''}>${vxEsc(it.latestText)}</span>` : ''}</div>` : ''}
                </div>
            </div>`;
            })
            .join('');
        body.innerHTML =
            vxDetailSummary(`<span><b>${state.items.length}</b> ${vxEsc(cfg.unit || 'konu')}</span><span>${vxEsc(cfg.subtitle || '')}</span>`) +
            (state.items.length ? `<div class="vx-detail-list">${rowsHtml}</div>` : `<div class="vx-detail-empty">Kayıt bulunamadı.</div>`) +
            vxDetailFooter(`${state.items.length} kayıt`, cfg.href, cfg.footer);
    }

    async function vxLoadStructBlock(widget, state, url, force, cfg) {
        const body = document.querySelector(`[data-vx-widget="${widget}"] .vx-detail-body`);
        if (!body) return;
        body.innerHTML = `<div class="vx-detail-loading"><span class="vx-spinner"></span>${vxEsc(cfg.title)} yükleniyor…</div>`;
        try {
            const doc = await vxFetchHtml(url, force);
            const items = vxParseStructItems(doc);
            if (!items.length) throw new Error('Kayıt yok');
            state.items = items;
            const tabId = widget === 'vx-newposts' ? 'posts' : 'threads';
            vxSetPanelBadge(tabId, String(items.length), `${items.length} konu`);
            vxRenderStructList(widget, state, cfg);
        } catch (err) {
            vxRenderDetailError(body, `${cfg.title} yüklenemedi.`, () => vxLoadStructBlock(widget, state, url, true, cfg));
        }
    }

    const VX_STRUCT_CONFIGS = {
        'vx-newposts': { title: 'Son Mesajlar', unit: 'konu', subtitle: 'Son güncellenen konular', href: '/whats-new/posts/', footer: 'Yeni mesajlar' },
        'vx-newthreads': { title: 'Yeni Konular', unit: 'konu', subtitle: 'En son açılan konular', href: '/whats-new/', footer: 'Yeni konular' }
    };

    function vxLoadNewPosts(force = false) {
        return vxLoadStructBlock('vx-newposts', vxNewPosts, '/whats-new/posts/', force, VX_STRUCT_CONFIGS['vx-newposts']);
    }

    function vxLoadNewThreads(force = false) {
        return vxLoadStructBlock('vx-newthreads', vxNewThreads, '/whats-new/', force, VX_STRUCT_CONFIGS['vx-newthreads']);
    }

    // ---------- Üye liderlik tabloları ----------
    function vxParseLeaderboardRows(doc) {
        const rows = [...doc.querySelectorAll('.p-body-main .block-row')].filter((r) => r.querySelector('.contentRow-main .username'));
        const seen = new Set();
        const out = [];
        for (const row of rows) {
            const ua = row.querySelector('.username');
            const name = vxUsernameText(ua);
            const href = ua?.getAttribute('href') || '';
            const key = (href || name).toLowerCase();
            if (!name || seen.has(key)) continue;
            seen.add(key);
            const role = vxUsernameRole(ua);
            const extra = vxClean(row.querySelector('.contentRow-extra')?.textContent || '');
            const title = vxClean(row.querySelector('.contentRow-lesser')?.textContent || '');
            const stats = {};
            row.querySelectorAll('.contentRow-minor dl.pairs').forEach((dl) => {
                const dt = vxClean(dl.querySelector('dt')?.textContent);
                const dd = vxClean(dl.querySelector('dd')?.textContent);
                if (dt && dd) stats[dt] = dd;
            });
            out.push({ name, href, role, extra, title, stats, avatarHtml: vxAvatarHtml(row, name) });
        }
        return out;
    }

    function vxRenderLeaderboard(widget, state, cfg) {
        const body = document.querySelector(`[data-vx-widget="${widget}"] .vx-detail-body`);
        if (!body) return;
        const rowsHtml = state.items
            .map((it, idx) => {
                const rank = idx + 1;
                const metrics = Object.entries(it.stats)
                    .map(([label, val]) => `<span class="vx-metric"><b>${vxEsc(val)}</b><span>${vxEsc(label.toLowerCase())}</span></span>`)
                    .join('');
                return `
            <div class="vx-detail-row vx-leader-row">
                <span class="vx-rank${rank <= 3 ? ' vx-rank--top' : ''}">#${rank}</span>
                <a class="vx-avatar" href="${vxEsc(it.href)}">${it.avatarHtml}</a>
                <div class="vx-row-main">
                    <div class="vx-row-top">
                        <a class="vx-row-name" href="${vxEsc(it.href)}">${vxEsc(it.name)}</a>
                        ${it.role ? `<span class="vx-role ${it.role.cls}">${vxEsc(it.role.label)}</span>` : ''}
                        ${it.extra ? `<span class="vx-leader-score">${vxEsc(it.extra)} <small>${vxEsc(cfg.extraLabel)}</small></span>` : ''}
                    </div>
                    ${it.title ? `<div class="vx-row-title">${vxEsc(it.title)}</div>` : ''}
                    ${metrics ? `<div class="vx-metrics">${metrics}</div>` : ''}
                </div>
            </div>`;
            })
            .join('');
        body.innerHTML =
            vxDetailSummary(`<span><b>${state.items.length}</b> üye</span><span>${vxEsc(cfg.subtitle)}</span>`) +
            (state.items.length ? `<div class="vx-detail-list">${rowsHtml}</div>` : `<div class="vx-detail-empty">Kayıt bulunamadı.</div>`) +
            vxDetailFooter(`${state.items.length} üye`, cfg.href, cfg.footer);
    }

    async function vxLoadLeaderboard(widget, force = false) {
        const cfg = VX_LEADER_CONFIGS[widget];
        const state = VX_LEADER_STATES[widget];
        const body = document.querySelector(`[data-vx-widget="${widget}"] .vx-detail-body`);
        if (!cfg || !state || !body) return;
        body.innerHTML = `<div class="vx-detail-loading"><span class="vx-spinner"></span>${vxEsc(cfg.title)} yükleniyor…</div>`;
        try {
            const doc = await vxFetchHtml(cfg.href, force);
            const items = vxParseLeaderboardRows(doc);
            if (!items.length) throw new Error('Kayıt yok');
            state.items = items;
            vxSetPanelBadge('leaders', String(items.length), `Liderlik: ${items.length} üye`);
            vxRenderLeaderboard(widget, state, cfg);
        } catch (err) {
            vxRenderDetailError(body, `${cfg.title} yüklenemedi.`, () => vxLoadLeaderboard(widget, true));
        }
    }

    const VX_LEADER_CONFIGS = {
        'vx-toptraders': {
            key: 'top_traders',
            title: 'En İyi Satıcılar',
            subtitle: 'Ticaret puanına göre',
            extraLabel: 'ticaret puanı',
            href: '/members/?key=top_traders',
            footer: 'En iyi satıcılar'
        },
        'vx-mostmessages': { key: 'most_messages', title: 'En Çok Mesaj', subtitle: 'Mesaj sayısına göre', extraLabel: 'mesaj', href: '/members/?key=most_messages', footer: 'En çok mesaj' },
        'vx-highreactions': {
            key: 'highest_reaction_score',
            title: 'En Yüksek Tepkime',
            subtitle: 'Tepki puanına göre',
            extraLabel: 'tepki',
            href: '/members/?key=highest_reaction_score',
            footer: 'Tepki liderleri'
        }
    };

    const VX_LEADER_STATES = {
        'vx-toptraders': vxTopTraders,
        'vx-mostmessages': vxMostMessages,
        'vx-highreactions': vxHighReactions
    };

    // ---------- Online istatistik özeti ----------
    async function vxLoadOnlineStats(force = false) {
        const body = document.querySelector('[data-vx-widget="vx-online"] .vx-detail-body');
        if (!body) return;
        body.innerHTML = `<div class="vx-detail-loading"><span class="vx-spinner"></span>Online istatistikler yükleniyor…</div>`;
        try {
            const doc = await vxFetchHtml('/online/', force);
            const block = [...doc.querySelectorAll('.block')].find(
                (b) =>
                    b.getAttribute('data-widget-key') === 'online_list_online_statistics' ||
                    /Online istatistikleri/i.test(vxClean(b.querySelector('.block-minorHeader, .block-header')?.textContent || ''))
            );
            if (!block) throw new Error('İstatistik yok');
            const stats = [...block.querySelectorAll('dl.pairs')]
                .map((dl) => ({
                    label: vxClean(dl.querySelector('dt')?.textContent || ''),
                    value: vxClean(dl.querySelector('dd')?.textContent || '')
                }))
                .filter((x) => x.label && x.value);
            if (!stats.length) throw new Error('İstatistik yok');
            const usersStat = stats.find((x) => /kullanıcı/i.test(x.label));
            if (usersStat) vxSetPanelBadge('profiles', usersStat.value, `${usersStat.value} çevrimiçi kullanıcı`);
            const note = vxClean(block.querySelector('.block-footer')?.textContent || '');
            body.innerHTML =
                vxDetailSummary(`<span><b>${stats.length}</b> ölçüm</span><span>Canlı</span>`) +
                `<div class="vx-stat-grid">${stats.map((s) => `<div class="vx-stat-card"><b>${vxEsc(s.value)}</b><span>${vxEsc(s.label)}</span></div>`).join('')}</div>` +
                (note ? `<div class="vx-stat-note">${vxEsc(note)}</div>` : '') +
                vxDetailFooter('Anlık veri', '/online/', 'Şu anki ziyaretçiler');
        } catch (err) {
            vxRenderDetailError(body, 'Online istatistikler yüklenemedi.', () => vxLoadOnlineStats(true));
        }
    }

    // ---------- Detay bölümlerini kenar çubuğuna monte et ----------
    let vxDetailObserver = null;

    function vxLoadDetailWidget(widget, force = false) {
        switch (widget) {
            case 'vx-profiles':
                return vxLoadProfiles(force, false);
            case 'vx-staff':
                return vxLoadStaff(force);
            case 'vx-banned':
                return vxLoadBanned(force, false);
            case 'vx-trades':
                return vxLoadTrades(force);
            case 'vx-newposts':
                return vxLoadNewPosts(force);
            case 'vx-newthreads':
                return vxLoadNewThreads(force);
            case 'vx-toptraders':
            case 'vx-mostmessages':
            case 'vx-highreactions':
                return vxLoadLeaderboard(widget, force);
            case 'vx-online':
                return vxLoadOnlineStats(force);
            default:
                return Promise.resolve();
        }
    }

    function vxSetupDetailLazyLoad() {
        const blocks = [...document.querySelectorAll('.vx-detail-block[data-vx-widget]')];
        if (!('IntersectionObserver' in window) || !blocks.length) {
            vxLoadAllDetails(false);
            return;
        }
        if (vxDetailObserver) vxDetailObserver.disconnect();
        vxDetailObserver = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (!entry.isIntersecting) continue;
                    const block = entry.target;
                    vxDetailObserver.unobserve(block);
                    if (block.dataset.vxLazyStarted === '1') continue;
                    block.dataset.vxLazyStarted = '1';
                    vxLoadDetailWidget(block.getAttribute('data-vx-widget'), false);
                }
            },
            { rootMargin: '260px 0px', threshold: 0.01 }
        );
        for (const b of blocks) vxDetailObserver.observe(b);
    }

    function vxMountDetailSections() {
        const sidebar = document.querySelector('.p-body-sidebar');
        if (!sidebar || sidebar.querySelector('[data-vx-widget="vx-profiles"]')) return;
        const anchor = [...sidebar.querySelectorAll('.block')].find((b) => {
            const key = b.getAttribute('data-widget-key') || '';
            const header = vxClean(b.querySelector('.block-minorHeader, .block-header')?.textContent);
            return key === 'son_profil_mesaj' || /son profil mesajlar/i.test(header);
        });
        if (!anchor) return;
        const defs = [
            { id: 'profiles', widget: 'vx_profiles', title: 'Son Profiller', href: '/online/?type=member' },
            { id: 'staff', widget: 'vx_staff', title: 'Yetkililer', href: '/members/?key=staff_members' },
            { id: 'banned', widget: 'vx_banned', title: 'Yasaklılar', href: '/banned-users-list/' },
            { id: 'trades', widget: 'vx_trades', title: 'Ticaretler', href: '/feedback/' },
            { id: 'newposts', widget: 'vx_newposts', title: 'Son Mesajlar (Detay)', href: '/whats-new/posts/' },
            { id: 'newthreads', widget: 'vx_newthreads', title: 'Yeni Konular', href: '/whats-new/' },
            { id: 'toptraders', widget: 'vx_toptraders', title: 'En İyi Satıcılar', href: '/members/?key=top_traders' },
            { id: 'mostmessages', widget: 'vx_mostmessages', title: 'En Çok Mesaj', href: '/members/?key=most_messages' },
            { id: 'highreactions', widget: 'vx_highreactions', title: 'En Yüksek Tepkime', href: '/members/?key=highest_reaction_score' },
            { id: 'online', widget: 'vx_online', title: 'Online İstatistik', href: '/online/' }
        ];
        let prev = anchor;
        for (const def of defs) {
            const block = document.createElement('div');
            block.className = 'block vx-detail-block';
            block.setAttribute('data-vx-widget', 'vx-' + def.id);
            block.setAttribute('data-widget-key', def.widget);
            block.innerHTML = `
                <div class="block-container">
                    <h3 class="block-minorHeader"><a href="${def.href}">${def.title}</a></h3>
                    <div class="block-body vx-detail-body">
                        <div class="vx-detail-loading"><span class="vx-spinner"></span>Yükleniyor…</div>
                    </div>
                </div>`;
            prev.insertAdjacentElement('afterend', block);
            prev = block;
        }
        initCollapsibleSidebar();
        vxSetupDetailLazyLoad();
    }

    async function vxLoadAllDetails(force = false) {
        await vxLoadProfiles(force, force);
        await vxSleep(170);
        await vxLoadStaff(force);
        await vxSleep(170);
        await vxLoadBanned(force, force);
        await vxSleep(170);
        await vxLoadTrades(force);
        await vxSleep(170);
        await vxLoadNewPosts(force);
        await vxSleep(170);
        await vxLoadNewThreads(force);
        await vxSleep(170);
        await vxLoadLeaderboard('vx-toptraders', force);
        await vxSleep(170);
        await vxLoadLeaderboard('vx-mostmessages', force);
        await vxSleep(170);
        await vxLoadLeaderboard('vx-highreactions', force);
        await vxSleep(170);
        await vxLoadOnlineStats(force);
    }

    async function vxRefreshAllDetails(btn) {
        if (btn) btn.classList.add('is-spinning');
        vxDetailCache.clear();
        if (vxDetailObserver) vxDetailObserver.disconnect();
        document.querySelectorAll('.vx-detail-block').forEach((b) => {
            b.dataset.vxLazyStarted = '1';
        });
        vxJobReset('profiles');
        vxJobReset('banned');
        try {
            await vxCheckAdminOnline({ force: true, notify: false });
            if (document.querySelector('[data-vx-widget="vx-profiles"]')) {
                await vxLoadAllDetails(true);
            }
        } finally {
            if (btn) btn.classList.remove('is-spinning');
        }
    }

    // -------------------------------------------------------------
    // Sağ veri paneli — sekmeler, rozetler, tembel yükleme, iş kalıcılığı
    // -------------------------------------------------------------
    const VX_PANEL_TAB_KEY = 'roketatar-data-tab-v1';
    const VX_PANEL_TABS = [
        { id: 'overview', label: 'Genel' },
        { id: 'profiles', label: 'Profiller' },
        { id: 'staff', label: 'Yetkili Aktivite' },
        { id: 'banned', label: 'Yasaklılar' },
        { id: 'trades', label: 'Ticaretler' },
        { id: 'posts', label: 'Mesajlar' },
        { id: 'threads', label: 'Konular' },
        { id: 'leaders', label: 'Liderler' }
    ];
    let vxPanelTab = loadPref(VX_PANEL_TAB_KEY, 'overview');
    let vxPanelDocBound = false;

    function vxPanelLoading(pane, text) {
        pane.innerHTML = `<div class="vx-detail-loading"><span class="vx-spinner"></span>${vxEsc(text)}</div>`;
    }

    function vxPanelError(pane, msg, retry) {
        pane.innerHTML = `<div class="vx-detail-error"><span>${vxEsc(msg)}</span><button type="button" class="vx-retry-btn">Tekrar dene</button></div>`;
        pane.querySelector('.vx-retry-btn')?.addEventListener('click', retry);
    }

    function vxPanelPairStats(block) {
        const pairs = [];
        if (!block) return pairs;
        block.querySelectorAll('dl.pairs').forEach((dl) => {
            const dt = vxClean(dl.querySelector('dt')?.textContent || '');
            const ddEl = dl.querySelector('dd');
            const dd = vxClean(ddEl?.textContent || '');
            if (dt && dd) pairs.push({ label: dt, value: dd, href: ddEl?.querySelector('a')?.getAttribute('href') || '' });
        });
        return pairs;
    }

    function vxParseForumStatsDoc(doc) {
        const block = [...doc.querySelectorAll('.p-body-sidebar .block, .block')].find(
            (b) =>
                b.getAttribute('data-widget-key') === 'forum_overview_forum_statistics' ||
                /Forum istatistikleri/i.test(vxClean(b.querySelector('.block-minorHeader, .block-header')?.textContent || ''))
        );
        return block ? vxPanelPairStats(block) : [];
    }

    function vxParseOnlineStatsDoc(doc) {
        const block = [...doc.querySelectorAll('.block')].find(
            (b) =>
                b.getAttribute('data-widget-key') === 'online_list_online_statistics' || /Online istatistikleri/i.test(vxClean(b.querySelector('.block-minorHeader, .block-header')?.textContent || ''))
        );
        return block ? vxPanelPairStats(block) : [];
    }

    function vxPanelAvatarSmall(row, name) {
        return vxAvatarHtml(row, name);
    }

    function vxPanelProfilesLoader(pane, force) {
        const job = vxJobs.profiles;
        const state = { page: 0, totalPages: 1, items: [], loading: false, loadingAll: false, allProgress: null };
        let subscribed = false;
        const syncFromJob = (j) => {
            state.items = j.items;
            state.page = j.page || 0;
            state.totalPages = j.totalPages || 1;
            state.loadingAll = j.active;
            state.allProgress = j.progress || null;
        };
        const showProgress = (info) => {
            const el = pane.querySelector('[data-vxp-all-status]');
            if (el && info) {
                const wait = info.waitingMs ? ` · ${Math.ceil(info.waitingMs / 1000)} sn bekleniyor…` : '';
                el.textContent = `Tümü yükleniyor… (${info.page || state.page}/${info.totalPages || state.totalPages})${wait}`;
            }
        };
        const render = () => {
            const rowsHtml = state.items
                .map(
                    (it) => `
                <div class="vx-detail-row vx-profile-row">
                    <a class="vx-avatar" href="${vxEsc(it.href)}">${it.avatarHtml}</a>
                    <div class="vx-row-main">
                        <div class="vx-row-top">
                            <a class="vx-row-name" href="${vxEsc(it.href)}">${vxEsc(it.name)}</a>
                            ${it.role ? `<span class="vx-role ${it.role.cls}">${vxEsc(it.role.label)}</span>` : ''}
                        </div>
                        ${it.titleText && it.titleText !== it.name ? `<div class="vx-row-title">${vxEsc(it.titleText)}</div>` : ''}
                        ${it.activityText ? `<div class="vx-row-activity">${it.activityHref ? `<a href="${vxEsc(it.activityHref)}">${vxEsc(it.activityText)}</a>` : vxEsc(it.activityText)}</div>` : ''}
                        ${it.timeText ? `<div class="vx-row-meta"${it.timeTitle ? ` title="${vxEsc(it.timeTitle)}"` : ''}>${vxEsc(it.timeText)}</div>` : ''}
                    </div>
                </div>`
                )
                .join('');
            const hasMore = state.page < state.totalPages;
            let controls = '';
            if (state.loadingAll) {
                const info = state.allProgress || {};
                const wait = info.waitingMs ? ` · ${Math.ceil(info.waitingMs / 1000)} sn bekleniyor…` : '';
                controls =
                    `<div class="vx-more-btn vx-all-status" data-vxp-all-status>Tümü yükleniyor… (${info.page || state.page}/${info.totalPages || state.totalPages})${wait}</div>` +
                    `<button type="button" class="vx-more-btn" data-vxp-cancel>Durdur</button>`;
            } else if (hasMore) {
                controls =
                    `<button type="button" class="vx-more-btn" data-vxp-more${state.loading ? ' disabled' : ''}>${state.loading ? 'Yükleniyor…' : `Sonraki sayfa (${state.page + 1}/${state.totalPages})`}</button>` +
                    `<button type="button" class="vx-more-btn vx-more-all" data-vxp-all>Tümünü Yükle (${state.totalPages - state.page} sayfa)</button>`;
            }
            pane.innerHTML =
                vxDetailSummary(`<span><b>${state.items.length}</b> çevrimiçi profil</span><span>Sayfa ${state.page}/${state.totalPages}</span>`) +
                (state.items.length ? `<div class="vx-detail-list">${rowsHtml}</div>` : `<div class="vx-detail-empty">Şu anda çevrimiçi üye yok.</div>`) +
                controls +
                vxDetailFooter(`${state.items.length} kayıt`, '/online/?type=member', 'Tüm çevrimiçi üyeler');
            pane.querySelector('[data-vxp-more]')?.addEventListener('click', loadPage);
            pane.querySelector('[data-vxp-all]')?.addEventListener('click', loadAll);
            pane.querySelector('[data-vxp-cancel]')?.addEventListener('click', () => {
                vxJobCancel('profiles');
                const st = pane.querySelector('[data-vxp-all-status]');
                if (st) st.textContent = 'Durduruluyor…';
            });
            if (!state.loadingAll && state.page >= state.totalPages && state.items.length) {
                vxSetPanelBadge('profiles', String(state.items.length), `${state.items.length} çevrimiçi profil`);
            }
        };
        const subscribeJob = () => {
            if (subscribed) return;
            subscribed = true;
            vxJobSubscribe('profiles', (j) => {
                if (j.active) {
                    const wasLoading = state.loadingAll;
                    state.loadingAll = true;
                    state.allProgress = j.progress || null;
                    state.items = j.items;
                    state.page = j.page || state.page;
                    state.totalPages = j.totalPages || state.totalPages;
                    if (!wasLoading || !pane.querySelector('[data-vxp-all-status]')) render();
                    else showProgress(j.progress || { page: j.page, totalPages: j.totalPages });
                    return;
                }
                syncFromJob(j);
                render();
            });
        };
        const loadPage = async () => {
            if (state.loading || job.active) return;
            state.loading = true;
            if (!state.items.length) vxPanelLoading(pane, 'Profiller yükleniyor…');
            else render();
            try {
                const data = await vxFetchOnlineMembers(state.page + 1, force);
                state.totalPages = data.totalPages;
                state.page += 1;
                const seen = new Set(state.items.map((x) => (x.href || x.name).toLowerCase()));
                for (const it of data.items) {
                    const key = (it.href || it.name).toLowerCase();
                    if (seen.has(key)) continue;
                    seen.add(key);
                    state.items.push(it);
                }
                state.loading = false;
                render();
            } catch (err) {
                state.loading = false;
                vxPanelError(pane, 'Profiller yüklenemedi.', () => vxLoadPanelTab('profiles', true));
            }
        };
        const loadAll = async () => {
            if (job.active) return;
            if (!job.done && (job.page < state.page || job.items.length < state.items.length)) {
                job.items = state.items.slice();
                job.page = state.page;
                job.totalPages = state.totalPages;
            }
            syncFromJob(job);
            state.loadingAll = true;
            subscribeJob();
            render();
            vxJobRun('profiles');
        };
        if (job.active || job.done) {
            syncFromJob(job);
            subscribeJob();
            render();
        } else {
            subscribeJob();
            loadPage();
        }
    }

    function vxPanelStaffLoader(pane, force) {
        const load = async () => {
            vxPanelLoading(pane, 'Yetkililer yükleniyor…');
            try {
                const staffDoc = await vxFetchHtml('/members/?key=staff_members', force);
                await vxSleep(140);
                const homeDoc = await vxFetchHtml('/', force);
                const items = vxParseStaffRows(staffDoc);
                if (!items.length) throw new Error('Kadro yok');
                const online = vxParseOnlineStaff(homeDoc);
                const onlineSet = new Set((online || []).map((x) => x.name.toLowerCase()));
                for (const it of items) it.online = onlineSet.has(it.name.toLowerCase());
                items.sort((a, b) => {
                    if (a.online !== b.online) return a.online ? -1 : 1;
                    if (a.role.label !== b.role.label) return a.role.label === 'Admin' ? -1 : 1;
                    return a.name.localeCompare(b.name, 'tr');
                });
                const onlineCount = items.filter((x) => x.online).length;
                vxSetPanelBadge('staff', String(items.length), `${items.length} yetkili`);
                const forumPairs = vxParseForumStatsDoc(homeDoc);
                const bannedStat = forumPairs.find((x) => /yasak/i.test(x.label));
                if (bannedStat) vxSetPanelBadge('banned', bannedStat.value, `${bannedStat.value} yasaklı`);
                pane.innerHTML = `
                    <div class="vx-act-head"><span class="vx-act-dot"></span><span class="vx-act-title">Yetkili Aktivite</span><span class="vx-act-count">${items.length}</span></div>
                    <div data-vxp-staff-summary></div>
                    <div class="vx-act-ranks" data-vxp-staff-ranks></div>
                    <div class="vx-panel-filterbar">
                        <input type="search" class="vx-panel-input" data-vxp-staff-search placeholder="Yetkili ara: ad, rütbe, konum…">
                        <label class="vx-panel-check"><input type="checkbox" data-vxp-staff-online> Sadece çevrimiçi</label>
                    </div>
                    <div data-vxp-staff-list></div>
                    <div data-vxp-staff-footer></div>`;
                const summaryEl = pane.querySelector('[data-vxp-staff-summary]');
                const listEl = pane.querySelector('[data-vxp-staff-list]');
                const footerEl = pane.querySelector('[data-vxp-staff-footer]');
                const searchEl = pane.querySelector('[data-vxp-staff-search]');
                const checkEl = pane.querySelector('[data-vxp-staff-online]');
                const ranksEl = pane.querySelector('[data-vxp-staff-ranks]');
                let activeRank = '';
                const rankIds = [...new Set(items.map((it) => it.rank.id))];
                // eslint-disable-next-line no-restricted-syntax -- değerler vxEsc ile kaçırılıyor
                ranksEl.innerHTML = rankIds
                    .map((rid) => {
                        const it = items.find((x) => x.rank.id === rid);
                        return `<button type="button" class="vx-act-chip rk-rank rk-rank-${rid}" data-rank-filter="${vxEsc(rid)}">${vxEsc(it.rank.label)}</button>`;
                    })
                    .join('');
                ranksEl.addEventListener('click', (e) => {
                    const chip = e.target.closest('[data-rank-filter]');
                    if (!chip) return;
                    activeRank = activeRank === chip.getAttribute('data-rank-filter') ? '' : chip.getAttribute('data-rank-filter');
                    ranksEl.querySelectorAll('.vx-act-chip').forEach((c) => c.classList.toggle('is-active', c.getAttribute('data-rank-filter') === activeRank));
                    draw();
                });
                footerEl.innerHTML = vxDetailFooter(`${items.length} yetkili`, '/members/?key=staff_members', 'Yönetim kadrosu');
                const draw = () => {
                    const needle = vxClean(searchEl.value).toLowerCase();
                    const onlyOnline = checkEl.checked;
                    const filtered = items.filter((it) => {
                        if (activeRank && it.rank.id !== activeRank) return false;
                        if (onlyOnline && !it.online) return false;
                        if (!needle) return true;
                        return `${it.name} ${it.titleText} ${it.role.label} ${it.rank.label} ${it.loc}`.toLowerCase().includes(needle);
                    });
                    const rowsHtml = filtered.map((it) => vxStaffFeedRow(it)).join('');
                    summaryEl.innerHTML = vxDetailSummary(`<span><b>${filtered.length}</b> / ${items.length} yetkili</span><span><b>${onlineCount}</b> çevrimiçi</span>`);
                    // eslint-disable-next-line no-restricted-syntax -- vxStaffFeedRow tüm değerleri vxEsc ile basar
                    listEl.innerHTML = filtered.length ? `<div class="vx-detail-list vx-act-feed">${rowsHtml}</div>` : `<div class="vx-detail-empty">Aramaya uyan yetkili yok.</div>`;
                };
                searchEl.addEventListener('input', draw);
                checkEl.addEventListener('change', draw);
                draw();
                vxEnrichStaffActivities(items, online).then((changed) => {
                    if (changed && pane.querySelector('[data-vxp-staff-search]')) draw();
                });
            } catch (err) {
                vxPanelError(pane, 'Yetkililer yüklenemedi.', () => vxLoadPanelTab('staff', true));
            }
        };
        load();
    }

    function vxPanelBannedLoader(pane, force) {
        const job = vxJobs.banned;
        const state = { page: 0, totalPages: 1, rows: [], loading: false, loadingAll: false, allProgress: null };
        let subscribed = false;
        const syncFromJob = (j) => {
            state.rows = j.items;
            state.page = j.page || 0;
            state.totalPages = j.totalPages || 1;
            state.loadingAll = j.active;
            state.allProgress = j.progress || null;
        };
        const showProgress = (info) => {
            const el = pane.querySelector('[data-vxp-all-status]');
            if (el && info) {
                const wait = info.waitingMs ? ` · ${Math.ceil(info.waitingMs / 1000)} sn bekleniyor…` : '';
                el.textContent = `Tüm sayfalar yükleniyor… (${info.page || state.page}/${info.totalPages || state.totalPages})${wait}`;
            }
        };
        const render = () => {
            const rowsHtml = state.rows.map((it) => vxBannedRowHtml(it)).join('');
            const canPage = state.page < state.totalPages;
            let controls = '';
            if (state.loadingAll) {
                const info = state.allProgress || {};
                const wait = info.waitingMs ? ` · ${Math.ceil(info.waitingMs / 1000)} sn bekleniyor…` : '';
                controls =
                    `<div class="vx-more-btn vx-all-status" data-vxp-all-status>Tüm sayfalar yükleniyor… (${info.page || state.page}/${info.totalPages || state.totalPages})${wait}</div>` +
                    `<button type="button" class="vx-more-btn" data-vxp-cancel>Durdur</button>`;
            } else if (canPage) {
                controls = `<button type="button" class="vx-more-btn vx-more-all" data-vxp-all>Tüm sayfaları yükle (${state.totalPages - state.page} sayfa kaldı)</button>`;
            }
            pane.innerHTML =
                vxDetailSummary(`<span><b>${state.rows.length}</b> yasak gösteriliyor</span><span>Sayfa ${state.page}/${state.totalPages}</span>`) +
                (state.rows.length ? `<div class="vx-detail-list vx-ban-list">${rowsHtml}</div>` : `<div class="vx-detail-empty">Yasaklı kayıt yok.</div>`) +
                controls +
                vxDetailFooter(`${state.rows.length} kayıt`, '/banned-users-list/', 'Tüm yasaklılar');
            pane.querySelector('[data-vxp-all]')?.addEventListener('click', loadAll);
            pane.querySelector('[data-vxp-cancel]')?.addEventListener('click', () => {
                vxJobCancel('banned');
                const st = pane.querySelector('[data-vxp-all-status]');
                if (st) st.textContent = 'Durduruluyor…';
            });
            if (!state.loadingAll && state.page >= state.totalPages && state.rows.length) {
                vxSetPanelBadge('banned', String(state.rows.length), `${state.rows.length} yasak kaydı`);
            }
        };
        const subscribeJob = () => {
            if (subscribed) return;
            subscribed = true;
            vxJobSubscribe('banned', (j) => {
                if (j.active) {
                    const wasLoading = state.loadingAll;
                    state.loadingAll = true;
                    state.allProgress = j.progress || null;
                    state.rows = j.items;
                    state.page = j.page || state.page;
                    state.totalPages = j.totalPages || state.totalPages;
                    if (!wasLoading || !pane.querySelector('[data-vxp-all-status]')) render();
                    else showProgress(j.progress || { page: j.page, totalPages: j.totalPages });
                    return;
                }
                syncFromJob(j);
                render();
            });
        };
        const loadAll = async () => {
            if (job.active) return;
            if (!job.done && (job.page < state.page || job.items.length < state.rows.length)) {
                job.items = state.rows.slice();
                job.page = state.page;
                job.totalPages = state.totalPages;
            }
            if (job.page >= job.totalPages) return;
            syncFromJob(job);
            state.loadingAll = true;
            subscribeJob();
            render();
            vxJobRun('banned');
        };
        const init = async () => {
            if (job.active || job.done) {
                syncFromJob(job);
                subscribeJob();
                render();
                return;
            }
            subscribeJob();
            vxPanelLoading(pane, 'Yasaklılar yükleniyor…');
            try {
                const data = await vxFetchBannedPage(1, force);
                state.page = 1;
                state.totalPages = data.totalPages;
                state.rows = data.rows;
                render();
            } catch (err) {
                vxPanelError(pane, 'Yasaklılar yüklenemedi.', () => vxLoadPanelTab('banned', true));
            }
        };
        init();
    }

    function vxPanelTradesLoader(pane, force) {
        const state = { rows: [], filter: 'all' };
        const render = () => {
            const filtered = state.rows.filter((it) => (state.filter === 'all' ? true : state.filter === 'pos' ? it.positive : !it.positive));
            const rowsHtml = filtered
                .map(
                    (it) => `
                <div class="vx-detail-row vx-trade-row">
                    <div class="vx-trade-head">
                        <span class="vx-trade-rating ${it.positive ? 'is-pos' : 'is-neg'}">${it.positive ? '👍' : '👎'}</span>
                        <a class="vx-trade-comment" href="${vxEsc(it.feedbackHref)}">${vxEsc(it.comment)}</a>
                    </div>
                    <div class="vx-trade-people">
                        ${it.buyer ? `<span class="vx-trade-party"><em>Kime:</em> ${it.buyerHref ? `<a href="${vxEsc(it.buyerHref)}">${vxEsc(it.buyer)}</a>` : vxEsc(it.buyer)}</span>` : ''}
                        ${it.seller ? `<span class="vx-trade-party"><em>Gönderen:</em> ${it.sellerHref ? `<a href="${vxEsc(it.sellerHref)}">${vxEsc(it.seller)}</a>` : vxEsc(it.seller)}</span>` : ''}
                    </div>
                    <div class="vx-trade-meta">
                        ${it.timeText ? `<span class="vx-trade-time"${it.timeTitle ? ` title="${vxEsc(it.timeTitle)}"` : ''}>${vxEsc(it.timeText)}</span>` : ''}
                        ${it.threadHref ? `<a class="vx-trade-thread" href="${vxEsc(it.threadHref)}" target="_blank" rel="noopener">Ticaret konusu →</a>` : ''}
                    </div>
                </div>`
                )
                .join('');
            pane.innerHTML =
                vxDetailSummary(`<span><b>${filtered.length}</b> / ${state.rows.length} ticaret</span><span>Tüm kayıtlar</span>`) +
                `<div class="vx-panel-filterbar">
                    <div class="vx-panel-chips">
                        <button type="button" class="vx-panel-chip${state.filter === 'all' ? ' is-active' : ''}" data-vxp-trade-filter="all">Tümü</button>
                        <button type="button" class="vx-panel-chip${state.filter === 'pos' ? ' is-active' : ''}" data-vxp-trade-filter="pos">Pozitif</button>
                        <button type="button" class="vx-panel-chip${state.filter === 'neg' ? ' is-active' : ''}" data-vxp-trade-filter="neg">Negatif</button>
                    </div>
                </div>` +
                (filtered.length ? `<div class="vx-detail-list">${rowsHtml}</div>` : `<div class="vx-detail-empty">Bu filtrede ticaret yok.</div>`) +
                vxDetailFooter(`${state.rows.length} kayıt`, '/feedback/', 'Ticaret istatistikleri');
            pane.querySelectorAll('[data-vxp-trade-filter]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    state.filter = btn.dataset.vxpTradeFilter;
                    render();
                });
            });
        };
        const init = async () => {
            vxPanelLoading(pane, 'Ticaretler yükleniyor…');
            try {
                state.rows = await vxFetchTrades(force);
                vxSetPanelBadge('trades', String(state.rows.length), `${state.rows.length} ticaret`);
                render();
            } catch (err) {
                vxPanelError(pane, 'Ticaretler yüklenemedi.', () => vxLoadPanelTab('trades', true));
            }
        };
        init();
    }

    function vxPanelStructLoader(pane, url, cfg, force) {
        const state = { rows: [] };
        const render = () => {
            const rowsHtml = state.rows
                .map(
                    (it) => `
                <div class="vx-detail-row vx-struct-row">
                    <a class="vx-avatar" href="${vxEsc(it.authorHref || '#')}">${it.avatarHtml}</a>
                    <div class="vx-row-main">
                        <div class="vx-row-top">
                            <a class="vx-row-name vx-struct-title" href="${vxEsc(it.href)}">${vxEsc(it.title)}</a>
                        </div>
                        <div class="vx-struct-tags">
                            ${it.label ? `<span class="vx-role vx-role-label">${vxEsc(it.label)}</span>` : ''}
                            ${it.category ? `<a class="vx-cat-link" href="${vxEsc(it.categoryHref)}">${vxEsc(it.category)}</a>` : ''}
                            ${it.viewers ? `<span class="vx-viewer-pill">${vxEsc(it.viewers)}</span>` : ''}
                        </div>
                        ${it.author || it.startText ? `<div class="vx-row-meta">${it.author ? `<a href="${vxEsc(it.authorHref || '#')}">${vxEsc(it.author)}</a>` : ''}${it.author && it.startText ? ' · ' : ''}${it.startText ? `<span${it.startTitle ? ` title="${vxEsc(it.startTitle)}"` : ''}>${vxEsc(it.startText)}</span>` : ''}</div>` : ''}
                        <div class="vx-metrics">${Object.entries(it.meta)
                            .map(([k, v]) => `<span class="vx-metric"><b>${vxEsc(v)}</b><span>${vxEsc(k.toLowerCase())}</span></span>`)
                            .join('')}</div>
                        ${it.latestAuthor || it.latestText ? `<div class="vx-row-meta vx-struct-latest">Son: ${it.latestAuthor ? `<a href="${vxEsc(it.latestHref || '#')}">${vxEsc(it.latestAuthor)}</a>` : ''}${it.latestText ? ` · ${vxEsc(it.latestText)}` : ''}</div>` : ''}
                    </div>
                </div>`
                )
                .join('');
            pane.innerHTML =
                vxDetailSummary(`<span><b>${state.rows.length}</b> ${vxEsc(cfg.unit)}</span><span>${vxEsc(cfg.subtitle)}</span>`) +
                (state.rows.length ? `<div class="vx-detail-list">${rowsHtml}</div>` : `<div class="vx-detail-empty">Kayıt yok.</div>`) +
                vxDetailFooter(`${state.rows.length} kayıt`, cfg.href, cfg.footer);
        };
        const init = async () => {
            vxPanelLoading(pane, `${cfg.title} yükleniyor…`);
            try {
                const doc = await vxFetchHtml(url, force);
                state.rows = vxParseStructItems(doc);
                if (!state.rows.length) throw new Error('Kayıt yok');
                vxSetPanelBadge(cfg.tab, String(state.rows.length), `${state.rows.length} konu`);
                render();
            } catch (err) {
                vxPanelError(pane, `${cfg.title} yüklenemedi.`, () => vxLoadPanelTab(cfg.tab, true));
            }
        };
        init();
    }

    function vxPanelLeadersLoader(pane, force) {
        const configs = {
            'vx-toptraders': {
                label: 'En İyi Satıcılar',
                key: 'top_traders',
                extraLabel: 'ticaret puanı',
                href: '/members/?key=top_traders',
                footer: 'En iyi satıcılar',
                subtitle: 'Ticaret puanına göre'
            },
            'vx-mostmessages': { label: 'En Çok Mesaj', key: 'most_messages', extraLabel: 'mesaj', href: '/members/?key=most_messages', footer: 'En çok mesaj', subtitle: 'Mesaj sayısına göre' },
            'vx-highreactions': {
                label: 'En Yüksek Tepkime',
                key: 'highest_reaction_score',
                extraLabel: 'tepki',
                href: '/members/?key=highest_reaction_score',
                footer: 'Tepki liderleri',
                subtitle: 'Tepki puanına göre'
            }
        };
        let active = 'vx-toptraders';
        const states = {};
        pane.innerHTML = `<div class="vx-panel-filterbar"><div class="vx-panel-chips" data-vxp-leader-tabs>
            ${Object.entries(configs)
                .map(([k, c]) => `<button type="button" class="vx-panel-chip${k === active ? ' is-active' : ''}" data-vxp-leader="${k}">${vxEsc(c.label)}</button>`)
                .join('')}
        </div></div><div data-vxp-leader-pane></div>`;
        const subPane = pane.querySelector('[data-vxp-leader-pane]');
        const bindTabs = () => {
            pane.querySelectorAll('[data-vxp-leader]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    active = btn.dataset.vxpLeader;
                    pane.querySelectorAll('[data-vxp-leader]').forEach((b) => b.classList.toggle('is-active', b.dataset.vxpLeader === active));
                    openLeader(active);
                });
            });
        };
        const drawLeader = (key) => {
            const cfg = configs[key];
            const st = states[key];
            const rowsHtml = st.rows
                .map((it, idx) => {
                    const rank = idx + 1;
                    const metrics = Object.entries(it.stats)
                        .map(([label, val]) => `<span class="vx-metric"><b>${vxEsc(val)}</b><span>${vxEsc(label.toLowerCase())}</span></span>`)
                        .join('');
                    return `
                    <div class="vx-detail-row vx-leader-row">
                        <span class="vx-rank${rank <= 3 ? ' vx-rank--top' : ''}">#${rank}</span>
                        <a class="vx-avatar" href="${vxEsc(it.href)}">${it.avatarHtml}</a>
                        <div class="vx-row-main">
                            <div class="vx-row-top">
                                <a class="vx-row-name" href="${vxEsc(it.href)}">${vxEsc(it.name)}</a>
                                ${it.role ? `<span class="vx-role ${it.role.cls}">${vxEsc(it.role.label)}</span>` : ''}
                                ${it.extra ? `<span class="vx-leader-score">${vxEsc(it.extra)} <small>${vxEsc(cfg.extraLabel)}</small></span>` : ''}
                            </div>
                            ${it.title ? `<div class="vx-row-title">${vxEsc(it.title)}</div>` : ''}
                            ${metrics ? `<div class="vx-metrics">${metrics}</div>` : ''}
                        </div>
                    </div>`;
                })
                .join('');
            subPane.innerHTML =
                vxDetailSummary(`<span><b>${st.rows.length}</b> üye</span><span>${vxEsc(cfg.subtitle)}</span>`) +
                `<div class="vx-detail-list">${rowsHtml}</div>` +
                vxDetailFooter(`${st.rows.length} üye`, cfg.href, cfg.footer);
        };
        const openLeader = async (key) => {
            const cfg = configs[key];
            if (states[key]?.rows?.length) {
                vxSetPanelBadge('leaders', String(states[key].rows.length), `${cfg.label}: ${states[key].rows.length} üye`);
                drawLeader(key);
                return;
            }
            subPane.innerHTML = `<div class="vx-detail-loading"><span class="vx-spinner"></span>${vxEsc(cfg.label)} yükleniyor…</div>`;
            try {
                const doc = await vxFetchHtml(cfg.href, force);
                const rows = vxParseLeaderboardRows(doc);
                if (!rows.length) throw new Error('Kayıt yok');
                states[key] = { rows };
                if (active === key) {
                    vxSetPanelBadge('leaders', String(rows.length), `${cfg.label}: ${rows.length} üye`);
                    drawLeader(key);
                }
            } catch (err) {
                if (active === key) {
                    subPane.innerHTML = `<div class="vx-detail-error"><span>${vxEsc(cfg.label)} yüklenemedi.</span><button type="button" class="vx-retry-btn">Tekrar dene</button></div>`;
                    subPane.querySelector('.vx-retry-btn')?.addEventListener('click', () => openLeader(key));
                }
            }
        };
        bindTabs();
        openLeader(active);
    }

    function vxPanelOverviewLoader(pane, force) {
        const init = async () => {
            vxPanelLoading(pane, 'Genel bakış yükleniyor…');
            try {
                const onlineDoc = await vxFetchHtml('/online/', force);
                await vxSleep(140);
                const homeDoc = await vxFetchHtml('/', force);
                await vxSleep(140);
                const staffDoc = await vxFetchHtml('/members/?key=staff_members', force);
                const onlineStats = vxParseOnlineStatsDoc(onlineDoc);
                const forumStats = vxParseForumStatsDoc(homeDoc);
                const onlineStaff = vxParseOnlineStaff(homeDoc) || [];
                const staffRows = vxParseStaffRows(staffDoc);
                const usersStat = onlineStats.find((x) => /kullanıcı/i.test(x.label));
                if (usersStat) vxSetPanelBadge('profiles', usersStat.value, `${usersStat.value} çevrimiçi kullanıcı`);
                const bannedStat = forumStats.find((x) => /yasak/i.test(x.label));
                if (bannedStat) vxSetPanelBadge('banned', bannedStat.value, `${bannedStat.value} yasaklı`);
                if (staffRows.length) vxSetPanelBadge('staff', String(staffRows.length), `${staffRows.length} yetkili`);
                const cards = [...onlineStats.map((s) => ({ label: s.label, value: s.value })), ...forumStats.map((s) => ({ label: s.label, value: s.value }))];
                // Online blok misafire boş döner; kadro listesini göster, online'ları işaretle.
                const onlineNames = new Set(onlineStaff.map((x) => String(x.name || '').toLowerCase()));
                for (const it of staffRows) it.online = onlineNames.has(String(it.name || '').toLowerCase());
                staffRows.sort((a, b) => (a.online !== b.online ? (a.online ? -1 : 1) : a.name.localeCompare(b.name, 'tr')));
                const displayStaff = staffRows.length ? staffRows : onlineStaff;
                const renderOnlineStaff = () =>
                    displayStaff.length
                        ? displayStaff
                              .map((it) => {
                                  const rank = it.rank || { id: 'staff', label: it.role, cls: 'rk-rank rk-rank-staff' };
                                  return vxStaffFeedRow({ ...it, rank });
                              })
                              .join('')
                        : `<div class="vx-detail-empty">Yetkili bulunamadı.</div>`;
                pane.innerHTML =
                    vxDetailSummary(`<span><b>${staffRows.length}</b> yetkili · <b>${onlineStaff.length}</b> çevrimiçi</span><span>Canlı özet</span>`) +
                    `<div class="vx-stat-grid">${cards.map((c) => `<div class="vx-stat-card"><b>${vxEsc(c.value)}</b><span>${vxEsc(c.label)}</span></div>`).join('')}</div>` +
                    `<div class="vx-panel-subhead">Aktif yetkililer <span class="vx-panel-subcount">${displayStaff.length}</span></div>` +
                    `<div class="vx-detail-list vx-act-feed" data-vxp-overview-staff>${renderOnlineStaff()}</div>` +
                    `<div class="vx-panel-goto-row">
                        <button type="button" class="vx-panel-goto" data-vxp-goto="profiles">Son Profiller →</button>
                        <button type="button" class="vx-panel-goto" data-vxp-goto="staff">Yetkililer →</button>
                        <button type="button" class="vx-panel-goto" data-vxp-goto="banned">Yasaklılar →</button>
                        <button type="button" class="vx-panel-goto" data-vxp-goto="trades">Ticaretler →</button>
                        <button type="button" class="vx-panel-goto" data-vxp-goto="posts">Son Mesajlar →</button>
                        <button type="button" class="vx-panel-goto" data-vxp-goto="leaders">Liderler →</button>
                    </div>`;
                pane.querySelectorAll('[data-vxp-goto]').forEach((btn) => {
                    btn.addEventListener('click', () => vxActivatePanelTab(btn.dataset.vxpGoto));
                });
                if (displayStaff.length) {
                    vxEnrichStaffActivities(displayStaff, displayStaff).then((changed) => {
                        if (!changed) return;
                        const container = pane.querySelector('[data-vxp-overview-staff]');
                        // eslint-disable-next-line no-restricted-syntax -- vxStaffFeedRow değerleri vxEsc ile basar
                        if (container) container.innerHTML = renderOnlineStaff();
                    });
                }
            } catch (err) {
                vxPanelError(pane, 'Genel bakış yüklenemedi.', () => vxLoadPanelTab('overview', true));
            }
        };
        init();
    }

    const VX_PANEL_BADGE_KEY = 'roketatar-panel-badges-v1';
    const vxPanelBadgeState = (() => {
        try {
            const d = JSON.parse(loadPref(VX_PANEL_BADGE_KEY, '{}'));
            return d && typeof d === 'object' ? d : {};
        } catch (_) {
            return {};
        }
    })();
    let vxPanelBadgeFetchedAt = 0;
    let vxPanelBadgePrefetch = null;

    function vxSetPanelBadge(tabId, text, title = '') {
        if (text === null || text === undefined || text === '') {
            delete vxPanelBadgeState[tabId];
            delete vxPanelBadgeState[tabId + ':title'];
        } else {
            vxPanelBadgeState[tabId] = String(text);
            vxPanelBadgeState[tabId + ':title'] = title || '';
        }
        try {
            localStorage.setItem(VX_PANEL_BADGE_KEY, JSON.stringify(vxPanelBadgeState));
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
        const el = document.querySelector(`.vx-panel-tabs [data-vxp-badge="${tabId}"]`);
        if (!el) return;
        el.textContent = text ? String(text) : '';
        el.style.display = text ? '' : 'none';
        if (title) el.title = title;
    }

    function vxApplyPanelBadges() {
        for (const tabId of ['profiles', 'staff', 'banned', 'trades', 'posts', 'threads', 'leaders']) {
            const text = vxPanelBadgeState[tabId];
            const title = vxPanelBadgeState[tabId + ':title'] || '';
            const el = document.querySelector(`.vx-panel-tabs [data-vxp-badge="${tabId}"]`);
            if (!el) continue;
            el.textContent = text || '';
            el.style.display = text ? '' : 'none';
            el.title = title;
        }
    }

    async function vxPrefetchPanelBadges() {
        vxApplyPanelBadges();
    }

    function vxLoadPanelTab(tabId, force = false) {
        const panel = document.getElementById('roketatar-data-flyout');
        if (!panel) return Promise.resolve();
        const pane = panel.querySelector(`[data-vxp-pane="${tabId}"]`);
        if (!pane) return Promise.resolve();
        if (!force && pane.dataset.loaded === '1') return Promise.resolve();
        if (force) {
            pane.dataset.loaded = '';
            pane.innerHTML = '';
        }
        const markLoaded = () => {
            pane.dataset.loaded = '1';
        };
        const wrap = () => {
            markLoaded();
            return Promise.resolve();
        };
        if (tabId === 'overview') {
            vxPanelOverviewLoader(pane, force);
            return Promise.resolve();
        }
        if (tabId === 'profiles') {
            vxPanelProfilesLoader(pane, force);
            return Promise.resolve();
        }
        if (tabId === 'staff') {
            vxPanelStaffLoader(pane, force);
            return Promise.resolve();
        }
        if (tabId === 'banned') {
            vxPanelBannedLoader(pane, force);
            return Promise.resolve();
        }
        if (tabId === 'trades') {
            vxPanelTradesLoader(pane, force);
            return Promise.resolve();
        }
        if (tabId === 'posts') {
            vxPanelStructLoader(
                pane,
                '/whats-new/posts/',
                { tab: 'posts', title: 'Son Mesajlar', unit: 'konu', subtitle: 'Son güncellenen konular', href: '/whats-new/posts/', footer: 'Yeni mesajlar' },
                force
            );
            return Promise.resolve();
        }
        if (tabId === 'threads') {
            vxPanelStructLoader(pane, '/whats-new/', { tab: 'threads', title: 'Yeni Konular', unit: 'konu', subtitle: 'En son açılan konular', href: '/whats-new/', footer: 'Yeni konular' }, force);
            return Promise.resolve();
        }
        if (tabId === 'leaders') {
            vxPanelLeadersLoader(pane, force);
            return Promise.resolve();
        }
        return Promise.resolve();
    }

    function vxActivatePanelTab(tabId) {
        const panel = document.getElementById('roketatar-data-flyout');
        if (!panel) return;
        if (!VX_PANEL_TABS.some((t) => t.id === tabId)) tabId = 'overview';
        vxPanelTab = tabId;
        savePref(VX_PANEL_TAB_KEY, vxPanelTab);
        panel.querySelectorAll('[data-vxp-tab]').forEach((btn) => {
            const on = btn.dataset.vxpTab === vxPanelTab;
            btn.classList.toggle('is-active', on);
            btn.setAttribute('aria-selected', String(on));
        });
        panel.querySelectorAll('[data-vxp-pane]').forEach((p) => p.classList.toggle('is-active', p.dataset.vxpPane === vxPanelTab));
        vxLoadPanelTab(vxPanelTab, false);
    }

    function mountRoketatarDataPanel() {
        if (!document.body) return;
        let panel = document.getElementById('roketatar-data-flyout');
        if (!panel) {
            panel = document.createElement('div');
            panel.id = 'roketatar-data-flyout';
            panel.className = 'soft-dock-theme-flyout roketatar-data-flyout';
            panel.setAttribute('role', 'dialog');
            panel.setAttribute('aria-label', 'Roketatar Veri Paneli');
            panel.innerHTML = `
                <div class="theme-flyout-header">
                    <div class="theme-modal-title-group">
                        <span class="theme-modal-gem"></span>
                        <h3 class="theme-modal-title">Roketatar Veri Paneli</h3>
                    </div>
                    <div class="vx-panel-actions">
                        <button type="button" class="theme-flyout-close" id="roketatar-panel-refresh" aria-label="Verileri yenile" title="Verileri yenile">↻</button>
                        <button type="button" class="theme-flyout-close" id="roketatar-panel-close" aria-label="Kapat" title="Kapat">✕</button>
                    </div>
                </div>
                <div class="vx-panel-tabs" role="tablist">
                    ${VX_PANEL_TABS.map((t) => `<button type="button" class="vx-panel-tab" data-vxp-tab="${t.id}" role="tab" aria-selected="false">${vxEsc(t.label)}${t.id === 'overview' ? '' : `<span class="vx-panel-tab-badge" data-vxp-badge="${t.id}"></span>`}</button>`).join('')}
                </div>
                <div class="vx-panel-body">
                    ${VX_PANEL_TABS.map((t) => `<div class="vxp-pane" data-vxp-pane="${t.id}" role="tabpanel"></div>`).join('')}
                </div>`;
            document.body.appendChild(panel);
            vxApplyPanelBadges();

            panel.querySelector('#roketatar-panel-close')?.addEventListener('click', hideRoketatarDataPanel);
            panel.querySelector('#roketatar-panel-refresh')?.addEventListener('click', async (e) => {
                const btn = e.currentTarget;
                btn.classList.add('is-spinning');
                vxDetailCache.clear();
                vxJobReset('profiles');
                vxJobReset('banned');
                vxPanelBadgeFetchedAt = 0;
                vxPrefetchPanelBadges(true);
                const pane = panel.querySelector(`[data-vxp-pane="${vxPanelTab}"]`);
                if (pane) {
                    pane.dataset.loaded = '';
                    pane.innerHTML = '';
                }
                try {
                    await vxCheckAdminOnline({ force: true, notify: false });
                    await vxLoadPanelTab(vxPanelTab, true);
                } finally {
                    setTimeout(() => btn.classList.remove('is-spinning'), 350);
                }
            });
            panel.querySelectorAll('[data-vxp-tab]').forEach((btn) => {
                btn.addEventListener('click', () => vxActivatePanelTab(btn.dataset.vxpTab));
            });
        }
        if (!vxPanelDocBound) {
            vxPanelDocBound = true;
            document.addEventListener(
                'click',
                (e) => {
                    const p = document.getElementById('roketatar-data-flyout');
                    if (!p || !p.classList.contains('is-visible')) return;
                    const btn = document.getElementById('dock-data-btn');
                    if (p.contains(e.target)) return;
                    if (btn && btn.contains(e.target)) return;
                    hideRoketatarDataPanel();
                },
                { passive: true }
            );
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') hideRoketatarDataPanel();
            });
        }
    }

    function openRoketatarDataPanel() {
        mountRoketatarDataPanel();
        const panel = document.getElementById('roketatar-data-flyout');
        if (!panel) return;
        hideThemeFlyout();
        if (typeof hideCategoryFlyout === 'function') hideCategoryFlyout();
        panel.classList.add('is-visible');
        document.getElementById('dock-data-btn')?.classList.add('is-active');
        vxFxPause();
        vxApplyPanelBadges();
        vxPrefetchPanelBadges(false);
        vxActivatePanelTab(vxPanelTab);
    }

    function hideRoketatarDataPanel() {
        const panel = document.getElementById('roketatar-data-flyout');
        if (panel) panel.classList.remove('is-visible');
        document.getElementById('dock-data-btn')?.classList.remove('is-active');
        vxFxResume();
    }

    function toggleRoketatarDataPanel() {
        const panel = document.getElementById('roketatar-data-flyout');
        if (panel && panel.classList.contains('is-visible')) hideRoketatarDataPanel();
        else openRoketatarDataPanel();
    }

    // -------------------------------------------------------------
    // Rank Görünümü — istemci taraflı rütbe rozeti/tik değişimi (yalnız kendi ekranında)
    // -------------------------------------------------------------
    const VX_RV_KEY = 'roketatar-rankview-v2';
    const VX_RV_RANKS = [
        { id: 'yeni', label: 'Yeni Üye' },
        { id: 'bronz', label: 'Bronz Üye' },
        { id: 'silver', label: 'Silver Üye' },
        { id: 'platinum', label: 'Platinum Üye' },
        { id: 'gold', label: 'Gold Üye' },
        { id: 'diamond', label: 'Diamond Üye' },
        { id: 'master', label: 'Master Üye' },
        { id: 'efsane', label: 'Efsane Üye' },
        { id: 'prime', label: 'Prime Üye' },
        { id: 'kidemli', label: 'Kıdemli Üye' },
        { id: 'reverser', label: 'Developer' },
        { id: 'vipsatici', label: 'Trusted Seller' },
        { id: 'vipuye', label: 'VIP Üye' },
        { id: 'sharer', label: 'Sharer' },
        { id: 'banned', label: 'Banned' },
        { id: 'kurucu', label: 'Kurucu' },
        { id: 'administrator', label: 'Administrator' },
        { id: 'coadmin', label: 'Co-Admin' },
        { id: 'supermod', label: 'Super Mod' },
        { id: 'yonetici', label: 'Yönetici' },
        { id: 'moderator', label: 'Moderatör' },
        { id: 'comod', label: 'CO-Moderatör' },
        { id: 'denememod', label: 'Deneme Mod' },
        { id: 'emekli', label: 'EMEKLİ MOD' }
    ];
    const VX_RV_NAME_STYLES = {
        gold: 'username--style16',
        diamond: 'username--style34',
        master: 'username--style27',
        efsane: 'username--style43',
        prime: 'username--style50',
        kidemli: 'username--style52',
        reverser: 'username--style55',
        vipsatici: 'username--style39',
        comod: 'username--style18 username--staff username--moderator',
        denememod: 'username--style23 username--staff username--moderator',
        kurucu: 'username--style3 username--staff username--moderator username--admin',
        administrator: 'username--style38 username--staff username--moderator',
        moderator: 'username--style4 username--staff username--moderator',
        banned: 'username--style25',
        yonetici: 'username--style20 username--staff username--moderator',
        supermod: 'username--style19 username--staff username--moderator',
        coadmin: 'username--style42 username--staff username--moderator',
        vipuye: 'username--style42',
        sharer: 'username--style53'
    };
    const VX_RV_TICK_PATH =
        'M332.73 178.37c-3.85-3.88-10.11-3.9-13.98-.06l-87.36 86.66-37.88-38.19c-3.84-3.88-10.11-3.9-13.98-.06l-23.4 23.21c-3.88 3.85-3.9 10.11-.06 13.98l68.05 68.6c3.85 3.88 10.11 3.9 13.98.06l117.78-116.83c3.88-3.85 3.9-10.11.06-13.98l-23.21-23.39zM512 256c0-36.5-18.8-68.4-46.7-86.7 6.8-32.9-2.7-68.7-28.3-94.3-25.6-25.7-61.5-35.1-94.3-28.3C324.2 18.7 292.3 0 256 0s-68.3 18.7-86.7 46.7C136.4 39.9 100.6 49.4 75 75c-25.7 25.6-35.1 61.5-28.3 94.3C18.6 187.8 0 219.8 0 256c0 36.3 18.7 68.3 46.7 86.7-6.8 32.9 2.7 68.7 28.3 94.3 25.6 25.7 61.2 35.1 94.3 28.3 18.5 28.1 50.5 46.7 86.7 46.7 36.4 0 68.3-18.8 86.7-46.7 33.1 6.8 68.7-2.7 94.3-28.3 25.7-25.6 35.1-61.5 28.3-94.3 28.1-18.5 46.7-50.5 46.7-86.7zm-108.3 61.3c9.1 19.9 30.3 54.8-.7 85.8-28 28-55.3 14.5-85.8.7-7.7 20.6-17.3 60.2-61.2 60.2-45.3 0-54.7-42.8-61.2-60.2-21.1 9.6-54.9 30.2-85.9-.8-32-32-8.4-68.9-.7-85.8C87.6 309.5 48 299.9 48 256c0-45.3 42.8-54.7 60.3-61.3-9.1-19.9-30.3-54.8.7-85.8 32-32 68.9-8.4 85.8-.7C202.5 87.6 212.1 48 256 48c45.3 0 54.7 42.8 61.2 60.4 19.9-9.1 54.8-30.3 85.8.7 32 32 8.4 68.9.7 85.8 20.6 7.7 60.2 17.3 60.2 61.2 0 45.3-42.8 54.7-60.2 61.2z';

    let vxRvObserver = null;
    let vxRvApplyTimer = null;
    const vxRvMemberCache = new Map();
    let vxRvNextPage = 1;
    let vxRvTotalPages = 0;
    let vxRvLoading = false;
    let vxRvAutoLoading = false;
    let vxRvSearch = '';
    let vxRvGridPage = 0;
    const VX_RV_PAGE_SIZE = 120;

    function vxRvDefaultState() {
        return { self: { rank: '', tick: true }, bulk: { rank: '', tick: true }, users: {} };
    }

    function vxRvState() {
        try {
            const raw = JSON.parse(loadPref(VX_RV_KEY, 'null'));
            if (!raw || typeof raw !== 'object') return vxRvDefaultState();
            const st = vxRvDefaultState();
            if (raw.self && typeof raw.self === 'object') {
                st.self.rank = vxRvRank(raw.self.rank) ? raw.self.rank : '';
                st.self.tick = raw.self.tick !== false;
            }
            if (raw.bulk && typeof raw.bulk === 'object') {
                st.bulk.rank = vxRvRank(raw.bulk.rank) ? raw.bulk.rank : '';
                st.bulk.tick = raw.bulk.tick !== false;
            }
            if (raw.users && typeof raw.users === 'object') {
                for (const [name, val] of Object.entries(raw.users)) {
                    if (!val || typeof val !== 'object') continue;
                    st.users[name.toLowerCase()] = {
                        rank: vxRvRank(val.rank) ? val.rank : '',
                        tick: val.tick !== false
                    };
                }
            }
            return st;
        } catch (_) {
            return vxRvDefaultState();
        }
    }

    function vxRvSaveState(st) {
        savePref(VX_RV_KEY, JSON.stringify(st));
    }

    function vxRvRank(id) {
        return VX_RV_RANKS.find((r) => r.id === id) || null;
    }

    function vxRvTickHtml() {
        return `<i class="fa--xf fa-fw far fa-badge-check vx-rv-tick" aria-hidden="true"><svg viewBox="0 0 512 512" role="img"><path d="${VX_RV_TICK_PATH}"></path></svg></i>`;
    }

    function vxRvCleanName(el) {
        if (!el) return '';
        const clone = el.cloneNode(true);
        clone.querySelectorAll('i, svg, .vx-rv-tick').forEach((n) => n.remove());
        return vxClean(clone.textContent);
    }

    function vxRvAnchorName(anchor) {
        return vxRvCleanName(anchor);
    }

    function vxRvNameTarget(anchor) {
        if (!anchor) return null;
        return anchor.querySelector('span.username--style, span[class*="username--"]') || anchor.querySelector('span') || anchor;
    }

    function vxRvOwnerEl(banner) {
        let node = banner.parentElement;
        for (let depth = 0; node && depth < 8; depth++, node = node.parentElement) {
            if (node === document.body) break;
            const u = node.querySelector('.username, .memberHeader-name a, .memberHeader-name');
            if (u && u !== banner) return u;
        }
        return null;
    }

    function vxRvMe() {
        let name = vxCurrentUsername();
        if (name) return name;
        const el = document.querySelector('.p-navgroup-link--user .p-navgroup-linkText, .p-navgroup-link--user');
        if (!el) return '';
        return vxRvCleanName(el).toLowerCase();
    }

    function vxRvRankFor(st, name, me) {
        if (!name) return null;
        if (me && name === me) return vxRvRank(st.self.rank);
        const u = st.users[name];
        if (u && u.rank) return vxRvRank(u.rank);
        if (st.bulk.rank) return vxRvRank(st.bulk.rank);
        return null;
    }

    function vxRvTickFor(st, name, me) {
        if (!name) return false;
        if (me && name === me) return st.self.tick !== false;
        const u = st.users[name];
        if (u && typeof u.tick === 'boolean') return u.tick;
        return st.bulk.tick !== false;
    }

    function vxRvRestoreBanner(banner) {
        if (!banner || !banner.hasAttribute('data-vx-rv-orig-class')) return;
        banner.className = banner.getAttribute('data-vx-rv-orig-class');
        banner.innerHTML = banner.getAttribute('data-vx-rv-orig-html') || '';
        banner.removeAttribute('data-vx-rv-orig-class');
        banner.removeAttribute('data-vx-rv-orig-html');
        banner.removeAttribute('data-vx-rv-rank');
    }

    function vxRvRestoreName(el) {
        if (!el) return;
        el.querySelectorAll('.vx-rv-tick').forEach((n) => n.remove());
        if (!el.hasAttribute('data-vx-rv-name-orig-class')) return;
        el.className = el.getAttribute('data-vx-rv-name-orig-class');
        el.removeAttribute('data-vx-rv-name-orig-class');
        el.removeAttribute('data-vx-rv-rank');
    }

    function vxRvStyleName(anchor, rank) {
        const target = vxRvNameTarget(anchor);
        if (!target) return;
        const mapped = VX_RV_NAME_STYLES[rank.id];
        if (!mapped) {
            vxRvRestoreName(target);
            return;
        }
        if (!target.hasAttribute('data-vx-rv-name-orig-class')) {
            target.setAttribute('data-vx-rv-name-orig-class', target.className);
        }
        if (target.className !== mapped) target.className = mapped;
        target.setAttribute('data-vx-rv-rank', rank.id);
    }

    function vxRvAddTick(anchor) {
        const target = vxRvNameTarget(anchor);
        if (!target) return;
        const existing = target.querySelector('.vx-rv-tick');
        if (existing && existing === target.lastElementChild) return;
        target.querySelectorAll('.vx-rv-tick').forEach((n) => n.remove());
        target.insertAdjacentHTML('beforeend', vxRvTickHtml());
    }

    function vxRvRemoveTick(anchor) {
        if (!anchor) return;
        anchor.querySelectorAll('.vx-rv-tick').forEach((n) => n.remove());
        const target = vxRvNameTarget(anchor);
        if (target && target !== anchor) target.querySelectorAll('.vx-rv-tick').forEach((n) => n.remove());
    }

    // Kayıtlı rank/tik seçimlerini sayfadaki .userBanner ve .username düğümlerine uygular.
    function vxRvApply() {
        const st = vxRvState();
        const me = vxRvMe();

        document.querySelectorAll('.userBanner').forEach((banner) => {
            if (banner.closest('#vx-rankview-panel')) return;
            const ownerEl = vxRvOwnerEl(banner);
            const name = ownerEl ? vxRvAnchorName(ownerEl).toLowerCase() : '';
            const rank = vxRvRankFor(st, name, me);
            if (!rank) {
                if (banner.hasAttribute('data-vx-rv-orig-class')) vxRvRestoreBanner(banner);
                return;
            }
            if (!banner.hasAttribute('data-vx-rv-orig-class')) {
                banner.setAttribute('data-vx-rv-orig-class', banner.className);
                banner.setAttribute('data-vx-rv-orig-html', banner.innerHTML);
            }
            const cls = `userBanner cg-rank cg-${rank.id} message-userBanner`;
            if (banner.className !== cls || banner.getAttribute('data-vx-rv-rank') !== rank.id) {
                banner.className = cls;
                banner.setAttribute('data-vx-rv-rank', rank.id);
                banner.innerHTML = `<span class="userBanner-before"></span><strong>${vxEsc(rank.label)}</strong><span class="userBanner-after"></span>`;
            }
        });

        document.querySelectorAll('.username').forEach((anchor) => {
            if (anchor.closest('#vx-rankview-panel')) return;
            const name = vxRvAnchorName(anchor).toLowerCase();
            const rank = vxRvRankFor(st, name, me);
            if (!rank) {
                const target = vxRvNameTarget(anchor);
                if (target) vxRvRestoreName(target);
                anchor.querySelectorAll('.vx-rv-tick').forEach((n) => n.remove());
                return;
            }
            vxRvStyleName(anchor, rank);
            if (vxRvTickFor(st, name, me)) vxRvAddTick(anchor);
            else vxRvRemoveTick(anchor);
        });
    }

    function vxRvScheduleApply() {
        if (vxRvApplyTimer) return;
        vxRvApplyTimer = setTimeout(() => {
            vxRvApplyTimer = null;
            vxRvApply();
        }, 80);
    }

    function vxRvRankOptions(selected) {
        return `<option value="">— Değiştirme —</option>` + VX_RV_RANKS.map((r) => `<option value="${r.id}"${r.id === selected ? ' selected' : ''}>${vxEsc(r.label)}</option>`).join('');
    }

    function vxRvRankFromStyle(styleClass) {
        const cls = (styleClass || '').trim();
        if (!cls) return null;
        for (const [rankId, mapped] of Object.entries(VX_RV_NAME_STYLES)) {
            if (mapped.split(/\s+/)[0] === cls.split(/\s+/)[0]) return vxRvRank(rankId);
        }
        // Özel isim stili olmayan rütbeler (örn. staff sınıfı) için tahmin yapılmaz
        if (/username--staff/.test(cls)) return null;
        return null;
    }

    function vxRvRankFromMessages(count) {
        const n = Number(count) || 0;
        if (n >= 20000) return vxRvRank('kidemli');
        if (n >= 5000) return vxRvRank('prime');
        if (n >= 2000) return vxRvRank('efsane');
        if (n >= 900) return vxRvRank('master');
        if (n >= 500) return vxRvRank('diamond');
        if (n >= 250) return vxRvRank('gold');
        if (n >= 100) return vxRvRank('platinum');
        if (n >= 50) return vxRvRank('silver');
        if (n >= 20) return vxRvRank('bronz');
        return vxRvRank('yeni');
    }

    function vxRvParseMemberRows(doc) {
        const found = [];
        doc.querySelectorAll('.contentRow').forEach((row) => {
            const userLink = row.querySelector('a.username[href^="/members/"], .contentRow-header a[href^="/members/"]');
            if (!userLink) return;
            const name = vxClean(userLink.textContent);
            if (!name) return;
            const key = name.toLowerCase();
            const inner = userLink.querySelector('span');
            const avatarImg = row.querySelector('.avatar img');
            const avatarEl = row.querySelector('.avatar');
            const msgDd = [...row.querySelectorAll('dl.pairs dt')].find((dt) => /Mesajlar/i.test(dt.textContent));
            const messages = msgDd ? Number((msgDd.nextElementSibling?.textContent || '').replace(/[^0-9]/g, '')) || 0 : 0;
            const avatar = avatarImg ? avatarImg.getAttribute('src') : '';
            const defaultColor = avatarEl ? avatarEl.getAttribute('style') || '' : '';
            found.push({
                key,
                name,
                href: userLink.getAttribute('href'),
                styleClass: inner ? inner.className : '',
                messages,
                avatar,
                defaultColor
            });
        });
        return found;
    }

    const vxRvSleep = (ms) => new Promise((res) => setTimeout(res, ms));

    async function vxRvFetchMemberPages(count) {
        const pages = [];
        for (let i = 0; i < count; i++) pages.push(vxRvNextPage + i);
        return Promise.all(
            pages.map(async (page) => {
                try {
                    const res = await fetch('/members/list/?page=' + page, { credentials: 'include' });
                    if (!res.ok) return null;
                    return new DOMParser().parseFromString(await res.text(), 'text/html');
                } catch (_) {
                    return null;
                }
            })
        );
    }

    function vxRvParseProfile(doc) {
        const userLink = doc.querySelector('.memberHeader-name a.username, .memberHeader-main a.username, .memberHeader-main .username, h1 .username');
        const titleName = vxClean((doc.title || '').split('|')[0]);
        const name = userLink ? vxRvCleanName(userLink) : titleName;
        if (!name || /giriş yap|login/i.test(name)) return null;
        const key = name.toLowerCase();
        const inner = userLink ? userLink.querySelector('span') : null;
        const banner = doc.querySelector('.memberHeader-banners .userBanner, .userBanner');
        const bannerClass = banner ? [...banner.classList].find((c) => c.startsWith('cg-') && c !== 'cg-rank') || '' : '';
        const avatarImg = doc.querySelector('.memberHeader-avatar img, .memberHeader-main .avatar img, .memberHeader .avatar img, .memberHeader-main img');
        const href = (userLink && userLink.getAttribute('href')) || doc.querySelector('.memberHeader-avatar a[href^="/members/"], .memberHeader-main a[href^="/members/"]')?.getAttribute('href') || '';
        return {
            key,
            name,
            href,
            styleClass: inner && inner.className ? inner.className : bannerClass ? 'rank:' + bannerClass : '',
            messages: 0,
            avatar: avatarImg ? avatarImg.getAttribute('src') : '',
            defaultColor: ''
        };
    }

    async function vxRvLookupUser(query) {
        const q = vxClean(query);
        if (q.length < 2) return null;
        try {
            const url = location.origin + '/members/?username=' + encodeURIComponent(q);
            const res = await fetch(url, { credentials: 'include' });
            if (!res.ok) return null;
            const html = await res.text();
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const profile = vxRvParseProfile(doc);
            if (profile) {
                vxRvMemberCache.set(profile.key, profile);
                return profile;
            }
            const rows = vxRvParseMemberRows(doc);
            let first = null;
            for (const u of rows) {
                if (!vxRvMemberCache.has(u.key)) vxRvMemberCache.set(u.key, u);
                if (!first) first = u;
            }
            return first;
        } catch (_) {
            return null;
        }
    }

    async function vxRvLoadMembersBatch(count = 8, render = true) {
        if (vxRvLoading) return;
        vxRvLoading = true;
        try {
            const results = await vxRvFetchMemberPages(count);
            for (const doc of results) {
                if (!doc) continue;
                const max = Math.max(0, ...[...doc.querySelectorAll('a[href*="page="]')].map((a) => Number((a.getAttribute('href').match(/page=(\d+)/) || [])[1] || 0)));
                if (max > vxRvTotalPages) vxRvTotalPages = max;
                for (const u of vxRvParseMemberRows(doc)) {
                    if (!vxRvMemberCache.has(u.key)) vxRvMemberCache.set(u.key, u);
                }
            }
            vxRvNextPage += count;
            const countEl = document.getElementById('vx-rv-grid-count');
            if (countEl) {
                countEl.textContent = `${vxRvMemberCache.size.toLocaleString('tr-TR')} kullanıcı yüklendi${vxRvTotalPages ? ' / ~' + (vxRvTotalPages * 5).toLocaleString('tr-TR') : ''}`;
            }
            if (render) vxRvRenderGrid();
        } finally {
            vxRvLoading = false;
        }
    }

    async function vxRvAutoLoad() {
        if (vxRvAutoLoading) return;
        vxRvAutoLoading = true;
        let batches = 0;
        while (true) {
            if (!document.getElementById('vx-rankview-panel')) break;
            if (vxRvTotalPages && vxRvNextPage > vxRvTotalPages) break;
            try {
                await vxRvLoadMembersBatch(8, false);
            } catch (_) {
                await vxRvSleep(400);
            }
            batches++;
            if (batches % 5 === 0) vxRvRenderGrid();
            await vxRvSleep(80);
        }
        vxRvAutoLoading = false;
        vxRvRenderGrid();
    }

    function vxRvMemberRank(m, st) {
        if (st.users[m.key]?.rank) return vxRvRank(st.users[m.key].rank);
        if (st.bulk.rank) return vxRvRank(st.bulk.rank);
        if (m.styleClass && m.styleClass.startsWith('rank:')) return vxRvRank(m.styleClass.slice(5));
        return vxRvRankFromStyle(m.styleClass) || vxRvRankFromMessages(m.messages);
    }

    function vxRvRenderGrid() {
        const host = document.getElementById('vx-rv-grid');
        if (!host) return;
        const st = vxRvState();
        const me = vxRvMe();
        const q = vxRvSearch.toLowerCase();
        const all = [...vxRvMemberCache.values()];
        const pageItems = all.filter((u) => !q || u.name.toLowerCase().includes(q));

        const countEl = document.getElementById('vx-rv-grid-count');
        if (countEl) {
            countEl.textContent = `${all.length.toLocaleString('tr-TR')} kullanıcı yüklendi${vxRvTotalPages ? ' / ~' + (vxRvTotalPages * 5).toLocaleString('tr-TR') : ''}`;
        }

        if (!pageItems.length) {
            host.innerHTML = `<div class="vx-rv-empty">Kullanıcı bulunamadı.</div>`;
            return;
        }
        host.innerHTML = pageItems
            .map((u) => {
                const rank = vxRvMemberRank(u, st);
                const override = st.users[u.key]?.rank || '';
                const isMe = me && u.key === me;
                const avatarHtml = u.avatar
                    ? `<img src="${vxEsc(u.avatar)}" alt="" loading="lazy">`
                    : `<span class="vx-rv-avatar-letter" style="${vxEsc(u.defaultColor)}">${vxEsc((u.name[0] || '?').toUpperCase())}</span>`;
                return `<div class="vx-rv-card${isMe ? ' is-me' : ''}" data-vx-card="${vxEsc(u.key)}">
                <div class="vx-rv-card-avatar">${avatarHtml}</div>
                <div class="vx-rv-card-name" title="${vxEsc(u.name)}">${vxEsc(u.name)}${isMe ? ' <em class="vx-rv-you">Sen</em>' : ''}</div>
                <div class="vx-rv-card-rank">${rank ? `<span class="userBanner cg-rank cg-${rank.id} message-userBanner"><span class="userBanner-before"></span><strong>${vxEsc(rank.label)}</strong><span class="userBanner-after"></span></span>` : '<span class="vx-rv-empty">—</span>'}</div>
                <select class="vx-rv-card-select" data-vx-user-select="${vxEsc(u.key)}" title="Bu kullanıcının rankını değiştir">${vxRvRankOptions(override)}</select>
                <label class="vx-rv-card-tick" title="Güvenilir Üye tiki"><input type="checkbox" data-vx-user-tick="${vxEsc(u.key)}"${st.users[u.key]?.tick ? ' checked' : ''}><span>tik</span></label>
            </div>`;
            })
            .join('');
    }

    function vxRvSyncPanel() {
        const st = vxRvState();
        const selfRank = document.getElementById('vx-rv-self-rank');
        const selfTick = document.getElementById('vx-rv-self-tick');
        const bulkRank = document.getElementById('vx-rv-bulk-rank');
        const bulkTick = document.getElementById('vx-rv-bulk-tick');
        if (selfRank) selfRank.value = st.self.rank || '';
        if (selfTick) selfTick.checked = st.self.tick !== false;
        if (bulkRank) bulkRank.value = st.bulk.rank || '';
        if (bulkTick) bulkTick.checked = st.bulk.tick !== false;
        const prev = document.getElementById('vx-rv-preview');
        if (selfRank && prev) {
            const rank = vxRvRank(selfRank.value);
            prev.innerHTML = rank
                ? `<span class="userBanner cg-rank cg-${vxEsc(rank.id)} message-userBanner"><span class="userBanner-before"></span><strong>${vxEsc(rank.label)}</strong><span class="userBanner-after"></span></span>` +
                  (st.self.tick !== false ? `<span class="vx-rv-preview-tick">${vxRvTickHtml()}</span>` : '')
                : `<span class="vx-rv-empty">Rank seçilmedi</span>`;
        }
    }

    function mountRankViewPanel() {
        if (!document.body) return;
        const me = vxRvMe();
        let panel = document.getElementById('vx-rankview-panel');
        if (!panel) {
            panel = document.createElement('div');
            panel.id = 'vx-rankview-panel';
            panel.className = 'vx-rv-panel vx-rv-panel--wide';
            panel.setAttribute('role', 'dialog');
            panel.setAttribute('aria-label', 'Rank Görünümü');
            panel.innerHTML = `
                <div class="vx-rv-head">
                    <span class="vx-rv-title">Rank Görünümü</span>
                    <button type="button" class="vx-rv-close" aria-label="Kapat">×</button>
                </div>
                <div class="vx-rv-body">
                    <section class="vx-rv-section">
                        <div class="vx-rv-section-title">Kendim${me ? ` <span class="vx-rv-me-name">${vxEsc(me)}</span>` : ''}</div>
                        <label class="vx-rv-field">
                            <span>Rank</span>
                            <select id="vx-rv-self-rank">${vxRvRankOptions('')}</select>
                        </label>
                        <label class="vx-rv-check">
                            <input type="checkbox" id="vx-rv-self-tick" checked>
                            <span>Güvenilir Üye tiki</span>
                        </label>
                        <div class="vx-rv-preview-wrap">
                            <span class="vx-rv-preview-label">Önizleme</span>
                            <div id="vx-rv-preview" class="vx-rv-preview"></div>
                        </div>
                    </section>

                    <section class="vx-rv-section">
                        <div class="vx-rv-section-title">Tümüne Uygula</div>
                        <label class="vx-rv-field">
                            <span>Toplu rank</span>
                            <select id="vx-rv-bulk-rank">${vxRvRankOptions('')}</select>
                        </label>
                        <label class="vx-rv-check">
                            <input type="checkbox" id="vx-rv-bulk-tick" checked>
                            <span>Herkese Güvenilir Üye tiki</span>
                        </label>
                        <button type="button" id="vx-rv-bulk-clear" class="vx-rv-btn">Toplu seçimi temizle</button>
                    </section>

                    <section class="vx-rv-section vx-rv-section--users">
                        <div class="vx-rv-section-title vx-rv-section-title--row">
                            <span>Forum Kullanıcıları</span>
                            <span id="vx-rv-grid-count" class="vx-rv-grid-count"></span>
                        </div>
                        <input id="vx-rv-search" class="vx-rv-input" type="search" placeholder="Kullanıcı ara…">
                        <div id="vx-rv-grid" class="vx-rv-grid"><div class="vx-rv-empty">Kullanıcılar yükleniyor…</div></div>
                        <button type="button" id="vx-rv-loadmore" class="vx-rv-btn">Daha fazla (+20)</button>
                    </section>

                    <div class="vx-rv-actions">
                        <button type="button" id="vx-rv-reset" class="vx-rv-btn">Tümünü Sıfırla</button>
                    </div>
                    <div class="vx-rv-note">Yalnızca senin ekranında görünür; sunucudaki rank ve yetkiler değişmez.</div>
                </div>`;
            document.body.appendChild(panel);

            panel.addEventListener('click', (e) => e.stopPropagation());
            panel.querySelector('.vx-rv-close')?.addEventListener('click', () => hideRankViewPanel());

            panel.querySelector('#vx-rv-self-rank')?.addEventListener('change', (e) => {
                const st = vxRvState();
                st.self.rank = e.target.value || '';
                vxRvSaveState(st);
                vxRvSyncPanel();
                vxRvApply();
            });
            panel.querySelector('#vx-rv-self-tick')?.addEventListener('change', (e) => {
                const st = vxRvState();
                st.self.tick = e.target.checked;
                vxRvSaveState(st);
                vxRvSyncPanel();
                vxRvApply();
            });
            panel.querySelector('#vx-rv-bulk-rank')?.addEventListener('change', (e) => {
                const st = vxRvState();
                st.bulk.rank = e.target.value || '';
                vxRvSaveState(st);
                vxRvRenderGrid();
                vxRvApply();
            });
            panel.querySelector('#vx-rv-bulk-tick')?.addEventListener('change', (e) => {
                const st = vxRvState();
                st.bulk.tick = e.target.checked;
                vxRvSaveState(st);
                vxRvApply();
            });
            panel.querySelector('#vx-rv-bulk-clear')?.addEventListener('click', () => {
                const st = vxRvState();
                st.bulk = { rank: '', tick: true };
                vxRvSaveState(st);
                vxRvSyncPanel();
                vxRvRenderGrid();
                vxRvApply();
            });
            panel.querySelector('#vx-rv-loadmore')?.addEventListener('click', async (e) => {
                const btn = e.currentTarget;
                if (btn.disabled) return;
                btn.disabled = true;
                btn.textContent = 'Yükleniyor…';
                await vxRvLoadMembersBatch(4, false);
                vxRvRenderGrid();
                btn.disabled = false;
                btn.textContent = 'Daha fazla (+20)';
            });
            let vxRvSearchTimer = null;
            panel.querySelector('#vx-rv-search')?.addEventListener('input', (e) => {
                const val = e.target.value || '';
                vxRvSearch = val;
                vxRvRenderGrid();
                if (vxRvSearchTimer) clearTimeout(vxRvSearchTimer);
                const q = vxClean(val);
                if (q.length < 2) return;
                vxRvSearchTimer = setTimeout(async () => {
                    const found = await vxRvLookupUser(q);
                    if (found && vxRvSearch === val) {
                        vxRvGridPage = 0;
                        vxRvRenderGrid();
                    }
                }, 260);
            });
            panel.querySelector('#vx-rv-reset')?.addEventListener('click', () => {
                vxRvSaveState(vxRvDefaultState());
                vxRvSyncPanel();
                vxRvRenderGrid();
                vxRvApply();
            });

            panel.addEventListener('change', (e) => {
                const sel = e.target.closest?.('[data-vx-user-select]');
                if (sel) {
                    const key = sel.getAttribute('data-vx-user-select').toLowerCase();
                    const st = vxRvState();
                    const cur = st.users[key] || { rank: '', tick: true };
                    cur.rank = sel.value || '';
                    if (!cur.rank && cur.tick) delete st.users[key];
                    else st.users[key] = cur;
                    vxRvSaveState(st);
                    vxRvRenderGrid();
                    vxRvApply();
                    return;
                }
                const tick = e.target.closest?.('[data-vx-user-tick]');
                if (tick) {
                    const key = tick.getAttribute('data-vx-user-tick').toLowerCase();
                    const st = vxRvState();
                    const cur = st.users[key] || { rank: '', tick: true };
                    cur.tick = tick.checked;
                    if (!cur.rank && cur.tick) delete st.users[key];
                    else st.users[key] = cur;
                    vxRvSaveState(st);
                    vxRvRenderGrid();
                    vxRvApply();
                }
            });
        }
        vxRvSyncPanel();
        if (!vxRvMemberCache.size) {
            vxRvLoadMembersBatch(4, true);
        } else {
            vxRvRenderGrid();
        }
        vxRvApply();
        if (!vxRvObserver) {
            vxRvObserver = new MutationObserver(() => vxRvScheduleApply());
            vxRvObserver.observe(document.body, { childList: true, subtree: true });
        }
    }

    function showRankViewPanel() {
        mountRankViewPanel();
        const panel = document.getElementById('vx-rankview-panel');
        if (!panel) return;
        hideThemeFlyout();
        if (typeof hideCategoryFlyout === 'function') hideCategoryFlyout();
        if (typeof hideRoketatarDataPanel === 'function') hideRoketatarDataPanel();
        panel.classList.add('is-visible');
        document.getElementById('dock-rank-btn')?.classList.add('is-active');
    }

    function hideRankViewPanel() {
        const panel = document.getElementById('vx-rankview-panel');
        if (panel) panel.classList.remove('is-visible');
        document.getElementById('dock-rank-btn')?.classList.remove('is-active');
    }

    function toggleRankViewPanel() {
        const panel = document.getElementById('vx-rankview-panel');
        if (panel && panel.classList.contains('is-visible')) hideRankViewPanel();
        else showRankViewPanel();
    }

    // Üst menü yatay kaydırma okları (XenForo hScroller'ı devre dışı kaldığında kendi kaydırmamız)
    let vxNavArrowsBound = false;
    function vxInitNavArrows() {
        if (vxNavArrowsBound) return;
        vxNavArrowsBound = true;
        // Tekerlek dikey olsa bile üst menüde yatay kaydırmaya çevir; oklar kullanılmıyor.
        document.addEventListener(
            'wheel',
            (e) => {
                const scroller = e.target && e.target.closest ? e.target.closest('.p-nav-scroller .hScroller-scroll') : null;
                if (!scroller) return;
                if (scroller.scrollWidth <= scroller.clientWidth) return;
                const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
                if (!delta) return;
                e.preventDefault();
                scroller.scrollLeft += delta;
            },
            { passive: false }
        );
    }

    function vxExtVersion() {
        try {
            if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.getManifest === 'function') {
                return String(chrome.runtime.getManifest().version || '');
            }
        } catch (_) {
            /* yut */
        }
        return '';
    }

    // Güncelleme bildirimi: eklenti sürümü değiştiyse kullanıcıya bir kez toast göster.
    function vxAnnounceVersionUpdate() {
        try {
            if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
            if (!chrome.runtime || typeof chrome.runtime.getManifest !== 'function') return;
            const cur = String(chrome.runtime.getManifest().version || '');
            if (!cur) return;
            const k = 'rk_seen_version_tema';
            chrome.storage.local.get(k, (g) => {
                const seen = g && g[k];
                if (seen && String(seen) !== cur) {
                    try {
                        vxPushToast({
                            title: 'Roketatar Tema güncellendi',
                            subtitle: `sürüm ${seen} → ${cur}`,
                            badge: 'YENİ',
                            kind: 'admin',
                            urgent: true
                        });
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

    // Tüm bileşenleri bağlar; gecikmeli init'leri planlar ve küresel dinleyicileri ekler.
    function finalizeBoot() {
        vxAnnounceVersionUpdate();
        syncRootAttrs();
        ensureSvgDefs();
        ensureFonts();
        mountBodyLayers();
        mountThemeFlyout();
        mountSpatialDock();
        setTimeout(mountRankViewPanel, 600);
        initCollapsibleSidebar();
        watchSidebarMutations();
        initCollapsibleCategories();
        watchCategoryMutations();
        setTimeout(initCollapsibleSidebar, 400);
        setTimeout(initCollapsibleSidebar, 1200);
        setTimeout(initCollapsibleCategories, 400);
        setTimeout(initCollapsibleCategories, 1200);
        if (!vxJobFlushBound) {
            vxJobFlushBound = true;
            window.addEventListener('pagehide', vxJobFlushAll);
            document.addEventListener('visibilitychange', () => {
                if (document.hidden) vxJobFlushAll();
            });
        }
        vxResumePersistedJobs();
        vxMountDetailSections();
        mountRoketatarDataPanel();
        initAdminOnlineWatcher();
        initNewThreadWatcher();
        initNewMessageWatcher();
        setTimeout(vxUpdateNotifyToolbar, 500);
        setTimeout(() => {
            vxMountDetailSections();
        }, 800);
        mountTopNavControls();
        vxInitNavArrows();
        tagLayoutHooks();
        syncHeaderInlineBg();

        setTimeout(tagLayoutHooks, 400);
        setTimeout(tagLayoutHooks, 1200);

        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();

        window.addEventListener('pointermove', onPointerMove, { passive: true });
        document.addEventListener('pointerleave', onPointerLeave, { passive: true });

        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && isEnabled && fxEnabled) {
                if (currentEngine === 'aura') {
                    wakeShaderLoop();
                } else {
                    startDustAnimation();
                }
            } else {
                if (dustRaf) cancelAnimationFrame(dustRaf);
                dustRaf = null;
                glRunning = false;
            }
        });

        if (!prefersReducedMotion) {
            vxIdle(() => {
                if (currentEngine === 'aura' && fxEnabled && isEnabled) wakeShaderLoop();
                else if (currentEngine === 'soft' && fxEnabled && isEnabled) startDustAnimation();
            }, 1200);
        }

        document.addEventListener(
            'click',
            (e) => {
                const themeFly = document.getElementById('soft-dock-theme-flyout');
                const drawerBtn = document.getElementById('dock-drawer-btn');
                if (themeFly && themeFly.classList.contains('is-visible')) {
                    if (!themeFly.contains(e.target) && (!drawerBtn || !drawerBtn.contains(e.target))) {
                        hideThemeFlyout();
                    }
                }
            },
            { passive: true }
        );

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                hideThemeFlyout();
                hideCategoryFlyout();
            } else if (e.altKey && (e.key === 't' || e.key === 'T')) {
                e.preventDefault();
                toggleThemeFlyout();
            }
        });
    }

    // Durum rozeti ayrimi: metne gore data-vx-label (orn. inceleniyor / satiyorum)
    function vxLabelSlug(raw) {
        const map = { İ: 'i', I: 'i', ı: 'i', Ş: 's', ş: 's', Ğ: 'g', ğ: 'g', Ü: 'u', ü: 'u', Ö: 'o', ö: 'o', Ç: 'c', ç: 'c' };
        return String(raw || '')
            .trim()
            .replace(/[İIıŞşĞğÜüÖöÇç]/g, (ch) => map[ch] || ch)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
    }
    function vxTagStatusLabels(root) {
        const scope = root && root.querySelectorAll ? root : document;
        scope.querySelectorAll('.label:not(.vx-tool-label)').forEach((el) => {
            const slug = vxLabelSlug(el.textContent);
            if (slug && el.getAttribute('data-vx-label') !== slug) {
                el.setAttribute('data-vx-label', slug);
            }
        });
    }
    function vxObserveStatusLabels() {
        vxTagStatusLabels(document);
        if (typeof MutationObserver === 'undefined') return;
        let queued = false;
        const mo = new MutationObserver((muts) => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => {
                queued = false;
                let dirty = false;
                for (const m of muts) {
                    if (m.type === 'childList' && m.addedNodes.length) {
                        dirty = true;
                        break;
                    }
                }
                if (dirty) vxTagStatusLabels(document);
            });
        });
        mo.observe(document.documentElement, { childList: true, subtree: true });
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', vxObserveStatusLabels, { once: true });
    } else {
        vxObserveStatusLabels();
    }

    syncRootAttrs();
    ensureSvgDefs();
    try {
        window.__rkThemeNs && window.__rkThemeNs.vxInitAvatarDownload();
    } catch (_) {
        /* yut */
    }

    // Otomatik güncelleme: yeni sürüm yüklendiğinde sayfayı yenile
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
        chrome.runtime.onMessage.addListener((req) => {
            if (req && req.type === 'RK_PAGE_RELOAD') {
                try {
                    location.reload();
                } catch (_) {
                    /* yut */
                }
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', finalizeBoot, { once: true });
    } else {
        finalizeBoot();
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
