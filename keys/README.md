# keys/

CRX imza anahtarları ve güncelleme imzalama anahtarı bu klasörde **tutulmaz** —
proje dışında, şifreli bir ortamda saklanır (ör. `../roketatar-keys/` içinde şifreli bir
arşiv ya da çevrimdışı şifreli USB).

## Tehdit notu (korunur)
Bu anahtarlar eklentilerin CRX imza anahtarlarıdır ve extension ID'si doğrudan bu
anahtardan türetilir. Anahtar sızarsa aynı ID'ye imzalı taklit CRX üretilebilir.
Bu yüzden anahtarlar asla repoya girmez ve asla değiştirilmez; değişirse extension
ID'si değişir ve kurulu kullanıcılar güncelleme alamaz.

## Yeni akış
- `KEYS_DIR` ortam değişkeni, anahtar klasörünü gösterir. `build_update.py`
  `KEYS_DIR` tanımlı değilse net hata vererek durur.
- Örnek: `KEYS_DIR=/çevrimdışı/şifreli/keys python build_update.py`
- İçerik: `tema.pem`, `discord.pem` (CRX imza) ve `update_signing.pem`
  (manifest Ed25519 imzalama özel anahtarı; açık anahtar `self-update.js` içinde SPKI
  sabiti olarak gömülüdür).
- Yedek: çevrimdışı, şifreli bir USB'de en az iki kopya; biri ayrı fiziksel konumda.
  USB kaybolur/çalınırsa anahtarlar sızmış sayılır — extension ID yenilenmelidir.
- Anahtarlar çalışma klasörüne, temp dizinine veya repoya asla kopyalanmaz.

## Public anahtar (commit edilir)

`keys/update_signing.pub` repoya commit edilir — 32 bayt ham Ed25519 public key.
Özeldir değildir; sızması bir şey açmaz. Yalnızca doğrulama için kullanılır.

**Değiştirilirse tüm istemciler güncelleme kanalını kaybeder** — eski istemciler
yeni imzaları doğrulayamaz ve `self-update.js` fail-closed durur. Rotasyon
(anahtar değişimi) ayrı bir sürüm gerektirir: yeni anahtar önce istemciye
gönderilir, ancak sonra imza anahtarı değişir. Public anahtarı asla elle düzenleme.

Tek kaynak: `keys/update_signing.pub`. Sabitler `python scripts/gen_pubkey_const.py` ile
üretilir (`build_update.py` + `Roketatar Tema/self-update.js`; Discord kopyası drift
kilidiyle aynıdır). Bloklar `GENERATED — elle düzenlemeyin` işaretlidir. `verify.py`
üretimi yeniden hesaplayıp commit'li sabitlerle karşılaştırır; fark varsa fail-closed.
Rotasyon = pub dosyasını güncelle + script'i çalıştır + sürümü bump'la.
