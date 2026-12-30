# Shadow DOM göçü — pilot raporu ve kalan sıra

## Pilot: Spotlight (Ctrl+K) modalı

Taşınan bileşen: `#soft-spotlight-modal`.

- Host: `<div id="soft-spotlight-modal">` (role=dialog, aria-modal)
- Shadow: `attachShadow({ mode: 'open' })`
- Stiller: `Roketatar Tema/css/theme-10-spotlight.css` (fetch + `<style>`, shadow içi)
- `:host` konum kuralı: fixed, inset 0, z-index 99999, flex merkezleme
- `is-open` sınıfı host üzerinde; açılma `:host(.is-open)` ile
- `web_accessible_resources`: `css/theme-10-spotlight.css` eklendi
- Host `host-override.css`'ten kaldırılanlar:
  - `.soft-spotlight-modal` bloğu (9 `!important`)
  - paylaşımlı scrollbar bloklarındaki `.spotlight-results` seçicileri
- Ölçüm (gen_stats): host-enjekte kural 1381 → 1361, shadow-enjekte 32 → 56,
  toplam `!important` 2295 → 2284 (host-override 2197 → 2188).

### Görsel regresyon kontrol listesi (spotlight)

- [ ] Ctrl+K açılır; ESC ve arka plan tıklaması kapatır.
- [ ] Panel ekran ortasında, `min(680px, 100vw-32px)` genişlik; `max-height` taşmaz.
- [ ] Cam arka plan / blur / border / radius / gölge görünür.
- [ ] Arama kutusu, sekme çubuğu ve alt bilgi satırı hizası bozulmamış.
- [ ] Yazarken sonuç listesi akıyor; kaydırma çubuğu ince ve koyu.
- [ ] Klavye: Ctrl+K toggle, ESC kapatma.
- [ ] Tema/palet değişince renkler `--accent`/`--line` değişkenlerinden gelir.
- [ ] `data-soft-off="1"` iken bileşen host rengine uyar.
- [ ] Odak halkası (focus-visible) görünür.

## Kalan widget'lar — önerilen göç sırası

1. **alerts / uyarı şeritleri** (`theme-09-alerts.css`, 0 `!important`) — en küçük.
2. **spotlight devamı** — `theme-04-search.css` içindeki arama formu parçaları.
3. **dock** (`theme-03-nav.css`, 125 `!important`) — sürükleme dinleyicileri
   `document` üzerinde; konum `:host` kuralına taşınmalı.
4. **satır-içi toast / bildirim kartları** — notification CSS'i.
5. **sidebar** (`theme-06-sidebar.css`, 514 `!important`) — host
   `.p-body-sidebar` blokları XenForo DOM'u; yalnız enjekte araçlar
   (`.vx-sidebar-tools`) shadow'a alınabilir. En riskli, en son.
6. **panel** (`theme-07-panel.css`, 212 `!important`) — `vxRender*` ve
   `vxPanelStructLoader` `.p-body` hedefleriyle iç içe; golden şart.

Not: her adımda `verify.py --strict` + `python scripts/gen_stats.py` ile sayıları
yeniden üret; `!important` toplamı ve host-enjekte kural sayısı düşmeli.
