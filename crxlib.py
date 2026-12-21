"""Roketatar — CRX/imza/hash ortak kütüphanesi (verify.py + build_update.py tek kaynak).

Tüm fonksiyonlar saf: dosya yolu ya da bayt alır, sonuç ya da exception döndürür.
"""
import base64
import hashlib
import io
import json
import struct
import zipfile

# Shadow DOM'a fetch+<style> ile enjekte edilen CSS dosyaları (host değil).
# verify.py ve scripts/gen_stats.py bu listeyi aynı kaynaktan okur.
SHADOW_INJECTED_CSS = [
    "Roketatar Tema/css/theme-05-flyout.css",
    "Roketatar Tema/css/theme-10-spotlight.css",
]

PACK_EXCLUDE_NAMES = {"build_manifest.json", "crx.sha256"}
PACK_EXCLUDE_SUFFIXES = (".sig", ".crx")


def is_pack_excluded(rel):
    rel = rel.replace("\\", "/")
    # Chrome, unpacked eklentiyi yuklerken ext dizinine _metadata/ uretir; CRX'e girmez.
    if rel.startswith("_metadata/"):
        return True
    name = rel.rsplit("/", 1)[-1]
    if name in PACK_EXCLUDE_NAMES:
        return True
    return name.endswith(PACK_EXCLUDE_SUFFIXES)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def canonical_bytes(obj):
    """Kanonik JSON: sıralı anahtar, ayraçsız boşluk, UTF-8, sonda newline YOK."""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def sig_bytes_from_file(sig_path):
    """64 bayt ham ya da base64 metin kabul eder. Aksi halde None."""
    with open(sig_path, "rb") as f:
        blob = f.read()
    if len(blob) == 64:
        return blob
    try:
        decoded = base64.b64decode(blob.strip(), validate=True)
    except Exception:
        return None
    return decoded if len(decoded) == 64 else None


def ed25519_verify(pubkey_raw, raw_bytes, sig):
    """Ham 64 bayt imza üzerinden Ed25519 doğrulaması. True/False."""
    from cryptography.exceptions import InvalidSignature
    from cryptography.hazmat.primitives.asymmetric import ed25519
    try:
        ed25519.Ed25519PublicKey.from_public_bytes(pubkey_raw).verify(sig, raw_bytes)
        return True
    except InvalidSignature:
        return False


def crx_zip_offset(data):
    if data[:4] != b"Cr24":
        raise ValueError("Cr24 sihirli baytı yok")
    if len(data) < 12:
        raise ValueError("CRX başlığı kısa")
    ver = struct.unpack("<I", data[4:8])[0]
    if ver == 3:
        header_len = struct.unpack("<I", data[8:12])[0]
        return 12 + header_len
    if ver == 2:
        if len(data) < 16:
            raise ValueError("CRX2 başlığı kısa")
        pub_len, sig_len = struct.unpack("<II", data[8:16])
        return 16 + pub_len + sig_len
    raise ValueError(f"bilinmeyen CRX sürümü {ver}")


def crx_manifest_version(path):
    """CRX2/CRX3 header'ını ayrıştır, zip içindeki manifest.json sürümünü döndür."""
    with open(path, "rb") as f:
        data = f.read()
    off = crx_zip_offset(data)
    with zipfile.ZipFile(io.BytesIO(data[off:])) as z:
        with z.open("manifest.json") as mf:
            return json.loads(mf.read().decode("utf-8"))["version"]


def crx_entries(path):
    """CRX içindeki paket dosyaları: {ad: sha256hex}."""
    with open(path, "rb") as f:
        data = f.read()
    off = crx_zip_offset(data)
    out = {}
    with zipfile.ZipFile(io.BytesIO(data[off:])) as z:
        for name in z.namelist():
            if name.endswith("/") or is_pack_excluded(name):
                continue
            out[name] = hashlib.sha256(z.read(name)).hexdigest()
    return out


# ---------------------------------------------------------------- drift kilidi
# Aynı içerikte olması gereken dosya grupları — tek kaynak (verify.py + build_update.py).
# Her grup: (etiket, [göreli yollar]). Tüm kopyalar bayt-eşit olmalı.
DRIFT_GROUPS = [
    ("self-update.js", ["Roketatar Tema/self-update.js", "Roketatar Discord/self-update.js"]),
    ("update-store.js", [
        "Roketatar Tema/update-store.js",
        "Roketatar Discord/update-store.js",
        "update-store.cjs",
    ]),
]


def drift_problems(root):
    """Grup kopyaları bayt-eşit değilse/eksikse sorun listesi döndür (boş = temiz)."""
    import os
    out = []
    for label, rels in DRIFT_GROUPS:
        hashes = {}
        for rel in rels:
            path = os.path.join(root, *rel.split("/"))
            if not os.path.isfile(path):
                out.append("%s: eksik kopya -> %s" % (label, rel))
                continue
            hashes[rel] = sha256_file(path)
        if len(set(hashes.values())) > 1:
            out.append("%s ayrışmış: " % label + ", ".join(sorted(hashes)))
    return out
