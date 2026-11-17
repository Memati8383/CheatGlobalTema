// Roketatar Tema — Windows bildirim köprüsü (service worker)
// Her bildirim türü kendi ikonu, rengi, süresi ve benzersiz kimliğiyle oluşturulur.
const ROKETATAR_LINK_PREFIX = 'roketatarNotif:';

const NOTIFY_TYPES = {
    message: { icon: 'notify-message.png', duration: 7000, priority: 2 },
    thread: { icon: 'notify-thread.png', duration: 7000, priority: 2 },
    admin: { icon: 'notify-admin.png', duration: 12000, priority: 2 },
    offline: { icon: 'notify-offline.png', duration: 9000, priority: 1 },
    test: { icon: 'notify-test.png', duration: 6000, priority: 1 }
};
const DEFAULT_KIND = 'test';
const FALLBACK_ICON = 'icon128.png';

// Aynı türden aynı içerikli bildirimler üst üste biniyorsa tekrar göstermeyi engelle
const recentFingerprints = new Map();
const FINGERPRINT_TTL_MS = 6000;

function roketatarStoreLink(id, href) {
    try {
        chrome.storage.local.set({ [ROKETATAR_LINK_PREFIX + id]: href });
    } catch (_) {
        console.warn('[Roketatar] storage hatası:', _);
    }
}

function roketatarRemoveLink(id, cb) {
    const key = ROKETATAR_LINK_PREFIX + id;
    try {
        chrome.storage.local.get(key, (data) => {
            const href = (data && data[key]) || '';
            chrome.storage.local.remove(key, () => {
                if (cb) cb(href);
            });
        });
    } catch (_) {
        if (cb) cb('');
    }
}

function roketatarOpenLink(id) {
    roketatarRemoveLink(id, (href) => {
        try {
            chrome.notifications.clear(id);
        } catch (_) {
            /* yut */
        }
        if (href) {
            try {
                chrome.tabs.create({ url: href });
            } catch (_) {
                /* yut */
            }
        }
    });
}

function scheduleAutoDismiss(id, ms) {
    // Windows'ta requireInteraction:false zaten toast'u kapatır; bu süre Action Center'daki
    // kalıntıyı da temizler. Worker uyursa OS kapatması devreye girer.
    try {
        setTimeout(
            () => {
                try {
                    chrome.notifications.clear(id);
                } catch (_) {
                    /* yut */
                }
                roketatarRemoveLink(id);
            },
            Math.max(1000, ms | 0)
        );
    } catch (_) {
        /* yut */
    }
}

