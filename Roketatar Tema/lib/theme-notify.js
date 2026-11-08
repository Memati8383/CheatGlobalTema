// Roketatar Tema — bildirim alt sistemi.
// Yeni konu / yeni mesaj / yetkili çevrimiçi-olaylarını izler; sesli ping, sayfa içi toast,
// Chrome bildirimi ve ayar popover'ını yönetir.
// Bağımlılık yönü tek yönlü: ana IIFE bu modüle bağlanır; modül IIFE'ye bağlanmaz.
(function (root) {
    'use strict';

    // Ayar köprüsü: ana IIFE loadPref/savePref fonksiyonlarını buraya bağlar.
    let loadPref = (k, f) => f;
    let savePref = () => {};
    // Ana IIFE'den enjekte edilen host yardımcıları (soft-theme.js'te tanımlı).
    let vxFetchHtml = async () => null;
    let vxParseStructItems = () => [];
    let vxParseOnlineStaff = () => [];
    let vxUpdateStaffOnline = () => {};
    // Bu modülde kullanılan küçük yardımcılar (XSS kaçışı, mutlak URL).
    const vxEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const vxAbs = (url) => {
        try {
            return new URL(url, location.origin).href;
        } catch (_) {
            return url || '';
        }
    };
    const VX_ADMIN_LAST_KEY = 'roketatar-admin-online-last-v1';
    const VX_ADMIN_ENABLED_KEY = 'roketatar-admin-notify-enabled-v1';
    const VX_ADMIN_SEEN_TTL = 15 * 60 * 1000;
    let vxAdminTimer = null;
    let vxAdminChecking = false;
    let vxAudioCtx = null;
    let vxAudioUnlocked = false;

    // ---------- Bildirim ayarları, popover, ses ve olay izleyicileri ----------
    const VX_ADMIN_SCOPE_KEY = 'roketatar-admin-notify-scope-v1';
    const VX_ADMIN_OFFLINE_KEY = 'roketatar-admin-notify-offline-v1';
    const VX_ADMIN_SOUND_KEY = 'roketatar-admin-notify-sound-v1';
    const VX_NEWTHREAD_ENABLED_KEY = 'roketatar-newthread-notify-enabled-v1';
    const VX_NEWTHREAD_LAST_KEY = 'roketatar-newthread-last-v1';
    const VX_NEWMESSAGE_ENABLED_KEY = 'roketatar-newmessage-notify-enabled-v1';
    const VX_NEWMESSAGE_LAST_KEY = 'roketatar-newmessage-last-v1';
    let vxNotifyPopBound = false;

    function vxAdminSettings() {
        return {
            enabled: loadPref(VX_ADMIN_ENABLED_KEY, '1') !== '0',
            adminOnly: loadPref(VX_ADMIN_SCOPE_KEY, 'all') === 'admin',
            offline: loadPref(VX_ADMIN_OFFLINE_KEY, '0') === '1',
            sound: loadPref(VX_ADMIN_SOUND_KEY, '1') !== '0',
            newThread: loadPref(VX_NEWTHREAD_ENABLED_KEY, '1') !== '0',
            newMessage: loadPref(VX_NEWMESSAGE_ENABLED_KEY, '1') !== '0'
        };
    }

    function vxIsAdminNotifyEnabled() {
        return vxAdminSettings().enabled;
    }

    function vxHasExtNotify() {
        return typeof chrome !== 'undefined' && !!chrome.runtime && !!chrome.runtime.id && !!chrome.runtime.sendMessage;
    }

    function vxNotifyPermState() {
        if (vxHasExtNotify()) return { text: 'Windows bildirimi: Açık', label: 'Windows açık', ok: true, canAsk: false };
        if (!('Notification' in window)) return { text: 'Tarayıcı desteklemiyor', label: 'destek yok', ok: false, canAsk: false };
        const p = Notification.permission;
        if (p === 'granted') return { text: 'Tarayıcı izni: Açık', label: 'açık', ok: true, canAsk: false };
        if (p === 'denied') return { text: 'Tarayıcı izni: Reddedildi', label: 'reddedildi (sayfa içi uyarı)', ok: false, canAsk: false };
        return { text: 'Tarayıcı izni ver', label: 'izin bekliyor', ok: false, canAsk: true };
    }

    function vxUpdateNotifyToolbar() {
        const btn = document.querySelector('.p-body-sidebar .vx-sidebar-tools [data-vx-tool="notify"]');
        if (!btn) return;
        const s = vxAdminSettings();
        const perm = vxNotifyPermState();
        btn.classList.toggle('is-active', s.enabled);
        btn.setAttribute('aria-pressed', String(s.enabled));
        btn.title = s.enabled
            ? `Yönetici bildirimleri: Açık • ${s.adminOnly ? 'Sadece Admin' : 'Tüm yetkililer'} • Çevrimdışı: ${s.offline ? 'Açık' : 'Kapalı'} • Ses: ${s.sound ? 'Açık' : 'Kapalı'} • Yeni konu: ${s.newThread ? 'Açık' : 'Kapalı'} • Yeni mesaj: ${s.newMessage ? 'Açık' : 'Kapalı'} (tarayıcı: ${perm.label})`
            : 'Yönetici bildirimleri: Kapalı — ayarlar için tıkla';
        btn.setAttribute('aria-expanded', String(!!document.querySelector('.vx-notify-pop.is-open')));
    }

})(typeof window !== 'undefined' ? window : globalThis);
