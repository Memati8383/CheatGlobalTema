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

})();
