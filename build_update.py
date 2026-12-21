#!/usr/bin/env python3
"""
Roketatar — GitHub otomatik güncelleme paketi oluşturucu.

Ne yapar:
  1. Her eklentiyi sabit anahtarla (KEYS_DIR/*.pem) CRX olarak paketler.
  2. Extension ID'sini anahtardan hesaplar.
  3. build_manifest.json üretir (manifest'in referans verdiği dosyaların sha256'sı)
     ve hem manifest.json hem build_manifest.json için Ed25519 imzası yazar.
  4. CRX'i kardeş repo crx/ altına kopyalar, update_*.xml dosyalarını yazar.

Kullanım:
  python build_update.py                            # paketle + imzala + xml üret
  python build_update.py --bump [patch|minor|major] [tema|discord|all]  # sürüm artır + paketle + imzala
  python build_update.py --pack                     # yalnızca paketle (sonunda --sign otomatik)
  python build_update.py --sign                     # yalnızca imzalar: manifest.json.sig + build_manifest.json(+.sig) + crx.sha256.sig
  python build_update.py --check                    # salt-okunur kapı: parite + imza + drift

Gereksinim: Chrome (--pack-extension için), openssl, cryptography.
"""

import base64
import hashlib
import io
import json
import os
import pathlib
import re
import shutil
import struct
import subprocess
import sys
import zipfile

import crxlib
from crxlib import (canonical_bytes, sha256_file, crx_manifest_version,
                    crx_entries, sig_bytes_from_file, ed25519_verify,
                    PACK_EXCLUDE_NAMES, PACK_EXCLUDE_SUFFIXES, is_pack_excluded,
                    DRIFT_GROUPS, drift_problems)

HERE = os.path.dirname(os.path.abspath(__file__))

# CRX imza anahtarları proje dışında tutulur. KEYS_DIR yoksa net hata verilir.
KEYS_DIR = os.environ.get("KEYS_DIR", "")


def require_keys_dir():
    if not KEYS_DIR:
        raise SystemExit("KEYS_DIR ortam değişkeni tanımlı değil (ör. KEYS_DIR=/sifreli/yol/keys).")


# Kardeş repo yolu: --sibling argümanı → SIBLING_REPO env → mevcut göreli yol (geriye uyum).
def resolve_repo():
    for i, a in enumerate(sys.argv):
        if a == "--sibling" and i + 1 < len(sys.argv):
            return os.path.abspath(sys.argv[i + 1])
    env = os.environ.get("SIBLING_REPO", "")
    if env:
        return os.path.abspath(env)
    return os.path.abspath(os.path.join(HERE, "..", "CheatGlobalTema"))


REPO = resolve_repo()

# Pinli public anahtar: doğrulama için tek kaynak (keys/update_signing.pub).
# GENERATED — elle düzenlemeyin (scripts/gen_pubkey_const.py)
UPDATE_PUBKEY_SPKI_B64 = "MCowBQYDK2VwAyEAjieGbqXxDbGzNp4ViJqEMwueF5o4mXXrGNhP2ZBGCKI="


def resolve_chrome():
    # Sıra: CHROME_BIN env → PATH → Windows sabit yol.
    env = os.environ.get("CHROME_BIN", "")
    if env:
        return env
    for name in ("google-chrome", "google-chrome-stable", "chromium", "chrome"):
        p = shutil.which(name)
        if p:
            return p
    return r"C:\Program Files\Google\Chrome\Application\chrome.exe"


CHROME = resolve_chrome()
RAW_BASE = "https://raw.githubusercontent.com/Memati8383/CheatGlobalTema/main"

EXTENSIONS = [
    {
        "name": "Roketatar Tema",
        "dir": os.path.join(HERE, "Roketatar Tema"),
        "key": "tema.pem",
        "crx": "roketatar-tema.crx",
        "xml": "update_tema.xml",
        "tag_prefix": "tema",
    },
    {
        "name": "Roketatar Discord",
        "dir": os.path.join(HERE, "Roketatar Discord"),
        "key": "discord.pem",
        "crx": "roketatar-discord.crx",
        "xml": "update_discord.xml",
        "tag_prefix": "discord",
    },
]


# ---------------------------------------------------------------- manifest şeması

