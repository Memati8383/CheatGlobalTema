# Roketatar — Kod Denetimi ve Bulgu Raporu

Kapsam: `Roketatar Tema` (5.11.35), `Roketatar Discord` (3.3.33), `verify.py`,
`build_update.py`, `tests/`, `docs/`, `.github/workflows/release.yml`.
Ölçüm: `verify.py --strict` → TEMİZ; `node --test` → 43/43; `pytest` → 46/47 (1 kırmızı).

Öncelik: **P0** = kullanıcıya görünen kırık, **P1** = işlev/ölçüm hatası,
**P2** = bakım/istikrar.

## Düzeltme durumu (uygulandı)

| Bulgu | Durum |
|---|---|
| P0-1 taban kutu CSS (`theme-05-flyout.css`) | ✅ taşındı |
| P0-2 `is-visible` inner div'e | ✅ düzeltildi |
| P0-3 eksik iç stiller | ✅ eklendi |
| P0-4 shadow id `document.getElementById` | ✅ `themeFlyout.querySelector` |
| P0-5 `@@` at-rule | ✅ 22 satır tekilleştirildi |
| P1-1 verify CSS/@@ + shadow-id lint | ✅ eklendi |
| P1-2 kırık sha256 testi | ✅ düzeltildi |
| P1-3 `web_accessible_resources` + warn | ✅ eklendi |
| P1-4 çift `vxJobReset` | ✅ tekilleştirildi |
| P1-5 README test sayısı | ✅ 43 Node |
| P2 :host devralma | ✅ eklendi |
| imza/hash yenileme | ⏳ `KEYS_DIR=... python build_update.py` (özel anahtar repoda yok) |


---

## P0-1 — Flyout shadow'a taşındı, taban kutu CSS'i host'ta kaldı

**Dosya:** `Roketatar Tema/css/host-override.css:2202` ↔
`Roketatar Tema/soft-theme.js:1977-2004` (`mountThemeFlyout`)

G5b'de flyout `attachShadow` içine alındı. `soft-theme.js` shadow'a sadece
`RK_FLYOUT_SHADOW_CSS` (`:host{position:fixed;top:50%;right:78px;...}`) +
`css/theme-05-flyout.css` yükler. Panelin **temel kutusu** (width, background,
backdrop-filter, border, radius, shadow, overflow, display:flex) sadece
`host-override.css` içindeki `.soft-dock-theme-flyout` kuralında. Document
seviyesindeki bu kural shadow DOM'a girmez.

Sonuç (ekran görüntüsüyle birebir):
- `width: min(440px, ...)` yok → shrink-to-fit, ~280px dar panel.
- `background: linear-gradient(--glass…)` + `backdrop-filter: blur(24px)` yok →
  arka plan yok, sağ sidebar yazıları panelin içinden keskin geçiyor.
- `border-radius`, `box-shadow`, `overflow:hidden` yok.
- `:host` yalnız konum veriyor; boyut/görünüm vermiyor.

**Düzeltme:** taban bloğu `css/theme-05-flyout.css` başına taşı (değerler aynı),
`sk-visible` transform/opacity'si dosyada zaten var.

---

## P0-2 — Aç/kapa sınıfı yanlış düğüme yazılıyor (`is-visible`)

**Dosya:** `Roketatar Tema/soft-theme.js:1686-1710`, `:533`, `:4486-4495`;
CSS: `css/theme-05-flyout.css:1`, `css/host-override.css:2224`

`openThemeFlyout()` / `hideThemeFlyout()` / `toggleThemeFlyout()` sınıfı
`document.getElementById('soft-dock-theme-flyout')` (shadow **host**) üzerinde
değiştiriyor. CSS ise `.soft-dock-theme-flyout.is-visible` (shadow **içindeki**
`div`) arıyor. Yani sınıf hiçbir zaman style'ının hedeflediği düğüme yazılmıyor.

Sonuç:
- Panel boot'ta `mountThemeFlyout()` → `renderThemeFlyoutContent()` ile basılıyor
  ve gizleyen kural olmadığı için **sayfa açılışından itibaren hep açık**.
- ✕ butonu, Escape, dışarı tıklama sınıfı siliyor ama görünür değişmiyor →
  kapatılamıyor.
- `openThemeFlyout()` içindeki `vxFxPause()` çağrılığı `hideThemeFlyout()`
  `vxFxResume()` içinde yanlış düğümden okuduğu için (`:533`) FX bir kez
  durduktan sonra tekrar başlamayabilir.

**Düzeltme:** sınıfı `themeFlyout` (shadow içi div) üzerinde değiştir;
durum okumalarını (`:533`, `:4487`, dışarı tıklama) host değil inner div'den yap.

---

## P0-3 — Flyout iç içerik stillerinin bir kısmı da shadow dışında

**Dosya:** `Roketatar Tema/css/host-override.css` (`flyout-body`, `section-title`,
`bg-icon`, `bg-label`, `section-active-name` ...) ↔ shadow'a yalnız
`theme-05-flyout.css` giriyor.

