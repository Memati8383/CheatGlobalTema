# Roketatar — CheatGlobal için Tema & Discord Eklentileri

CheatGlobal forumu (XenForo) üzerinde çalışan iki Chrome Manifest V3 eklentisi, bunların
imzalı/güncellenebilir dağıtım hattı ve tüm doğrulama araçları.

| Eklenti | Sürüm | Chrome ID | Görev |
|---|---|---|---|
| `Roketatar Tema` | 2.0.10 | `hlhpfimdjkiddcaadmbgilgffhmiknbd` | Soft Classic / Aura Luxury tema motoru, paneller, kenar çubuğu, bildirimler, konu araçları |
| `Roketatar Discord` | 2.0.5 | `moeneamgflnaagolagcfigpcjalmfaii` | Sağ altta canlı Discord aktivite widget'ı, karaoke sözler |

Her iki eklenti de yalnızca `cheatglobal.com` ve alt alan adlarında çalışır.

<details>
<summary><b>Ekran görüntüleri (gerçek)</b></summary>

> Görüntüler gerçek `cheatglobal.com` sayfasında, gerçek eklenti (unpacked, Chromium) ile alındı
> (Playwright + Chromium, 1440×900). Widget canlı bir Lanyard kullanıcısıyla çalışır; içerik siteden gelir.