def manifest_referenced_files(manifest):
    """manifest'in referans verdiği tüm göreli dosya yollarını (posix) döndür."""
    out = set()

    def add(p):
        if p and isinstance(p, str) and not p.startswith(("http://", "https://", "//")):
            out.add(p.replace("\\", "/").lstrip("./"))

    for v in (manifest.get("icons") or {}).values():
        add(v)
    for cs in manifest.get("content_scripts") or []:
        for v in cs.get("css") or []:
            add(v)
        for v in cs.get("js") or []:
            add(v)
    bg = manifest.get("background") or {}
    add(bg.get("service_worker"))
    add(bg.get("page"))
    act = manifest.get("action") or {}
    add(act.get("default_popup"))
    dicon = act.get("default_icon")
    if isinstance(dicon, dict):
        for v in dicon.values():
            add(v)
    else:
        add(dicon)
    for res in manifest.get("web_accessible_resources") or []:
        for v in res.get("resources") or []:
            add(v)
    return sorted(out)




def collect_package_files(ext_dir):
    """Kök dizini rglob ile gez; hariç tuttuktan sonra sıralı göreli yollar."""
    out = []
    for p in sorted(pathlib.Path(ext_dir).rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(ext_dir).as_posix()
        if is_pack_excluded(rel):
            continue
        out.append(rel)
    return out


def build_manifest(ext_dir, crx_files=None):
    """{'alg':'sha256','files':{rel:hex},'version':...} — yükün tamamı kapsanır.

    ext_dir: paket dizini (rglob ile tüm dosyalar).
    crx_files: verilirse, CRX içindeki girdi hash'leriyle küme eşitliği zorunlu.
    """
    mpath = os.path.join(ext_dir, "manifest.json")
    with open(mpath, "rb") as f:
        manifest = json.loads(f.read().decode("utf-8"))
    for rel in manifest_referenced_files(manifest):
        fp = os.path.join(ext_dir, *rel.split("/"))
        if not os.path.isfile(fp):
            raise SystemExit("manifest referansi yok: %s/%s" % (os.path.basename(ext_dir), rel))
    files = {}
    for rel in collect_package_files(ext_dir):
        with open(os.path.join(ext_dir, *rel.split("/")), "rb") as f:
            files[rel] = hashlib.sha256(f.read()).hexdigest()
    if crx_files is not None:
        if sorted(crx_files.keys()) != sorted(files.keys()):
            raise SystemExit("CRX icerigi ile dizin icerigi uyusmuyor: %s" % os.path.basename(ext_dir))
    return {"alg": "sha256", "files": files, "version": manifest["version"]}




# ---------------------------------------------------------------- imza

def load_update_keys():
    from cryptography.hazmat.primitives import serialization
    pem = os.path.join(KEYS_DIR, "update_signing.pem")
    if not os.path.isfile(pem):
        raise SystemExit("Guncelleme imza anahtari yok: " + pem)
    with open(pem, "rb") as f:
        return serialization.load_pem_private_key(f.read(), password=None)


def sign_bytes(priv, raw_bytes):
    return base64.b64encode(priv.sign(raw_bytes))


def sign_manifest(ext_dir):
    """manifest.json + build_manifest.json (dizin taramasından) + crx.sha256 imzaları."""
    priv = load_update_keys()

    mpath = os.path.join(ext_dir, "manifest.json")
    with open(mpath, "rb") as f:
        mraw = f.read()
    with open(mpath + ".sig", "wb") as f:
        f.write(sign_bytes(priv, mraw))

    bm = build_manifest(ext_dir)
    braw = canonical_bytes(bm)
    bpath = os.path.join(ext_dir, "build_manifest.json")
    with open(bpath, "wb") as f:
        f.write(braw)
    with open(bpath + ".sig", "wb") as f:
        f.write(sign_bytes(priv, braw))

    cpath = os.path.join(ext_dir, "crx.sha256")
    if os.path.isfile(cpath):
        with open(cpath, "rb") as f:
            craw = f.read()
        with open(cpath + ".sig", "wb") as f:
            f.write(sign_bytes(priv, craw))


def sign_file(priv, path):
    with open(path, "rb") as f:
        raw = f.read()
    with open(path + ".sig", "wb") as f:
        f.write(sign_bytes(priv, raw))


def verify_sig_bytes(pubkey_raw, raw_bytes, sig_file):
    """Ham bayt üzerinden Ed25519 doğrulaması. 64 bayt ham ya da base64 kabul eder."""
    if not os.path.isfile(sig_file):
        return False, "yok"
    sig = sig_bytes_from_file(sig_file)
    if sig is None:
        return False, "bicim"
    if not ed25519_verify(pubkey_raw, raw_bytes, sig):
        return False, "İMZA GEÇERSİZ"
    return True, ""




def chrome_pack(ext_dir, key_path):
    """Chrome ile CRX üret. crx yolu: ext_dir + '.crx'"""
    if os.path.exists(ext_dir + ".crx"):
        os.remove(ext_dir + ".crx")
    # Chrome goreli yolu kendi cwd'sine gore cozuyor; mutlak yol sart.
    cmd = [
        CHROME,
        "--pack-extension=" + os.path.abspath(ext_dir),
        "--pack-extension-key=" + os.path.abspath(key_path),
        "--no-message-box",
    ]
    subprocess.run(cmd, check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    crx = ext_dir + ".crx"
    if not os.path.exists(crx):
        raise RuntimeError("CRX uretilemedi: " + crx)
    return crx


def extension_id_from_key(key_path):
    """Chrome extension id: sha256(pubkey DER)[0:16] -> a-p harfleri."""
    pub = subprocess.check_output(
        ["openssl", "rsa", "-in", key_path, "-pubout", "-outform", "DER"],
        stderr=subprocess.DEVNULL,
    )
    digest = hashlib.sha256(pub).hexdigest()[:32]
    return "".join(chr(ord("a") + int(c, 16)) for c in digest)


def bump_version(path, part):
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    major, minor, patch = (data["version"].split(".") + ["0", "0"])[:3]
    major, minor, patch = int(major), int(minor), int(patch)
    if part == "major":
        major += 1; minor = 0; patch = 0
    elif part == "minor":
        minor += 1; patch = 0
    else:
        patch += 1
    data["version"] = "%d.%d.%d" % (major, minor, patch)
    with open(path, "wb") as f:
        f.write((json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    return data["version"]


# ---------------------------------------------------------------- --check-tag

def do_check_tag(tag):
    """Eklenti başına tag: `tema-vX.Y.Z` / `discord-vX.Y.Z` — yalnız o manifestle TAM eşleşme."""
    raw = str(tag or "").strip()
    m = re.match(r"^(tema|discord)-v?(.+)$", raw, re.I)
    if not m:
        print("CHECK-TAG: BASARISIZ")
        print("  - TAG KAYMASI: oneksiz tag (beklenen: tema-vX.Y.Z veya discord-vX.Y.Z): %s" % raw)
        return 1
    prefix, want = m.group(1).lower(), m.group(2)
    ext = next((e for e in EXTENSIONS if e.get("tag_prefix") == prefix), None)
    if ext is None:
        print("CHECK-TAG: BASARISIZ")
        print("  - TAG KAYMASI: bilinmeyen onek: %s" % prefix)
        return 1
    mpath = os.path.join(ext["dir"], "manifest.json")
    with open(mpath, encoding="utf-8") as f:
        ver = json.load(f)["version"]
    if ver != want:
        print("CHECK-TAG: BASARISIZ")
        print("  - TAG KAYMASI: %s manifest=%s tag=%s" % (ext["name"], ver, want))
        return 1
    print("CHECK-TAG: TEMIZ (%s -> %s)" % (prefix, ver))
    return 0


# ---------------------------------------------------------------- iki geçişli paketleme

def remove_if_exists(path):
    if os.path.isfile(path):
        os.remove(path)


def pack_extension(ext, key_path):
    """İki geçişli akış: pack -> CRX oku -> build_manifest -> sign -> pack -> crx.sha256 + sig."""
    ext_dir = ext["dir"]
    for n in ("build_manifest.json", "build_manifest.json.sig", "crx.sha256", "crx.sha256.sig"):
        remove_if_exists(os.path.join(ext_dir, n))

    # 1) pack (build_manifest.json olmadan)
    crx1 = chrome_pack(ext_dir, key_path)

    # 2) üretilen CRX'i bellekte aç, girdi adı + içerik hash'i
    entries = crx_entries(crx1)

    # 3) build_manifest.json — yükün tamamı (self-update.js, SW entry, tüm .js/.css)
    bm = build_manifest(ext_dir, crx_files=entries)
    braw = canonical_bytes(bm)
    bpath = os.path.join(ext_dir, "build_manifest.json")
    with open(bpath, "wb") as f:
        f.write(braw)

    # 4) manifest.json.sig + build_manifest.json.sig
    priv = load_update_keys()
    mpath = os.path.join(ext_dir, "manifest.json")
    with open(mpath, "rb") as f:
        mraw = f.read()
    with open(mpath + ".sig", "wb") as f:
        f.write(sign_bytes(priv, mraw))
    with open(bpath + ".sig", "wb") as f:
        f.write(sign_bytes(priv, braw))

    # 5) pack (build_manifest.json + .sig dahil)
    crx2 = chrome_pack(ext_dir, key_path)
    shutil.copyfile(crx2, os.path.join(REPO, "crx", ext["crx"]))

    # 6) crx.sha256: nihai CRX'in sha256'sı, hex + LF
    sha = sha256_file(crx2)
    cpath = os.path.join(ext_dir, "crx.sha256")
    with open(cpath, "wb") as f:
        f.write((sha + "\n").encode("ascii"))

    # 7) crx.sha256.sig
    with open(cpath + ".sig", "wb") as f:
        f.write(sign_bytes(priv, (sha + "\n").encode("ascii")))

    return crx2, sha


def crx_sha256_from_file(ext_dir):
    p = os.path.join(ext_dir, "crx.sha256")
    with open(p, "rb") as f:
        return f.read().decode("ascii").strip().lower()


# ---------------------------------------------------------------- kapı: --check

def do_check():
    """Salt-okunur: imza zinciri + sürüm paritesi + disk/CRX hash + drift."""
    problems = []
    pub_path = os.path.join(HERE, "keys", "update_signing.pub")
    if not os.path.isfile(pub_path):
        raise SystemExit("Pinli public anahtar yok: " + pub_path)
    with open(pub_path, "rb") as f:
        pubkey = f.read()
    if len(pubkey) != 32:
        raise SystemExit("keys/update_signing.pub 32 bayt degil")

    for ext in EXTENSIONS:
        name = ext["name"]
        ext_dir = ext["dir"]
        mpath = os.path.join(ext_dir, "manifest.json")
        with open(mpath, encoding="utf-8") as f:
            manifest = json.load(f)
        version = manifest["version"]

        # 1) imzalar
        for fname in ("manifest.json", "build_manifest.json", "crx.sha256"):
            fp = os.path.join(ext_dir, fname)
            if not os.path.isfile(fp):
                problems.append("%s: %s yok" % (name, fname))
                continue
            with open(fp, "rb") as f:
                raw = f.read()
            ok, why = verify_sig_bytes(pubkey, raw, fp + ".sig")
            if not ok:
                problems.append("%s: %s.sig %s" % (name, fname, why))

        # 2) build_manifest içeriği
        bm = None
        try:
            with open(os.path.join(ext_dir, "build_manifest.json"), encoding="utf-8") as f:
                bm = json.load(f)
        except (OSError, ValueError) as e:
            problems.append("%s: build_manifest okunamadi: %s" % (name, e))
        if bm is not None:
            files = bm.get("files") or {}
            if "build_manifest.json" in files:
                problems.append("%s: self-referans (build_manifest kendini listeliyor)" % name)
            sw = (manifest.get("background") or {}).get("service_worker")
            if sw and sw not in files:
                problems.append("%s: build_manifest SW entry icermiyor: %s" % (name, sw))
            if "self-update.js" not in files:
                problems.append("%s: build_manifest self-update.js icermiyor" % name)
            try:
                if files != build_manifest(ext_dir)["files"]:
                    problems.append("%s: build_manifest dosya hash'leri diskle uyuşmuyor" % name)
            except SystemExit as e:
                problems.append("%s: %s" % (name, e))

        # 3) CRX: sürüm paritesi + hash + girdi hash'leri
        crx_paths = [cp for cp in (
            os.path.join(REPO, "crx", ext["crx"]),
            os.path.join(HERE, os.path.basename(ext_dir) + ".crx"),
        ) if os.path.isfile(cp)]
        try:
            want_sha = crx_sha256_from_file(ext_dir)
        except OSError:
            want_sha = None
            problems.append("%s: crx.sha256 yok" % name)
        if not crx_paths:
            problems.append("%s: CRX yok" % name)
        for cp in crx_paths:
            try:
                v = crx_manifest_version(cp)
            except Exception as e:
                problems.append("%s: CRX okunamadi (%s): %s" % (name, cp, e))
                continue
            if v != version:
                problems.append("SÜRÜM KAYMASI: %s CRX %s != manifest %s (%s)" % (name, v, version, cp))
            got = sha256_file(cp)
            if want_sha and got != want_sha:
                problems.append("%s: CRX sha256 crx.sha256 ile uyuşmuyor (%s)" % (name, cp))
            if bm is not None:
                try:
                    if crx_entries(cp) != (bm.get("files") or {}):
                        problems.append("%s: CRX girdi hash'leri build_manifest ile uyuşmuyor (%s)" % (name, cp))
                except Exception as e:
                    problems.append("%s: CRX girdileri okunamadi: %s" % (name, e))

    # 4) drift kilidi — tek kaynak: crxlib.DRIFT_GROUPS (self-update.js + update-store.js/.cjs)
    problems.extend(drift_problems(HERE))

    if problems:
        print("CHECK: BASARISIZ")
        for p in problems:
            print("  - " + p)
        return 1
    print("CHECK: TEMIZ (imza zinciri + surum paritesi + hash + drift)")
    return 0


# ---------------------------------------------------------------- main

BUMP_PARTS = ("patch", "minor", "major")
BUMP_TARGETS = ("tema", "discord", "all")


def parse_bump_args(args):
    """--bump [patch|minor|major] [tema|discord|all] -> (part, target).

    Geriye uyum: '--bump patch' -> ('patch', 'all'); '--bump tema' -> ('patch', 'tema').
    Gecersiz deger SystemExit.
    """
    part, target = None, None
    for a in args:
        if a in BUMP_PARTS:
            if part is not None:
                raise SystemExit("--bump: parca iki kez verildi: " + a)
            part = a
        elif a in BUMP_TARGETS:
            if target is not None:
                raise SystemExit("--bump: hedef iki kez verildi: " + a)
            target = a
        else:
            raise SystemExit("--bump: gecersiz arguman %r (parca: %s, hedef: %s)"
                             % (a, "|".join(BUMP_PARTS), "|".join(BUMP_TARGETS)))
    return (part or "patch"), (target or "all")


def main():
    bump = None
    bump_target = "all"
    if "--bump" in sys.argv:
        i = sys.argv.index("--bump")
        tail = []
        for a in sys.argv[i + 1:]:
            if a.startswith("--"):
                break
            tail.append(a)
        bump, bump_target = parse_bump_args(tail)

    if "--check-tag" in sys.argv:
        i = sys.argv.index("--check-tag")
        return do_check_tag(sys.argv[i + 1] if i + 1 < len(sys.argv) else "")

    if "--check" in sys.argv:
        return do_check()

    do_pack = "--pack" in sys.argv
    do_sign = "--sign" in sys.argv
    if not (bump or do_pack or do_sign):
        do_pack = True  # varsayılan: paketle (imzalama pack içinde)

    if bump:
        os.makedirs(os.path.join(REPO, "crx"), exist_ok=True)
        for ext in EXTENSIONS:
            if bump_target != "all" and ext.get("tag_prefix") != bump_target:
                print("[%s] bump atlandi (hedef: %s)" % (ext["name"], bump_target))
                continue
            manifest_path = os.path.join(ext["dir"], "manifest.json")
            new_ver = bump_version(manifest_path, bump)
            print("[%s] versiyon -> %s" % (ext["name"], new_ver))
        if bump_target != "all":
            # Yalniz hedeflenen eklentiyi paketle; digerinin CRX/XML'ine dokunma.
            EXTENSIONS[:] = [e for e in EXTENSIONS if e.get("tag_prefix") == bump_target]
        do_pack = True  # bump her zaman CRX'i yeniden uretir

    results = []

    if do_pack:
        require_keys_dir()
        os.makedirs(os.path.join(REPO, "crx"), exist_ok=True)
        for ext in EXTENSIONS:
            manifest_path = os.path.join(ext["dir"], "manifest.json")
            key_path = os.path.join(KEYS_DIR, ext["key"])
            if not os.path.exists(key_path):
                raise SystemExit("Anahtar yok: " + key_path)

            crx2, sha = pack_extension(ext, key_path)

            with open(manifest_path, "r", encoding="utf-8") as f:
                manifest = json.load(f)
            version = manifest["version"]
            ext_id = extension_id_from_key(key_path)
            codebase = "%s/crx/%s" % (RAW_BASE, ext["crx"])

            xml = (
                "<?xml version='1.0' encoding='UTF-8'?>\n"
                "<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>\n"
                "  <app appid='%s'>\n"
                "    <updatecheck codebase='%s' version='%s' />\n"
                "  </app>\n"
                "</gupdate>\n"
            ) % (ext_id, codebase, version)
            with open(os.path.join(REPO, ext["xml"]), "w", encoding="utf-8", newline="\n") as f:
                f.write(xml)
            results.append((ext["name"], ext_id, version, codebase, sha))
        do_sign = True

    if do_sign and not do_pack:
        require_keys_dir()
        for ext in EXTENSIONS:
            sign_manifest(ext["dir"])
            print("[%s] imzalandi: manifest.json.sig + build_manifest.json.sig + crx.sha256.sig" % ext["name"])

    print("\n=== Sonuc ===")
    for name, ext_id, version, codebase, sha in results:
        print("%s:  id=%s  v%s" % (name, ext_id, version))
        print("   crx: " + codebase)
        print("   sha256: " + sha)

    if do_pack:
        # Paket bitti diyebilmek için imza + hash + sürüm paritesi kapısından geçmek zorunlu.
        return do_check()
    return 0


if __name__ == "__main__":
    sys.exit(main())
