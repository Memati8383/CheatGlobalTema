# Shadow root paritesi — Faz A (ölçüm + parite)

Bu fazda **hiçbir CSS/JS dosyasına dokunulmadı**. Yalnız envanter, `:host` beyaz
listesi ve durum ekran görüntüleri üretildi.

## 1. Bileşen envanteri

Sınıflandırma: bir kuralın tüm seçicileri bileşen önekiyle (`rk-`, `vx-`, `soft-`,
`theme-`, `dock-`, `roketatar`, `aura-`, `spotlight`, `sf-`, `sft-`) başlıyorsa
**bileşen**, değilse **host DOM (XenForo)** sayılır.

| CSS dosyası | Kural | Bileşen | Host | `!important` |
|---|---:|---:|---:|---:|
| `Roketatar Tema/css/theme-01-palettes.css` | 63 | 29 | 34 | 47 |
| `Roketatar Tema/css/theme-02-shell.css` | 8 | 8 | 0 | 59 |
| `Roketatar Tema/css/theme-03-nav.css` | 20 | 19 | 1 | 125 |
| `Roketatar Tema/css/theme-04-search.css` | 4 | 4 | 0 | 9 |
| `Roketatar Tema/css/theme-05-flyout.css` | 22 | 22 | 0 | 123 |
| `Roketatar Tema/css/theme-06-sidebar.css` | 115 | 110 | 5 | 514 |
| `Roketatar Tema/css/theme-07-panel.css` | 65 | 63 | 2 | 212 |
| `Roketatar Tema/css/theme-08-avatar.css` | 10 | 6 | 4 | 12 |
| `Roketatar Tema/css/theme-09-alerts.css` | 5 | 0 | 5 | 0 |
| `Roketatar Tema/extras.css` | 39 | 35 | 4 | 0 |
| `Roketatar Tema/css/host-override.css` | 329 | 29 | 300 | 1458 |
| `Roketatar Discord/widget.css` | 260 | 209 | 51 | 796 |
| `Roketatar Discord/host-override.css` | 2 | 0 | 2 | 2 |

### Widget host'ları

| Widget | Kimlik | CSS | Shadow'a girecek |
|---|---|---|---|
| Discord aktivite widget'ı | `#rk-discord-widget` | `Roketatar Discord/widget.css` | Evet (açık/kapalı/menü/loading/hata durumları) |
| Tema sağ dock + flyout | `#soft-spatial-dock`, flyout | `theme-03/05` | Evet |
| Tema kenar çubuğu | `rk-sidebar` blokları | `theme-06-sidebar.css` | Evet |
| Tema sağ panel | `rk-panel` | `theme-07-panel.css` | Evet |
| Tema arama modalı (Ctrl+K) | spotlight | `theme-04-search.css` | Evet |
| Uyarı şeritleri | `rk-alert` | `theme-09-alerts.css` | Evet |
| Avatar indirme / extras | `vx-*`, `rk-extra-*` | `theme-08-avatar.css`, `extras.css` | Evet |

## 2. Host DOM'a yazan kurallar (shadow dışında kalacak)

Bunlar `host-override.css` dosyalarında kalır, shadow'a taşınmaz:

- `Roketatar Tema/css/host-override.css` — 300 host kuralı (1458 `!important`):
  `html:not(#_)...` zemin/atmosfer, `.p-body`, `.message`, `.menu`, `.structItem`,
  `.node`, düğme/form override'ları.
- `Roketatar Discord/host-override.css` — 2 kural:
  `[data-status="youtube"] .rk-dw-brand` ve
  `html:not([data-soft-off="1"]) body:has(#soft-spatial-dock) #rk-discord-widget`.
- `theme-01-palettes.css` içindeki 34 host kuralı (kök değişkenler `:root`, `html`,
  `body`), `theme-09-alerts.css` (5), `theme-08-avatar.css` (4), `extras.css` (4).

## 3. `:host` devralma beyaz listesi

XenForo bu özellikleri ebeveynden dayatıyor. Shadow bunları keser; `:host` ile geri
verilmezse görsel kayma olur. Shadow'a taşınacak her bileşende uygulanacak:

```css
:host {
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
  color: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
  direction: inherit;
  font-weight: inherit;
}
```

## 4. Durum ekran görüntüleri (Faz A tabanı)

