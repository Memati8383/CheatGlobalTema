// Roketatar Tema — konu (thread) araçları katmanı.
// Konu içi arama, OP filtresi, sessiz kelimeler, canlı konu, sonsuz kaydırma, medya galerisi,
// taslak/şablon kaydı ve Froala araç çubuğu düğmeleri burada yaşar.
// soft-theme.js'den sonra yüklenir; onunla yalnız DOM üzerinden haberleşir.
(() => {
    'use strict';
    if (window.__rkExtrasLoaded) return;
    window.__rkExtrasLoaded = true;

    // ---------- sabitler / depolama anahtarları ----------
    const K_MUTE = 'rk_extra_mute_words_v1';
    const K_DRAFT_PREFIX = 'rk_extra_draft_v1::';
    const K_TEMPLATES = 'rk_extra_templates_v1';
    const K_LIVE = 'rk_extra_live_thread_v1';
    const LIVE_INTERVAL_MS = 25000;
    const SCROLL_THRESHOLD_PX = 600;

    const lsGet = (k, d) => {
        try {
            const v = localStorage.getItem(k);
            return v === null ? d : v;
        } catch (_) {
            return d;
        }
    };
    const lsSet = (k, v) => {
        try {
            localStorage.setItem(k, v);
        } catch (_) {
            console.warn('[Roketatar] storage hatası:', _);
        }
    };
    const js = (k, d) => {
        try {
            return JSON.parse(lsGet(k, '')) || d;
        } catch (_) {
            return d;
        }
    };

    // ---------- yardımcılar (DOM seçicileri, kaçış, Türkçe normalize) ----------
    const postSelector = 'article.message.message--post, article.message';
    const getPosts = (root = document) => Array.from(root.querySelectorAll(postSelector));
    const getBody = (post) => post.querySelector('.message-body, .messageContent, .bbWrapper') || post;
    const getAuthor = (post) => (post.getAttribute('data-author') || post.querySelector('.message-name .username, .username')?.textContent || '').trim();
    const getPostId = (post) => post.getAttribute('data-content') || post.id || '';
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const norm = (s) => String(s || '').toLocaleLowerCase('tr');

    function mutedWords() {
        return js(K_MUTE, [])
            .map((w) => norm(w))
            .filter(Boolean);
    }

    // ---------- konu içi filtre durumu (arama sorgusu, sadece OP) ----------
    const state = {
        query: '',
        onlyOp: false
    };

    function opAuthor() {
        const first = getPosts()[0];
        return first ? getAuthor(first) : '';
    }

    function applyFilters() {
        const words = mutedWords();
        const q = norm(state.query).trim();
        const op = norm(opAuthor());
        for (const post of getPosts()) {
            if (post.closest('#rk-extra-toolbar')) continue;
            const bodyText = norm(getBody(post).textContent || '');
            let hide = false;
            if (q && !bodyText.includes(q)) hide = true;
            if (state.onlyOp && op && norm(getAuthor(post)) !== op) hide = true;
            if (!hide && words.length && words.some((w) => bodyText.includes(w))) hide = true;
            post.classList.toggle('rk-extra-hidden', hide);
        }
        updateFilterCount();
    }

    function updateFilterCount() {
        const el = document.getElementById('rk-extra-filter-count');
        if (!el) return;
        const hidden = getPosts().filter((p) => p.classList.contains('rk-extra-hidden')).length;
        el.textContent = hidden > 0 ? `${hidden} gönderi gizlendi` : '';
    }

    // ---------- konu araç çubuğu (arama, OP, sessiz kelime, canlı, galeri) ----------
})();
