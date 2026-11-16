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

    function vxUpdateNotifyPopoverUI() {
        const pop = document.querySelector('.vx-notify-pop');
        if (!pop) return;
        const s = vxAdminSettings();
        const set = (name, val) => {
            const el = pop.querySelector(`[data-vx-set="${name}"]`);
            if (el) el.checked = Boolean(val);
        };
        set('enabled', s.enabled);
        set('adminOnly', s.adminOnly);
        set('offline', s.offline);
        set('sound', s.sound);
        set('newThread', s.newThread);
        set('newMessage', s.newMessage);
        pop.querySelectorAll('.vx-notify-row').forEach((row) => {
            const cb = row.querySelector('input');
            row.classList.toggle('is-disabled', cb && cb.dataset.vxSet !== 'enabled' && !s.enabled);
        });
        const perm = vxNotifyPermState();
        const permBtn = pop.querySelector('[data-vx-perm]');
        if (permBtn) {
            permBtn.textContent = perm.text;
            permBtn.disabled = !perm.canAsk;
            permBtn.classList.toggle('is-ok', perm.ok);
        }
    }

    function vxCloseNotifyPopover() {
        const pop = document.querySelector('.vx-notify-pop');
        if (!pop) return;
        pop.classList.remove('is-open');
        vxUpdateNotifyToolbar();
    }

    async function vxRequestBrowserNotifyPermission() {
        if (!('Notification' in window)) return;
        if (Notification.permission === 'default') {
            try {
                await Notification.requestPermission();
            } catch (_) {
                /* yut */
            }
        }
        vxUpdateNotifyPopoverUI();
        vxUpdateNotifyToolbar();
    }

    function vxEnsureNotifyPopover() {
        let pop = document.querySelector('.vx-notify-pop');
        if (pop) return pop;
        const tools = document.querySelector('.p-body-sidebar .vx-sidebar-tools');
        if (!tools) return null;
        pop = document.createElement('div');
        pop.className = 'vx-notify-pop';
        pop.setAttribute('role', 'dialog');
        pop.setAttribute('aria-label', 'Yönetici bildirim ayarları');
        pop.innerHTML = `
            <div class="vx-notify-pop-head">
                <span class="vx-notify-pop-title">Yönetici Bildirimleri</span>
                <button type="button" class="vx-notify-pop-close" aria-label="Kapat">×</button>
            </div>
            <label class="vx-notify-row">
                <span><b>Bildirimler</b><small>Yönetici çevrimiçi olunca haber ver</small></span>
                <input type="checkbox" data-vx-set="enabled">
            </label>
            <label class="vx-notify-row">
                <span><b>Sadece Admin</b><small>Yalnızca admin rütbeli yetkililer</small></span>
                <input type="checkbox" data-vx-set="adminOnly">
            </label>
            <label class="vx-notify-row">
                <span><b>Çevrimdışı bildirimi</b><small>Yetkili çevrimdışı olunca da haber ver</small></span>
                <input type="checkbox" data-vx-set="offline">
            </label>
            <label class="vx-notify-row">
                <span><b>Ses</b><small>Kısa uyarı tonu çal</small></span>
                <input type="checkbox" data-vx-set="sound">
            </label>
            <label class="vx-notify-row">
                <span><b>Yeni konu bildirimi</b><small>Forumda yeni konu açılınca haber ver</small></span>
                <input type="checkbox" data-vx-set="newThread">
            </label>
            <label class="vx-notify-row">
                <span><b>Yeni mesaj bildirimi</b><small>Konulara yeni mesaj gelince haber ver</small></span>
                <input type="checkbox" data-vx-set="newMessage">
            </label>
            <div class="vx-notify-pop-foot">
                <button type="button" class="vx-notify-perm" data-vx-perm>Tarayıcı izni ver</button>
                <button type="button" class="vx-notify-perm" data-vx-test>Test bildirimi gönder</button>
                <span class="vx-notify-pop-hint">Windows bildirimi • Sekme arka planda da çalışır</span>
                <span class="vx-notify-tip">Sadece bildirim merkezine düşüyorsa: Ayarlar → Sistem → Bildirimler → Google Chrome → "Bildirim başlıklarını göster" açık, Rahatsız Etmeyin kapalı olmalı.</span>
            </div>`;
        tools.appendChild(pop);

        pop.querySelector('.vx-notify-pop-close')?.addEventListener('click', (e) => {
            e.stopPropagation();
            vxCloseNotifyPopover();
        });
        pop.addEventListener('click', (e) => e.stopPropagation());
        pop.querySelector('[data-vx-perm]')?.addEventListener('click', () => vxRequestBrowserNotifyPermission());
        pop.querySelector('[data-vx-test]')?.addEventListener('click', () => {
            const viaExt = vxHasExtNotify();
            const sent = vxSendSystemNotify({
                title: 'CheatGlobal test bildirimi',
                body: 'Windows bildirimi çalışıyor • CheatGlobal',
                href: 'https://cheatglobal.com/',
                tag: 'vx-test',
                icon: '',
                context: 'CheatGlobal • Test',
                kind: 'test',
                buttons: [{ title: 'Siteyi aç' }]
            });
            vxPushToast({
                title: 'Test bildirimi',
                subtitle: viaExt
                    ? 'Windows bildirimi gönderildi. Görünmezse Chrome ve Windows bildirim izinlerini kontrol et.'
                    : sent
                      ? 'Sayfa içi bildirim gönderildi (uzantı bağlamı yok).'
                      : 'Gönderilemedi: uzantı bağlamı veya bildirim izni yok.',
                kind: 'muted'
            });
        });

        pop.querySelectorAll('input[data-vx-set]').forEach((input) => {
            input.addEventListener('change', async () => {
                const name = input.dataset.vxSet;
                const on = input.checked;
                if (name === 'enabled') {
                    savePref(VX_ADMIN_ENABLED_KEY, on ? '1' : '0');
                    if (on && 'Notification' in window && Notification.permission === 'default') {
                        try {
                            await Notification.requestPermission();
                        } catch (_) {
                            /* yut */
                        }
                    }
                } else if (name === 'adminOnly') {
                    savePref(VX_ADMIN_SCOPE_KEY, on ? 'admin' : 'all');
                } else if (name === 'offline') {
                    savePref(VX_ADMIN_OFFLINE_KEY, on ? '1' : '0');
                } else if (name === 'sound') {
                    savePref(VX_ADMIN_SOUND_KEY, on ? '1' : '0');
                } else if (name === 'newThread') {
                    savePref(VX_NEWTHREAD_ENABLED_KEY, on ? '1' : '0');
                    if (on) vxRunNewThreadCheck(true);
                } else if (name === 'newMessage') {
                    savePref(VX_NEWMESSAGE_ENABLED_KEY, on ? '1' : '0');
                    if (on) vxRunNewMessageCheck(true);
                }
                vxUpdateNotifyPopoverUI();
                vxUpdateNotifyToolbar();
            });
        });

        if (!vxNotifyPopBound) {
            vxNotifyPopBound = true;
            document.addEventListener(
                'click',
                (e) => {
                    const p = document.querySelector('.vx-notify-pop.is-open');
                    if (!p) return;
                    if (p.contains(e.target)) return;
                    if (e.target.closest('.vx-sidebar-tools [data-vx-tool="notify"]')) return;
                    vxCloseNotifyPopover();
                },
                { passive: true }
            );
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') vxCloseNotifyPopover();
            });
        }

        return pop;
    }

    function vxOpenNotifyPopover() {
        const pop = vxEnsureNotifyPopover();
        if (!pop) return;
        const opening = !pop.classList.contains('is-open');
        if (opening) {
            vxUpdateNotifyPopoverUI();
            pop.classList.add('is-open');
        } else {
            pop.classList.remove('is-open');
        }
        vxUpdateNotifyToolbar();
    }

    // AudioContext'i yalnızca ilk kullanıcı etkileşiminden sonra oluştur. Aksi halde
    // Chrome autoplay politikası suspended context + "AudioContext was not allowed to start" hatası verir.
    function vxArmAudioUnlock() {
        if (vxAudioUnlocked) return;
        const unlock = () => {
            vxAudioUnlocked = true;
            try {
                if (vxAudioCtx && vxAudioCtx.state === 'suspended') {
                    const p = vxAudioCtx.resume();
                    if (p && p.catch) p.catch(() => {});
                }
            } catch (_) {
                /* yut */
            }
            ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.removeEventListener(ev, unlock, true));
        };
        ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, unlock, true));
    }

    function vxEnsureAudio() {
        if (vxAudioCtx) return vxAudioCtx;
        if (!vxAudioUnlocked) return null;
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return null;
            vxAudioCtx = new Ctx();
        } catch (_) {
            vxAudioCtx = null;
        }
        return vxAudioCtx;
    }

    vxArmAudioUnlock();

    function vxPlayAdminPing() {
        try {
            const ctx = vxEnsureAudio();
            if (!ctx) return;
            if (ctx.state === 'suspended') {
                const p = ctx.resume();
                if (p && p.catch) p.catch(() => {});
            }
            const now = ctx.currentTime;
            for (const [freq, start] of [
                [880, 0],
                [1174.66, 0.14]
            ]) {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(0.0001, now + start);
                gain.gain.exponentialRampToValueAtTime(0.06, now + start + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + start + 0.16);
                osc.connect(gain).connect(ctx.destination);
                osc.start(now + start);
                osc.stop(now + start + 0.18);
            }
        } catch (_) {
            /* yut */
        }
    }

    function vxPlayOfflinePing() {
        try {
            const ctx = vxEnsureAudio();
            if (!ctx) return;
            if (ctx.state === 'suspended') {
                const p = ctx.resume();
                if (p && p.catch) p.catch(() => {});
            }
            const now = ctx.currentTime;
            for (const [freq, start] of [
                [660, 0],
                [494, 0.14]
            ]) {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(0.0001, now + start);
                gain.gain.exponentialRampToValueAtTime(0.045, now + start + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + start + 0.16);
                osc.connect(gain).connect(ctx.destination);
                osc.start(now + start);
                osc.stop(now + start + 0.18);
            }
        } catch (_) {
            /* yut */
        }
    }

    function vxPushToast({ title, subtitle = '', badge = '', href = '', avatar = '', kind = 'admin', sticky = false, urgent = false, linkLabel = 'Profile git →' }) {
        let host = document.querySelector('.vx-toast-host');
        if (!host) {
            host = document.createElement('div');
            host.className = 'vx-toast-host';
            document.body.appendChild(host);
        }
        const el = document.createElement('div');
        el.className = `vx-toast vx-toast--${kind}${urgent ? ' vx-toast--urgent' : ''}`;
        const avatarHtml = avatar
            ? `<img class="vx-toast-avatar" src="${vxEsc(avatar)}" alt="">`
            : `<span class="vx-toast-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg></span>`;
        el.innerHTML = `
            ${avatarHtml}
            <div class="vx-toast-main">
                <div class="vx-toast-title">${vxEsc(title)}${badge ? ` <span class="vx-toast-badge">${vxEsc(badge)}</span>` : ''}</div>
                ${subtitle ? `<div class="vx-toast-sub">${vxEsc(subtitle)}</div>` : ''}
                ${href ? `<a class="vx-toast-link" href="${vxEsc(href)}">${vxEsc(linkLabel)}</a>` : ''}
            </div>
            <button type="button" class="vx-toast-close" aria-label="Kapat">×</button>`;
        const close = () => {
            if (el.classList.contains('is-leaving')) return;
            el.classList.add('is-leaving');
            setTimeout(() => el.remove(), 220);
        };
        el.querySelector('.vx-toast-close')?.addEventListener('click', close);
        host.appendChild(el);
        if (!sticky) setTimeout(close, urgent ? 22000 : 12000);
        return el;
    }

    function vxPageNotify({ title, body, href, tag, icon }) {
        if (!('Notification' in window) || Notification.permission !== 'granted') return false;
        try {
            const n = new Notification(title, { body, tag, icon: icon || undefined });
            n.onclick = () => {
                try {
                    window.focus();
                } catch (_) {
                    /* yut */
                }
                if (href) location.href = href;
                n.close();
            };
            return true;
        } catch (_) {
            return false;
        }
    }

    function vxSendSystemNotify({ title, body, href = '', tag = '', icon = '', context = 'CheatGlobal', buttons = [], kind = 'test', duration }) {
        if (vxHasExtNotify()) {
            try {
                chrome.runtime.sendMessage({ type: 'roketatar-notify', kind, duration, title, body, href, context, buttons, iconFile: icon }, (resp) => {
                    try {
                        if (chrome.runtime.lastError || !resp || !resp.ok) {
                            vxPageNotify({ title, body, href, tag, icon });
                        }
                    } catch (_) {
                        vxPageNotify({ title, body, href, tag, icon });
                    }
                });
                return true;
            } catch (_) {
                /* yut */
            }
        }
        return vxPageNotify({ title, body, href, tag, icon });
    }

    function vxPlayThreadPing() {
        try {
            const ctx = vxEnsureAudio();
            if (!ctx) return;
            if (ctx.state === 'suspended') {
                const p = ctx.resume();
                if (p && p.catch) p.catch(() => {});
            }
            const now = ctx.currentTime;
            for (const [freq, start] of [
                [987.77, 0],
                [1318.51, 0.11],
                [1567.98, 0.22]
            ]) {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(0.0001, now + start);
                gain.gain.exponentialRampToValueAtTime(0.055, now + start + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + start + 0.13);
                osc.connect(gain).connect(ctx.destination);
                osc.start(now + start);
                osc.stop(now + start + 0.15);
            }
        } catch (_) {
            /* yut */
        }
    }

    function vxPlayMessagePing() {
        try {
            const ctx = vxEnsureAudio();
            if (!ctx) return;
            if (ctx.state === 'suspended') {
                const p = ctx.resume();
                if (p && p.catch) p.catch(() => {});
            }
            const now = ctx.currentTime;
            for (const [freq, start] of [
                [783.99, 0],
                [1046.5, 0.13]
            ]) {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(0.0001, now + start);
                gain.gain.exponentialRampToValueAtTime(0.05, now + start + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + start + 0.18);
                osc.connect(gain).connect(ctx.destination);
                osc.start(now + start);
                osc.stop(now + start + 0.2);
            }
        } catch (_) {
            /* yut */
        }
    }

    function vxNotifyNewMessage(it) {
        const s = vxAdminSettings();
        if (!s.newMessage || !it) return;
        const title = it.title || 'Yeni mesaj';
        const author = it.latestAuthor || it.author || '';
        const cat = it.category || '';
        const href = vxAbs(it.href || '');
        vxPushToast({
            title: 'Yeni mesaj',
            subtitle: `${title}${author ? ' — ' + author : ''}`,
            badge: 'YENİ MESAJ',
            href,
            avatar: '',
            kind: 'message',
            linkLabel: 'Konuya git →'
        });
        if (s.sound) vxPlayMessagePing();
        vxSendSystemNotify({
            title: `Yeni mesaj: ${title}`,
            body: `${author ? author + ' • ' : ''}${cat ? cat + ' • ' : ''}CheatGlobal`,
            href,
            tag: 'vx-message-' + (it.key || it.threadId || title),
            icon: '',
            context: 'Yeni mesaj • CheatGlobal',
            kind: 'message',
            buttons: [{ title: 'Konuya git' }]
        });
    }

    function vxNotifyNewThread(it) {
        const s = vxAdminSettings();
        if (!s.newThread || !it) return;
        const title = it.title || 'Yeni konu';
        const author = it.author || '';
        const cat = it.category || '';
        const href = vxAbs(it.href || '');
        vxPushToast({
            title: 'Yeni konu açıldı',
            subtitle: `${title}${author ? ' — ' + author : ''}`,
            badge: 'YENİ KONU',
            href,
            avatar: it.authorAvatar || '',
            kind: 'thread',
            linkLabel: 'Konuya git →'
        });
        if (s.sound) vxPlayThreadPing();
        vxSendSystemNotify({
            title: `Yeni konu: ${title}`,
            body: `${author ? author + ' • ' : ''}${cat ? cat + ' • ' : ''}CheatGlobal`,
            href,
            tag: 'vx-thread-' + (it.id || title),
            icon: it.authorAvatar || '',
            context: 'Yeni konu • CheatGlobal',
            kind: 'thread',
            buttons: [{ title: 'Konuyu aç' }]
        });
    }

    function vxNotifyAdminChange(info, offline = false) {
        const s = vxAdminSettings();
        if (!s.enabled) return;
        if (s.adminOnly && !info.admin) return;
        if (offline && !s.offline) return;
        const roleLabel = info.admin ? 'Admin' : info.role || 'Yetkili';
        const title = offline ? 'Yönetici çevrimdışı' : 'Yönetici çevrimiçi';
        const badge = info.admin ? 'ADMİN' : 'YETKİLİ';
        const subtitle = offline ? `${info.name} — ${roleLabel} çevrimdışı oldu` : `${info.name} — ${roleLabel}`;
        vxPushToast({
            title,
            subtitle,
            badge,
            href: offline ? '' : vxAbs(info.href),
            avatar: info.avatar || '',
            kind: offline ? 'offline' : 'admin',
            urgent: !offline
        });
        if (s.sound) {
            if (offline) vxPlayOfflinePing();
            else vxPlayAdminPing();
        }
        vxSendSystemNotify({
            title: `${title}: ${info.name}`,
            body: `${roleLabel} • CheatGlobal${offline ? '' : ' — profile gitmek için tıkla'}`,
            href: offline ? '' : vxAbs(info.href),
            tag: 'vx-admin-' + info.name.toLowerCase() + (offline ? '-off' : '-on'),
            icon: info.avatar || '',
            context: `${roleLabel} • CheatGlobal`,
            kind: offline ? 'offline' : 'admin',
            buttons: offline ? [] : [{ title: 'Profile git' }]
        });
    }

    function vxNameFromAdminKey(key) {
        const m = String(key || '').match(/\/members\/([^.\/]+)/);
        if (!m) return String(key || 'Yetkili');
        return m[1].replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    }

    async function vxCheckAdminOnline({ force = false, notify = true } = {}) {
        if (vxAdminChecking) return false;
        vxAdminChecking = true;
        try {
            const onHome = location.pathname === '/' || location.pathname === '';
            const homeDoc = onHome ? document : await vxFetchHtml('/', force);
            const online = vxParseOnlineStaff(homeDoc);
            if (online === null) return false;
            vxUpdateStaffOnline(online);
            const keys = online.map((x) => (x.href || x.name).toLowerCase());
            const now = Date.now();
            let prevKeys = null;
            let prevItems = {};
            const raw = loadPref(VX_ADMIN_LAST_KEY, '');
            if (raw) {
                try {
                    const parsed = JSON.parse(raw);
                    if (parsed && Array.isArray(parsed.keys) && now - Number(parsed.ts || 0) < VX_ADMIN_SEEN_TTL) {
                        prevKeys = parsed.keys;
                        prevItems = parsed.items && typeof parsed.items === 'object' ? parsed.items : {};
                    }
                } catch (_) {
                    console.warn('[Roketatar] fetch/parse hatası:', _);
                }
            }
            if (prevKeys && notify) {
                const prevSet = new Set(prevKeys);
                const currSet = new Set(keys);
                for (const info of online) {
                    const key = (info.href || info.name).toLowerCase();
                    if (!prevSet.has(key)) vxNotifyAdminChange(info, false);
                }
                const offlineOn = vxAdminSettings().offline;
                if (offlineOn) {
                    for (const oldKey of prevKeys) {
                        if (currSet.has(oldKey)) continue;
                        const stored = prevItems[oldKey];
                        const info = stored
                            ? {
                                  name: stored.name || vxNameFromAdminKey(oldKey),
                                  href: stored.href || oldKey,
                                  admin: Boolean(stored.admin),
                                  role: stored.role || 'Yetkili',
                                  avatar: stored.avatar || ''
                              }
                            : { name: vxNameFromAdminKey(oldKey), href: oldKey, admin: false, role: 'Yetkili', avatar: '' };
                        vxNotifyAdminChange(info, true);
                    }
                }
            }
            const items = {};
            for (const info of online) {
                const key = (info.href || info.name).toLowerCase();
                items[key] = { name: info.name, href: info.href, admin: info.admin, role: info.role, avatar: info.avatar };
            }
            savePref(VX_ADMIN_LAST_KEY, JSON.stringify({ ts: now, keys, items }));
            return !prevKeys || keys.join('|') !== prevKeys.join('|');
        } catch (_) {
            return false;
        } finally {
            vxAdminChecking = false;
        }
    }

    let vxAdminLastCheckAt = 0;
    let vxAdminStableCount = 0;

    async function vxRunAdminCheck(force = true) {
        const changed = await vxCheckAdminOnline({ force, notify: true });
        vxAdminLastCheckAt = Date.now();
        if (changed) vxAdminStableCount = 0;
        else vxAdminStableCount = Math.min(10, vxAdminStableCount + 1);
    }

    function vxScheduleAdminCheck() {
        clearTimeout(vxAdminTimer);
        const delay = vxAdminStableCount === 0 ? 75000 : vxAdminStableCount < 3 ? 120000 : 180000;
        vxAdminTimer = setTimeout(async () => {
            await vxRunAdminCheck(true);
            vxScheduleAdminCheck();
        }, delay);
    }

    const VX_NOTIFIED_RECENT_KEY = 'roketatar-notified-recent-v1';

    function vxCurrentUsername() {
        try {
            const name = window.XF && window.XF.config && window.XF.config.visitor && window.XF.config.visitor.username;
            return name ? String(name).toLowerCase() : '';
        } catch (_) {
            return '';
        }
    }

    function vxWasRecentlyNotified(key) {
        try {
            const raw = JSON.parse(loadPref(VX_NOTIFIED_RECENT_KEY, '{}'));
            if (!raw || typeof raw !== 'object') return false;
            const t = Number(raw[key] || 0);
            return Boolean(t) && Date.now() - t < 10 * 60 * 1000;
        } catch (_) {
            return false;
        }
    }

    function vxMarkNotified(keys) {
        try {
            const raw = JSON.parse(loadPref(VX_NOTIFIED_RECENT_KEY, '{}')) || {};
            const now = Date.now();
            for (const k of keys) raw[k] = now;
            for (const k of Object.keys(raw)) {
                if (now - Number(raw[k] || 0) > 10 * 60 * 1000) delete raw[k];
            }
            savePref(VX_NOTIFIED_RECENT_KEY, JSON.stringify(raw));
        } catch (_) {
            console.warn('[Roketatar] fetch/parse hatası:', _);
        }
    }

    let vxThreadTimer = null;
    let vxThreadChecking = false;
    let vxThreadLastCheckAt = 0;
    let vxThreadStableCount = 0;

    async function vxCheckNewThreads(force = true, notify = true) {
        if (vxThreadChecking) return false;
        if (!vxAdminSettings().newThread) return false;
        vxThreadChecking = true;
        try {
            const doc = await vxFetchHtml('/whats-new/', force);
            const items = vxParseStructItems(doc);
            if (!items.length) return false;
            const seen = new Map();
            for (const it of items) {
                const m = String(it.href || '').match(/\.(\d+)(?:\/|[?#]|$)/);
                const id = m ? m[1] : String(it.href || it.title || '');
                if (!id || seen.has(id)) continue;
                seen.set(id, { ...it, id });
            }
            const current = [...seen.values()];
            const keys = current.map((x) => x.id);
            const now = Date.now();
            let prevKeys = null;
            let prevTs = 0;
            try {
                const raw = loadPref(VX_NEWTHREAD_LAST_KEY, '');
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && Array.isArray(parsed.keys) && now - Number(parsed.ts || 0) < 30 * 60 * 1000) {
                        prevKeys = parsed.keys;
                        prevTs = Number(parsed.ts || 0);
                    }
                }
            } catch (_) {
                console.warn('[Roketatar] fetch/parse hatası:', _);
            }
            let changed = false;
            if (prevKeys && notify) {
                const prevSet = new Set(prevKeys);
                const me = vxCurrentUsername();
                const fresh = current.filter((it) => {
                    if (prevSet.has(it.id)) return false;
                    if (vxWasRecentlyNotified('t:' + it.id)) return false;
                    if (me && String(it.author || '').toLowerCase() === me) return false;
                    const createdMs = Number(it.startStamp || 0) * 1000;
                    if (prevTs && createdMs && createdMs < prevTs - 30000) return false;
                    return true;
                });
                const toSend = fresh.slice(0, 5);
                if (toSend.length) vxMarkNotified(toSend.map((it) => 't:' + it.id));
                for (const it of toSend) vxNotifyNewThread(it);
                changed = toSend.length > 0;
            }
            savePref(VX_NEWTHREAD_LAST_KEY, JSON.stringify({ ts: now, keys }));
            return changed;
        } catch (_) {
            return false;
        } finally {
            vxThreadChecking = false;
        }
    }

    function vxAutoReloadIfHome() {
        try {
            const p = location.pathname;
            const isHome = p === '/' || p === '' || p === '/index.php' || p === '/forum/';
            if (!isHome || document.hidden) return;
            setTimeout(() => {
                try {
                    location.reload();
                } catch (_) {
                    /* yut */
                }
            }, 900);
        } catch (_) {
            /* yut */
        }
    }

    async function vxRunNewThreadCheck(force = true) {
        if (!vxAdminSettings().newThread) return;
        const changed = await vxCheckNewThreads(force, true);
        vxThreadLastCheckAt = Date.now();
        if (changed) {
            vxThreadStableCount = 0;
            vxAutoReloadIfHome();
        } else vxThreadStableCount = Math.min(10, vxThreadStableCount + 1);
    }

    function vxScheduleNewThreadCheck() {
        clearTimeout(vxThreadTimer);
        const delay = vxThreadStableCount === 0 ? 90000 : vxThreadStableCount < 3 ? 150000 : 240000;
        vxThreadTimer = setTimeout(async () => {
            await vxRunNewThreadCheck(true);
            vxScheduleNewThreadCheck();
        }, delay);
    }

    let vxMsgTimer = null;
    let vxMsgChecking = false;
    let vxMsgLastCheckAt = 0;
    let vxMsgStableCount = 0;

    async function vxCheckNewMessages(force = true, notify = true) {
        if (vxMsgChecking) return false;
        if (!vxAdminSettings().newMessage) return false;
        vxMsgChecking = true;
        try {
            const doc = await vxFetchHtml('/whats-new/posts/', force);
            const items = vxParseStructItems(doc);
            if (!items.length) return false;
            const current = [];
            for (const it of items) {
                const m = String(it.href || '').match(/\.(\d+)(?:\/|[?#]|$)/);
                const threadId = m ? m[1] : String(it.href || '');
                if (!threadId) continue;
                const repliesRaw = it.meta && typeof it.meta === 'object' ? (it.meta['Cevaplar'] ?? '') : '';
                const replyNum = parseInt(String(repliesRaw).replace(/[^\d]/g, ''), 10);
                if (!Number.isNaN(replyNum) && replyNum === 0) continue;
                const latestSig = `${it.latestStamp || it.latestTitle || it.startTitle || it.startStamp || ''}|${it.latestAuthor || ''}`;
                const key = `${threadId}|${latestSig}`;
                if (current.some((x) => x.key === key)) continue;
                current.push({ ...it, threadId, key });
            }
            if (!current.length) return false;
            const keys = current.map((x) => x.key);
            const now = Date.now();
            let prevKeys = null;
            let prevTs = 0;
            try {
                const raw = loadPref(VX_NEWMESSAGE_LAST_KEY, '');
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && Array.isArray(parsed.keys) && now - Number(parsed.ts || 0) < 30 * 60 * 1000) {
                        prevKeys = parsed.keys;
                        prevTs = Number(parsed.ts || 0);
                    }
                }
            } catch (_) {
                console.warn('[Roketatar] fetch/parse hatası:', _);
            }
            let changed = false;
            if (prevKeys && notify) {
                const prevSet = new Set(prevKeys);
                const me = vxCurrentUsername();
                const fresh = current.filter((it) => {
                    if (prevSet.has(it.key)) return false;
                    if (vxWasRecentlyNotified('m:' + it.key)) return false;
                    if (me && String(it.latestAuthor || '').toLowerCase() === me) return false;
                    const stampMs = Number(it.latestStamp || it.startStamp || 0) * 1000;
                    if (prevTs && stampMs && stampMs < prevTs - 30000) return false;
                    return true;
                });
                const picked = [];
                const threads = new Set();
                for (const it of fresh) {
                    if (threads.has(it.threadId)) continue;
                    threads.add(it.threadId);
                    picked.push(it);
                    if (picked.length >= 5) break;
                }
                if (picked.length) vxMarkNotified(picked.map((it) => 'm:' + it.key));
                for (const it of picked) vxNotifyNewMessage(it);
                changed = picked.length > 0;
            }
            savePref(VX_NEWMESSAGE_LAST_KEY, JSON.stringify({ ts: now, keys }));
            return changed;
        } catch (_) {
            return false;
        } finally {
            vxMsgChecking = false;
        }
    }

    async function vxRunNewMessageCheck(force = true) {
        if (!vxAdminSettings().newMessage) return;
        const changed = await vxCheckNewMessages(force, true);
        vxMsgLastCheckAt = Date.now();
        if (changed) {
            vxMsgStableCount = 0;
            vxAutoReloadIfHome();
        } else vxMsgStableCount = Math.min(10, vxMsgStableCount + 1);
    }

    function vxScheduleNewMessageCheck() {
        clearTimeout(vxMsgTimer);
        const delay = vxMsgStableCount === 0 ? 90000 : vxMsgStableCount < 3 ? 150000 : 240000;
        vxMsgTimer = setTimeout(async () => {
            await vxRunNewMessageCheck(true);
            vxScheduleNewMessageCheck();
        }, delay);
    }

    // Sayfa yüklemesinde 3 tam sayfa fetch yerine seyrek, boşta tetiklenen kontrol.
    const VX_WATCH_TS = {
        admin: 'roketatar-watch-admin-ts',
        thread: 'roketatar-watch-thread-ts',
        msg: 'roketatar-watch-msg-ts'
    };
    function vxWatchFresh(key, ms) {
        const t = Number(loadPref(key, '0')) || 0;
        return Date.now() - t < ms;
    }
    function vxWatchMark(key) {
        savePref(key, String(Date.now()));
    }
    function vxIdleRun(fn, delay) {
        const go = () => {
            if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: 2500 });
            else fn();
        };
        setTimeout(go, delay || 0);
    }

    function initNewMessageWatcher() {
        // Misafir için bildirim izleme yok: boşa sayfa fetch'i ve DOM parse etmeyiz.
        try {
            const v = window.XF && window.XF.config && window.XF.config.visitor;
            if (!v || !v.user_id) return;
        } catch (_) {
            /* XF.config yoksa misafir say */
        }
        if (vxMsgTimer) return;
        vxIdleRun(() => {
            if (vxWatchFresh(VX_WATCH_TS.msg, 45000)) {
                vxScheduleNewMessageCheck();
                return;
            }
            vxRunNewMessageCheck(true).then(() => vxWatchMark(VX_WATCH_TS.msg));
            vxScheduleNewMessageCheck();
        }, 2600);
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && Date.now() - vxMsgLastCheckAt > 10000 && !vxWatchFresh(VX_WATCH_TS.msg, 45000)) {
                vxRunNewMessageCheck(true).then(() => vxWatchMark(VX_WATCH_TS.msg));
                vxScheduleNewMessageCheck();
            }
        });
    }

    function initNewThreadWatcher() {
        // Misafir için bildirim izleme yok: boşa sayfa fetch'i ve DOM parse etmeyiz.
        try {
            const v = window.XF && window.XF.config && window.XF.config.visitor;
            if (!v || !v.user_id) return;
        } catch (_) {
            /* XF.config yoksa misafir say */
        }
        if (vxThreadTimer) return;
        vxIdleRun(() => {
            if (vxWatchFresh(VX_WATCH_TS.thread, 45000)) {
                vxScheduleNewThreadCheck();
                return;
            }
            vxRunNewThreadCheck(true).then(() => vxWatchMark(VX_WATCH_TS.thread));
            vxScheduleNewThreadCheck();
        }, 1800);
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && Date.now() - vxThreadLastCheckAt > 10000 && !vxWatchFresh(VX_WATCH_TS.thread, 45000)) {
                vxRunNewThreadCheck(true).then(() => vxWatchMark(VX_WATCH_TS.thread));
                vxScheduleNewThreadCheck();
            }
        });
    }

    function initAdminOnlineWatcher() {
        // Misafir için bildirim izleme yok: boşa sayfa fetch'i ve DOM parse etmeyiz.
        try {
            const v = window.XF && window.XF.config && window.XF.config.visitor;
            if (!v || !v.user_id) return;
        } catch (_) {
            /* XF.config yoksa misafir say */
        }
        if (vxAdminTimer) return;
        vxUpdateNotifyToolbar();
        vxIdleRun(() => {
            if (vxWatchFresh(VX_WATCH_TS.admin, 45000)) {
                vxScheduleAdminCheck();
                return;
            }
            vxRunAdminCheck(true).then(() => vxWatchMark(VX_WATCH_TS.admin));
            vxScheduleAdminCheck();
        }, 1000);
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && Date.now() - vxAdminLastCheckAt > 10000 && !vxWatchFresh(VX_WATCH_TS.admin, 45000)) {
                vxRunAdminCheck(true).then(() => vxWatchMark(VX_WATCH_TS.admin));
                vxScheduleAdminCheck();
            }
        });
        window.addEventListener('storage', (e) => {
            if ([VX_ADMIN_ENABLED_KEY, VX_ADMIN_SCOPE_KEY, VX_ADMIN_OFFLINE_KEY, VX_ADMIN_SOUND_KEY, VX_NEWTHREAD_ENABLED_KEY, VX_NEWMESSAGE_ENABLED_KEY].includes(e.key)) {
                vxUpdateNotifyPopoverUI();
                vxUpdateNotifyToolbar();
            }
        });
    }

    root.__rkNotify = Object.assign(root.__rkNotify || {}, {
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
        initAdminOnlineWatcher,
        bind(deps) {
            if (deps && typeof deps.load === 'function') loadPref = deps.load;
            if (deps && typeof deps.save === 'function') savePref = deps.save;
            if (deps && typeof deps.fetchHtml === 'function') vxFetchHtml = deps.fetchHtml;
            if (deps && typeof deps.parseStructItems === 'function') vxParseStructItems = deps.parseStructItems;
            if (deps && typeof deps.parseOnlineStaff === 'function') vxParseOnlineStaff = deps.parseOnlineStaff;
            if (deps && typeof deps.updateStaffOnline === 'function') vxUpdateStaffOnline = deps.updateStaffOnline;
        }
    });
})(typeof window !== 'undefined' ? window : globalThis);