| | |
|---|---|
| ![Ana sayfa](docs/screens/gercek-ana-sayfa.png) | ![SSpotlight](docs/screens/gercek-spotlight.png) |
| **Ana sayfa** — tema uygulanmış | **Spotlight** (`Ctrl+K`) |
| ![Tema Stüdyosu](docs/screens/gercek-tema-studyosu.png) | ![Veri paneli](docs/screens/gercek-veri-paneli.png) |
| **Tema & Atmosfer Stüdyosu** (`Alt+T`) | **Roketatar Veri Paneli** (sekmeler + rozetler) |
| ![Rank Görünümü](docs/screens/gercek-rank-gorunumu.png) | ![Discord widget](docs/screens/gercek-discord-widget.png) |
| **Rank Görünümü** paneli | **Discord widget** — canlı Lanyard kullanıcısı |
| ![Ayarlar popup'ı](docs/screens/gercek-popup.png) | |
| **Ayarlar popup'ı** (`popup.html`) | |
| ![Konu sayfası](docs/screens/gercek-konu-sayfasi.png) | |
| **Konu sayfası** — konu araç çubuğu (arama, canlı, sessiz kelimeler, galeri) | |

</details>


<details>
<summary><b>İçindekiler</b></summary>

1. [Hızlı başlangıç](#1-hızlı-başlangıç)
2. [Roketatar Tema — tüm özellikler](#2-roketatar-tema--tüm-özellikler)
3. [Roketatar Discord Widget — tüm özellikler](#3-roketatar-discord-widget--tüm-özellikler)
4. [Güncelleme sistemi](#4-güncelleme-sistemi)
5. [Paketleme, imzalama ve yayınlama](#5-paketleme-imzalama-ve-yayınlama)
6. [Doğrulama ve test](#6-doğrulama-ve-test)
7. [CI / pre-commit](#7-ci--pre-commit)
8. [Depo yapısı](#8-depo-yapısı)
9. [Yayın akışı (özet)](#9-yayın-akışı-özet)
10. [Bilinen sınırlar](#10-bilinen-sınırlar)
11. [Performans çalışması](#11-performans-çalışması)
12. [Az bilinen / belgelenmemiş özellikler](#12-az-bilinen--belgelenmemiş-özellikler)

</details>

---

<details>
<summary><b>1. Hızlı başlangıç</b></summary>

### Geliştirme kurulumu (paketlenmemiş)

1. `chrome://extensions` → **Geliştirici modu** açık.
2. **Paketlenmemiş öğe yükle** → `Roketatar Tema/` klasörünü seç.
3. Aynı adımı `Roketatar Discord/` için tekrarla.
4. Discord widget'ı için eklenti simgesine tıkla, `Discord User ID` alanına kendi ID'ni gir.
   Kendi ID'nin [Lanyard](https://api.lanyard.rest) tarafından izleniyor olması gerekir
   (Discord sunucusuna katılmış olman yeterli).

### Gerekli araçlar

- **Chrome** — CRX paketleme (`--pack-extension`) ve e2e testleri için.
- **Python 3.10+** — `cryptography` paketi (Ed25519 doğrulama/imzalama).
- **Node 18+** — birim testleri, lint, Prettier.
- **openssl** — anahtar üretimi ve dış denetim için.

### Ortam değişkenleri

| Değişken | Ne işe yarar |
|---|---|
| `KEYS_DIR` | CRX imza anahtarlarının (`*.pem`) bulunduğu klasör. Depo dışında tutulur. Yoksa `build_update.py` net bir hata verir. |
| `SIBLING_REPO` | Kardeş repo (`CheatGlobalTema`) yolu. Varsayılan: `../CheatGlobalTema`. |
| `CHROME_BIN` | Chrome çalıştırılabilir dosyası. Yoksa PATH ve Windows sabit yolu denenir. |

</details>

---

<details>
<summary><b>2. Roketatar Tema — tüm özellikler</b></summary>

Tema iki ayrı motor ve onların üstüne kurulmuş bir yardımcı katmandan oluşur.
Tüm dosyalar `document_start` anında enjekte edilir, böylece sayfa ilk boyanmadan önce
tema uygulanmış olur (FOUC önleme).

<details>
<summary><b>2.1 Tema motoru (Soft Classic &amp; Aura Luxury)</b></summary>

`soft-theme.js` — ~6.400 satır, motorun kalbi.

**İki motor:**

| Motor | Hafıza anahtarı | Özellik |
|---|---|---|
| `soft` (Soft Classic) | `rk_theme_engine = 'soft'` | Yumuşak, mat, düşük kontrastlı pembe/lila/yeşil paletler |
| `aura` (Aura Luxury) | `rk_theme_engine = 'aura'` | Koyu zemin + altın/bakır vurgulu lüks görünüm |

**10 + 10 palet**

- Soft: `lilac`, `pink`, `peach`, `pistachio`, `sky`, `crimson`, `amber`, `gold`,
  `emerald`, `cobalt` — her biri `accent`, `tint`, `bg0`, `bg1`, `bg2` ile CSS değişkeni
  üretir.
- Aura: `velvet`, `champagne`, `moonlite`, `astra`, `obsidian`, `amethyst`, `sapphire`,
  `verdant`, `rosegold`, `ember` — `accent`, `secondary`, `bg0`, `bg1`, `bg2`.
- Seçim `rk_softv2_palette` / `rk_aura_palette` anahtarlarında saklanır. Motor değişince
  `data-engine` / `data-palette` öznitelikleri `html` köküne yazılır (`syncRootAttrs`).
- `applyLiveThemeVariables()` paleti canlı olarak CSS özel değişkenlerine çevirir; sayfa
  yeniden yüklenmeden renk değişimi anında görünür.

**Atmosfer arka planları (12 mod)**

- Soft: `classic` (sis & toz), `mist` (aurora sis), `silks` (ipek şeritler),
  `sparks` (yıldız kıvılcım).
- Aura: `aurora` (GLSL ipek dalgaları), `rays` (ışık hüzmesi + ızgara), `bokeh`,
  `eclipse`, `nebula`, `waves`, `grid`, `stars`.

**Shader ve parçacık altyapısı:**

- `initAuroraShader()` bir `<canvas>` üzerine WebGL GLSL fragment shader derler; tek kare
  çizilir, görünmediğinde döngü duraklatılır (`vxFxPause` / `vxFxResume`) — düşük CPU.
- `initDustCanvas()` + `startDustAnimation()` 2D canvas toz parçacıkları; fare hareketi
  (`onPointerMove`) parçacıkları iter, fare çıkınca (`onPointerLeave`) yavaşça toparlanır.
- `ensureSvgDefs()` SVG filtre/gradyan tanımlarını, `ensureFonts()` yazı tipini bir kez
  sayfaya ekler.
- FX düğmesi (`rk_softv2_fx`) tüm efekt katmanını açıp kapatır.
- Tema düğmesi (`rk_softv2_enabled`) temayı tamamen devre dışı bırakır.

**Tema menüsü (`mountThemeFlyout`):**

- Dock'taki palet düğmesinden, üst menüdeki yıldız düğmesinden veya **Alt + T**
  kısayolundan açılır; shader'lı cam bir flyout.
- Motor seçimi, 10 renk swatch'ı, 8/4 arka plan kartı, FX ve Tema aç/kapa düğmeleri.
- İçerik `theme-05-flyout.css` ile **Shadow DOM** içinde render edilir; sayfanın kendi
  CSS'i menüyü bozamaz.
- Klavye ve `aria-pressed` durumları korunur; `ESC` veya dışarı tıklama kapatır.

</details>

<details>
<summary><b>2.2 Kenar çubuğu (sidebar) ve araç çubuğu</b></summary>

`theme-06-sidebar.css` + `soft-theme.js` içindeki `vx*Sidebar*` fonksiyonları.

- Her kenar çubuğu bloğu başlığına bir katlama düğmesi eklenir (`vxEnsureSidebarTools`).
- Katlı/ açık durum `localStorage`'a blok başlığına göre (slug) kaydedilir; sekmeler arası
  senkron `storage` olayıyla yapılır (`vxBindSidebarStorageSync`).
- Bloklar sürükle-bırak ile yeniden sıralanır (`vxEnsureSidebarDrag`), sıra kalıcıdır
  (`vxSidebarOrder` / `vxSidebarSaveOrder`).
- `watchSidebarMutations` yeni blokları (AJAX ile gelen) otomatik izler.
- Kategori listesi için aynı mekanizmanın ayrı bir kopyası vardır
  (`vxCat*` fonksiyonları): katlama, sıralama, animasyonlu açılma.
- **Araç çubuğu (`vxEnsureSidebarTools`):** kenar çubuğunun en üstüne üç düğmelik bir
  satır ekler:
  - **Bildirim zili** — yönetici bildirim ayarları popover'ını açar
    (`vxOpenNotifyPopover`; içinde bildirimleri aç/kapat, "Sadece Admin", çevrimdışı
    bildirimi, ses, yeni konu, yeni mesaj, tarayıcı izni ve test bildirimi vardır).
  - **Verileri yenile** — `vxRefreshAllDetails` ile tüm detay bloklarının önbelleğini
    boşaltıp yeniden yükler (döner animasyon geri bildirimi verir).
  - **Tümünü Daralt / Tümünü Aç** — tüm blokları tek tıkla katlar; etiketi duruma göre
    değişir.

</details>

<details>
<summary><b>2.3 Sağ panel — Roketatar Veri Paneli</b></summary>

`theme-07-panel.css` + `soft-theme.js` (yaklaşık 4560. satırdan itibaren). Dock'taki
**Veri Paneli** düğmesi (`#dock-data-btn`) ile açılır; panel sağdan kayan cam bir flyout
olarak sayfa DOM'una eklenir (`#roketatar-data-flyout`).

<details>
<summary><b>Açılış, kapanış ve genel davranış</b></summary>

- `openRoketatarDataPanel()` paneli görünür yapar, diğer flyout'ları (tema menüsü, kategori
  flyout'u) kapatır, **arka plan shader'ını duraklatır** (`vxFxPause` — panel açıkken
  GPU boşa yanmaz) ve son seçili sekmeyi etkinleştirir. Kapanışta `vxFxResume`.
- Panel dışına tıklamak (`document` click dinleyicisi) veya `ESC` paneli kapatır.
- Başlıktaki **↻ Yenile** düğmesi: HTML önbelleğini (`vxDetailCache`) boşaltır, profiller
  ve yasaklılar işlerini sıfırlar (`vxJobReset`), rozet durumunu yeniden çeker ve açık
  sekmeyi zorla (`force = true`) baştan yükler.
- Sekme seçimi `roketatar-data-tab-v1` anahtarında saklanır; sayfa yenilenince panel aynı
  sekmede açılır.
- Her sekmenin içeriği **tembel yüklenir**: `pane.dataset.loaded === '1'` ise tekrar
  fetch edilmez; ilk açılışta yalnız o sekme yüklenir.
- Panel `aria-label`, `role="dialog"`, sekmeler `role="tab"` / `aria-selected`, gövdeler
  `role="tabpanel"` ile işaretlenir.

</details>

<details>
<summary><b>Sekme rozetleri</b></summary>

`VX_PANEL_BADGES_KEY = 'roketatar-panel-badges-v1'` — sekme başlıklarındaki küçük sayaçlar.

- Her yükleme sonunda ilgili sekmenin rozeti `vxSetPanelBadge(tabId, sayı, başlık)` ile
  güncellenir ve `localStorage`'a yazılır; panel açılmadan önce de son bilinen sayılar
  görünür (`vxApplyPanelBadges`).
- Rozetler: `profiles` (çevrimiçi kullanıcı), `staff` (yetkili sayısı), `banned` (yasaklı),
  `trades` (ticaret), `posts` / `threads` (konu), `leaders` (liderlik üye sayısı).
- `vxPrefetchPanelBadges` panel açılışında hazır rozetleri uygular; "Genel" sekmesi
  istatistik kutularından `profiles`, `staff`, `banned` rozetlerini doldurur.

</details>

<details>
<summary><b>Sekmeler</b></summary>

| Sekme | Kaynak URL | Ne gösterir |
|---|---|---|
| **Genel** (`overview`) | `/online/`, `/`, `/members/?key=staff_members` | İstatistik kartları (online + forum istatistikleri), **aktif yetkililer** (Yetkili Aktivite akışıyla aynı rütbe renkli satırlar), diğer sekmelere atlama düğmeleri |
| **Profiller** (`profiles`) | `/online/?type=member` (sayfalı) | Çevrimiçi üye profilleri, rol rozeti, unvan, son aktivite, zaman |
| **Yetkili Aktivite** (`staff`) | `/members/?key=staff_members` + `/` | Rütbe renkli akış: avatar halkası, sol renk çubuğu, rütbe pili, zaman, tür pili (KONU / İÇERİK / FORUM / PROFİL), aktivite satırı; rütbe filtre chip'leri |
| **Yasaklılar** (`banned`) | `/banned-users-list/` (sayfalı) | Özel kart görünümü: kırmızı accent çubuk + halkalı avatar, YASAKLI pili, Başlangıç/Bitiş tarih kutuları, yasaklayan, sebep |
| **Ticaretler** (`trades`) | `/feedback/` | Son ticaret geri bildirimleri: 👍/👎, yorum, kime, gönderen, zaman, ticaret konusu |
| **Mesajlar** (`posts`) | `/whats-new/posts/` | Son güncellenen konular: başlık, yazar, kategori, etiket, izleyici, meta, son mesaj |
| **Konular** (`threads`) | `/whats-new/` | En son açılan konular: aynı kart yapısı |
| **Liderler** (`leaders`) | `/members/?key=...` | Alt sekmeler: **En İyi Satıcılar** (`top_traders`), **En Çok Mesaj** (`most_messages`), **En Yüksek Tepkime** (`highest_reaction_score`) — sıralı `#1..#N`, kullanıcı, rütbe, metrikler |

</details>

<details>
<summary><b>Sekme sekme davranış</b></summary>

**Genel (`vxPanelOverviewLoader`)**

- Üç sayfayı sırayla çeker: `/online/`, `/` ve `/members/?key=staff_members`; aralarda
  140 ms bekleme (`vxSleep`) var — istekler üst üste binmesin.
- `vxParseOnlineStatsDoc` ve `vxParseForumStatsDoc` XenForo `dl.pairs` bloklarını
  `{label, value, href}` listesine çevirir; `vxParseOnlineStaff` / `vxParseStaffRows`
  yetkili satırlarını ayrıştırır.
- Çevrimiçi yetkililer ilk render'dan sonra `vxEnrichStaffActivities` ile zenginleştirilir
  (son görüntülenen konu + son görülme) ve liste kendiliğinden yenilenir.
- Alt kısımdaki `data-vxp-goto` düğmeleri diğer sekmelere geçer (`vxActivatePanelTab`).

**Profiller (`vxPanelProfilesLoader`)**

- Sayfalı tarama: `vxFetchOnlineMembers(pageNo)` her sayfayı çeker, üyeler
  `(href || name)` anahtarıyla **tekilleştirilir**.
- Alt kontroller: **Sonraki sayfa (n/N)** ve **Tümünü Yükle (k sayfa)**.
- "Tümünü Yükle" `vxJobRun('profiles')` ile arka plan işini başlatır: sayfalar
  `vxFetchAllPages` içinde 35'lik parçalar halinde, aralarda 6 sn mola ile çekilir;
  iş sırasında "Durdur" düğmesi çıkar ve ilerleme canlı yazılır.
- İş durumu `vxJobSubscribe` ile dinlenir; panel kapansa bile iş devam eder, panel
  yeniden açıldığında kaldığı yerden gösterir.

**Yetkili Aktivite (`vxPanelStaffLoader`)**

- Panel sekmesi "Yetkili Aktivite" olarak yeniden adlandırıldı; başlık (nokta + başlık + sayı)
  ve rütbe filtre chip'leri eklendi.
- **Rütbe tespiti** (`vxStaffRank`): `username--styleNN` sınıfından çıkarılır —
  Kurucu (`style3`), Administrator (`style38`), Co-Admin (`style42`), Süper Mod (`style19`),
  Yönetici (`style20`), Moderatör (`style4`), CO-Moderatör (`style18`), Deneme Mod (`style23`).
- **Her rütbenin kendi görünümü** (`rk-rank-*`): sol renk çubuğu, avatar halkası, kullanıcı adı,
  rütbe pili, chip ve hover renkleri `--rk-rank` değişkeninden türetilir.
- **Akış satırı** (`vxStaffFeedRow`): avatar + ad + rütbe pili + zaman + tür pili
  (KONU / İÇERİK / FORUM / PROFİL — `vxActivityBadge`) + "Görüntülenen konu → link" satırı.
- Sıralama: **önce çevrimiçiler**, sonra Admin, sonra Türkçe alfabetik
  (`localeCompare(name, 'tr')`).
- **Anlık arama** (`data-vxp-staff-search`): ad, unvan, rütbe ve konum içinde arar.
- **Sadece çevrimiçi** onay kutusu (`data-vxp-staff-online`).
- Aktivite zenginleştirme (`vxEnrichStaffActivities`) çevrimiçi yetkililer için çalışır;
  `vxFetchStaffActivities` profil isteklerini **3'lü batch** halinde çeker.
- Metrikler `contentRow-minor` metninden regex ile çıkarılır: Mesajlar, Çözümler,
  Beğeniler, Puanlar; konum ayrı ayrıştırılır.

**Yasaklılar (`vxPanelBannedLoader`)**

- `vxFetchBannedPage(pageNo)` ile sayfalanır; kayıtlar `href|name|start` anahtarıyla
  tekilleştirilir.
- **Tüm sayfaları yükle** düğmesi `vxFetchAllPages` işini `banned` kuyruğunda başlatır;
  aynı ilerleme / durdurma mekanizması.
- Satırda başlangıç ve bitiş tarihi, yasaklayan (varsa bağlantılı), sebep.

**Ticaretler (`vxPanelTradesLoader`)**

- `/feedback/` sayfasındaki "En Son Yapılan Ticaretler" bloğu bulunur; yoksa "Kime:"
  içeren blok kullanılır.
- Yorum bağlantısı, 👍/👎 (HTML'de `thumbs-down` sınıfı aranarak), `Kime:` ve
  `Gönderen:` isimleri/bağlantıları, zaman ve ticaret konusu çıkarılır.
- Filtre çipleri: **Tümü / Pozitif / Negatif** — istemci tarafında anında süzer.

**Mesajlar ve Konular (`vxPanelStructLoader`)**

- Aynı yapı, iki URL: `/whats-new/posts/` ve `/whats-new/`.
- `vxParseStructItems` başlık, yazar, etiket, kategori, izleyici sayısı, meta sayıları
  (cevap, görüntüleme vb.) ve son mesaj bilgisini satır nesnesine çevirir.

**Liderler (`vxPanelLeadersLoader`)**

- Üç alt sekme (`configs`): En İyi Satıcılar, En Çok Mesaj, En Yüksek Tepkime.
- Her alt sekmenin verisi `states[key]` içinde önbelleğe alınır; ikinci tıklamada tekrar
  fetch yapılmaz.
- `vxParseLeaderboardRows` üye satırlarını ayrıştırır; sıralama numarası, kullanıcı, rol,
  "ticaret puanı" gibi önde gelen ekstra değer ve tüm istatistikler gösterilir.
- İlk üç sıra `vx-rank--top` ile vurgulanır.

</details>

<details>
<summary><b>Veri katmanı ve dayanıklılık</b></summary>

- **Fetch önbelleği:** `vxFetchHtml(url, force, opts)` yanıtı `DOMParser` ile ayrıştırır
  ve `vxDetailCache` haritasında **180 sn** (`VX_DETAIL_CACHE_MS`) tutar; en fazla 12 giriş
  (`VX_DETAIL_CACHE_MAX`), en eski kayıt atılır. Aynı URL için uçuşta olan istek
  paylaşılır (`vxFetchInFlight`) — çift istek atılmaz.
- **Zaman aşımı:** her fetch 12 sn'lik `AbortController` ile iptal edilir.
- **Bot koruması:** yanıt başlığı `Please wait...` / `Just a moment...` ise `Challenge`
  hatası fırlatılır; yükleme hatası olarak gösterilir.
- **Yenileme bilgisi:** `force = true` önbelleği atlar; `opts.cache = false` önbelleğe
  yazmaz.
- **Hata ekranı:** `vxPanelError(pane, msg, retry)` mesaj + **Tekrar dene** düğmesi basar;
  yeniden deneme `vxLoadPanelTab(tab, true)` çağırır.
- **Boş durum:** kayıt yoksa `vx-detail-empty` kutusu çıkar; bozuk HTML "boş" değil,
  hata sayılır (parse sonucu boşsa loader `throw` eder).
- **İş kalıcılığı:** profiller ve yasaklılar işleri `localStorage`'a periyodik yazılır
  (`vxJobPersist`: her 5 sayfada veya 1,2 sn'de bir); sayfa yenilenince
  `vxResumePersistedJobs` yarıda kalan taramayı sürdürür.
- **İptal:** `vxJobCancel` `shouldStop` bayrağını kaldırır; `vxFetchAllPages` döngüyü
  sayfa sınırında durdurur, kısmi sonuç korunur.
- **Güvenlik:** tüm HTML kaçışı `vxEsc` ile yapılır; dışarıdan gelen başlık, kullanıcı adı
  ve mesaj metinleri `innerHTML` içine kaçırılmadan girmez.

</details>

</details>

<details>
<summary><b>2.4 Yüzen dock ve Zen modu</b></summary>

`mountSpatialDock()` — sol/sağ kenarda sürüklenebilir bir cam dock:

- Ana sayfa, **Veri Paneli**, **Tema Paneli**, **Rank Görünümü**, **Zen Modu** düğmeleri.
- Sürükleme konumu `rk_dock_pos_v1` anahtarında saklanır, ekran dışına taşamaz
  (kenara yapıştırma).
- Zen modu yalnızca arka planı bırakır, içerik katmanını gizler; ekranda kalan
  "✦ Foruma Geri Dön" düğmesiyle çıkılır.

</details>

<details>
<summary><b>2.5 Spotlight arama (Ctrl+K)</b></summary>

`mountSpotlightModal()` — Shadow DOM içinde tam ekran komut paleti:

- Kullanıcı, konu ve kategori araması; sonuçlar sayfa DOM'undan ve site içi aramadan gelir.
- Sekmeler: Tümü / Kullanıcılar / Konular / Kategoriler.
- Klavye: `↑ ↓` gezinme, `↵` açma, `ESC` kapatma.
- CSS `theme-10-spotlight.css` olarak `web_accessible_resources` üzerinden fetch edilir ve
  Shadow DOM'a enjekte edilir.
- `fuzzyMatchCategory()` ve `getCategoryIcon()` ile kategori eşleme ve ikonlar;
  kategori listesi `FORUM_CATEGORIES` sabitiyle elle tanımlıdır (CheatGlobal bölümleri).

</details>

<details>
<summary><b>2.6 Üst menü düzenlemesi ve arama formu geliştirmeleri</b></summary>

`reparentUserAccount()` + `mountTopNavControls()` + `upgradeSingleSearchForm()`.

- **Tek arama formu:** sayfadaki tüm `form[action*="/search"]` adayları taranır, biri
  `#soft-single-search-form` olarak seçilir; diğerleri gizlenir/kaldırılır ve
  tema stiliyle hap biçimine getirilir. XenForo'nun legacy arama butonları (`.p-navgroup--quicksearch`,
  `.p-nav-search`, `.soft-nav-search-*` vb.) gizlenir.
- **Kullanıcı kapsülü:** `.p-navgroup--member` / `.p-account` seçilir, `#soft-user-capsule`
  olarak `#soft-nav-right` grubuna taşınır (sağ tarafta tek parça).
- **Hack Center gizleme:** `removeHackCenter()` üst menüdeki "Hack Center" sekmesini
  (metin, `data-nav-id` veya `/hack-center/` bağlantısına göre) DOM'dan kaldırır.
- **Mobil temizlik:** `.focus-mobile-navigation`, `.p-nav-menuTrigger`, `.p-nav-smallLogo`,
  `.hScroller-action` gibi XenForo mobil öğeleri masaüstünde gizlenir (≤900 px'te
  korunur).
- **Tema Stüdyosu düğmesi:** üst menü kapsülüne yıldız ikonlu
  `#soft-topnav-theme-btn` eklenir; tıklayınca tema flyout'u açılır (Alt+T).
- **Yatay kaydırma:** `vxInitNavArrows()` — `.p-nav-scroller .hScroller-scroll` üzerinde
  fare tekerleği (deltaX/deltaY) yatay kaydırmaya çevrilir; dar pencerede menü kırpılmaz.
- **Menü köprüsü:** `attachMenuBridge` / `bindMenuTabs` — XenForo AJAX menülerinin
  (profil, mesajlar, bildirimler) sekmelerini yakalayıp temaya uyumlu hale getirir;
  menü HTML'i `sanitizeMenuHtml` (theme-pure.js) ile temizlenir.

</details>

<details>
<summary><b>2.7 Windows bildirimleri ve canlı uyarılar</b></summary>

`lib/theme-notify.js` (~1.070 satır) + `background.js` + `theme-09-alerts.css`.

**İzlenen üç olay:**

| Olay | Watcher | Kontrol aralığı |
|---|---|---|
| Yeni konu | `initNewThreadWatcher` / `vxCheckNewThreads` | periyodik + kararlılık sayacı |
| Yeni mesaj | `initNewMessageWatcher` / `vxCheckNewMessages` | periyodik |
| Yetkili çevrimiçi/offline | `initAdminOnlineWatcher` / `vxCheckAdminOnline` | periyodik |

- Her olay `VX_NEWTHREAD_ENABLED_KEY`, `VX_NEWMESSAGE_ENABLED_KEY`, `VX_ADMIN_SCOPE_KEY`
  ile ayrı ayrı açılıp kapatılır; ayarlar popover'da düzenlenir.
- **Kararlılık sayacı** (`vxThreadStableCount`, `vxMsgStableCount`): bir öğe ilk görüldüğünde
  hemen bildirilmez, art arda N taramada görülürse bildirilir. Bu, geçici HTML
  değişimlerinden kaynaklanan yanlış bildirimleri engeller.
- **Tekrar bildirim koruması:** `VX_NOTIFIED_RECENT_KEY` + `vxWasRecentlyNotified` /
  `vxMarkNotified` aynı içerik için ikinci kez ping atmaz.
- **Sesli ping:** `vxPlayAdminPing`, `vxPlayOfflinePing`, `vxPlayThreadPing`,
  `vxPlayMessagePing` WebAudio ile üretilir (dosya indirmez). Tarayıcı autoplay
  politikası yüzünden ilk kullanıcı etkileşiminde `vxArmAudioUnlock` ile kilit açılır.
- **Sayfa içi toast:** `vxPushToast` sağ üstte avatar, başlık, rozet, bağlantı ve kalıcılık
  seçenekleriyle bildirim gösterir.
- **Tarayıcı bildirimi:** `vxSendSystemNotify` izin varsa Chrome `notifications` API'sini
  kullanır; yoksa `vxRequestBrowserNotifyPermission` ile izin ister.
- **Bildirimlerin tıklanabilir olması:** `background.js` her bildirim için
  `roketatarNotif:<id>` anahtarına hedef URL'yi yazar; tıklanınca URL'yi açar ve kaydı siler.
- **Tür başına ikon ve süre:** `NOTIFY_TYPES` tablosu (`message` 7 sn, `thread` 7 sn,
  `admin` 12 sn, `offline` 9 sn, `test` 6 sn). Aynı parmak izine sahip bildirim
  6 saniye içinde tekrar gösterilmez.
- **Sayaç görevi:** `alarms` izniyle MV3 service worker uyusa bile bildirim zamanlaması
  korunur.
- **Popover:** `vxEnsureNotifyPopover` / `vxOpenNotifyPopover` bildirim geçmişi ve ayar
  düğmelerini (ses, kapsam, test bildirimi) içerir. Popover, kenar çubuğu araç
  çubuğundaki zil düğmesinden açılır.
- **Ana sayfada otomatik yenileme:** yeni konu tespitinde ana sayfadaysa
  `vxAutoReloadIfHome` 900 ms sonra sayfayı yeniler.
- **TTL'li izleme:** `vxWatchFresh` aynı olay için 45 saniyelik yerel zaman damgası tutar;
  sekmeler/olaylar arası tekrar fetch'i engeller.

</details>

<details>
<summary><b>2.8 Konu araçları (`extras.js`, ~1.400 satır)</b></summary>

`document_start` sonrası yüklenir, `window.__rkExtrasLoaded` ile ikinci kez çalışmaz.
Sayfa kapanırken (`pagehide`/`beforeunload`) `teardown` tüm dinleyicileri söker.

- **Araç çubuğu:** konu sayfasında `postSelector` üzerine bir kontrol çubuğu ekler
  (`buildToolbar`): arama kutusu (`#rk-extra-search`), "Sadece konu sahibi" onay kutusu,
  sessiz kelime listesi, canlı konu, galeri ve indirme düğmeleri.
- **Konu içi arama:** `#rk-extra-search` — 150 ms debounce ile başlık/gövde filtresi.
- **Sadece konu sahibi:** yalnızca OP'nin mesajlarını gösterir (`opAuthor`).
- **Sessiz kelimeler:** `rk_extra_mute_words_v1` listesine göre mesajları gizler; virgülle
  ayrılmış liste prompt ile düzenlenir. Eşleşme Türkçe küçük harf duyarlı (`toLocaleLowerCase('tr')`).
- **Canlı konu:** `LIVE_INTERVAL_MS = 25000`; "Canlı" düğmesi açıkken 25 saniyede bir son
  sayfayı kontrol eder, yeni mesajları sona ekler (`appendPostsFromDoc`) ve toast atar.
  Tercih `rk_extra_live_thread_v1` anahtarında saklanır.
- **Sonsuz kaydırma:** sayfa altına 600 px kalınca bir sonraki sayfayı fetch edip ekler
  (`initInfiniteScroll`, `nextPageHref`).
- **Galeri:** konudaki tüm medyayı toplar (`threadMedia`): görseller (en büyük kopya:
  saran `<a>` > `srcset` > `src`), `<video>` (en yüksek çözünürlüklü `<source>`) ve
  embed'ler (YouTube, Vimeo, Streamable, Dailymotion, X/Twitter, Twitch). Tam ekran
  görüntüleyici, ok tuşları / tıklama ile gezinme, `ESC` kapatma, "İndir" düğmesi.
- **Medya indirme:** `downloadMedia` doğrudan dosyayı fetch → blob → `a.download` ile indirir.
  Embed'ler `rk-embed-download` mesajıyla arka plana gider (`background.js`):
  - YouTube: `ANDROID_VR` istemcisi önce (PoToken istemez), WEB_EMBEDDED_PLAYER / ANDROID yedek;
    `declarativeNetRequest` ile Origin düzeltmesi (`rules/yt-origin.json`).
  - Diğer sağlayıcılar: `rkGenericResolve` sayfadaki `og:video`, `<source>` ve gömülü mp4
    bağlantılarını çıkarır.
  - Ayrık video+ses akışında iki dosya (`[video]`, `[ses].m4a`) indirilir.
- **Konu içi indirme düğmesi:** her `<video>` ve embed iframe'i `.rk-media-dl-wrap` içine
  alınır, sağ üstte "İndir" düğmesi çıkar (`ensureMediaButtons`); yeni gelen medya için
  MutationObserver yalnız eklenen düğümleri tarar (250 ms debounce).
- **Tembel embed ön yüzü:** `installEmbedFacade` — iframe'in `src`'si tıklanana kadar
  kaldırılır; yerine kapak + "▶ YouTube" düğmesi gelir. Tıklanınca orijinal `src`
  (`autoplay=1`) yüklenir. Ağır oynatıcı açılışı bekletmez.
- **Taslak kaydı:** editörlere yazılan metin `rk_extra_draft_v1::<anahtar>` altında
  saklanır; sayfaya dönünce "taslak geri yüklendi" çubuğu çıkar (`showDraftBar`).
- **Şablonlar:** `rk_extra_templates_v1` listesi; editör menüsünden tek tıkla ekleme
  (`templateMenuFor`, `insertIntoEditor`).
- **Uyarı menüsü süslemesi:** `decorateAlertsMenu` / `initAlertSkin` XenForo bildirim
  menüsünü temaya uyarlar.

</details>

<details>
<summary><b>2.9 Editör araç çubuğu ekleri (`extras.js`)</b></summary>

Froala (`fr-box`) araç çubuğuna iki düğmelik bir grup (`rk-fr-group`) eklenir
(`toolbarScan`, MutationObserver + 150 ms debounce):

- **Tablo ekle:** 5×5'lik bir ızgara seçicide boyut seçilir → `tableBbCode` gerçek bir
  BBCode tablo iskeleti üretir (`[TABLE]` / `[TR]` / `[TH]` / `[TD]`) ve editöre eklenir.
  Izgara seçici `lucide`-tarzı 24×24 SVG ikonlarla çizilir (site ikon setine bağımlı değil).
- **İmza yapıştır:** popover içindeki metin alanına yazılan imza `rk_extra_signature_v1`
  anahtarına kaydedilir; "Yapıştır" düğmesi imzayı anında editöre ekler, "Kaydet" ise
  yalnız saklar. Popover dışına tıklama veya `ESC` ile kapanır.

</details>

<details>
<summary><b>2.10 Rank Görünümü paneli (istemci taraflı rank değişimi)</b></summary>

Dock'taki kalkan düğmesi (`#dock-rank-btn`) `#vx-rankview-panel` panelini açar; bu panel
forumda görünen rütbe rozetlerini **yalnızca senin ekranında** değiştirir (sunucuyla
hiçbir şey gönderilmez; sunucudaki rank ve yetkiler aynı kalır).

- Durum `roketatar-rankview-v2` anahtarına yazılır: `{ self, bulk, users }`.
- **Kendim:** 24 rütbelik açılır menü (Yeni Üye, Bronz, Silver, Platinum, Gold, Diamond,
  Master, Efsane, Prime, Kıdemli, Developer, Trusted Seller, VIP Üye, Sharer, Banned,
  Kurucu, Administrator, Co-Admin, Super Mod, Yönetici, Moderatör, CO-Moderatör,
  Deneme Mod, EMEKLİ MOD), "Güvenilir Üye tiki" onay kutusu ve canlı önizleme.
- **Tümüne Uygula:** toplu rank + toplu tik; "Toplu seçimi temizle" ile sıfırlanır.
- **Forum Kullanıcıları ızgarası:** `/members/list/?page=N` sayfalarından kullanıcılar
  çekilir (`vxRvLoadMembersBatch(4)` → 4 sayfa, "Daha fazla (+20)" ile devam); arama
  kutusu ilk 2 karakterden sonra `/members/?username=` üzerinden arama yapar
  (`vxRvLookupUser`, 260 ms debounce). Her kartta tek tek rank seçimi ve tik onayı vardır.
- **Uygulama:** `vxRvApply()` `document.querySelectorAll('.userBanner')` ve
  `.username` düğümlerini gezer; orijinal sınıfı `data-vx-rv-name-orig-class` /
  `data-vx-rv-orig-class` altına saklar. Rankin isim stilini
  `VX_RV_NAME_STYLES` (ör. `gold` → `username--style16`, `diamond` → `username--style34`)
  ile uygular, yanına SVG verified tik ekler.
- **Rank tespiti:** `vxRvRankFromStyle` `username--styleNN`'den, `vxRvRankFromMessages`
  ise mesaj sayısı eşiklerinden (20/50/100/250/500/900/2 000/5 000/20 000) rütbe tahmin
  eder; açık bir seçim varsa o kazanır.
- **Canlı takip:** `MutationObserver` + 80 ms debounce (`vxRvScheduleApply`) AJAX ile
  gelen yeni rütbe/rozetleri de günceller; panel kapanınca da çalışır.
- **Tümünü Sıfırla:** `roketatar-rankview-v2` anahtarını siler, sayfadaki tüm geçici
  rütbe/tik değişikliklerini geri alır.
- **Kapsam:** yalnızca görüntü; panelde "Yalnızca senin ekranında görünür; sunucudaki
  rank ve yetkiler değişmez" notu vardır.

</details>

<details>
<summary><b>2.11 Avatar indirme (tam kalite)</b></summary>

`soft-theme-avatar.js` + `vxInitAvatarDownload`:

- Herhangi bir avatar görselinin (`.avatar`, `/data/avatars/`, `.vx-avatar-img` gibi)
  üzerine gelindiğinde sağ üstte küçük bir indirme düğmesi belirir
  (`.vx-avatar-dl-btn`, fareyle üzerine gelince sabit konumlu).
- Tıklanınca önce XenForo'nun orijinal yol optimizasyonu denenir:
  `/data/avatars/{s|m|l|o}/...` → `/data/avatars/o/...` (`vxAvatarOriginal`), başarısız
  olursa mevcut `src` kullanılır.
- Blob fetch edilir, uzantı MIME'dan türetilir (`jpg/png/webp/gif`); dosya adı
  `kullanıcıadı_<dosya>.<uzantı>` biçiminde olur (alt metin / title / `.username`
  üzerinden tahmin edilir).
- Fetch başarısız olursa yeni sekmede açmaya düşer.

</details>

<details>
<summary><b>2.12 Durum etiketi etiketleme (`data-vx-label`)</b></summary>

`vxTagStatusLabels` / `vxObserveStatusLabels` — XenForo `.label` rozetlerine metnine göre
`data-vx-label` özniteliği yazar (Türkçe harfler normalize edilir: "Satıyorum" →
`satiyorum`, "İnceleniyor" → `inceleniyor`). `host-override.css` bu slug'lara göre
özel renk/ikon stilleri uygular. `MutationObserver` yalnız eklenen düğümlerde tetiklenir.

</details>

<details>
<summary><b>2.13 Görsel katmanlar (CSS)</b></summary>

| Dosya | Ne yapar |
|---|---|
| `theme-01-palettes.css` | Renk değişkenleri, gölgeler, cam efektleri |
| `theme-02-shell.css` | Sayfa gövdesi, arka plan katmanları, kaydırma çubuğu |
| `theme-03-nav.css` | Üst gezinme çubuğu, kullanıcı menüsü |
| `theme-04-search.css` | Arama kutusu |
| `theme-05-flyout.css` | Tema flyout (Shadow DOM'a enjekte) |
| `theme-06-sidebar.css` | Kenar çubuğu blokları, katlama, sıralama tutamaçları |
| `theme-07-panel.css` | Veri paneli, sekmeler, kartlar |
| `theme-08-avatar.css` | Avatar çerçeveleri ve rozetler |
| `theme-09-alerts.css` | Uyarı ve toast stilleri |
| `theme-10-spotlight.css` | Spotlight (Shadow DOM'a enjekte) |
| `extras.css` | Konu araç çubuğu, galeri, taslak çubuğu |
| `host-override.css` | XenForo'nun orijinal stillerini ezme katmanı |

Ölçümler `docs/important-report.md` içinde otomatik üretilir: toplam 2415 `!important`,
1519 host-enjekte kural, 57 shadow-enjekte kural (14 CSS dosyası).

</details>

</details>

---

<details>
<summary><b>3. Roketatar Discord Widget — tüm özellikler</b></summary>

`widget.js` (~3.890 satır) + `widget.css` (~2.170 satır) + `popup.html/js`.

<details>
<summary><b>3.1 Canlı durum</b></summary>

- **Lanyard WebSocket üzerinden** (`wss://api.lanyard.rest`) kullanıcının Discord
  varlığını dinler: oyun, Spotify, zengin varlık (Rich Presence), çevrimiçi durum.
- Bağlantı koptuğunda `scheduleReconnect` üstel geri çekilme ile yeniden dener;
  buna ek olarak `startRestFallbackPolling` WebSocket başarısızsa REST API ile
  30 saniyede bir yoklama yapar.
- `getPresenceSignature` değişiklik olmadığında gereksiz DOM güncellemesini önler.
- `serverNow()` sunucu saatini `Date` başlığından hesaplar, istemci saat kaymasını düzeltir.
- **İki izleyici:** kullanıcı ID'si + isteğe bağlı "partner" ID'si; iki kişi aynı şarkıyı
  dinliyorsa "birlikte dinliyor" rozeti gösterilir (`getMonitoredIds`).
- **Bağlantıyı kes** düğmesi (`disconnectWidget`) tüm socket, zamanlayıcı ve dinleyicileri
  temizler (`cleanConnections`).

</details>

<details>
<summary><b>3.2 Widget görünümü ve etkileşim</b></summary>

- **Glass tasarım:** cam efektli, sürüklenebilir, yeniden boyutlandırılabilir panel.
  Konum `rk_dw_pos`, boyut `rk_dw_dim` anahtarlarında saklanır; kenarlardan ve köşeden
  tutamaçlarla boyutlandırılır, çift tıkla varsayılan (326px) genişliğe döner.
- **Başlık çubuğu düğmeleri:** ayarlar (⚙), küçült (─), taşıma tutamacı.
- **Tema uyumu:** `applyAlbumAccent` albüm kapağından baskın rengi çıkarır (RGB→HSL→Hex)
  ve widget vurgusunu o renge boyar.
- **Medya olarak Discord durumu:** oyun oynarken oyun adı, detay ve durum; Spotify'da
  şarkı/sanatçı/albüm, ilerleme çubuğu ve süre.
- **OBS / yayın modu:** `#rk-dw-obs-btn` — yalnızca şarkı adını gösteren sade bir kaplama
  (durum `rk_dw_obs_mode` anahtarında saklanır).
- **Küçültme:** sadece başlık çubuğunu bırakır; durum `saveCollapsed` ile kalıcıdır.
- **Görünüm modu:** kapak/karaoke arasında geçiş (`saveViewMode`), 5 satırlık karaoke
  mikrofonu.
- **Widget içi ayar ekranı:** ID yoksa widget kendisi bir "Bağlan" ekranı gösterir
  (`renderSetupView`) — Discord ID + Partner ID alanları, tüm söz/görünüm seçenekleri,
  söz stili pilleri ve "Boyutu Varsayılana Sıfırla" düğmesi; ayarlar anında kaydedilir
  (`saveLyricsConfig`) ve toast ile onaylanır.

</details>

<details>
<summary><b>3.3 Karaoke sözleri (LRCLIB + lrcmux + lrc.red + LyricsDB)</b></summary>

`lib/discord-lyrics.js` (saf ayrıştırma) + `widget.js` (zamanlama).

- Sözler tek kaynaktan değil, sırayla denenen dört kaynaktan gelir:
  1. **LRCLIB** (`/api/get` → `/api/v2/search` → aday için `/api/get/{id}`): İngilizce ve
     diğer dillerde birincil kaynak.
  2. **lrc.red** (`search.json` → `/s/<isrc>.lrc`; arama boşsa ISRC, Deezer açık
     API'sinden alınır): ISRC anahtarlı açık katalog, kelime damgalı.
  3. **lrcmux** (`api.lrcmux.dev/get`): Deezer + KuGou + YouTube Music toplayıcı;
     Türkçe kapsamı LRCLIB'in üstünde.
  4. **LyricsDB** (`lyricsdb.kollod.dev/api/lyrics/fuzzy`): yalnızca diğerleri boşken
     tek istek, son çare.
- İstekler sayfanın CORS/CSP'sinden bağımsız olsun diye `background.js` üzerinden
  geçer; doğrudan `fetch()` yalnız yedektir. `background.js` izin listesi:
  `lrclib.net/api/(get|search|v2/search)`, `lrclib.net/api/get/<id>`, `api.lrcmux.dev`,
  `lrc.red`, `lyricsdb.kollod.dev/api/lyrics`, `api.deezer.com/(search|track/<id>)`,
  `api.lanyard.rest/v1/users/<id>`. Manifest `host_permissions` aynı host'ları içerir.
- **İstemci kimliği:** `Lrclib-Client: rk-discord-widget-extension/1.0 (https://cheatglobal.com)`
  iki yolda da gönderilir (~90 istek/dk); `Lrclib-App-Id` boş bırakıldı — dolarsa
  ~180 istek/dk.
- **LRC ayrıştırma:** `parseLRC(lrcText, durationSec)` — `[mm:ss.xx]` satır zamanları,
  çoklu zaman etiketleri, `[ar:]` gibi meta satırlarını atlar, tamamlanmamış LRC'yi
  `isLrcComplete` ile eler. `parseLrcRed` lrc.red'in satır içi `<mm:ss.cc>` kelime
  damgalarını ayırır: düz metin sütuna gider, zamanlar satıra `words` olarak eklenir.
- **Eşleştirme:** `findBestLrcMatch(results, cleanTitle, artist, durationSec)` — başlık
  normalizasyonu (`cleanSongTitle`), süre toleransı, kapsama ve sürüm cezaları;
  `/api/v2/search` adayları `rankLrcCandidates` ile süzülür. Kurallar: süre sapması
  > 45 sn eleme (sözlerin kapsaması %75–120 ise kabul), sözler şarkının %135'ini
  aşıyorsa red, remix/cover/canlı/karaoke sürüm sert eleme, sanatçı bilinmiyorsa
  cover etiketli kayıt reddi. `/api/get` yanıtı aynı süzgeçten `isAcceptableLyrics` ile
  geçer.
- **Düz söz → zamanlı satır:** LRC yoksa `convertPlainLyricsToTimedLines` hece sayısına
  göre tahmini zamanlama üretir (`countSyllables` dile duyarlı: tr/en).
- **Karaoke zamanlı masa:** `computeTrackTempo` + `resolveTempo` + `wordTimingInfo`
  kelime ağırlığını hesaplar: hece sayısı, uzatmalar (`oooff`), kısa kesmeler (`ta-`),
  ardından nefes payı.
- **5 satırlık sahne:** `get5LineWindow` aktif satırın etrafındaki 2 üst + 2 alt satırı
  gösterir; aktif satır kelime kelime ilerler (`stretchWord`).
- **Kayan sözler:** `updateFloatingStreamStage` — sol tarafta kelimeler dağılarak akar,
  `toggleZoom` ile aktif kelimeye odaklanır, `getScatterPositions` ekran içinde güvenli
  dağılım hesaplar.
- **Söz stili:** `cycleLyricStyle` / `applyLyricStyle` — 4 hazır stil: **Aurora**, **Neon**,
  **Cinema**, **Klasik** (`LYRIC_STYLES`). Tercih `rk_dw_lyric_style` anahtarında kalıcıdır
  ve widget `data-lyric-style` özniteliğiyle CSS'e yansır.
- **Söz kaydırma (offset):** `savePerTrackOffset` şarkı başına, `saveLyricOffset` genel
  gecikme düzeltmesi tutar; kullanıcı `Alt+tık` ile bir kelimeye kalibre eder.
  Ayrıca **Alt + S** global kısayolu en yakın satıra anında kalibre eder; dağınık
  söz sahnesinde bir kelimeye **sağ tık** (veya Alt/Ctrl/Shift+tık) o kelimeye kilitler.
- **Enstrümantal satırlar:** `injectInstrumentalBreaks` uzun boşluklara `♪` molası koyar;
  `isInstrumentalLine` bunları tanır. Kaydın kendisi `instrumental: true` ise boş ekran
  yerine tek `♪` satırı gösterilir (negatif önbelleğe yazılmaz).
- **Kelime karaoke:** lrc.red kaydı kelime zamanı taşıyorsa aktif satır `.rk-dw-word`
  parçalarına bölünür, sözcükler `animation-delay` ile sırayla belirir
  (`widget.css` → `rk-dw-word-in`). Kepçe: KuGou kaynaklı lrcmux sonucu Türkçe
  karakterleri düşürüyorsa (başlıkta var, sözde yok) reddedilir.
- **Önbellek:** Sözler `chrome.storage.local`'a yazılır (`getLyricsCacheKey`,
  `persistLyricsCache`), bellek önbelleği 150 kayıtla sınırlanır (`trimMemoryCache`),
  bulunamayan parçalar `clearNotFoundCache` ile temizlenebilir. Negatif kayıt 5 dk
  geçerlidir ve `LYRICS_SOURCE_VERSION` değişince kendiliğinden geçersizleşir.
- **Hata toleransı:** 429'da `Retry-After` kadar, 503'te 1.2 sn bekleyip bir kez tekrar;
  lrc.red ile lrcmux paralel koşar (lrc.red önce tercih edilir).

</details>

<details>
<summary><b>3.4 Ayarlar popover'ı (`popup.html` / `popup.js`)</b></summary>

- Discord User ID ve Partner ID alanları (kaydedildiğinde Lanyard'da kullanıcı adı,
  durum ve avatar önizlemesi gösterilir). ID'ler 17–21 haneli sayı olarak doğrulanır.
- **Şarkı sözü / görünüm ayarları:** Spotify sözleri, YouTube sözleri, sıkı eşleşme
  (strict match), kelime uzatma (word stretch), otomatik senkron (auto sync).
- **Görünüm:** 5 satırlık karaoke mi kapak mı (`btnModeLyrics` / `btnModeCover`) ve
  4 söz stili pili (`#lyricStyleBtns`).
- Kaydetme anında `chrome.storage.local`'a yazılır ve sayfadaki widget açık
  sekmelerde `storage` olayıyla güncellenir; ayar kutucukları değiştiği anda
  `saveAndBroadcastSettings` ile tüm açık forum sekmelerine `UPDATE_SETTINGS` mesajı
  yayınlanır.
- **Eski anahtar göçü:** `cg_*` önekli eski storage anahtarları açılışta `rk_*`'a
  taşınır (`cg_discord_user_id` → `rk_discord_user_id`).

</details>

<details>
<summary><b>3.5 Host override</b></summary>

`host-override.css` (13 satır) widget'ın forum stiliyle uyumlu olması için minimal
düzeltmeler içerir; widget'ın kendisi `.rk-dw-*` sınıflarına yazdığı için XenForo
stilleriyle çakışmaz.

</details>

</details>

---

<details>
<summary><b>4. Güncelleme sistemi</b></summary>

Her iki eklenti de GitHub'dan kendi CRX'ini imza zinciriyle doğrular.

<details>
<summary><b>4.1 Akış</b></summary>

1. `update_url` → `https://raw.githubusercontent.com/Memati8383/CheatGlobalTema/main/update_tema.xml`
   (Discord için `update_discord.xml`).
2. `self-update.js` (service worker'a `importScripts` ile yüklenir) manifestteki sürümü
   uzaktaki ile karşılaştırır.
3. Yeni sürüm varsa zincir doğrulanır:
   `crx.sha256.sig` → `crx.sha256` → CRX'in sha256'sı →
   `build_manifest.json.sig` → `build_manifest.json` → her dosyanın hash'i.
4. Zincir tutmazsa hiçbir şey yazılmaz, `verified` kaydına dokunulmaz, reload yoktur
   (**fail-closed**).
5. Hepsi geçerse `rk_update_verified` yazılır ve yalnızca `APPLIED_NEEDS_RELOAD`
   durumunda `chrome.runtime.reload()` çağrılır.
6. Güncelleme yerleştikten sonra eklenti sürümü `chrome.storage.local`'a kaydedilen
   "görülen sürüm" ile karşılaştırılır; değiştiyse sayfada **"Roketatar Tema güncellendi
   (eski → yeni)"** toast'ı (Tema) veya **"Roketatar Discord güncellendi"** sync toast'ı
   bir kez gösterilir (çift kurulumda gösterilmez).

</details>

<details>
<summary><b>4.2 Durum makinesi (`update-store.js`)</b></summary>

Saf mantık — `chrome.*` çağırmaz, tüm I/O dışarıdan adaptörle gelir:

| Durum | Anlamı |
|---|---|
| `UP_TO_DATE` | Sürüm güncel |
| `APPLIED_NEEDS_RELOAD` | Zincir doğrulandı, yeniden yükleme sonrası etkin |
| `REJECTED` | Doğrulanamadı — yeniden yükleme yapılmaz |

- **Tam tarama 12 saatte bir zorunlu** (`FULL_SCAN_MAX_MS`). Ara taramalar ETag ile
  koşullu istek (`fetchConditional`) yapar; sunucu `304` dönerse indirme atlanır.
- `stage()` doğrulanan yükü yalnızca bellekte tutar, `commit()` tek yazmada en son sürüme
  terfi ettirir; önceki kayıt `rk_update_verified_prev` altında saklanır.
- `shouldReload(status)` yalnızca `APPLIED_NEEDS_RELOAD` için true döner.

</details>

<details>
<summary><b>4.3 Sürüm karşılaştırma (`rkCmpVer`)</b></summary>

- Segment sayısı sınırsız; `5.11.35` > `5.11.4` doğru karşılaştırılır.
- Prerelease semver kuralları: `1.0.0-beta.2` < `1.0.0-beta.10` < `1.0.0`.
- Geçersiz sürüm sessizce `0` sayılmaz; hata fırlatır.

</details>

<details>
<summary><b>4.4 Mimari sınır (MV3)</b></summary>

Paket dosyaları (JS/CSS/HTML) çalışma zamanında değiştirilemez. Yazılabilir tek kalıcı
durum `chrome.storage.local`'dır. Bu yüzden self-update **kodu güncelleyemez**; doğrular
ve `chrome.runtime.reload()` / `update_url` CRX akışını tetikler. "Doğrulandı" ile
"uygulandı" ayrı durumlardır. Yükleme tamamlandıktan sonra `RK_PAGE_RELOAD` mesajı
sayfalara açık sekmeyi yenilettir.

</details>

</details>

---

<details>
<summary><b>5. Paketleme, imzalama ve yayınlama</b></summary>

<details>
<summary><b>5.1 `build_update.py`</b></summary>

```
python build_update.py                 # paketle + imzala + xml üret
python build_update.py --bump patch              # iki eklenti birden
python build_update.py --bump patch tema         # yalnız Roketatar Tema
python build_update.py --bump minor discord      # yalnız Roketatar Discord
python build_update.py --pack                    # yalnız paketle (sonunda --sign otomatik)
python build_update.py --sign                    # yalnız imzala
python build_update.py --check                   # salt-okunur kapı: parite + imza + drift
python build_update.py --check-tag tema-v5.11.35 # tag ↔ manifest eşleşmesi
```

Yaptıkları:

1. Eklentiyi `KEYS_DIR` içindeki sabit anahtarla Chrome `--pack-extension` üzerinden CRX
   olarak paketler.
2. Extension ID'sini anahtardan hesaplar ve `keys/update_signing.pub` SPKI sabitiyle
   karşılaştırır (`UPDATE_PUBKEY_SPKI_B64`, `scripts/gen_pubkey_const.py` üretir).
3. `build_manifest.json` üretir: manifestin referans verdiği dosyaların sha256'sı.
   `manifest.json` ve `build_manifest.json` için Ed25519 imzası (`.sig`) yazar.
4. `crx.sha256` + `crx.sha256.sig` üretir.
5. CRX'i kardeş repo `crx/` altına kopyalar, `update_tema.xml` / `update_discord.xml`
   dosyalarını yazar.

**Paket dışı dosyalar:** `build_manifest.json`, `crx.sha256`, `*.sig`, `*.crx`
(`PACK_EXCLUDE_*` kuralları).

</details>

<details>
<summary><b>5.2 İmza zinciri ve anahtarlar</b></summary>

- Anahtarlar `keys/*.pem` — `.gitignore` ile repodan dışarıda tutulur.
- `keys/update_signing.pub`: 32 bayt ham Ed25519 public anahtar, repoya pinlenmiş.
- **Anahtar sızarsa eklenti ID'sine taklit CRX imzalanabilir.** Yedek çevrimdışı ve
  şifreli tutulur.
- Üretilen `.crx` ve `.sig` çıktıları repoya commit edilir (CI repack yapmaz).

</details>

<details>
<summary><b>5.3 CRX'in iki kopyası</b></summary>

| Yol | Kullanım |
|---|---|
| `<Ad>.crx` (kök) | `.github/workflows/release.yml` yüklemesi |
| `crx/<slug>.crx` | Kardeş repo aynası; `update_*.xml` codebase yolu |

İki kopya bayt-eşit olmalıdır; `tests/test_crx_parity.py` bunu doğrular ve
`build_update.py --pack` ikisini birden yeniler.

</details>

<details>
<summary><b>5.4 Sürüm kuralları</b></summary>

- Sürüm `manifest.json` içindeki `version`, `update_*.xml`, `build_manifest.json`,
  `stats.json` ve dokümanlarda aynı olmalıdır (drift kontrolü).
- Her eklenti kendi tag'iyle çıkar: `tema-vX.Y.Z`, `discord-vX.Y.Z`.
- Tag iki eklenti aynı anda çıkıyorsa iki ayrı tag ve iki ayrı release açılır.

</details>

</details>

---

<details>
<summary><b>6. Doğrulama ve test</b></summary>

<details>
<summary><b>6.1 `verify.py`</b></summary>

```
python verify.py --strict     # tam: manifest + imza zinciri + SPKI + JS/CSS + sürüm senkronu
python verify.py --sig-only   # hızlı: yalnız imza zinciri + sürüm/xml (pre-commit)
```

Kontroller:

- Manifest şema ve sürüm/servis çalışanı tutarlılığı.
- `manifest.json.sig`, `build_manifest.json.sig`, `crx.sha256.sig` — Ed25519 doğrulama
  pinli public anahtarla.
- CRX yapısı: zip offset, manifest sürümü, dosya listesi ve `build_manifest` ile eşleşme.
- JS sözdizimi (`node --check`) ve CSS sözdizimi (at-rule, denge, `@@` hataları).
- Content script yolları, `web_accessible_resources` ve manifest referansları.
- Sürüm paritesi: iki eklenti + xml + build_manifest.
- Drift grupları (`DRIFT_GROUPS`): aynı olması gereken dosyalar (ör. iki eklentideki
  `self-update.js`, `update-store.js`) bayt-eşit olmalıdır.

`--strict` ile ek olarak CSS/JS ayrıntılı kuralları, `host-override` içindeki `!important`
sayımı ve shadow enjeksiyon listesi denetlenir.

</details>

<details>
<summary><b>6.2 Testler</b></summary>

```bash
python -m unittest discover -s tests      # 54 Python testi
node --test tests/*.test.mjs              # 61 Node testi
python scripts/gen_stats.py --check       # stats.json + şablonlu dokümanlar güncel mi
node tests/e2e/update-flow.mjs            # Playwright e2e: 4 güncelleme senaryosu (başsız)
```

Windows'ta kabuk glob'u genişletmezse Node testlerine dosyaları açıkça geçin:

```bash
node --test tests/store.test.mjs tests/version.test.mjs tests/probe.test.mjs tests/reload-gate.test.mjs
```

**Python testleri (`tests/test_*.py`):**

| Dosya | Kapsam |
|---|---|
| `test_verify_gate.py` | Verify kapısı: geçerli paket geçer, bozuk imza/hash reddedilir |
| `test_crxlib.py` | CRX ayrıştırma, sha256, kanonik JSON, imza kodlaması |
| `test_build_update.py` | Paketleme kuralları, dışlanan dosyalar |
| `test_bump_target.py` | `--bump` hedef seçimi (tema/discord/all) |
| `test_crx_parity.py` | İki CRX kopyasının bayt eşitliği |
| `test_selfupdate_store.py` | Güncelleme durum makinesi özeti |
| `test_gen_stats.py` | İstatistik üretimi kaymıyor |

**Node testleri (`tests/*.test.mjs`):**

| Dosya | Kapsam |
|---|---|
| `store.test.mjs` | `update-store.js`: staging, commit, fail-closed, durumlar |
| `version.test.mjs` | Sürüm karşılaştırma (prerelease, çoklu segment) |
| `probe.test.mjs` | ETag'li koşullu yoklama |
| `reload-gate.test.mjs` | Reload yalnız `APPLIED_NEEDS_RELOAD`'da |
| `tabs-fallback.test.mjs` | Sekme yenileme geri dönüşü |
| `lyrics-golden.test.mjs` | LRC eşleştirme, tempo, 5 satır penceresi (altın değerler) |
| `lyrics-integration.mjs` / `lyrics-live-audit.mjs` | Canlı söz kaynakları entegrasyon denetimi |
| `notify-golden.test.mjs` | Bildirim kararlılık sayacı, tekrar koruması |
| `spotlight-escape.test.mjs` | Spotlight arama sonuçlarında XSS kaçışı |
| `units.test.mjs` | Saf yardımcılar: başlık temizleme, hece, dil tespiti |
| `gallery-embed.test.mjs` | Galeri embed çözümleme ve indirme |
| `e2e/update-flow.mjs` | Gerçek Chromium e2e: 4 güncelleme senaryosu |

</details>

<details>
<summary><b>6.3 Lint ve format</b></summary>

```bash
npm run lint           # ESLint (iki eklentinin tüm JS'leri)
npm run lint:budget    # ESLint uyarı bütçesi (.eslint-budget.json)
npm run format:check   # Prettier denetimi
```

`.eslint-budget.json` uyarı sayısı üst sınırını tutar; bütçe aşılırsa CI kırmızı olur.

</details>

<details>
<summary><b>6.4 İstatistik ve doküman üretimi</b></summary>

`scripts/gen_stats.py` `stats.json`'dan `docs/important-report.md` gibi şablonlu
dokümanları basar. `--check` ile kayma denetlenir; pre-commit ve CI bu adımı koşar.

</details>

</details>

---

<details>
<summary><b>7. CI / pre-commit</b></summary>

- `.pre-commit-config.yaml` — hızlı kapı: `verify.py --sig-only` + format/lint kontrolleri.
- `.github/workflows/verify.yml` — her push'ta: `verify.py --strict`,
  `build_update.py --check`, Python + Node testleri, `gen_stats.py --check`, lint.
- `.github/workflows/release.yml` — yalnız tag push'unda:
  `--check-tag` → `verify.py --strict` → `build_update.py --check` → testler →
  tag öneki hangi eklentiyse **yalnız onun** `.crx` / `.sig` / `crx.sha256` /
  `build_manifest.json` / `manifest.json.sig` / `update_*.xml` dosyalarını release'e
  yükler. CI'da gizli anahtar yoktur; doğrulama için `keys/update_signing.pub` yeterlidir.

</details>

---

<details>
<summary><b>8. Depo yapısı</b></summary>

```
Roketatar Tema/
  manifest.json                MV3 manifest
  soft-theme.js                tema motoru, paneller, dock, spotlight, rank view (~6400 satır)
  extras.js                    konu araçları, galeri, taslak, canlı konu, editör araç çubuğu
  soft-theme-avatar.js         avatar indirme yardımcıları
  self-update.js               ortak güncelleme modülü (service worker)
  update-store.js              saf güncelleme durum makinesi
  background.js                Windows bildirim köprüsü + embed indirme
  css/                         theme-01..10 + host-override
  extras.css                   araç çubuğu stilleri
  lib/theme-notify.js          bildirim izleyicileri, ses, toast, popover
  lib/theme-pure.js            saf yardımcılar (XSS kaçışı vb.)
  notify-*.png                 bildirim ikonları
  rules/yt-origin.json         YouTube embed Origin düzeltme kuralı
  *.sig, crx.sha256, build_manifest.json  imza zinciri

Roketatar Discord/
  manifest.json
  widget.js                    widget + Lanyard + karaoke (~3890 satır)
  widget.css / host-override.css
  popup.html / popup.js        ayar popover'ı
  background.js                Lanyard/LRCLIB istek köprüsü + güncelleme başlatma
  lib/discord-lyrics.js        LRC ayrıştırma, eşleştirme
  lib/discord-pure.js          başlık/hece/dil yardımcıları
  self-update.js, update-store.js  (Tema ile bayt-eşit)

crx/                           kardeş repoya kopyalanan CRX aynaları
keys/                          imza anahtarları (git dışı) + pinli public anahtar
build_update.py                paketleme / imzalama / sürüm artırma
verify.py                      statik doğrulama kapısı
crxlib.py                      ortak CRX/imza/hash kütüphanesi
deploy.sh                      zorunlu yayın sırası: bump → pack → verify → check → test
scripts/                       gen_stats.py, gen_pubkey_const.py, lint-budget.mjs
tests/                         Python + Node birim testleri, e2e/
docs/                          denetim raporları, shadow göç notları, üretilen istatistikler
artifacts/                     yerel çıktılar (repoya girmez)
proj-tmp/                      geçici çalışma dosyaları (repoya girmez)
```

</details>

---

<details>
<summary><b>9. Yayın akışı (özet)</b></summary>

```bash
# 1) sürümü artır + paketle + imzala
KEYS_DIR=/cevrimdisi/sifreli/keys python3 build_update.py --bump patch --pack
# 2) doğrula
python3 verify.py --strict
python3 build_update.py --check
# 3) tag eşleşmesini kontrol et
python3 build_update.py --check-tag tema-v5.11.35
# 4) commit + tag + push
git add -A && git commit -m "release: tema-v5.11.35"
git tag tema-v5.11.35 && git push && git push --tags
```

`deploy.sh patch` aynı sırayı tek komutta koşar (bump → pack → verify → check → test).

</details>

---

<details>
<summary><b>10. Bilinen sınırlar</b></summary>

- MV3 gereği self-update paket dosyalarını değiştiremez; kod güncellemesi
  `chrome.runtime.reload()` veya `update_url` CRX akışı ister.
- Host DOM'a yazan CSS'te `!important` borcu sürüyor (2315 kural); shadow göçü
  tamamlandıkça azalır (bkz. `docs/shadow-migration.md`, `docs/shadow-parity.md`).
- Tema ve Discord eklentileri yalnız `cheatglobal.com` ve alt alan adlarında çalışır.
- Widget'ın Lanyard üzerinden çalışması için kullanıcının Lanyard tarafından izlenen bir
  Discord hesabına sahip olması gerekir.
- Rank Görünümü değişiklikleri yalnızca yereldir; başka tarayıcıda/cihazda görünmez.

</details>

---

<details>
<summary><b>11. Performans çalışması</b></summary>

`tools`: Chrome DevTools trace + `PerformanceObserver('longtask')` sayacı; ölçümler gerçek
`cheatglobal.com` üzerinde, eklentili ve eklentisiz karşılaştırmalı yapıldı.

### Açılış (document_start → load)

| Kalem | Önce | Sonra |
|---|---|---|
| Shader derlemesi | 323–403 ms tek uzun görev (açılışta) | 0 ms — ilk etkileşime taşındı |
| Bildirim izleyicileri (guest) | 3 tam HTML fetch (`/`, `/whats-new/`, `/whats-new/posts/`) ≈ 570 KB | 0 fetch (yalnız girişli kullanıcı, 45 sn throttle) |
| Uzun görev toplamı (soğuk) | eklenti farkı ~+230–490 ms | ~+207 ms (taban 683 ms, ölçüm günü) |
| Sıcak reload eklenti üstü | — | ~+80 ms (tema DOM kurulumu ≈ 60 ms) |
| `finalizeBoot` + `mountBodyLayers` | ~60 ms | ~60 ms |

### Sürekli yük

- Shader: 30 fps → **20 fps**, çözünürlük 0.5 → **0.4** (960×540 → 768×432), toplam iş ~%57 azaldı.
- `prefers-reduced-motion` → shader, dust ve atmosfer CSS animasyonları kapalı.
- Glass blur: 14–16 px → **6 px** (p-nav, sidebar blokları, forum istatistik, memberHeader,
  p-footer, breadcrumbs).
- Discord widget: ticker 80 ms → **300 ms** (söz varsa 80 ms), REST fallback 15 sn → **30 sn**.
- Google Fonts: 5 aile / 14 varyasyon → **2 aile / 5 varyasyon**.
- Bildirim izleyicileri: misafirde hiç çalışmaz; girişlide idle + 1.0/1.8/2.6 sn gecikme,
  45 sn localStorage throttle; ana sayfadaysa `/` yerine mevcut belge kullanılır.
- Yetkili aktivite profil fetch'leri: sıralı 20 istek → **3'lü paralel batch**.
- MutationObserver'lar yalnız eklenen düğümleri tarar (tam belge taraması yok).
- Forum istatistik bloğu (`.xgtForumIstatistik`) özel görünüm: cam yüzey + köşe yuvarlaklığı,
  rütbe renkli başlık, mono cevap/görüntüleme sayıları (mavi/amber), hover'da accent sol çubuk,
  avatar halkası, son yazan accent rengi.
- Üst menü (`.p-nav-scroller`) dar pencerede kırpılmaz: tek satırda kalır, yatay kaydırılır;
  oklar gizli, tekerlek (`.hScroller-scroll` üzerinde `wheel`) ve trackpad/dokunmatik ile kayar.
- ≤900 px'te masaüstü kullanıcı kapsülü (`.soft-nav-right`) gizlenir; mobil menüde zaten
  kendi kontrolleri var — yatay taşma olmaz. 360/390/768/1024/1366/1920 ölçüldü:
  `scrollWidth <= innerWidth`.
- Sekme şeritleri (`.block-tabHeader` / `.tabs`) dar pencerede kırpılmaz: `flex-wrap: wrap`
  ile alt satıra akar, tüm sekmeler görünür kalır; ≤1000 px'te `flex: 1 1 auto` ile her
  satır tam genişliğe yayılır (sağda boşluk kalmaz).

### Not

Sunucu TTFB'si (origin ~2.6–2.9 sn) değişmedi; toplam açılışın büyük kısmı sitenin
kendisinden ve Cloudflare challenge'ından geliyor. Eklenti, toplam işin ~%5–10'u seviyesinde.

</details>

---

<details>
<summary><b>12. Az bilinen / belgelenmemiş özellikler</b></summary>

Bu bölüm kodda olup önceki dokümanlarda yer almayan ayrıntıları toplar (tam güncelleme
için yukarıdaki ilgili alt bölümlere bakın).

### Tema eklentisi

- **Rank Görünümü (istemci taraflı rank değişimi)** — bkz. §2.10. Dock'taki kalkan
  düğmesiyle açılan panel; kendin ve tüm forum kullanıcıları için rütbe rozeti/tik
  seçimi, `/members/list/` sayfalarından kullanıcı ızgarası ve arama.
- **Avatarları tam kalitede indirme** — bkz. §2.11. Avatar üzerine gelince çıkan
  düğme orijinal `/data/avatars/o/...` dosyasını indirir.
- **Editör araç çubuğu ekleri** — bkz. §2.9. Froala araç çubuğuna eklenen "Tablo ekle"
  (5×5 ızgara → BBCode tablo) ve "İmza yapıştır" (kalıcı imza) düğmeleri.
- **Kenar çubuğu araç çubuğu** — bkz. §2.2. Bildirim zili (popover), verileri yenile,
  tümünü daralt/aç.
- **Üst menü normalizasyonu** — bkz. §2.6. Tek arama formu birleştirme, Hack Center
  gizleme, kullanıcı kapsülünü taşıma, üst menüde Tema Stüdyosu (yıldız) düğmesi,
  etiketli `Alt+T` ve `Ctrl+K` kısayolları.
- **Durum etiketi etiketleme (`data-vx-label`)** — bkz. §2.12. "Satıyorum", "İnceleniyor"
  gibi XenForo rozetleri metne göre slug'lanır ve CSS bunlara özel stil uygular.
- **Ana sayfada otomatik yenileme** — yeni konu algılanınca `vxAutoReloadIfHome` ile
  (ana sayfadaysa) sayfa 900 ms içinde tazelenir; zil/konu/mesaj tarayıcıları 45 sn
  `vxWatchFresh` kısıtlamasıyla çalışır.
- **Bildirim zili popover'ı** — `vxEnsureNotifyPopover`: "Sadece Admin", çevrimdışı
  bildirimi, ses, yeni konu, yeni mesaj, tarayıcı izni ve test bildirimi düğmeleri tek
  panelde.
- **Kurulum uzantısı bildirimleri** — `RK_PAGE_RELOAD` mesajı sayfayı yeniler; bildirim
  ayarları `chrome.storage.local` üzerinden tüm sekmelere yansır.
- **Sözleşili / güvenli menü HTML'i** — `sanitizeMenuHtml` (theme-pure.js) XenForo AJAX
  bağlantı menülerinin HTML'ini script/iframe/`javascript:` URL'lerinden temizler.

### Discord widget'ı

- **Kayan yıldız söz sahnesi** — `updateFloatingStreamStage` ile kelimeler sol tarafta
  dağılarak belirir; bir kelimeye tıkla = odaklan/zoom, sağ tık (veya Alt/Ctrl/Shift+tık)
  = o kelimeye kalibre et; `Alt + S` = en yakın satıra kalibre et.
- **Söz stilleri** — `Aurora`, `Neon`, `Cinema`, `Klasik` (4 stil); hem popup hem widget
  içi ayar ekranında pill düğmeleriyle seçilir.
- **Widget içi ayar ekranı** — ID yoksa widget kendisi "Bağlan" formu gösterir; ayarlar
  anında kaydedilir.
- **Sunucu saati senkronizasyonu** — `syncServerClock` Lanyard yanıtındaki `Date`
  başlığından saat kaymasını düzeltir; ilerleme çubuğu/söz zamanlaması bu saate göre
  hesaplanır.
- **Otomatik kalibrasyon & şarkı başına offset** — `rk_dw_auto_sync`, `savePerTrackOffset`,
  `saveLyricOffset`; ayarlar popup'tan açılıp kapatılabilir.
- **OBS modu / küçültme / boyutlandırma** — sadeleştirilmiş kaplama, başlık çubuğuna
  küçültme, kenar/köşe tutamaçları ve çift tıkla varsayılan genişlik.
- **Aldatmacasız tepki** — `applyAlbumAccent` albüm kapağından çıkarılan renkle widget
  vurgusunu boyar; `service worker` üzerinden söz istekleri CORS/CSP'den bağımsız koşar.
- **Eski ayar anahtarları** — `cg_*` → `rk_*` göçü popup açılışında otomatik yapılır.

</details>

---

## Lisans

MIT — bkz. `LICENSE`.
