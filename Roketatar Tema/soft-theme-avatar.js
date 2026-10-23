(function () {
    'use strict';

    // -------------------------------------------------------------
    // AVATAR İNDİR — herkesin profil fotoğrafını orijinal kalitede
    // -------------------------------------------------------------
    function vxAvatarOriginal(src) {
        try {
            const u = new URL(src, location.origin);
            // XenForo: /data/avatars/{s|m|l|o}/...  →  orijinal (o)
            const orig = u.pathname.replace(/(\/data\/avatars\/)[smlo](\/)/, '$1o$2');
            if (orig === u.pathname) return null;
            u.pathname = orig;
            u.search = '';
            return u.href;
        } catch (_) {
            return null;
        }
    }

    function vxAvatarFileName(url, hint) {
        try {
            const u = new URL(url, location.origin);
            const base = (u.pathname.split('/').pop() || 'avatar').replace(/\.[a-z0-9]+$/i, '');
            const cleanHint = (hint || '')
                .trim()
                .replace(/[^\p{L}\p{N}_-]+/gu, '_')
                .slice(0, 40);
            return cleanHint ? cleanHint + '_' + base : base;
        } catch (_) {
            return hint || 'avatar';
        }
    }

    function vxGuessAvatarName(img) {
        try {
            const alt = img.getAttribute('alt') || '';
            if (alt && alt.length > 0 && alt.length < 40) return alt;
            const link = img.closest('a');
            const t = link && link.getAttribute('title');
            if (t) return t;
            const holder = img.closest('.memberHeader, .message, .vx-detail-row, li');
            const nm = holder && holder.querySelector('.username');
            if (nm) return (nm.textContent || '').trim();
        } catch (_) {
            /* yut */
        }
        return '';
    }

    async function vxDownloadAvatar(img) {
        const src = img.currentSrc || img.src;
        if (!src) return;
        const cands = [];
        const orig = vxAvatarOriginal(src);
        if (orig) cands.push(orig);
        cands.push(src);
        let blob = null;
        for (const c of cands) {
            try {
                const r = await fetch(c, { credentials: 'include' });
                if (!r.ok) continue;
                const b = await r.blob();
                if (!b || b.size < 64) continue;
                if (b.type && !/^image\//.test(b.type)) continue;
                blob = b;
                break;
            } catch (_) {
                console.warn('[Roketatar] fetch/parse hatası:', _);
            }
        }
        if (!blob) {
            try {
                window.open(src, '_blank');
            } catch (_) {
                /* yut */
            }
            return;
        }
        const extMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
        const ext = extMap[blob.type] || 'jpg';
        const name = vxAvatarFileName(src, vxGuessAvatarName(img)) + '.' + ext;
        const obj = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = obj;
        a.download = name;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(obj), 8000);
    }

    function vxInitAvatarDownload() {
        if (window.__vxAvatarDlInit) return;
        window.__vxAvatarDlInit = true;
        let btn = null;
        let hoverImg = null;
        let hideTimer = null;

        const isAvatarImg = (img) => {
            if (!img || img.tagName !== 'IMG') return false;
            if (img.dataset && img.dataset.vxNoDl === '1') return false;
            if (img.classList && img.classList.contains('vx-avatar-img')) return true;
            if (img.closest && img.closest('.avatar')) return true;
            if (/avatar/i.test((img.className || '') + '')) return true;
            if (/\/data\/avatars\//.test(img.src || '')) return true;
            return false;
        };

        const ensureBtn = () => {
            if (btn) return btn;
            btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'vx-avatar-dl-btn';
            btn.title = 'Avatarı tam kalitede indir';
            btn.setAttribute('aria-label', 'Avatarı tam kalitede indir');
            btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 21h16"/></svg>';
            btn.style.display = 'none';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (hoverImg) vxDownloadAvatar(hoverImg);
            });
            btn.addEventListener('mouseenter', () => clearTimeout(hideTimer));
            btn.addEventListener('mouseleave', () => scheduleHide());
            document.body.appendChild(btn);
            return btn;
        };

        const position = (img) => {
            const b = ensureBtn();
            const r = img.getBoundingClientRect();
            const size = Math.max(20, Math.min(28, Math.min(r.width, r.height) * 0.42));
            b.style.display = 'flex';
            b.style.position = 'fixed';
            b.style.width = b.style.height = size + 'px';
            b.style.top = r.top - 4 + 'px';
            b.style.left = r.right - size + 4 + 'px';
        };

        const scheduleHide = () => {
            clearTimeout(hideTimer);
            hideTimer = setTimeout(() => {
                if (btn) btn.style.display = 'none';
                hoverImg = null;
            }, 220);
        };

        document.addEventListener(
            'mouseover',
            (e) => {
                const img = e.target;
                if (!isAvatarImg(img)) return;
                hoverImg = img;
                clearTimeout(hideTimer);
                position(img);
            },
            { passive: true }
        );

        document.addEventListener(
            'mouseout',
            (e) => {
                if (!isAvatarImg(e.target)) return;
                scheduleHide();
            },
            { passive: true }
        );
    }

    // Paylaşılan namespace: soft-theme.js bu init'i çağırır.
    window.__rkThemeNs = window.__rkThemeNs || {};
    window.__rkThemeNs.vxInitAvatarDownload = vxInitAvatarDownload;
})();