Shadow içindeki şablonun (`soft-theme.js:1748-1807`) sınıf dağılımı:

| Sınıf | Tanım yeri | Shadow'a giriyor mu? |
|---|---|---|
| `theme-modal-*`, `theme-swatch-*`, `theme-bg-grid`, `theme-toggle-btn` | `theme-05-flyout.css` | ✅ |
| `flyout-body` | `host-override.css` | ❌ (padding/scroll yok) |
| `section-title`, `section-active-name` | `host-override.css` | ❌ |
| `bg-icon`, `bg-label` | `host-override.css` | ❌ |
| `engine-icon`, `engine-text` | tanım **yok** | ❌ (gap/flex yok) |

**Düzeltme:** bu kuralları `theme-05-flyout.css`'e kopyala (tek kaynak).

---

## P0-4 — Shadow içi id'ler `document.getElementById` ile aranıyor

**Dosya:** `Roketatar Tema/soft-theme.js:1872`, `:1889`

```js
const lbl = document.getElementById('theme-flyout-pal-name');
const bgLbl = document.getElementById('theme-flyout-bg-name');
```
`#theme-flyout-pal-name` ve `#theme-flyout-bg-name` shadow içinde; document
sorgusu `null` dönüyor. Sonuç: palet/arka plan seçildiğinde başlıktaki aktif ad
güncellenmiyor (sessiz hata).

`#theme-flyout-fx` ve `#theme-flyout-enable` doğru şekilde
`themeFlyout.querySelector(...)` ile aranıyor (`:1900`, `:1935`) — aynı yol
kullanılmalı.

---

## P0-5 — `@@media` / `@@keyframes`: 22 ölü at-rule (çift `@`)

**Kaynak commit:** `f098105` (toplu taşıma sırasında oluşmuş).

| Dosya | Satırlar | Ölü kural |
|---|---|---|
| `css/host-override.css` | 535, 2487 | 2 media |
| `css/theme-01-palettes.css` | 344, 369, 392, 402, 427 | 5 keyframes (blobStreaks, auraSilk, spark, rays) |
| `css/theme-06-sidebar.css` | 48, 522, 530, 757 | 4 media |
| | 57, 515, 519 | 3 keyframes (`vx-spin`, `vx-toast-in/out`) |
| `css/theme-07-panel.css` | 186, 254, 277, 323 | 4 media |
| | 312 | keyframes `vx-urgent-pulse` |
| `css/theme-08-avatar.css` | 64, 70 | 2 media |
| `extras.css` | 74 | keyframes `rk-extra-flash` |

Tarayıcı bilinmeyen at-rule'u bloğuyla birlikte düşürür (top-level'a sızmaz).
Sonuçlar:
- `.vx-panel-actions .theme-flyout-close.is-spinning` ve
  `.vx-more-btn::before` döner yükleniyor ikonu **hareket etmez** (`vx-spin` yok).
- Toast giriş/çıkış animasyonları, aurora doku animasyonları, flash animasyonu
  ölü.
- `max-width` kırılımları ve `prefers-reduced-motion` kuralları hiç uygulanmaz.
- `verify.py` sadece süslü parantez dengesine baktığı için kapıdan geçti (bkz. P1-1).

**Düzeltme:** `@@` → `@` (22 satır). CI'ya basit bir `@@(media|keyframes|)` grep
kuralı eklenmeli.

---

## P1-1 — `verify.py` CSS doğrulaması zayıf (bu hataları kaçırıyor)

**Dosya:** `verify.py:446-453`

- Kontrol yalnız `{`/`}` sayımı. Geçersiz at-rule (`@@media`), bozuk selector,
  sözdizimi hatası geçer.
- `SHADOW_INJECTED_CSS` (satır 457) `theme-05-flyout.css`'in tamamını shadow
  sayıyor ama aynı dosya `manifest.json` content_scripts css listesinde de var
  (document'a da enjekte). Metrik "shadow-enjekte 22 / host-enjekte 964" bu
  yüzden gerçek enjeksiyon yolunu yansıtmıyor.
- Shadow'a taşınmış id'ler için `document.getElementById` lint'i yalnız
  `widget.js`'e uygulanıyor (satır ~529); `soft-theme.js` kapsam dışı (P0-4
  bu yüzden geçti).

**Öneri:** `@@(media|keyframes|supports)` taraması; `soft-theme.js` için de aynı
shadow-id lint'i; shadow CSS listesini manifest'ten türet.

---

## P1-2 — Kırık test: `test_crx_sha256_bozulursa_hata`

**Dosya:** `tests/test_verify_gate.py:225-233`

```python
f.write(raw.replace(raw.strip()[:1], b'0'))
```
`crx.sha256` içeriği `0dd84b44...` — ilk karakter zaten `0`. `replace('0','0')`
hiçbir şeyi değiştirmiyor, test "bozulan dosya" aslında aynı dosya. Sonuç:
`verify.py --strict` 0 döndürüyor ve test kırmızı (pytest 46/47).