Harness: `docs/harness/discord-widget.html` (Chrome headless, 900×600).
Beklenen fark: **yok** — Faz B'de shadow'a taşındıktan sonra bu görüntülerle
piksel-düzeyi karşılaştırma yapılacak.

| Durum | Yol | Beklenen fark |
|---|---|---|
| açık | `docs/shots/discord-widget-open.png` | yok |
| menü (ayarlar) | `docs/shots/discord-widget-menu.png` | yok |
| yükleme | `docs/shots/discord-widget-loading.png` | yok |
| hata | `docs/shots/discord-widget-error.png` | yok |
| kapalı | `docs/shots/discord-widget-closed.png` | yok |

Tema bileşenleri (dock, sidebar, panel, flyout, spotlight, alerts) canlı XenForo DOM'u
gerektirdiği için bu turda ekran görüntüsü alınamadı; canlı sitede alınacak.

## 5. Faz B için sıra (bileşen başına commit)

1. Discord widget'ı (`widget.css`, 796 `!important`) — en izole bileşen.
2. Tema sağ panel (`theme-07-panel.css`).
3. Tema flyout (`theme-05-flyout.css`).
4. Tema sidebar (`theme-06-sidebar.css`).
5. Spotlight arama (`theme-04-search.css`).
6. Dock + navigasyon (`theme-03-nav.css`, `theme-02-shell.css`).
7. Uyarılar + avatar + extras (`theme-09`, `theme-08`, `extras.css`).
8. Paletler (`theme-01-palettes.css`) — yalnız bileşen kısımları.

Her adımda: `attachShadow({mode:'open'})` → `CSSStyleSheet` +
`adoptedStyleSheets` → seçicilerden host id öneki düşürülür → taşınan kurallardaki
`!important` aynı commit'te silinir → ekran görüntüsü karşılaştırılır.

## 6. Alt ağaç sahiplik taraması (G27) ve Tema sırası

Kök düğümün çocuklarının tamamı eklenti üretimi mi, yoksa XenForo düğümü sızıyor mu:

| Bileşen | Kök | Shadow uygun mu | Gerekçe | Tema sırası |
|---|---|---|---|---|
| Discord aktivite widget'ı | `#rk-discord-widget` | **Evet** | Tüm çocuklar `widget.js` içindeki şablonlardan (esc edilmiş veri) üretilir; XenForo düğümü yok. | (taşındı — G23/G25/G26) |
| Tema sağ panel/detay | `rk-panel` | **Evet** | Satırlar `fetch` + `DOMParser` ile ayrıştırılıp kendi şablonlarından basılıyor; host düğümü taşınmıyor. | 1 |
| Tema flyout | flyout panel | **Evet** | Tümü `soft-theme.js` şablonu; menü içeriği AJAX yanıtından metin olarak alınıp `sanitizeMenuHtml` sonrası basılıyor. | 2 |
| Tema dock | `#soft-spatial-dock` | **Evet** | İkonlar + kendi düğmeleri; XenForo düğümü yok. | 3 |
| Spotlight arama (Ctrl+K) | modal | **Evet** | Kendi sonuç listesi (fuzzy search veri havuzu). | 4 |
| Uyarı şeritleri | `rk-alert-*` | **Evet** | Kendi üretimi. | 5 |
| Avatar düğmeleri | `vx-*` | **Evet** | Kendi düğmeleri. | 6 |
| Tema kenar çubuğu | `rk-sidebar` | **HAYIR** | `u-details`/`u-d` içeriğini `cloneNode(true)` ile klonluyor (soft-theme.js:2349, 2882); içeri gelen XenForo düğümleri host CSS'ine (`.message`, `.block-row` vb.) bağlı. Shadow'a taşınırsa host override kuralları erişemez | host-override'ta kalır |
| Tema gövde/nav düzenlemeleri | `html`, `.p-body`, `.message` | **HAYIR** | Doğrudan XenForo DOM'unu düzenler (host). | host-override.css |

Taşınan id listesi (rkGet lint için otomatik): `widget.js` içindeki `rkGet(...)` çağrılarından üretilir — şu an 8 id; verify.py bunları `document.getElementById` ile arayan satırları reddeder.

Kalan görsel fark: harness `:host` resetten sonra 5 durum yenilendi; yazı yönü/uppercase/letter-spacing kaynaklı kayma giderildi, küçük satır kırılma farkı açık (canlı XenForo DOM'unda doğrulanmalı).
