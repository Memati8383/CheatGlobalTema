# `!important` ve kural ölçüm raporu (üretilen)

Bu dosya `docs/templates/important-report.md.tmpl` şablonundan
`python scripts/gen_stats.py` ile basılır. Sayılar `stats.json` ile aynı kaynaktan
gelir; elle yazılmış metrik yoktur. `gen_stats.py --check` (CI) kaymada fail eder.

## Özet

- Toplam `!important`: **2415** (tüm CSS dosyaları, 14 dosya)
- `Roketatar Tema/css/host-override.css` içindeki `!important`: **2315**
- Host-enjekte kural: **1519** · shadow-enjekte kural: **57** · toplam: **1576**

TOPLAM_IMPORTANT=2415
HOST_INJEKTE_KURAL=1519
SHADOW_INJEKTE_KURAL=57

## Enjeksiyon yolu

- Shadow'a `fetch` + `<style>` ile giren CSS dosyaları (crxlib.SHADOW_INJECTED_CSS:
  `theme-05-flyout.css`, `theme-10-spotlight.css`) tüm kurallarıyla shadow-enjekte sayılır.
- Diğer content-script CSS dosyaları host-enjekte sayılır.
- Host DOM'a yazan `!important`: `widget.css` içinde 0 (verify kontrolü).

## Bilinen borç

Host override kuralları hâlâ `!important` taşır (2315).
Shadow göçü tamamlandıkça bu sayı düşer; ölçüm bu raporla otomatik doğrulanır.
