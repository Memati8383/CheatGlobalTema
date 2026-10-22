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

})();
