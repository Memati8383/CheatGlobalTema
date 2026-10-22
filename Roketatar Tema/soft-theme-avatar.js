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

})();
