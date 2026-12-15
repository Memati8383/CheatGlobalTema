document.addEventListener('DOMContentLoaded', () => {
    const userIdInput = document.getElementById('userId');
    const partnerIdInput = document.getElementById('partnerId');
    const spotifyLyricsInp = document.getElementById('spotifyLyrics');
    const ytLyricsInp = document.getElementById('ytLyrics');
    const strictMatchInp = document.getElementById('strictMatch');
    const wordStretchInp = document.getElementById('wordStretch');
    const autoSyncInp = document.getElementById('autoSync');
    const btnModeCover = document.getElementById('btnModeCover');
    const btnModeLyrics = document.getElementById('btnModeLyrics');
    const saveBtn = document.getElementById('saveBtn');
    const statusMsg = document.getElementById('statusMsg');
    const userPreview = document.getElementById('userPreview');
    const prevAvatar = document.getElementById('prevAvatar');
    const prevName = document.getElementById('prevName');
    const prevDot = document.getElementById('prevDot');
    const prevStatusText = document.getElementById('prevStatusText');

    let currentViewMode = 'cover';
    let currentLyricStyle = 'aurora';

    function setLyricStyle(style, save = true) {
        currentLyricStyle = style;
        document.querySelectorAll('#lyricStyleBtns .view-pill').forEach((btn) => {
            const on = btn.getAttribute('data-style') === style;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-pressed', String(on));
        });
        if (save) saveAndBroadcastSettings(true);
    }

    document.querySelectorAll('#lyricStyleBtns .view-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
            const st = btn.getAttribute('data-style');
            if (st) setLyricStyle(st, true);
        });
    });

    function setViewMode(mode, save = true) {
        currentViewMode = mode;
        if (mode === 'lyrics') {
            btnModeLyrics?.classList.add('active');
            btnModeCover?.classList.remove('active');
            btnModeLyrics?.setAttribute('aria-pressed', 'true');
            btnModeCover?.setAttribute('aria-pressed', 'false');
        } else {
            btnModeCover?.classList.add('active');
            btnModeLyrics?.classList.remove('active');
            btnModeCover?.setAttribute('aria-pressed', 'true');
            btnModeLyrics?.setAttribute('aria-pressed', 'false');
        }
        if (save) saveAndBroadcastSettings(true);
    }

    if (btnModeCover && btnModeLyrics) {
        btnModeCover.addEventListener('click', () => setViewMode('cover'));
        btnModeLyrics.addEventListener('click', () => setViewMode('lyrics'));
    }

    const storageKeys = [
        'rk_discord_user_id',
        'rk_discord_partner_id',
        'rk_dw_cached_partner',
        'rk_dw_spotify_lyrics',
        'rk_dw_yt_lyrics',
        'rk_dw_strict_match',
        'rk_dw_word_stretch',
        'rk_dw_auto_sync',
        'rk_dw_view_mode',
        'rk_dw_lyric_style'
    ];

    const onPrefs = (res) => {
        if (res.rk_discord_user_id) {
            userIdInput.value = res.rk_discord_user_id;
            testAndShow(res.rk_discord_user_id, false);
        }
        const savedPartner = res.rk_discord_partner_id || (res.rk_dw_cached_partner && res.rk_dw_cached_partner.id) || '';
        if (savedPartner) {
            partnerIdInput.value = savedPartner;
        }

        if (res.rk_dw_lyric_style) {
            setLyricStyle(res.rk_dw_lyric_style, false);
        } else {
            setLyricStyle('aurora', false);
        }

        if (res.rk_dw_spotify_lyrics !== undefined) {
            spotifyLyricsInp.checked = Boolean(res.rk_dw_spotify_lyrics);
        } else {
            spotifyLyricsInp.checked = true;
        }

        if (res.rk_dw_yt_lyrics !== undefined) {
            ytLyricsInp.checked = Boolean(res.rk_dw_yt_lyrics);
        } else {
            ytLyricsInp.checked = false; // YouTube varsayılan kapalı (video kliplerde senkron kaymasını önler)
        }

        if (res.rk_dw_strict_match !== undefined) {
            strictMatchInp.checked = Boolean(res.rk_dw_strict_match);
        } else {
            strictMatchInp.checked = true;
        }

        if (wordStretchInp) {
            if (res.rk_dw_word_stretch !== undefined) {
                wordStretchInp.checked = Boolean(res.rk_dw_word_stretch);
            } else {
                wordStretchInp.checked = true;
            }
        }

        if (autoSyncInp) {
            if (res.rk_dw_auto_sync !== undefined) {
                autoSyncInp.checked = Boolean(res.rk_dw_auto_sync);
            } else {
                autoSyncInp.checked = true;
            }
        }

        if (res.rk_dw_view_mode) {
            setViewMode(res.rk_dw_view_mode, false);
        } else {
            setViewMode('cover', false);
        }

        // Checkbox değiştiği an doğrudan otomatik kaydet ve sekmelere ilet
        [spotifyLyricsInp, ytLyricsInp, strictMatchInp, wordStretchInp, autoSyncInp].forEach((chk) => {
            if (chk) {
                chk.addEventListener('change', () => {
                    saveAndBroadcastSettings(true);
                });
            }
        });
    };

    // Rebrand öncesi cg_* anahtarlarını rk_*'a taşı
    chrome.storage.local.get(null, (all) => {
        const fixes = {};
        for (const k of Object.keys(all || {})) {
            if (k.startsWith('cg_')) {
                const nk = 'rk_' + k.slice(3);
                if (all[nk] === undefined) fixes[nk] = all[k];
            }
        }
        if (Object.keys(fixes).length) chrome.storage.local.set(fixes, () => chrome.storage.local.get(storageKeys, onPrefs));
        else chrome.storage.local.get(storageKeys, onPrefs);
    });

    function readValidatedForm() {
        const id = userIdInput.value.trim();
        const partnerId = partnerIdInput.value.trim();
        if (id && !/^\d{17,21}$/.test(id)) return { error: 'Geçerli bir ana Discord ID girin (17-21 haneli sayı).' };
        if (partnerId && !/^\d{17,21}$/.test(partnerId)) return { error: 'Partner ID geçerli bir sayı olmalıdır (17-21 hane).' };
        return { id, partnerId };
    }

    function saveAndBroadcastSettings(showFeedback = true) {
        const form = readValidatedForm();
        if (form.error) {
            showMsg(form.error, 'err');
            return false;
        }
        const id = form.id;
        const partnerId = form.partnerId;

        const saveObj = {
            rk_dw_spotify_lyrics: spotifyLyricsInp.checked,
            rk_dw_yt_lyrics: ytLyricsInp.checked,
            rk_dw_strict_match: strictMatchInp.checked,
            rk_dw_word_stretch: wordStretchInp ? wordStretchInp.checked : true,
            rk_dw_auto_sync: autoSyncInp ? autoSyncInp.checked : true,
            rk_dw_view_mode: currentViewMode,
            rk_dw_lyric_style: currentLyricStyle
        };

        if (/^\d{17,21}$/.test(id)) {
            saveObj.rk_discord_user_id = id;
        }
        if (/^\d{17,21}$/.test(partnerId)) {
            saveObj.rk_discord_partner_id = partnerId;
        } else if (!partnerId) {
            saveObj.rk_discord_partner_id = '';
        }

        chrome.storage.local.set(saveObj, () => {
            if (showFeedback) {
                showMsg('Ayarlar anında kaydedildi ve foruma uygulandı!', 'ok');
            }
            chrome.tabs.query({ url: '*://*.cheatglobal.com/*' }, (tabs) => {
                tabs.forEach((tab) => {
                    chrome.tabs.sendMessage(tab.id, {
                        action: 'UPDATE_SETTINGS',
                        id: saveObj.rk_discord_user_id !== undefined ? saveObj.rk_discord_user_id : id,
                        partnerId: saveObj.rk_discord_partner_id !== undefined ? saveObj.rk_discord_partner_id : partnerId,
                        spotifyLyrics: saveObj.rk_dw_spotify_lyrics,
                        ytLyrics: saveObj.rk_dw_yt_lyrics,
                        strictMatch: saveObj.rk_dw_strict_match,
                        wordStretch: saveObj.rk_dw_word_stretch,
                        autoSync: saveObj.rk_dw_auto_sync,
                        viewMode: currentViewMode,
                        lyricStyle: currentLyricStyle
                    });
                });
            });
        });
        return true;
    }

    saveBtn.addEventListener('click', () => {
        const id = userIdInput.value.trim();
        const partnerId = partnerIdInput.value.trim();

        const form = readValidatedForm();
        if (form.error) {
            showMsg(form.error, 'err');
            return;
        }

        // Ayarları gecikmesiz, anında kaydet ve forum sekmesine uygula!
        if (!saveAndBroadcastSettings(true)) return;

        if (id) {
            testAndShow(id, false, partnerId);
        }
    });

    async function testAndShow(id, saveOnSuccess = false, partnerId = '') {
        try {
            let data = null;
            const bridgeResp = await new Promise((resolve) => {
                try {
                    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
                        chrome.runtime.sendMessage({ action: 'CG_FETCH_JSON', url: `https://api.lanyard.rest/v1/users/${id}` }, (resp) => resolve(chrome.runtime.lastError ? null : resp));
                        return;
                    }
                } catch (_) {
                    /* yut */
                }
                resolve(null);
            });
            if (bridgeResp && bridgeResp.json) {
                data = bridgeResp.json;
            } else {
                const resp = await fetch(`https://api.lanyard.rest/v1/users/${id}`);
                data = await resp.json();
            }
            if (data.success && data.data) {
                const u = data.data.discord_user;
                const status = data.data.discord_status || 'offline';
                const avatarUrl = u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128` : 'https://cdn.discordapp.com/embed/avatars/0.png';

                prevAvatar.src = avatarUrl;
                prevName.textContent = u.global_name || u.username;
                prevDot.className = `dot ${status}`;

                const statusLabels = {
                    online: 'Çevrimiçi',
                    idle: 'Boşta',
                    dnd: 'Rahatsız Etmeyin',
                    offline: 'Çevrimdışı'
                };
                prevStatusText.textContent = statusLabels[status] || status;
                userPreview.classList.add('active');
            } else {
                userPreview.classList.remove('active');
                if (saveOnSuccess) {
                    showMsg('ID bulundu fakat Lanyard sunucusunda değilsiniz (discord.gg/lanyard).', 'err');
                }
            }
        } catch (err) {
            userPreview.classList.remove('active');
            if (saveOnSuccess) {
                showMsg('Lanyard API bağlantı hatası: ' + err.message, 'err');
            }
        }
    }

    function showMsg(text, type) {
        statusMsg.textContent = text;
        statusMsg.className = 'msg ' + type;
        if (type === 'ok') {
            setTimeout(() => {
                if (statusMsg.textContent === text) {
                    statusMsg.textContent = '';
                    statusMsg.className = 'msg';
                }
            }, 3000);
        }
    }
});