**Düzeltme:** ilk karakteri farklı bir karakterle değiştir:
`raw.replace(raw.strip()[:1], b'1', 1)` (hash'in ilk karakteri `0` olduğu sürece).

---

## P1-3 — Manifestte `web_accessible_resources` yok (flyout CSS fetch'i)

**Dosyalar:** `Roketatar Tema/manifest.json`, `soft-theme.js:2003`

`mountThemeFlyout`: `fetch(chrome.runtime.getURL('css/theme-05-flyout.css'))`.
Discord eklentisi aynı deseni kullanıyor ve `widget.css`'i
`web_accessible_resources`'a eklemiş (`Roketatar Discord/manifest.json`).
Tema manifestinde bu blok yok. MV3'te content script'in extension kaynağını
`fetch` edebilmesi bu bildirime bağlıdır; blok eksikken fetch reddedilirse
shadow'a hiç CSS girmez ve tüm panel stilsiz kalır (mevcut ekran görüntüsünde
içerik stilleri geldiğine göre bu ortamda çalışıyor; farklı Chrome/yanlış
kurulumda sessiz bozulma riski). `catch` sessizce yutuyor.

**Düzeltme:** `widget.css` örneğindeki gibi `css/theme-05-flyout.css`'i
`web_accessible_resources`'a ekle ve `catch`'te `console.warn` bırak.

---

## P1-4 — Aynı job reset iki kez

**Dosya:** `Roketatar Tema/soft-theme.js:4367-4370`

```js
vxJobReset('profiles');
vxJobReset('banned');
vxJobReset('profiles');
vxJobReset('banned');
```
Kopyala-yapıştır artığı. İşlevsel etki yok, ama çalıştırma iki kez. Tekilleştir.

---

## P1-5 — README test sayıları güncel değil

`README.md`: "47 Python + 35 Node". Ölçüm: Python 47 (46 geçer, 1 kırık —
P1-2), Node **43** (6 dosya). `verify.py` README sürüm senkronuna bakıyor,
test sayısına bakmıyor. Sayıyı güncelle veya doğrulamaya ekle.

---

## P2 — Diğer tespitler

1. **`:host` devralma seti yok.** `docs/shadow-parity.md` §3'teki
   `font-family: inherit` vb. beyaz liste `RK_FLYOUT_SHADOW_CSS`'te uygulanmamış;
   XenForo'nun dayattığı `letter-spacing`/`text-transform` shadow sınırında
   kesilebilir.
2. **Tek kaynak ihlali.** `.soft-dock-theme-flyout` taban kuralları hem
   `host-override.css`'te hem (taşınınca) `theme-05-flyout.css`'te olacak;
   host'ta kalması gereken tek şey `html[data-soft-off="1"]` varyantı.
3. **`theme-05-flyout.css` hem manifest content css hem shadow fetch.**
   Çift teslim; shadow'da kullanılan dosyanın document'a da girmesi gereksiz
   (data paneli aynı sınıfı kullandığı için şimdilik zararsız).
4. **`rkFlyoutSheetLoaded` yarışı.** `rkFlyoutSheetLoaded = true` fetch
   tamamlanmadan set ediliyor; başarısız olursa `false`'a dönüyor, sonraki
   `mountThemeFlyout()` çağrısı tekrar dener — doğru davranış, not düşüldü.
5. **Sessiz hata yakalayıcılar.** `soft-theme.js` içinde `catch (_) {}` sayısı
   yüksek (özellikle fetch/CSS yükleme yolları). `console.warn` gürültüsü
   olmadan hata teşhisini zorlaştırıyor; P0-3/4 bu yüzden fark edilmemiş.
6. **Discord widget shadow göçü sağlam.** `rkEnsureShadow` + `adoptedStyleSheets`
   + `rkGet` fallback doğru; `web_accessible_resources` yerinde. Bu tarafa ait
   yeni bulgu yok.
7. **`tests` ve `docs` sayıları.** `docs/important-report.md` içindeki
   1457/1461 !important sayıları tutarsız (bir yerde 1457, başka yerde 1461;
   `verify.py` 1461 diyor). Tek sayıya sabitlenmeli.

---

## Önerilen düzeltme sırası

1. `@@` → `@` (22 satır, mekanik, tek commit).
2. `theme-05-flyout.css`'e taban blok + eksik iç stil sınıflarını taşı
   (P0-1, P0-3).
3. `is-visible` sınıfını inner `themeFlyout`'a bağla; durum okumalarını düzelt
   (P0-2, P0-4).
4. Manifest `web_accessible_resources` (P1-3).
5. Kırık test + README sayıları (P1-2, P1-5).
6. `verify.py`'ye `@@` at-rule + shadow-id lint'i ekle (P1-1).
