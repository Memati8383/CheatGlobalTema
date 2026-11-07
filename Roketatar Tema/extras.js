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
    function buildToolbar() {
        if (document.getElementById('rk-extra-toolbar')) return;
        const bar = document.createElement('div');
        bar.id = 'rk-extra-toolbar';
        bar.className = 'rk-extra-toolbar';
        bar.innerHTML = `
            <div class="rk-extra-tool-row">
                <input type="search" id="rk-extra-search" class="rk-extra-search" placeholder="Konu içinde ara…" aria-label="Konu içinde ara">
                <button type="button" id="rk-extra-op-btn" class="rk-extra-btn" aria-pressed="false" title="Yalnızca konu sahibinin mesajları">Sadece konu sahibi</button>
                <button type="button" id="rk-extra-gallery-btn" class="rk-extra-btn" title="Konudaki tüm görselleri aç">Galeri</button>
                <button type="button" id="rk-extra-live-btn" class="rk-extra-btn" aria-pressed="false" title="Yeni mesajları otomatik yükle">Canlı</button>
                <button type="button" id="rk-extra-mute-btn" class="rk-extra-btn" title="Sessize alınacak kelimeler">Sessiz kelimeler</button>
                <span id="rk-extra-filter-count" class="rk-extra-count"></span>
            </div>`;
        // Konu başlığını daraltmasın: çubuğu breadcrumb pill'in HEMEN ÜSTÜNE yerleştir.
        const bc = document.querySelector('ul.p-breadcrumbs, .p-breadcrumbs, .p-breadcrumbs--parent');
        if (bc && bc.parentElement) {
            const p = bc.parentElement;
            p.insertBefore(bar, bc);
            // Ebeveyn flex ise satır kırılmasına izin ver — yoksa breadcrumb ezilip boşalıyor.
            try {
                const cs = window.getComputedStyle(p);
                if (cs.display && cs.display.includes('flex') && cs.flexWrap !== 'wrap') {
                    p.style.flexWrap = 'wrap';
                }
            } catch (_) {
                /* yut */
            }
        } else {
            const host = document.querySelector('.p-body-header, .p-body-pageContent, .p-body') || document.body;
            host.prepend(bar);
        }

        const search = bar.querySelector('#rk-extra-search');
        const opBtn = bar.querySelector('#rk-extra-op-btn');
        const galleryBtn = bar.querySelector('#rk-extra-gallery-btn');
        const liveBtn = bar.querySelector('#rk-extra-live-btn');
        const muteBtn = bar.querySelector('#rk-extra-mute-btn');

        let tmr = null;
        search.addEventListener('input', () => {
            clearTimeout(tmr);
            tmr = setTimeout(() => {
                state.query = search.value;
                applyFilters();
            }, 150);
        });

        opBtn.addEventListener('click', () => {
            state.onlyOp = !state.onlyOp;
            opBtn.classList.toggle('is-active', state.onlyOp);
            opBtn.setAttribute('aria-pressed', String(state.onlyOp));
            applyFilters();
        });

        galleryBtn.addEventListener('click', () => openGallery(0));

        // Canlı konu: durum kayıttan gelir
        const livePref = lsGet(K_LIVE, '0') === '1';
        setLiveButton(liveBtn, livePref);
        liveBtn.addEventListener('click', () => {
            const on = !(lsGet(K_LIVE, '0') === '1');
            lsSet(K_LIVE, on ? '1' : '0');
            setLiveButton(liveBtn, on);
            if (on) startLive();
            else stopLive();
        });
        if (livePref) startLive();

        muteBtn.addEventListener('click', () => {
            const cur = js(K_MUTE, []).join(', ');
            const val = window.prompt('Sessize alınacak kelimeler (virgülle ayır):', cur);
            if (val === null) return;
            const arr = val
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
            lsSet(K_MUTE, JSON.stringify(arr));
            applyFilters();
        });

        applyFilters();
    }

    function setLiveButton(btn, on) {
        if (!btn) return;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', String(on));
        btn.textContent = on ? 'Canlı: Açık' : 'Canlı';
    }

    // ---------- sonsuz kaydırma (sayfa sonuna 600px kalınca sonraki sayfayı ekle) ----------
    let scrollBusy = false;
    let scrollDone = false;
    let extraObserver = null;

    function nextPageHref() {
        const a = document.querySelector('a.pageNav-jump--next');
        return a ? a.href : '';
    }

    function postsContainer() {
        const posts = getPosts();
        return posts.length ? posts[0].parentElement : null;
    }

    function appendPostsFromDoc(doc, container, highlight) {
        const incoming = getPosts(doc);
        const existingIds = new Set(getPosts().map(getPostId).filter(Boolean));
        const appended = [];
        for (const post of incoming) {
            const id = getPostId(post);
            if (id && existingIds.has(id)) continue;
            const node = document.importNode(post, true);
            if (highlight) node.classList.add('rk-extra-new');
            node.classList.remove('rk-extra-hidden');
            container.appendChild(node);
            existingIds.add(id);
            appended.push(node);
        }
        return appended;
    }

    function initInfiniteScroll() {
        if (scrollDone) return;
        window.addEventListener(
            'scroll',
            async () => {
                if (scrollBusy || scrollDone) return;
                const href = nextPageHref();
                if (!href) return;
                if (window.innerHeight + window.scrollY < document.documentElement.scrollHeight - SCROLL_THRESHOLD_PX) return;
                scrollBusy = true;
                try {
                    const res = await fetch(href, { credentials: 'same-origin' });
                    if (!res.ok) return;
                    const html = await res.text();
                    const doc = new DOMParser().parseFromString(html, 'text/html');
                    const container = postsContainer();
                    if (!container) return;
                    appendPostsFromDoc(doc, container, false);
                    // Sayfalama linklerini güncelle: yeni sayfanın "sonraki" linki
                    const newNext = doc.querySelector('a.pageNav-jump--next');
                    const oldNext = document.querySelector('a.pageNav-jump--next');
                    if (newNext && oldNext) {
                        oldNext.href = newNext.href;
                    } else if (!newNext && oldNext) {
                        oldNext.remove();
                        scrollDone = true;
                    }
                    // başlık/sayfa nav güncellemesi gerekmez; sadece içerik
                    applyFilters();
                    scheduleDraftScan();
                } catch (_) {
                    // sessiz: sonraki kaydırmada tekrar denenir
                } finally {
                    scrollBusy = false;
                }
            },
            { passive: true }
        );
    }

    // ---------- canlı konu (25 sn'de bir son sayfa kontrolü) ----------
    let liveTimer = null;
    let liveBusy = false;

    function threadLastPageHref() {
        // En büyük sayfa numaralı link
        let best = null;
        let bestN = 1;
        for (const a of document.querySelectorAll('a[href*="/page-"]')) {
            const m = a.href.match(/\/page-(\d+)/);
            if (!m) continue;
            const n = parseInt(m[1], 10);
            if (n > bestN) {
                bestN = n;
                best = a.href;
            }
        }
        return best || location.href;
    }

    function liveToast(text) {
        let el = document.getElementById('rk-extra-live-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'rk-extra-live-toast';
            el.className = 'rk-extra-live-toast';
            document.body.appendChild(el);
        }
        el.textContent = text;
        el.classList.add('is-visible');
        clearTimeout(el.__t);
        el.__t = setTimeout(() => el.classList.remove('is-visible'), 6000);
    }

    async function liveTick() {
        if (liveBusy) return;
        liveBusy = true;
        try {
            const href = threadLastPageHref();
            const res = await fetch(href, { credentials: 'same-origin' });
            if (!res.ok) return;
            const html = await res.text();
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const container = postsContainer();
            if (!container) return;
            const added = appendPostsFromDoc(doc, container, true);
            if (added.length) {
                liveToast(`${added.length} yeni mesaj yüklendi — aşağıda`);
                applyFilters();
            }
        } catch (_) {
            /* fetch/parse hatası — yutulur ama görünür kılınır */
            console.warn('[Roketatar] fetch/parse hatası:', _);
        } finally {
            liveBusy = false;
        }
    }

    function startLive() {
        if (liveTimer) return;
        liveTick();
        liveTimer = setInterval(liveTick, LIVE_INTERVAL_MS);
    }
    function stopLive() {
        if (liveTimer) {
            clearInterval(liveTimer);
            liveTimer = null;
        }
    }

    // ---------- medya galerisi (görsel, video, embed; tam ekran görüntüleyici) ----------
    let galleryIndex = 0;
    let galleryList = [];
    let galleryOverlay = null;

    const IMG_EXT_RE = /\.(?:jpe?g|png|webp|gif|avif|bmp)(?:$|[?#])/i;

    // Video embed sağlayıcıları: iframe src ya da mesaj içindeki bağlantıdan video kimliği çıkar.
    const EMBED_RULES = [
        {
            id: 'youtube',
            name: 'YouTube',
            re: /(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?(?:[^#]*&)?v=|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i,
            watch: (m) => 'https://www.youtube.com/watch?v=' + m[1],
            poster: (m) => 'https://i.ytimg.com/vi/' + m[1] + '/hqdefault.jpg'
        },
        {
            id: 'vimeo',
            name: 'Vimeo',
            re: /(?:vimeo\.com\/(?:video\/|channels\/[^/]+\/|groups\/[^/]+\/videos\/|showcase\/[^/]+\/video\/)?|player\.vimeo\.com\/video\/)(\d+)/i,
            watch: (m) => 'https://vimeo.com/' + m[1],
            poster: (m) => 'https://vumbnail.com/' + m[1] + '.jpg'
        },
        {
            id: 'streamable',
            name: 'Streamable',
            re: /streamable\.com\/(?:e\/|o\/)?([A-Za-z0-9]+)/i,
            watch: (m) => 'https://streamable.com/' + m[1],
            poster: () => ''
        },
        {
            id: 'dailymotion',
            name: 'Dailymotion',
            re: /(?:dailymotion\.com\/(?:video\/|embed\/video\/)|dai\.ly\/)([A-Za-z0-9]+)/i,
            watch: (m) => 'https://www.dailymotion.com/video/' + m[1],
            poster: (m) => 'https://www.dailymotion.com/thumbnail/video/' + m[1]
        },
        {
            id: 'twitter',
            name: 'X (Twitter)',
            re: /(?:twitter\.com|x\.com)\/(?:[A-Za-z0-9_]+\/)?(?:status|statuses)\/(\d+)/i,
            watch: (m) => 'https://x.com/i/status/' + m[1],
            poster: () => ''
        },
        {
            id: 'twitch',
            name: 'Twitch',
            re: /(?:clips\.twitch\.tv\/|twitch\.tv\/[A-Za-z0-9_]+\/clip\/)([A-Za-z0-9_-]+)/i,
            watch: (m) => 'https://clips.twitch.tv/' + m[1],
            poster: () => ''
        }
    ];

    function parseEmbed(url) {
        const raw = String(url || '');
        if (!raw || /^data:/i.test(raw)) return null;
        for (const r of EMBED_RULES) {
            const m = raw.match(r.re);
            if (m) {
                return {
                    kind: 'embed',
                    provider: r.id,
                    name: r.name,
                    videoId: m[1],
                    url: r.watch(m),
                    poster: r.poster(m)
                };
            }
        }
        return null;
    }

    // Görselin en büyük kopyasını bul: saran bağlantı (orijinal) > srcset > src.
    function imgBestSrc(img) {
        const link = img.closest ? img.closest('a') : null;
        if (link) {
            const href = link.getAttribute('href') || '';
            if (href && IMG_EXT_RE.test(href) && !/^data:/i.test(href)) {
                return new URL(href, location.href).href;
            }
        }
        const set = img.getAttribute('srcset') || img.getAttribute('data-srcset') || '';
        if (set) {
            const best = set
                .split(',')
                .map((p) => {
                    const parts = p.trim().split(/\s+/);
                    return { u: parts[0] || '', w: parseFloat(parts[1]) || 0 };
                })
                .filter((c) => c.u)
                .sort((a, b) => b.w - a.w)[0];
            if (best) return new URL(best.u, location.href).href;
        }
        return img.currentSrc || img.src || img.getAttribute('data-src') || '';
    }

    // Videonun en yüksek çözünürlüklü kaynağı: source etiketleri arasından puanla seç.
    function videoBestSrc(video) {
        const cands = [];
        const push = (url, score) => {
            if (!url) return;
            if (/^blob:/i.test(url) || /^data:/i.test(url)) return;
            cands.push({ u: new URL(url, location.href).href, score: score || 0 });
        };
        for (const s of video.querySelectorAll('source')) {
            const attr = s.getAttribute('data-res') || s.getAttribute('data-resolution') || s.getAttribute('data-quality') || '';
            push(s.getAttribute('src') || s.src, parseInt(attr, 10) || 0);
        }
        const vattr = video.getAttribute('data-res') || video.getAttribute('data-resolution') || '';
        push(video.getAttribute('src') || video.currentSrc || video.src, parseInt(vattr, 10) || 0);
        for (const c of cands) {
            if (c.score) continue;
            const m = c.u.match(/(?:^|[^0-9])(\d{3,4})[pP](?:[^0-9]|$)/) || c.u.match(/(?:height=|_|\/)(\d{3,4})(?:[.&/]|$)/);
            if (m) c.score = parseInt(m[1], 10);
        }
        cands.sort((a, b) => b.score - a.score);
        return cands.length ? cands[0].u : '';
    }

    // Konudaki tüm medya: <img>, <video> ve iframe/bağlantı embed'leri (YouTube vb.).
    function threadMedia() {
        const items = [];
        const seen = new Set();
        const add = (item) => {
            if (!item || !item.url || seen.has(item.url)) return;
            seen.add(item.url);
            items.push(item);
        };
        const sel =
            '.message-body img, .messageContent img, .bbWrapper img, ' +
            '.message-body video, .messageContent video, .bbWrapper video, ' +
            '.message-body iframe, .messageContent iframe, .bbWrapper iframe';
        for (const el of document.querySelectorAll(sel)) {
            if (el.tagName === 'IMG') {
                if (el.closest('.rk-embed-facade')) continue; // embed ön yüzü kapak resmi
                const src = imgBestSrc(el);
                if (!src || src.startsWith('data:')) continue;
                const w = el.naturalWidth || el.width || 0;
                if (w && w < 60) continue; // ikonları atla
                add({ kind: 'image', url: src });
            } else if (el.tagName === 'VIDEO') {
                const src = videoBestSrc(el);
                if (!src) continue;
                add({ kind: 'video', url: src, poster: el.poster || '' });
            } else {
                const emb = parseEmbed(el.getAttribute('src') || el.src || el.dataset.rkLazySrc || '');
                if (emb) add(emb);
            }
        }
        // Embed'lenmemiş düz YouTube bağlantıları (bbCode dışında kalmış olabilir).
        for (const a of document.querySelectorAll('.message-body a[href], .messageContent a[href], .bbWrapper a[href]')) {
            const emb = parseEmbed(a.getAttribute('href') || '');
            if (emb) add(emb);
        }
        return items;
    }

    function ensureGallery() {
        if (galleryOverlay) return galleryOverlay;
        const o = document.createElement('div');
        o.id = 'rk-extra-lightbox';
        o.className = 'rk-extra-lightbox';
        o.setAttribute('role', 'dialog');
        o.setAttribute('aria-modal', 'true');
        o.innerHTML = `
            <button type="button" class="rk-extra-lb-close" aria-label="Kapat">×</button>
            <button type="button" class="rk-extra-lb-prev" aria-label="Önceki">‹</button>
            <div class="rk-extra-lb-stage"></div>
            <button type="button" class="rk-extra-lb-next" aria-label="Sonraki">›</button>
            <div class="rk-extra-lb-bar">
                <span class="rk-extra-lb-counter"></span>
                <span class="rk-extra-lb-note" aria-live="polite"></span>
                <button type="button" class="rk-extra-lb-download" title="Bu medyayı en yüksek kalitede indir">İndir</button>
            </div>`;
        document.body.appendChild(o);
        o.addEventListener('click', (e) => {
            if (e.target === o) closeGallery();
        });
        o.querySelector('.rk-extra-lb-close').addEventListener('click', closeGallery);
        o.querySelector('.rk-extra-lb-prev').addEventListener('click', () => stepGallery(-1));
        o.querySelector('.rk-extra-lb-next').addEventListener('click', () => stepGallery(1));
        o.querySelector('.rk-extra-lb-download').addEventListener('click', (e) => {
            e.preventDefault();
            const item = galleryList[galleryIndex];
            if (!item) return;
            const btn = o.querySelector('.rk-extra-lb-download');
            if (item.kind === 'embed') downloadEmbed(item, btn);
            else downloadMedia(item.url, btn);
        });
        document.addEventListener('keydown', (e) => {
            if (!galleryOverlay || !galleryOverlay.classList.contains('is-open')) return;
            if (e.key === 'Escape') closeGallery();
            else if (e.key === 'ArrowLeft') stepGallery(-1);
            else if (e.key === 'ArrowRight') stepGallery(1);
        });
        galleryOverlay = o;
        return o;
    }

    function openGallery(index) {
        galleryList = threadMedia();
        if (!galleryList.length) return;
        galleryIndex = Math.max(0, Math.min(galleryList.length - 1, index || 0));
        const o = ensureGallery();
        o.classList.add('is-open');
        document.body.classList.add('rk-extra-lb-locked');
        renderGallery();
    }

    function closeGallery() {
        if (!galleryOverlay) return;
        galleryOverlay.classList.remove('is-open');
        document.body.classList.remove('rk-extra-lb-locked');
        const stage = galleryOverlay.querySelector('.rk-extra-lb-stage');
        if (stage) stage.replaceChildren(); // arkada video oynamaya devam etmesin
    }

    function stepGallery(dir) {
        if (!galleryList.length) return;
        galleryIndex = (galleryIndex + dir + galleryList.length) % galleryList.length;
        renderGallery();
    }

    function galleryNote(text) {
        const el = galleryOverlay && galleryOverlay.querySelector('.rk-extra-lb-note');
        if (el) el.textContent = text || '';
    }

    function setDownloadBtn(btn, busy, label) {
        if (!btn) return;
        btn.disabled = Boolean(busy);
        btn.textContent = label;
    }

    function renderGallery() {
        if (!galleryOverlay) return;
        const stage = galleryOverlay.querySelector('.rk-extra-lb-stage');
        const item = galleryList[galleryIndex];
        stage.replaceChildren();
        galleryNote('');
        if (!item) return;
        if (item.kind === 'video') {
            const v = document.createElement('video');
            v.className = 'rk-extra-lb-video';
            v.src = item.url;
            if (item.poster) v.poster = item.poster;
            v.controls = true;
            v.autoplay = true;
            v.playsInline = true;
            stage.appendChild(v);
        } else if (item.kind === 'embed') {
            const wrap = document.createElement('a');
            wrap.className = 'rk-extra-lb-embed';
            wrap.href = item.url;
            wrap.target = '_blank';
            wrap.rel = 'noopener';
            wrap.title = item.name + ' üzerinde aç';
            if (item.poster) {
                const img = document.createElement('img');
                img.src = item.poster;
                img.alt = '';
                wrap.appendChild(img);
            }
            const play = document.createElement('span');
            play.className = 'rk-extra-lb-embed-play';
            play.textContent = '▶ ' + item.name + ' bağlantısını aç';
            wrap.appendChild(play);
            stage.appendChild(wrap);
        } else {
            const img = document.createElement('img');
            img.className = 'rk-extra-lb-img';
            img.alt = '';
            img.src = item.url;
            stage.appendChild(img);
        }
        galleryOverlay.querySelector('.rk-extra-lb-counter').textContent = `${galleryIndex + 1} / ${galleryList.length}`;
        setDownloadBtn(galleryOverlay.querySelector('.rk-extra-lb-download'), false, 'İndir');
    }

    const MIME_EXT = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'image/gif': 'gif',
        'image/avif': 'avif',
        'video/mp4': 'mp4',
        'video/webm': 'webm',
        'video/quicktime': 'mov'
    };

    function mediaFileName(url) {
        try {
            const u = new URL(url, location.href);
            const base = (u.pathname.split('/').pop() || 'medya').replace(/\.[a-z0-9]{2,5}$/i, '');
            return base.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 80) || 'medya';
        } catch (_) {
            return 'medya';
        }
    }

    // Doğrudan dosyayı indir (en yüksek kopya). fetch engellenirse sekmeyle aç.
    async function downloadMedia(url, btn) {
        if (!url) return;
        setDownloadBtn(btn, true, 'İndiriliyor…');
        let blob = null;
        try {
            const r = await fetch(url, { credentials: 'include' });
            if (r.ok) {
                const b = await r.blob();
                if (b && b.size >= 64) blob = b;
            }
        } catch (_) {
            console.warn('[Roketatar] medya indirilemedi:', _);
        }
        if (!blob) {
            setDownloadBtn(btn, false, 'İndir');
            try {
                window.open(url, '_blank', 'noopener');
            } catch (_) {
                /* yut */
            }
            return;
        }
        const type = blob.type && blob.type !== 'application/octet-stream' ? blob.type : '';
        const m = url.match(/\.([a-z0-9]{2,5})(?:$|[?#])/i);
        const ext = MIME_EXT[type] || (m ? m[1].toLowerCase() : 'bin');
        const obj = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = obj;
        a.download = mediaFileName(url) + '.' + ext;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(obj), 8000);
        setDownloadBtn(btn, false, 'İndir');
    }

    // Embed (YouTube vb.) indirme: format çözümleme + chrome.downloads arka planda yapılır.
    function downloadEmbed(item, btn) {
        if (!item) return;
        const hasMessaging = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id && chrome.runtime.sendMessage;
        if (!hasMessaging) {
            window.open(item.url, '_blank', 'noopener');
            return;
        }
        setDownloadBtn(btn, true, 'Hazırlanıyor…');
        galleryNote('');
        chrome.runtime.sendMessage({ type: 'rk-embed-download', provider: item.provider, videoId: item.videoId, url: item.url }, (resp) => {
            const err = chrome.runtime.lastError;
            setDownloadBtn(btn, false, 'İndir');
            if (err || !resp || !resp.ok) {
                galleryNote('İndirilemedi' + (resp && resp.error ? ': ' + resp.error : '') + ' — bağlantı açılıyor');
                window.open(item.url, '_blank', 'noopener');
                return;
            }
            galleryNote('İndirme başladı: ' + (resp.filename || 'video'));
        });
    }

    // ---------- konu içi medya indirme düğmeleri (video + embed iframe) ----------
    const MEDIA_DL_SEL = '.message-body video, .messageContent video, .bbWrapper video, ' + '.message-body iframe, .messageContent iframe, .bbWrapper iframe';

    function mediaItemFor(el) {
        if (!el) return null;
        if (el.tagName === 'VIDEO') {
            const url = videoBestSrc(el);
            return url ? { kind: 'video', url } : null;
        }
        return parseEmbed(el.getAttribute('src') || el.src || el.dataset.rkLazySrc || '');
    }

    // Embed iframe'ini tıklanana kadar yükleme: ağır oynatıcı (YouTube ~3 s CPU) sayfa
    // açılışını bekletmesin. Orijinal src data-rk-lazy-src'de durur, tıklayınca yüklenir.
    function installEmbedFacade(el, wrap) {
        if (el.dataset.rkLazy === '1') return;
        const src = el.getAttribute('src') || '';
        const emb = parseEmbed(src);
        if (!emb) return;
        el.dataset.rkLazy = '1';
        el.dataset.rkLazySrc = src;
        wrap.classList.add('rk-embed-wrap');
        try {
            el.removeAttribute('src');
        } catch (_) {
            el.src = 'about:blank';
        }
        const facade = document.createElement('button');
        facade.type = 'button';
        facade.className = 'rk-embed-facade';
        facade.title = emb.name + ' oynat';
        if (emb.poster) {
            const img = document.createElement('img');
            img.src = emb.poster;
            img.alt = '';
            img.loading = 'lazy';
            facade.appendChild(img);
        }
        const play = document.createElement('span');
        play.className = 'rk-embed-facade-play';
        play.textContent = '▶ ' + emb.name;
        facade.appendChild(play);
        facade.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            facade.remove();
            let u = src;
            if (emb.provider === 'youtube') {
                try {
                    const uu = new URL(u);
                    uu.searchParams.set('autoplay', '1');
                    u = uu.href;
                } catch (_) {
                    /* sessiz: src olduğu gibi kalır */
                }
            }
            el.src = u;
            el.dataset.rkLazy = '2';
        });
        wrap.appendChild(facade);
    }

    function ensureMediaButtons(root) {
        const scope = root && root.querySelectorAll ? root : document;
        for (const el of scope.querySelectorAll(MEDIA_DL_SEL)) {
            if (el.closest('.rk-media-dl-wrap')) continue;
            const item = mediaItemFor(el);
            if (!item || !item.url) continue;
            const wrap = document.createElement('div');
            wrap.className = 'rk-media-dl-wrap';
            el.parentNode.insertBefore(wrap, el);
            wrap.appendChild(el);
            if (el.tagName === 'IFRAME') installEmbedFacade(el, wrap);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'rk-media-dl-btn';
            btn.title = 'Bu videoyu indir';
            btn.textContent = 'İndir';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const live = mediaItemFor(el);
                if (!live) return;
                if (live.kind === 'embed') downloadEmbed(live, btn);
                else downloadMedia(live.url, btn);
            });
            wrap.appendChild(btn);
        }
    }

    // Yalnız yeni eklenen düğümlerde medya var mı diye bak; her mutasyonda tüm
    // belgeyi taramak XenForo'nun yoğun DOM trafiğinde ciddi CPU yakıyordu.
    function mutationsHaveMedia(records) {
        for (const m of records) {
            for (const n of m.addedNodes) {
                if (n.nodeType !== 1) continue;
                if (n.matches && n.matches(MEDIA_DL_SEL)) return n;
                if (n.querySelector && n.querySelector(MEDIA_DL_SEL)) return n;
            }
        }
        return null;
    }

    let mediaBtnTimer = null;
    function scheduleMediaButtons(root) {
        if (mediaBtnTimer) return;
        mediaBtnTimer = setTimeout(() => {
            mediaBtnTimer = null;
            ensureMediaButtons(root || document);
        }, 250);
    }

    function initMediaButtons() {
        ensureMediaButtons();
        if ('MutationObserver' in window) {
            const mo = new MutationObserver((records) => {
                const hit = mutationsHaveMedia(records);
                if (hit) scheduleMediaButtons(hit);
            });
            mo.observe(document.body, { childList: true, subtree: true });
        }
    }

    function initGallery() {
        document.addEventListener(
            'click',
            (e) => {
                const target = e.target && e.target.closest ? e.target : null;
                if (!target) return;
                if (target.closest('.rk-embed-facade')) return; // ön yüz tıklaması iframe'i açar
                const el = target.closest('.message-body img, .messageContent img, .bbWrapper img, ' + '.message-body video, .messageContent video, .bbWrapper video');
                if (!el) return;
                if (galleryOverlay && galleryOverlay.classList.contains('is-open')) return;
                const list = threadMedia();
                const idx =
                    el.tagName === 'VIDEO' ? list.findIndex((it) => it.kind === 'video' && it.url === videoBestSrc(el)) : list.findIndex((it) => it.kind === 'image' && it.url === imgBestSrc(el));
                if (idx < 0) return;
                e.preventDefault();
                openGallery(idx);
            },
            true
        );
    }

    // ---------- taslak otomatik kaydetme (editör içeriği localStorage'a) ----------
    const draftTimers = new Map();

    function editorText(el) {
        if (!el) return '';
        if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') return el.value || '';
        return el.innerHTML || '';
    }

    function setEditorValue(el, value) {
        if (!el) return;
        if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
            el.value = value;
        } else {
            el.innerHTML = value;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function draftKey(el, idx) {
        const form = el.closest('form');
        const action = form ? form.getAttribute('action') || '' : '';
        return `${K_DRAFT_PREFIX}${location.pathname}${action ? '::' + action : ''}::${idx}`;
    }

    function editorContainerFor(el) {
        return el.closest('.fr-box') || el.closest('.p-editor-container') || el.closest('form') || el.parentElement;
    }

    function draftScan() {
        const editors = [];
        // Froala'nin gorunur editoru (.fr-element) once gelir; kutu icindeki gizli
        // textarea'ya yazmak taslagi kaybettiriyordu (Froala submit'te uzerine yazar).
        document.querySelectorAll('.fr-element[contenteditable="true"]').forEach((e) => editors.push(e));
        document.querySelectorAll('textarea[name="message"]').forEach((e) => {
            if (!e.closest('.fr-box')) editors.push(e);
        });
        editors.forEach((el, idx) => {
            if (el.dataset.rkDraftBound === '1') return;
            el.dataset.rkDraftBound = '1';
            const key = draftKey(el, idx);
            const saved = lsGet(key, '');
            if (saved && saved !== editorText(el)) {
                showDraftBar(el, key, saved);
            }
            el.addEventListener('input', () => {
                clearTimeout(draftTimers.get(key));
                draftTimers.set(
                    key,
                    setTimeout(() => {
                        const val = editorText(el);
                        if (val.trim()) lsSet(key, val);
                        else lsSet(key, '');
                    }, 500)
                );
            });
        });
    }

    function showDraftBar(editor, key, saved) {
        const host = editorContainerFor(editor);
        if (!host || host.querySelector('.rk-extra-draft-bar')) return;
        const bar = document.createElement('div');
        bar.className = 'rk-extra-draft-bar';
        bar.innerHTML = `<span>Taslak bulundu.</span>
            <button type="button" class="rk-extra-btn" data-act="restore">Geri yükle</button>
            <button type="button" class="rk-extra-btn" data-act="discard">Sil</button>`;
        host.parentElement ? host.parentElement.insertBefore(bar, host) : host.prepend(bar);
        bar.querySelector('[data-act="restore"]').addEventListener('click', () => {
            setEditorValue(editor, saved);
            bar.remove();
        });
        bar.querySelector('[data-act="discard"]').addEventListener('click', () => {
            lsSet(key, '');
            bar.remove();
        });
    }

    function scheduleDraftScan() {
        setTimeout(draftScan, 1200);
    }

    // ---------- şablonlar (editör menüsünden tek tıkla ekleme) ----------
    function getTemplates() {
        const arr = js(K_TEMPLATES, []);
        return Array.isArray(arr) ? arr : [];
    }
    function saveTemplates(arr) {
        lsSet(K_TEMPLATES, JSON.stringify(arr || []));
    }

    function insertIntoEditor(editor, text) {
        if (!editor) return;
        if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') {
            const start = editor.selectionStart ?? editor.value.length;
            editor.value = editor.value.slice(0, start) + text + editor.value.slice(start);
            editor.selectionStart = editor.selectionEnd = start + text.length;
            editor.dispatchEvent(new Event('input', { bubbles: true }));
            editor.focus();
            return;
        }
        // Froala varsa onun API'siyle ekle
        try {
            if (window.jQuery && window.jQuery.fn && window.jQuery.fn.froalaEditor) {
                const $el = window.jQuery(editor);
                if ($el.data('froalaEditor')) {
                    $el.froalaEditor('html.insert', text, true);
                    $el.froalaEditor('events.trigger', 'contentChanged');
                    return;
                }
            }
        } catch (_) {
            /* yut */
        }
        editor.focus();
        editor.innerHTML += text;
        editor.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function templateMenuFor(editor) {
        const wrap = document.createElement('div');
        wrap.className = 'rk-extra-tpl-wrap';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rk-extra-tpl-btn rk-extra-btn';
        btn.textContent = 'Şablon';
        btn.title = 'Kayıtlı şablonları yapıştır';
        // Menü body'ye portal edilir: editör konteynerinin overflow/stacking bağlamı kırpmasın.
        const menu = document.createElement('div');
        menu.className = 'rk-extra-tpl-menu';
        menu.hidden = true;
        wrap.append(btn);
        document.body.appendChild(menu);

        const rebuild = () => {
            const tpls = getTemplates();
            menu.innerHTML = '';
            if (!tpls.length) {
                const empty = document.createElement('div');
                empty.className = 'rk-extra-tpl-empty';
                empty.textContent = 'Şablon yok — aşağıdan kaydet.';
                menu.appendChild(empty);
            }
            tpls.forEach((t, i) => {
                const item = document.createElement('button');
                item.type = 'button';
                item.className = 'rk-extra-tpl-item';
                item.textContent = t.name;
                item.addEventListener('click', () => {
                    insertIntoEditor(editor, t.html || '');
                    menu.hidden = true;
                });
                const del = document.createElement('span');
                del.className = 'rk-extra-tpl-del';
                del.textContent = '×';
                del.title = 'Şablonu sil';
                del.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const list = getTemplates();
                    list.splice(i, 1);
                    saveTemplates(list);
                    rebuild();
                });
                item.appendChild(del);
                menu.appendChild(item);
            });
            const add = document.createElement('button');
            add.type = 'button';
            add.className = 'rk-extra-tpl-item rk-extra-tpl-add';
            add.textContent = '+ Mevcut yazıyı şablon olarak kaydet';
            add.addEventListener('click', (e) => {
                // rebuild() bu dugumu DOM'dan sokuyor; belge dinleyicisi "disari tiklandi"
                // sanip menuyu kapatmasin diye kabarcigi burada kes.
                e.stopPropagation();
                const text = editorText(editor);
                if (!text.trim()) return;
                const name = window.prompt('Şablon adı:', 'Şablon ' + (getTemplates().length + 1));
                if (!name) return;
                const list = getTemplates();
                list.push({ name: name.trim(), html: text });
                saveTemplates(list);
                rebuild();
            });
            menu.appendChild(add);
        };

        // Menüyü düğmeye göre ekran içine yerleştir; açık kaldıkça taşma yok.
        const placeMenu = () => {
            const r = btn.getBoundingClientRect();
            const gap = 6;
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const width = Math.min(320, Math.max(220, vw - 16));
            const below = vh - r.bottom - gap;
            const above = r.top - gap;
            const openUp = below < 240 && above > below;
            menu.style.position = 'fixed';
            menu.style.width = width + 'px';
            menu.style.left = Math.max(8, Math.min(vw - width - 8, r.right - width)) + 'px';
            if (openUp) {
                menu.style.top = 'auto';
                menu.style.bottom = vh - r.top + gap + 'px';
                menu.style.maxHeight = Math.max(120, Math.min(280, above)) + 'px';
            } else {
                menu.style.bottom = 'auto';
                menu.style.top = r.bottom + gap + 'px';
                menu.style.maxHeight = Math.max(120, Math.min(280, below)) + 'px';
            }
        };

        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            menu.hidden = !menu.hidden;
            if (menu.hidden) return;
            rebuild();
            placeMenu();
        });
        const onInsideClick = (e) => {
            if (wrap.contains(e.target) || menu.contains(e.target)) return;
            menu.hidden = true;
        };
        document.addEventListener('click', onInsideClick);
        window.addEventListener('resize', () => {
            if (!menu.hidden) placeMenu();
        });
        window.addEventListener(
            'scroll',
            () => {
                if (!menu.hidden) placeMenu();
            },
            true
        );

        return wrap;
    }

    function templateScan() {
        const editors = [];
        // ayni gerekce: gorunur editor once; .fr-box icindeki textarea zaten onun deposu
        document.querySelectorAll('.fr-element[contenteditable="true"]').forEach((e) => editors.push(e));
        document.querySelectorAll('textarea[name="message"]').forEach((e) => {
            if (!e.closest('.fr-box')) editors.push(e);
        });
        for (const el of editors) {
            if (el.dataset.rkTplBound === '1') continue;
            el.dataset.rkTplBound = '1';
            const host = editorContainerFor(el);
            if (!host) continue;
            // ayni editor kutusu icin ikinci menu acma (textarea + .fr-element ayni host'u verir)
            const next = host.nextElementSibling;
            if (next && next.classList && next.classList.contains('rk-extra-tpl-wrap')) continue;
            const menu = templateMenuFor(el);
            // düzenleyicinin sağ üstüne yerleştir
            if (host.parentElement) {
                host.parentElement.insertBefore(menu, host.nextSibling);
            } else {
                host.appendChild(menu);
            }
        }
    }

    // ---------- Froala araç çubuğu ekleri (tablo + imza) ----------
    const K_SIG = 'rk_extra_signature_v1';
    const RK_TABLE_MAX = 5;
    const RK_SVG_NS = 'http://www.w3.org/2000/svg';
    // 24x24 çizgi ikonlar: Font Awesome'a bağımlı değil, site ikon seti değişse de durur.
    const RK_TOOLBAR_ICONS = {
        table: 'M4 5h16v14H4zM4 10h16M4 15h16M9 5v14M15 5v14',
        signature: 'M4 19h16M6 15l7-7 3 3-7 7H6v-3z'
    };

    function tableBbCode(rows, cols) {
        const lines = ['[TABLE]'];
        for (let r = 0; r < rows; r++) {
            lines.push('[TR]');
            for (let c = 0; c < cols; c++) lines.push(r === 0 ? '[TH]Başlık[/TH]' : '[TD]Hücre[/TD]');
            lines.push('[/TR]');
        }
        lines.push('[/TABLE]');
        return lines.join('\n');
    }

    // Açık menü: dışarı tıklama / Esc / yeni menü ile kapanır (tek örnek).
    let rkOpenPop = null;
    function onRkPopDown(e) {
        if (rkOpenPop && !rkOpenPop.contains(e.target)) closeToolbarPop();
    }
    function onRkPopKey(e) {
        if (e.key === 'Escape') closeToolbarPop();
    }
    function closeToolbarPop() {
        if (!rkOpenPop) return;
        rkOpenPop.remove();
        rkOpenPop = null;
        document.removeEventListener('mousedown', onRkPopDown, true);
        document.removeEventListener('keydown', onRkPopKey, true);
    }
    function openToolbarPop(btn, build) {
        closeToolbarPop();
        const pop = document.createElement('div');
        pop.className = 'rk-fr-pop';
        build(pop);
        document.body.appendChild(pop);
        rkOpenPop = pop;
        const r = btn.getBoundingClientRect();
        const pr = pop.getBoundingClientRect();
        const left = Math.max(8, Math.min(window.innerWidth - pr.width - 8, r.left));
        const top = r.bottom + 6 + pr.height > window.innerHeight ? Math.max(8, r.top - pr.height - 6) : r.bottom + 6;
        pop.style.left = left + 'px';
        pop.style.top = top + 'px';
        document.addEventListener('mousedown', onRkPopDown, true);
        document.addEventListener('keydown', onRkPopKey, true);
    }

    function buildTablePop(pop, editor) {
        const grid = document.createElement('div');
        grid.className = 'rk-fr-grid';
        const label = document.createElement('div');
        label.className = 'rk-fr-pop-label';
        const cells = [];
        for (let r = 0; r < RK_TABLE_MAX; r++) {
            for (let c = 0; c < RK_TABLE_MAX; c++) {
                const cell = document.createElement('button');
                cell.type = 'button';
                cell.className = 'rk-fr-grid-cell';
                cell.setAttribute('aria-label', `${r + 1}×${c + 1} tablo`);
                cell.addEventListener('mouseenter', () => paint(r + 1, c + 1));
                cell.addEventListener('click', () => {
                    closeToolbarPop();
                    insertIntoEditor(editor, tableBbCode(r + 1, c + 1));
                });
                cells.push(cell);
                grid.appendChild(cell);
            }
        }
        const paint = (rr, cc) => {
            label.textContent = `Tablo boyutu: ${rr} × ${cc}`;
            cells.forEach((cell, i) => {
                const r = Math.floor(i / RK_TABLE_MAX) + 1;
                const c = (i % RK_TABLE_MAX) + 1;
                cell.classList.toggle('is-on', r <= rr && c <= cc);
            });
        };
        paint(2, 2);
        pop.append(grid, label);
    }

    function buildSignaturePop(pop, editor) {
        const ta = document.createElement('textarea');
        ta.className = 'rk-fr-ta';
        ta.rows = 3;
        ta.placeholder = 'İmza metni';
        ta.value = lsGet(K_SIG, '');
        const row = document.createElement('div');
        row.className = 'rk-fr-row';
        const save = document.createElement('button');
        save.type = 'button';
        save.className = 'rk-fr-act';
        save.textContent = 'Kaydet';
        save.addEventListener('click', () => {
            lsSet(K_SIG, ta.value);
            closeToolbarPop();
        });
        const paste = document.createElement('button');
        paste.type = 'button';
        paste.className = 'rk-fr-act rk-fr-act--primary';
        paste.textContent = 'Yapıştır';
        paste.addEventListener('click', () => {
            const v = ta.value.trim();
            if (!v) return;
            lsSet(K_SIG, ta.value);
            closeToolbarPop();
            insertIntoEditor(editor, v);
        });
        row.append(save, paste);
        pop.append(ta, row);
    }

    function rkToolbarButton(cmd, icon, title) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fr-command rk-fr-btn';
        btn.dataset.rkCmd = cmd;
        btn.title = title;
        btn.setAttribute('aria-label', title);
        btn.tabIndex = -1;
        const svg = document.createElementNS(RK_SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', '16');
        svg.setAttribute('height', '16');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.8');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS(RK_SVG_NS, 'path');
        path.setAttribute('d', RK_TOOLBAR_ICONS[icon] || '');
        svg.appendChild(path);
        btn.appendChild(svg);
        return btn;
    }

    function toolbarFor(editor) {
        const box = editor.closest ? editor.closest('.fr-box') : null;
        if (box) return box.querySelector('.fr-toolbar');
        return document.querySelector('.fr-toolbar');
    }

    function buildRkGroup(editor) {
        const group = document.createElement('div');
        group.className = 'fr-btn-grp rk-fr-group';

        const tableBtn = rkToolbarButton('rkTable', 'table', 'Tablo ekle');
        tableBtn.addEventListener('click', (e) => {
            e.preventDefault();
            openToolbarPop(tableBtn, (p) => buildTablePop(p, editor));
        });

        const sigBtn = rkToolbarButton('rkSignature', 'signature', 'İmza yapıştır');
        sigBtn.addEventListener('click', (e) => {
            e.preventDefault();
            openToolbarPop(sigBtn, (p) => buildSignaturePop(p, editor));
        });

        group.append(tableBtn, sigBtn);
        return group;
    }

    function toolbarScan() {
        document.querySelectorAll('.fr-element[contenteditable="true"]').forEach((editor) => {
            const toolbar = toolbarFor(editor);
            if (!toolbar || toolbar.querySelector('.rk-fr-group')) return;
            const group = buildRkGroup(editor);
            const floatRight = toolbar.querySelector('.fr-btn-grp.fr-float-right');
            if (floatRight && floatRight.parentElement) floatRight.parentElement.insertBefore(group, floatRight);
            else toolbar.appendChild(group);
        });
    }

    let toolbarObserver = null;
    let toolbarScanTimer = null;
    function initToolbarScan() {
        toolbarScan();
        if ('MutationObserver' in window) {
            toolbarObserver = new MutationObserver(() => {
                clearTimeout(toolbarScanTimer);
                toolbarScanTimer = setTimeout(toolbarScan, 150);
            });
            toolbarObserver.observe(document.body, { childList: true, subtree: true });
        }
    }

    // ---------- XenForo uyarı menüsü süslemesi ----------
    function decorateAlertsMenu(menu) {
        if (!menu || menu.dataset.rkAlertSkinned === '1') return;
        const body = menu.querySelector('.js-alertsMenuBody') || menu.querySelector('.menu-content');
        if (!body) return;
        const rows = body.querySelectorAll('.contentRow, .menu-row');
        // İçerik AJAX ile sonradan gelir; satır yoksa şimdilik dokunma.
        if (!rows.length) return;

        menu.dataset.rkAlertSkinned = '1';
        menu.classList.add('rk-alert-view');

        const unread = body.querySelectorAll('.is-unread').length;
        const head = document.createElement('div');
        head.className = 'rk-alert-head';
        const title = document.createElement('span');
        title.className = 'rk-alert-head-title';
        title.textContent = 'Bildirimler';
        head.appendChild(title);
        if (unread > 0) {
            const count = document.createElement('span');
            count.className = 'rk-alert-head-count';
            count.textContent = unread + ' yeni';
            head.appendChild(count);
        }
        body.insertBefore(head, body.firstChild);
    }

    let alertScanTimer = null;

    function initAlertSkin() {
        const scan = () => {
            document.querySelectorAll('.menu.menu--alerts').forEach(decorateAlertsMenu);
        };
        scan();
        let hasObserver = false;
        if ('MutationObserver' in window) {
            const mo = new MutationObserver((recs) => {
                for (const r of recs) {
                    for (const n of r.addedNodes) {
                        if (n.nodeType !== 1) continue;
                        if (n.matches && n.matches('.menu--alerts, .menu, .p-navgroup--member')) {
                            scan();
                            return;
                        }
                        if (n.querySelector && n.querySelector('.menu--alerts, .menu')) {
                            scan();
                            return;
                        }
                    }
                }
            });
            mo.observe(document.body, { childList: true, subtree: true });
            hasObserver = true;
        }
        // Observer varsa interval yalnız yedek: 5s'ye seyreltilir; yoksa 1.2s tarama sürer.
        alertScanTimer = setInterval(scan, hasObserver ? 5000 : 1200);
    }

    // Sekme kapanırken tüm periyodik işleri bırak (JSDOM testleri + uzun oturumlar için).
    function teardown() {
        stopLive();
        closeToolbarPop();
        clearTimeout(toolbarScanTimer);
        if (toolbarObserver) {
            try {
                toolbarObserver.disconnect();
            } catch (_) {
                /* yut */
            }
            toolbarObserver = null;
        }
        if (alertScanTimer) {
            clearInterval(alertScanTimer);
            alertScanTimer = null;
        }
        if (extraObserver) {
            try {
                extraObserver.disconnect();
            } catch (_) {
                /* yut */
            }
            extraObserver = null;
        }
    }
    window.addEventListener('pagehide', teardown);
    window.addEventListener('beforeunload', teardown);

    // ---------- başlatma: sayfa türüne göre araçları kur, gözlemcileri bağla ----------
    function isThreadPage() {
        return Boolean(document.querySelector('article.message.message--post, article.message'));
    }

    function boot() {
        if (isThreadPage()) {
            buildToolbar();
            initInfiniteScroll();
            initGallery();
            initMediaButtons();
            applyFilters();
            // yeni gelen post'larda filtreleri uygula
            const cont = postsContainer();
            if (cont && 'MutationObserver' in window) {
                extraObserver = new MutationObserver(() => applyFilters());
                extraObserver.observe(cont, { childList: true });
            }
            // canlı konu tercihini uygula (başka sayfada kapalıysa)
        }
        draftScan();
        templateScan();
        initToolbarScan();
        initAlertSkin();
        setTimeout(() => {
            draftScan();
            templateScan();
            toolbarScan();
        }, 2000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot, { once: true });
    } else {
        boot();
    }
})();
